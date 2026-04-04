'use strict';

const { fpToFloat, FP_SCALE } = require('./native/fixed-point');
const { GameConfig } = require('./native/game-config');
const { GameWorld } = require('./native/game-world');
const { InputManager } = require('./native/input-manager');
const { FrameSyncManager } = require('./native/frame-sync-manager');
const { SpineRoleRenderer, computeAirborneOffset } = require('./native/spine-role');
const { formatRelativeTime } = require('./native/time-util');

function getWx() {
  return typeof wx !== 'undefined' ? wx : null;
}

function now() {
  return Date.now();
}

class MiniGameRenderer {
  constructor(runtime, mainCanvas) {
    this.runtime = runtime;
    this.canvas = mainCanvas || null;
    this.ctx = null;
    this.pixelRatio = 1;
    this.width = 0;
    this.height = 0;
    this.buttons = [];
    this._running = false;
    this._frameRequest = null;

    this._lastTouchButton = null;
    this._joystickTouchId = null;
    this._joystickVector = { x: 0, y: 0 };
    this._blockTouchId = null;

    this._input = new InputManager();
    this._spineRole = null;
    this._entityEffectCache = new Map();
    this._camera = {
      centerX: 0,
      centerY: 0,
      viewWidth: 0,
      viewHeight: 0,
      mapWidth: 0,
      mapHeight: 0,
    };
    this._battle = {
      active: false,
      roomId: 0,
      localPlayerId: 0,
      phase: 'idle',
      startData: null,
      world: null,
      frameSync: null,
      countdown: 0,
      result: null,
      damageTexts: [],
      effects: [],
      cooldowns: {
        attackUntil: 0,
        weaponUntil: 0,
        weaponSwitchUntil: 0,
        skill1Until: 0,
        skill2Until: 0,
        skill3Until: 0,
        skill4Until: 0,
        jumpUntil: 0,
        dodgeUntil: 0,
      },
    };

    this._handlers = {
      gameStart: this._handleGameStart.bind(this),
      gameCountdown: this._handleGameCountdown.bind(this),
      gameOver: this._handleGameOver.bind(this),
      roomClosed: this._handleRoomClosed.bind(this),
    };
  }

  start() {
    const wxApi = getWx();
    if (!wxApi) {
      if (this.runtime && this.runtime._log) {
        this.runtime._log('error', 'renderer: wx 不可用');
      }
      return;
    }

    if (this._running) {
      return;
    }

    const systemInfo = wxApi.getSystemInfoSync
      ? wxApi.getSystemInfoSync()
      : { screenWidth: 375, screenHeight: 667, pixelRatio: 2 };

    this.pixelRatio = systemInfo.pixelRatio || 2;
    this.width = systemInfo.screenWidth;
    this.height = systemInfo.screenHeight;
    this.canvas = this.canvas || this._resolveCanvas(wxApi);
    if (!this.canvas) {
      throw new Error('未获取到小游戏画布');
    }
    this.canvas.width = Math.floor(this.width * this.pixelRatio);
    this.canvas.height = Math.floor(this.height * this.pixelRatio);
    this.ctx = this.canvas.getContext('2d');
    if (!this.ctx) {
      throw new Error('小游戏 Canvas 2D 上下文创建失败');
    }
    this.ctx.scale(this.pixelRatio, this.pixelRatio);
    console.log('[mini-renderer] canvas ready', {
      source: this._describeCanvasSource(),
      width: this.width,
      height: this.height,
      pixelRatio: this.pixelRatio,
    });

    if (wxApi.onTouchStart) {
      wxApi.onTouchStart((event) => this._handleTouchStart(event));
    }
    if (wxApi.onTouchMove) {
      wxApi.onTouchMove((event) => this._handleTouchMove(event));
    }
    if (wxApi.onTouchEnd) {
      wxApi.onTouchEnd((event) => this._handleTouchEnd(event));
    }
    if (wxApi.onTouchCancel) {
      wxApi.onTouchCancel((event) => this._handleTouchEnd(event));
    }
    if (wxApi.setPreferredFramesPerSecond) {
      wxApi.setPreferredFramesPerSecond(30);
    }

    this.runtime.onEvent('game_start', this._handlers.gameStart);
    this.runtime.onEvent('game_countdown', this._handlers.gameCountdown);
    this.runtime.onEvent('game_over', this._handlers.gameOver);
    this.runtime.onEvent('room_closed', this._handlers.roomClosed);

    this._spineRole = new SpineRoleRenderer(this.ctx, (level, message, meta) => {
      if (this.runtime && this.runtime._log) {
        this.runtime._log(level, message, meta);
      }
    });
    this._spineRole.preload().catch((error) => {
      if (this.runtime && this.runtime._log) {
        this.runtime._log('warn', '骨骼角色资源加载失败', {
          message: error.message || String(error),
        });
      }
    });

    this._running = true;
    this._loop();
  }

  _loop() {
    if (!this._running || !this.ctx) {
      return;
    }

    try {
      this._update();
      this._draw();
    } catch (error) {
      console.error('[mini-renderer] frame failed:', error);
      this._drawFatal(error);
      return;
    }
    this._frameRequest = setTimeout(() => this._loop(), 33);
  }

  _update() {
    const snapshot = this.runtime.snapshot();
    const timestamp = now();

    if (snapshot.game && snapshot.game.startData) {
      this._ensureBattleSession(snapshot);
    }

    if (this._battle.active && this._battle.frameSync) {
      this._battle.frameSync.update();
    }

    this._battle.damageTexts = this._battle.damageTexts.filter((item) => item.until > timestamp);
    this._battle.effects = (this._battle.effects || []).filter((item) => item.until > timestamp);
    if (this._battle.active && this._battle.world) {
      this._updateCamera();
      this._syncActionEffects();
    }
  }

  _draw() {
    const state = this.runtime.snapshot();
    const ctx = this.ctx;
    const width = this.width;
    const height = this.height;
    const scene = this._getScene(state);

    ctx.clearRect(0, 0, width, height);
    this.buttons = [];
    this._drawBackground(scene);

    if (scene === 'boot') {
      this._drawBootScene(state);
      return;
    }

    if (scene === 'battle') {
      this._drawBattleScene(state);
      return;
    }

    this._drawHeader(state, scene);
    if (scene === 'room') {
      this._drawRoomScene(state);
      return;
    }

    this._drawLobbyScene(state);
  }

  _getScene(state) {
    if (!state.bootReady) {
      return 'boot';
    }

    if (this._battle.active || (state.game && state.game.startData)) {
      return 'battle';
    }

    if (state.currentRoom) {
      return 'room';
    }

    return 'lobby';
  }

  _drawBackground(scene) {
    const ctx = this.ctx;
    ctx.fillStyle = scene === 'battle' ? '#08111f' : '#0f172a';
    ctx.fillRect(0, 0, this.width, this.height);
  }

  _drawHeader(state, scene) {
    const ctx = this.ctx;
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText(scene === 'lobby' ? '原生大厅' : '原生房间', 20, 40);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '14px sans-serif';
    ctx.fillText(`用户: ${state.session.userId || '-'}`, 20, 66);
    ctx.fillText(`网络: ${state.socketStatus}`, 140, 66);
    if (state.lastError) {
      ctx.fillStyle = '#fecaca';
      this._fillWrappedText(state.lastError, 20, 90, this.width - 40, 18);
    }
  }

  _drawBootScene(state) {
    const ctx = this.ctx;
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 30px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('原生小游戏启动中', this.width / 2, this.height / 2 - 40);
    ctx.font = '16px sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(`阶段: ${state.bootPhase}`, this.width / 2, this.height / 2);
    ctx.fillText(`WS: ${state.socketStatus}`, this.width / 2, this.height / 2 + 28);
    if (state.lastError) {
      ctx.fillStyle = '#fecaca';
      this._fillWrappedText(state.lastError, 24, this.height / 2 + 70, this.width - 48, 20);
    }
    ctx.textAlign = 'left';
  }

  _drawLobbyScene(state) {
    const width = this.width;
    let currentY = state.lastError ? 148 : 108;

    this._drawButton('刷新', 20, currentY, 86, 36, () => this.runtime.refreshRooms());
    this._drawButton('创建房间', 118, currentY, 110, 36, () => {
      const suffix = String(Date.now()).slice(-4);
      this.runtime.createRoom(`房间${suffix}`, 2);
    });
    this._drawButton('退出登录', 240, currentY, 104, 36, async () => {
      this.runtime.logout();
      await this.runtime.bootstrap();
    });

    currentY += 64;
    this.ctx.fillStyle = '#cbd5e1';
    this.ctx.font = 'bold 18px sans-serif';
    this.ctx.fillText(`房间列表 (${state.rooms.length})`, 20, currentY);
    currentY += 16;

    if (state.rooms.length === 0) {
      this._drawCard(20, currentY, width - 40, 84, '#172033');
      this.ctx.fillStyle = '#94a3b8';
      this.ctx.font = '14px sans-serif';
      this.ctx.fillText('当前没有房间，点击上方“创建房间”即可开始。', 34, currentY + 44);
      return;
    }

    state.rooms.slice(0, 6).forEach((room) => {
      currentY += 20;
      this._drawCard(20, currentY, width - 40, 92, '#172033');
      this.ctx.fillStyle = '#f8fafc';
      this.ctx.font = 'bold 16px sans-serif';
      this.ctx.fillText(room.name || `房间 ${room.id}`, 34, currentY + 26);
      this.ctx.fillStyle = '#94a3b8';
      this.ctx.font = '13px sans-serif';
      this.ctx.fillText(`房主 ${room.owner_id}`, 34, currentY + 48);
      this.ctx.fillText(`${room.current_players}/${room.max_players} 人  ${room.status}`, 34, currentY + 68);
      this.ctx.fillText(`创建于 ${formatRelativeTime(room.created_at)}`, 34, currentY + 86);

      const roomState = this._getLobbyRoomAction(room);
      this._drawButton(roomState.label, width - 100, currentY + 28, 60, 30, roomState.canJoin ? () => this.runtime.joinRoom(room.id) : null, 8, roomState.color);
      currentY += 92;
    });
  }

  _drawRoomScene(state) {
    const room = state.currentRoom;
    if (!room) {
      return;
    }

    const width = this.width;
    let currentY = state.lastError ? 148 : 108;

    this._drawCard(20, currentY, width - 40, 124, '#172033');
    this.ctx.fillStyle = '#f8fafc';
    this.ctx.font = 'bold 20px sans-serif';
    this.ctx.fillText(room.name || `房间 ${room.id}`, 34, currentY + 30);
    this.ctx.fillStyle = '#94a3b8';
    this.ctx.font = '14px sans-serif';
    this.ctx.fillText(`房主: ${room.owner_id}`, 34, currentY + 58);
    this.ctx.fillText(`状态: ${room.status}`, 34, currentY + 80);
    this.ctx.fillText(`人数: ${room.current_players}/${room.max_players}`, 34, currentY + 102);

    const isOwner = room.owner_id === state.session.userId;
    this._drawButton('刷新房间', width - 124, currentY + 18, 84, 30, () => this.runtime.getRoom(room.id).then((data) => { this.runtime.state.currentRoom = data; }), 8);
    this._drawButton('离开', width - 124, currentY + 58, 84, 30, () => this.runtime.leaveRoom(room.id), 8, '#334155');
    if (isOwner) {
      const canStart = room.status === 'waiting' && room.current_players >= 2;
      this._drawButton(canStart ? '开始游戏' : '等待玩家', width - 124, currentY + 94, 84, 30, canStart ? () => this.runtime.startGame(room.id) : null, 8, canStart ? '#0f766e' : '#475569');
    }

    currentY += 152;
    this.ctx.fillStyle = '#cbd5e1';
    this.ctx.font = 'bold 18px sans-serif';
    this.ctx.fillText('玩家槽位', 20, currentY);

    currentY += 20;
    for (let i = 0; i < room.max_players; i += 1) {
      const occupied = i < room.current_players;
      const x = 20 + (i % 2) * ((width - 52) / 2);
      const y = currentY + Math.floor(i / 2) * 94;
      this._drawCard(x, y, (width - 52) / 2, 78, occupied ? '#173454' : '#1f2937');
      this.ctx.fillStyle = occupied ? '#f8fafc' : '#64748b';
      this.ctx.font = 'bold 16px sans-serif';
      this.ctx.fillText(occupied ? `玩家 ${i + 1}` : '等待加入', x + 16, y + 28);
      this.ctx.font = '13px sans-serif';
      this.ctx.fillText(occupied ? (i === 0 ? '房主席位' : '已连接') : '空槽位', x + 16, y + 50);
    }
  }

  _drawBattleScene(state) {
    const ctx = this.ctx;
    const battle = this._battle;
    const arena = this._getArenaRect();
    const localPlayer = battle.world ? battle.world.localPlayer : null;

    this._drawCard(74, 12, this.width - 232, 42, 'rgba(15, 27, 49, 0.88)');
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText('横屏战斗', 96, 39);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '12px sans-serif';
    ctx.fillText(`房间 ${battle.roomId || (state.currentRoom && state.currentRoom.id) || '-'}`, 220, 30);
    ctx.fillText(`网络 ${state.socketStatus}`, 220, 45);
    ctx.fillText(`倒计时 ${battle.countdown}`, this.width - 286, 39);

    this._drawButton('退房', 14, 14, 52, 30, async () => {
      const currentRoom = this.runtime.snapshot().currentRoom;
      if (currentRoom && currentRoom.id) {
        await this.runtime.leaveRoom(currentRoom.id);
      }
      this._teardownBattle();
    }, 8, '#334155');

    ctx.fillStyle = '#08111f';
    ctx.fillRect(arena.x, arena.y, arena.w, arena.h);
    ctx.fillStyle = '#0f1e34';
    ctx.fillRect(arena.x, arena.y, arena.w, arena.h * 0.48);
    ctx.fillStyle = '#15253d';
    ctx.fillRect(arena.x, arena.y + arena.h * 0.48, arena.w, arena.h * 0.52);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.38)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(arena.x, arena.y + arena.h - 18);
    ctx.lineTo(arena.x + arena.w, arena.y + arena.h - 18);
    ctx.stroke();

    if (battle.world) {
      const entities = battle.world.getAllEntities().slice().sort((left, right) => left.posY - right.posY);
      entities.forEach((entity) => {
        const radius = entity.playerId === battle.localPlayerId ? 14 : 12;
        const position = this._clampArenaPosition(
          this._mapToArena(entity.posX, entity.posY, arena),
          arena,
          radius + 2
        );
        let color = '#cbd5e1';
        if (!entity.isAlive) {
          color = '#475569';
        } else if (entity.playerId === battle.localPlayerId) {
          color = '#34d399';
        } else {
          color = '#f87171';
        }

        ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
        ctx.beginPath();
        ctx.arc(position.x, position.y + 18, radius + 10, 0, Math.PI * 2);
        ctx.fill();

        const drewSpine =
          this._spineRole &&
          this._spineRole.drawEntity(entity, position.x, position.y, {
            height: entity.playerId === battle.localPlayerId ? 104 : 96,
          });

        if (!drewSpine) {
          const airborneOffset = computeAirborneOffset(entity);
          ctx.beginPath();
          ctx.fillStyle = color;
          ctx.arc(position.x, position.y - airborneOffset, radius, 0, Math.PI * 2);
          ctx.fill();
        }

        if (!drewSpine && entity.state.indexOf('attack') === 0) {
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 3;
          ctx.stroke();
        }

        const nameplateY = Math.max(arena.y + 8, position.y - 58);
        this._drawNameplate(
          position.x - 34,
          nameplateY,
          68,
          `${entity.roleConfig.shortLabel}${entity.weaponConfig.shortLabel} P${entity.playerId}`,
          entity.hp / GameConfig.PLAYER_HP,
          entity.playerId === battle.localPlayerId
        );
      });
    }

    this._drawBattleEffects(arena);
    this._drawMiniMap(arena);

    battle.damageTexts.forEach((item) => {
      const life = Math.max(0, item.until - now());
      const offset = (900 - life) / 45;
      ctx.fillStyle = item.color;
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText(item.text, item.x, item.y - offset);
    });

    this._drawBattleHud(battle, localPlayer, arena);
    if (!battle.result) {
      this._drawBattleControls();
    }
    this._drawBattleOverlays(state);
  }

  _drawBattleHud(battle, localPlayer, arena) {
    const ctx = this.ctx;
    const panelW = Math.min(220, Math.max(156, this.width * 0.24));
    const panelH = 58;
    const panelY = this.height - panelH - 34;
    this._drawCard(14, panelY, panelW, panelH, 'rgba(19, 37, 61, 0.88)');
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText('战斗信息', 24, panelY + 16);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.fillText(`逻辑帧 ${battle.world ? battle.world.logicFrame : 0}  状态 ${localPlayer ? localPlayer.state : '-'}`, 24, panelY + 32);
    ctx.fillText(`装配 ${localPlayer ? localPlayer.displayRole : '-'} / ${localPlayer ? localPlayer.displayWeapon : '-'}`, 24, panelY + 47);

    const rightX = panelW + 22;
    const weaponUntil = battle.cooldowns.weaponUntil || battle.cooldowns.attackUntil;
    const switchUntil = battle.cooldowns.weaponSwitchUntil || 0;
    const jumpUntil = battle.cooldowns.jumpUntil || battle.cooldowns.dodgeUntil;
    const skillTimes = [
      battle.cooldowns.skill1Until || 0,
      battle.cooldowns.skill2Until || 0,
      battle.cooldowns.skill3Until || 0,
      battle.cooldowns.skill4Until || 0,
    ];
    const skillSummary = skillTimes.map((value, index) => `技${index + 1} ${Math.max(0, Math.ceil((value - now()) / 100) / 10)}s`).join('  ');
    ctx.fillText(`普攻 ${Math.max(0, Math.ceil((weaponUntil - now()) / 100) / 10)}s  切武器 ${Math.max(0, Math.ceil((switchUntil - now()) / 100) / 10)}s`, rightX, panelY + 22);
    ctx.fillText(skillSummary, rightX, panelY + 38);
    ctx.fillText(`跳跃 ${Math.max(0, Math.ceil((jumpUntil - now()) / 100) / 10)}s`, rightX, panelY + 54);
  }

  _drawBattleControls() {
    const ctx = this.ctx;
    const joystick = this._getJoystickBounds();
    const buttons = this._getBattleButtons();

    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(joystick.cx, joystick.cy, joystick.outerRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#94a3b8';
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(
      joystick.cx + this._joystickVector.x * joystick.outerRadius * 0.55,
      joystick.cy + this._joystickVector.y * joystick.outerRadius * 0.55,
      joystick.knobRadius,
      0,
      Math.PI * 2
    );
    ctx.fill();

    buttons.forEach((button) => {
      const disabled = button.disabled && button.disabled();
      ctx.beginPath();
      ctx.fillStyle = disabled ? '#475569' : button.color;
      ctx.arc(button.cx, button.cy, button.radius, 0, Math.PI * 2);
      ctx.fill();
      if (button.emphasis) {
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      ctx.fillStyle = '#ffffff';
      ctx.font = button.radius >= 40 ? 'bold 20px sans-serif' : 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(button.label, button.cx, button.cy);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      this.buttons.push({
        kind: 'battle',
        id: button.id,
        x: button.cx - button.radius,
        y: button.cy - button.radius,
        w: button.radius * 2,
        h: button.radius * 2,
        onPress: button.onPress,
        onRelease: button.onRelease,
        disabled,
      });
    });
  }

  _drawBattleOverlays(state) {
    const ctx = this.ctx;
    const battle = this._battle;

    if (battle.countdown > 0) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 72px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(battle.countdown), this.width / 2, this.height / 2);
      ctx.textAlign = 'left';
    }

    if (battle.world && battle.world.localPlayer && !battle.world.localPlayer.isAlive && !battle.result) {
      ctx.fillStyle = 'rgba(127, 29, 29, 0.35)';
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.fillStyle = '#fecaca';
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('你已阵亡', this.width / 2, 110);
      ctx.font = '14px sans-serif';
      ctx.fillText('等待本局结算', this.width / 2, 138);
      ctx.textAlign = 'left';
    }

    if (battle.result) {
      this._drawCard(24, 92, this.width - 48, this.height - 184, 'rgba(15, 23, 42, 0.96)');
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 26px sans-serif';
      const winnerId = battle.result.winner_id;
      const title =
        winnerId === null
          ? '平局'
          : winnerId === battle.localPlayerId
            ? '胜利'
            : '失败';
      ctx.fillText(title, 44, 128);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '14px sans-serif';
      ctx.fillText(`战斗已结束，当前房间状态: ${(state.currentRoom && state.currentRoom.status) || 'unknown'}`, 44, 152);

      let y = 186;
      (battle.result.players || []).slice(0, 6).forEach((player) => {
        this._drawCard(40, y, this.width - 80, 56, '#172033');
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 14px sans-serif';
        ctx.fillText(`#${player.rank} 玩家 ${player.player_id}  ${player.role_label || '-'} / ${player.weapon_label || '-'}`, 54, y + 22);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '12px sans-serif';
        ctx.fillText(`输出 ${player.damage_dealt}  承伤 ${player.damage_taken}  击杀 ${player.kills}`, 54, y + 42);
        y += 66;
      });

      this._drawButton('返回大厅', this.width / 2 - 52, this.height - 126, 104, 38, async () => {
        const currentRoom = this.runtime.snapshot().currentRoom;
        if (currentRoom) {
          await this.runtime.leaveRoom(currentRoom.id);
        } else {
          this.runtime.resetGameState();
          await this.runtime.refreshRooms();
        }
        this._teardownBattle();
      }, 10, '#0f766e');
    }
  }

  _handleGameStart(event) {
    const snapshot = this.runtime.snapshot();
    if (!event || !event.data) {
      return;
    }
    this._startBattle(snapshot.currentRoom ? snapshot.currentRoom.id : 0, event.data, snapshot.session.userId);
  }

  _handleGameCountdown(event) {
    if (!this._battle.active && this.runtime.snapshot().game.startData) {
      this._ensureBattleSession(this.runtime.snapshot());
    }
    this._battle.countdown = Number(event && event.data && event.data.count ? event.data.count : 0);
    if (this._battle.countdown === 0 && this._battle.frameSync) {
      this._battle.phase = 'playing';
      this._battle.frameSync.start();
    } else if (this._battle.countdown > 0) {
      this._battle.phase = 'countdown';
    }
  }

  _handleGameOver() {
    if (!this._battle.active || !this._battle.world) {
      return;
    }
    this._battle.phase = 'finished';
    this._battle.result = this._battle.world.getResults();
    this.runtime.state.game.result = this._battle.result;
  }

  _handleRoomClosed() {
    this._teardownBattle();
  }

  _ensureBattleSession(snapshot) {
    const roomId = snapshot.currentRoom ? snapshot.currentRoom.id : 0;
    if (this._battle.active && this._battle.roomId === roomId) {
      return;
    }
    this._startBattle(roomId, snapshot.game.startData, snapshot.session.userId);
    this._battle.countdown = snapshot.game.countdown || 0;
  }

  _startBattle(roomId, startData, localPlayerId) {
    this._teardownBattle();

    const world = new GameWorld();
    const frameSync = new FrameSyncManager(this.runtime, world, this._input);
    frameSync.init(startData, localPlayerId);
    frameSync.on('frame', () => {
      this._battle.phase = 'playing';
    });
    frameSync.on('hit', (hit) => {
      this._pushDamageText(hit.targetId, hit.damage > 0 ? `-${hit.damage}` : '挡', hit.parried ? '#fbbf24' : '#fca5a5');
      this._pushCombatEffect({
        type: hit.effectType || 'impact',
        playerId: hit.targetId,
        roleKey: hit.attackerRoleKey,
        until: now() + 320,
      });
    });
    frameSync.on('parry', (hit) => {
      this._pushDamageText(hit.targetId, '盾反', '#fde68a');
      if (hit.counterDamage > 0 && hit.counterTargetId) {
        this._pushDamageText(hit.counterTargetId, `-${hit.counterDamage}`, '#fbbf24');
      }
      this._pushCombatEffect({
        type: 'parryShield',
        playerId: hit.defenderId || hit.targetId,
        roleKey: hit.defenderRoleKey,
        until: now() + 400,
      });
      this._pushCombatEffect({
        type: 'counterBurst',
        playerId: hit.counterTargetId || hit.attackerId,
        roleKey: hit.defenderRoleKey,
        until: now() + 380,
      });
    });
    frameSync.on('player_dead', (data) => this._pushDamageText(data.deadId, '击倒', '#ffffff'));
    frameSync.on('game_over', () => {
      this._battle.phase = 'finished';
      this._battle.result = world.getResults();
      this.runtime.state.game.result = this._battle.result;
    });

    this._battle.active = true;
    this._battle.roomId = roomId;
    this._battle.localPlayerId = localPlayerId;
    this._battle.phase = 'countdown';
    this._battle.world = world;
    this._battle.frameSync = frameSync;
    this._battle.startData = startData;
    this._battle.countdown = 3;
    this._battle.result = null;
    this._battle.damageTexts = [];
    this._battle.effects = [];
    this._battle.cooldowns.attackUntil = 0;
    this._battle.cooldowns.weaponUntil = 0;
    this._battle.cooldowns.weaponSwitchUntil = 0;
    this._battle.cooldowns.skill1Until = 0;
    this._battle.cooldowns.skill2Until = 0;
    this._battle.cooldowns.skill3Until = 0;
    this._battle.cooldowns.skill4Until = 0;
    this._battle.cooldowns.jumpUntil = 0;
    this._battle.cooldowns.dodgeUntil = 0;
    this._entityEffectCache.clear();
    this._camera = {
      centerX: 0,
      centerY: 0,
      viewWidth: 0,
      viewHeight: 0,
      mapWidth: 0,
      mapHeight: 0,
    };
    this._input.reset();
  }

  _teardownBattle() {
    if (this._battle.frameSync) {
      this._battle.frameSync.destroy();
    }
    this.runtime.resetGameState();
    this._battle.active = false;
    this._battle.roomId = 0;
    this._battle.phase = 'idle';
    this._battle.startData = null;
    this._battle.world = null;
    this._battle.frameSync = null;
    this._battle.countdown = 0;
    this._battle.result = null;
    this._battle.damageTexts = [];
    this._battle.effects = [];
    this._battle.cooldowns.attackUntil = 0;
    this._battle.cooldowns.weaponUntil = 0;
    this._battle.cooldowns.weaponSwitchUntil = 0;
    this._battle.cooldowns.skill1Until = 0;
    this._battle.cooldowns.skill2Until = 0;
    this._battle.cooldowns.skill3Until = 0;
    this._battle.cooldowns.skill4Until = 0;
    this._battle.cooldowns.jumpUntil = 0;
    this._battle.cooldowns.dodgeUntil = 0;
    this._joystickTouchId = null;
    this._blockTouchId = null;
    this._joystickVector = { x: 0, y: 0 };
    this._entityEffectCache.clear();
    this._camera = {
      centerX: 0,
      centerY: 0,
      viewWidth: 0,
      viewHeight: 0,
      mapWidth: 0,
      mapHeight: 0,
    };
    this._input.reset();
  }

  _pushDamageText(playerId, text, color) {
    if (!this._battle.world) {
      return;
    }
    const entity = this._battle.world.getEntity(playerId);
    if (!entity) {
      return;
    }
    const arena = this._getArenaRect();
    const position = this._mapToArena(entity.posX, entity.posY, arena);
    this._battle.damageTexts.push({
      x: position.x - 10,
      y: position.y - 18,
      text,
      color,
      until: now() + 900,
    });
  }

  _handleTouchStart(event) {
    const touches = event.changedTouches || event.touches || [];
    const state = this.runtime.snapshot();
    const scene = this._getScene(state);

    for (let i = 0; i < touches.length; i += 1) {
      const touch = touches[i];
      const x = touch.clientX;
      const y = touch.clientY;

      if (scene === 'battle' && !this._battle.result && this._tryHandleBattleTouchStart(touch.identifier, x, y)) {
        continue;
      }

      const button = this.buttons.find((item) => !item.disabled && this._pointInRect(x, y, item));
      if (button && button.onPress) {
        this._lastTouchButton = button;
        Promise.resolve(button.onPress()).catch((error) => {
          this.runtime._recordError(error.message || String(error));
        });
      }
    }
  }

  _handleTouchMove(event) {
    const touches = event.touches || [];
    for (let i = 0; i < touches.length; i += 1) {
      const touch = touches[i];
      if (touch.identifier === this._joystickTouchId) {
        this._updateJoystick(touch.clientX, touch.clientY);
      }
    }
  }

  _handleTouchEnd(event) {
    const touches = event.changedTouches || [];
    for (let i = 0; i < touches.length; i += 1) {
      const touch = touches[i];
      const identifier = touch.identifier;
      let releasedHeldBlock = false;

      if (identifier === this._joystickTouchId) {
        this._joystickTouchId = null;
        this._joystickVector = { x: 0, y: 0 };
        this._input.setMove(0, 0);
      }

      if (identifier === this._blockTouchId) {
        this._blockTouchId = null;
        this._input.setActionHeld('block', false);
        releasedHeldBlock = true;
      }

      const button = this.buttons.find((item) => item.id && this._pointInRect(touch.clientX, touch.clientY, item));
      if (button && button.onRelease && !(releasedHeldBlock && button.id === 'block')) {
        button.onRelease();
      }
    }
    this._lastTouchButton = null;
  }

  _tryHandleBattleTouchStart(identifier, x, y) {
    const joystick = this._getJoystickBounds();
    const dx = x - joystick.cx;
    const dy = y - joystick.cy;
    const joystickDistance = Math.sqrt(dx * dx + dy * dy);
    if (joystickDistance <= joystick.outerRadius + 18 && this._joystickTouchId === null) {
      this._joystickTouchId = identifier;
      this._updateJoystick(x, y);
      return true;
    }

    const buttons = this._getBattleButtons();
    for (let i = 0; i < buttons.length; i += 1) {
      const button = buttons[i];
      const bx = x - button.cx;
      const by = y - button.cy;
      if (Math.sqrt(bx * bx + by * by) <= button.radius) {
        if (button.id === 'block') {
          this._blockTouchId = identifier;
        }
        if (!button.disabled || !button.disabled()) {
          button.onPress();
        }
        return true;
      }
    }

    return false;
  }

  _updateJoystick(x, y) {
    const joystick = this._getJoystickBounds();
    const dx = x - joystick.cx;
    const dy = y - joystick.cy;
    const distance = Math.sqrt(dx * dx + dy * dy) || 1;
    const clamped = Math.min(distance, joystick.outerRadius);
    const nx = dx / distance;
    const ny = dy / distance;
    this._joystickVector = {
      x: nx * (clamped / joystick.outerRadius),
      y: ny * (clamped / joystick.outerRadius),
    };
    this._input.setMove(
      Math.round(this._joystickVector.x * FP_SCALE),
      Math.round(-this._joystickVector.y * FP_SCALE)
    );
  }

  _getJoystickBounds() {
    return {
      cx: 72,
      cy: this.height - 92,
      outerRadius: 38,
      knobRadius: 15,
    };
  }

  _getBattleButtons() {
    const attackX = this.width - 92;
    const attackY = this.height - 108;
    const weaponUntil = this._battle.cooldowns.weaponUntil || this._battle.cooldowns.attackUntil;
    const jumpUntil = this._battle.cooldowns.jumpUntil || this._battle.cooldowns.dodgeUntil;
    const switchUntil = this._battle.cooldowns.weaponSwitchUntil || 0;
    const skillCooldowns = {
      skill1: this._battle.cooldowns.skill1Until || 0,
      skill2: this._battle.cooldowns.skill2Until || 0,
      skill3: this._battle.cooldowns.skill3Until || 0,
      skill4: this._battle.cooldowns.skill4Until || 0,
    };

    return [
      {
        id: 'weapon',
        label: '攻',
        cx: attackX,
        cy: attackY,
        radius: 30,
        color: '#dc2626',
        emphasis: true,
        disabled: () => weaponUntil > now(),
        onPress: () => {
          if (weaponUntil > now()) {
            return;
          }
          const until = now() + 600;
          this._battle.cooldowns.attackUntil = until;
          this._battle.cooldowns.weaponUntil = until;
          this._previewLocalAction('weapon', '普攻');
          this._input.triggerAction('weapon');
        },
      },
      {
        id: 'skill1',
        label: '技1',
        cx: attackX - 26,
        cy: attackY - 30,
        radius: 12,
        color: '#7c3aed',
        disabled: () => skillCooldowns.skill1 > now(),
        onPress: () => {
          if (skillCooldowns.skill1 > now()) {
            return;
          }
          this._battle.cooldowns.skill1Until = now() + 1100;
          this._previewLocalAction('skill1', '技1');
          this._input.triggerAction('skill1');
        },
      },
      {
        id: 'skill2',
        label: '技2',
        cx: attackX - 50,
        cy: attackY + 2,
        radius: 12,
        color: '#8b5cf6',
        disabled: () => skillCooldowns.skill2 > now(),
        onPress: () => {
          if (skillCooldowns.skill2 > now()) {
            return;
          }
          this._battle.cooldowns.skill2Until = now() + 1250;
          this._previewLocalAction('skill2', '技2');
          this._input.triggerAction('skill2');
        },
      },
      {
        id: 'skill3',
        label: '技3',
        cx: attackX - 22,
        cy: attackY + 34,
        radius: 12,
        color: '#9333ea',
        disabled: () => skillCooldowns.skill3 > now(),
        onPress: () => {
          if (skillCooldowns.skill3 > now()) {
            return;
          }
          this._battle.cooldowns.skill3Until = now() + 1400;
          this._previewLocalAction('skill3', '技3');
          this._input.triggerAction('skill3');
        },
      },
      {
        id: 'skill4',
        label: '技4',
        cx: attackX + 16,
        cy: attackY + 38,
        radius: 12,
        color: '#a855f7',
        disabled: () => skillCooldowns.skill4 > now(),
        onPress: () => {
          if (skillCooldowns.skill4 > now()) {
            return;
          }
          this._battle.cooldowns.skill4Until = now() + 1600;
          this._previewLocalAction('skill4', '技4');
          this._input.triggerAction('skill4');
        },
      },
      {
        id: 'switch_weapon',
        label: '切',
        cx: attackX + 64,
        cy: attackY - 52,
        radius: 13,
        color: '#f59e0b',
        disabled: () => switchUntil > now(),
        onPress: () => {
          if (switchUntil > now()) {
            return;
          }
          this._battle.cooldowns.weaponSwitchUntil = now() + 450;
          this._previewLocalAction('switch_weapon', '切换');
          this._input.triggerAction('switch_weapon');
        },
      },
      {
        id: 'jump',
        label: '跳',
        cx: attackX + 64,
        cy: attackY - 12,
        radius: 13,
        color: '#2563eb',
        disabled: () => jumpUntil > now(),
        onPress: () => {
          if (jumpUntil > now()) {
            return;
          }
          const until = now() + 1000;
          this._battle.cooldowns.jumpUntil = until;
          this._previewLocalAction('jump', '跳');
          this._input.triggerAction('jump');
        },
      },
      {
        id: 'block',
        label: '盾',
        cx: attackX + 64,
        cy: attackY + 28,
        radius: 13,
        color: '#0f766e',
        onPress: () => {
          this._previewLocalAction('block', '盾');
          this._input.setActionHeld('block', true);
        },
        onRelease: () => {
          this._input.setActionHeld('block', false);
        },
      },
    ];
  }

  _getArenaRect() {
    return {
      x: 0,
      y: 0,
      w: this.width,
      h: this.height,
    };
  }

  _mapToArena(posX, posY, arena) {
    const camera = this._getCameraState();
    const left = camera.centerX - camera.viewWidth / 2;
    const bottom = camera.centerY - camera.viewHeight / 2;
    const horizontalRatio = (fpToFloat(posX) - left) / Math.max(1, camera.viewWidth);
    const verticalRatio = (fpToFloat(posY) - bottom) / Math.max(1, camera.viewHeight);
    const paddingTop = 54;
    const paddingBottom = 8;
    const usableHeight = Math.max(40, arena.h - paddingTop - paddingBottom);
    return {
      x: arena.x + horizontalRatio * arena.w,
      y: arena.y + paddingTop + (1 - verticalRatio) * usableHeight,
    };
  }

  _syncActionEffects() {
    const world = this._battle.world;
    const activeIds = new Set();
    world.getAllEntities().forEach((entity) => {
      activeIds.add(entity.playerId);
      const signature = `${entity.state}:${entity.currentActionKind}:${entity.currentAttack ? entity.currentAttack.effectType : ''}`;
      const previous = this._entityEffectCache.get(entity.playerId);
      if (previous !== signature) {
        this._entityEffectCache.set(entity.playerId, signature);
        if (entity.state === 'dodging') {
          this._pushCombatEffect({ type: 'dashTrail', playerId: entity.playerId, roleKey: entity.roleKey, until: now() + 220 });
        } else if (entity.state === 'blocking') {
          this._pushCombatEffect({
            type: 'shieldGuard',
            playerId: entity.playerId,
            roleKey: entity.roleKey,
            weaponKey: entity.weaponKey,
            until: now() + 180,
          });
        } else if (entity.state === 'attack_active' && entity.currentAttack) {
          this._pushCombatEffect({
            type: entity.currentAttack.effectType,
            playerId: entity.playerId,
            roleKey: entity.roleKey,
            weaponKey: entity.weaponKey,
            attackType: entity.currentAttack.attackType,
            until: now() + 280,
          });
        }
      }
    });

    Array.from(this._entityEffectCache.keys()).forEach((playerId) => {
      if (!activeIds.has(playerId)) {
        this._entityEffectCache.delete(playerId);
      }
    });
  }

  _pushCombatEffect(effect) {
    this._battle.effects.push(Object.assign({ startedAt: now() }, effect));
  }

  _drawBattleEffects(arena) {
    const ctx = this.ctx;
    (this._battle.effects || []).forEach((effect) => {
      const entity = effect.playerId && this._battle.world ? this._battle.world.getEntity(effect.playerId) : null;
      const position = entity ? this._mapToArena(entity.posX, entity.posY, arena) : { x: effect.x || 0, y: effect.y || 0 };
      const weaponConfig =
        GameConfig.WEAPON_CONFIGS[(entity && entity.weaponKey) || effect.weaponKey] || null;
      const role = GameConfig.ROLE_CONFIGS[effect.roleKey] || GameConfig.ROLE_CONFIGS.warrior;
      const progress = Math.min(1, Math.max(0, (now() - effect.startedAt) / Math.max(1, effect.until - effect.startedAt)));
      ctx.save();
      ctx.globalAlpha = Math.max(0.12, 1 - progress);
      ctx.strokeStyle = (weaponConfig && weaponConfig.effectColor) || role.colors.accent;
      ctx.fillStyle = (weaponConfig && weaponConfig.effectColor) || role.colors.primary;
      ctx.lineWidth = 2;

      switch (effect.type) {
        case 'shieldGuard':
        case 'parryShield': {
          const dir = entity && entity.facingRight ? 1 : -1;
          const shieldX = position.x + dir * 16;
          const shieldY = position.y - 8;
          ctx.beginPath();
          ctx.moveTo(shieldX, shieldY - 16);
          ctx.lineTo(shieldX + dir * 12, shieldY - 10);
          ctx.lineTo(shieldX + dir * 12, shieldY + 8);
          ctx.lineTo(shieldX, shieldY + 18);
          ctx.lineTo(shieldX - dir * 8, shieldY + 6);
          ctx.lineTo(shieldX - dir * 8, shieldY - 8);
          ctx.closePath();
          ctx.stroke();
          if (effect.type === 'parryShield') {
            ctx.beginPath();
            ctx.arc(shieldX, shieldY, 14 + progress * 10, 0, Math.PI * 2);
            ctx.stroke();
          }
          break;
        }
        case 'dashTrail':
          ctx.beginPath();
          ctx.moveTo(position.x - 18, position.y + 4);
          ctx.lineTo(position.x + 18, position.y - 6);
          ctx.stroke();
          break;
        case 'slash':
        case 'swordSlash':
          ctx.beginPath();
          ctx.arc(position.x, position.y - 6, 20 + progress * 8, Math.PI * 1.1, Math.PI * 1.85);
          ctx.stroke();
          break;
        case 'shockwave':
        case 'nova':
        case 'chiWave':
          ctx.beginPath();
          ctx.arc(position.x, position.y - 6, 12 + progress * 22, 0, Math.PI * 2);
          ctx.stroke();
          break;
        case 'bladeStorm':
        case 'comboBurst':
          ctx.beginPath();
          ctx.arc(position.x, position.y - 8, 10 + progress * 18, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(position.x, position.y - 8, 18 + progress * 18, Math.PI * 0.3, Math.PI * 1.3);
          ctx.stroke();
          break;
        case 'meteorSlash':
        case 'meteorOrb':
          ctx.beginPath();
          ctx.moveTo(position.x, position.y - 34);
          ctx.lineTo(position.x + 12, position.y - 12);
          ctx.lineTo(position.x - 12, position.y - 12);
          ctx.closePath();
          ctx.stroke();
          break;
        case 'chargeSlash':
        case 'shoulderRush':
          ctx.beginPath();
          ctx.moveTo(position.x - 6, position.y - 6);
          ctx.lineTo(position.x + 42, position.y - 6);
          ctx.stroke();
          break;
        case 'arcaneBeam':
        case 'piercingShot':
          ctx.beginPath();
          ctx.moveTo(position.x, position.y - 18);
          ctx.lineTo(position.x + (entity && entity.facingRight ? 72 : -72), position.y - 18);
          ctx.stroke();
          break;
        case 'arcaneSeal':
          ctx.beginPath();
          ctx.arc(position.x, position.y - 18, 14 + progress * 14, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(position.x - 10, position.y - 18);
          ctx.lineTo(position.x + 10, position.y - 18);
          ctx.moveTo(position.x, position.y - 28);
          ctx.lineTo(position.x, position.y - 8);
          ctx.stroke();
          break;
        case 'bolt':
        case 'arrow':
        case 'volley': {
          const entityDirection = entity && entity.facingRight ? 1 : -1;
          const tipX = position.x + entityDirection * (effect.type === 'volley' ? 56 : 40);
          const tipY = position.y - 12;
          ctx.beginPath();
          ctx.moveTo(position.x, position.y - 18);
          ctx.lineTo(tipX, tipY);
          ctx.stroke();
          if (effect.type === 'volley') {
            ctx.beginPath();
            ctx.moveTo(position.x, position.y - 18);
            ctx.lineTo(tipX, tipY - 12);
            ctx.moveTo(position.x, position.y - 18);
            ctx.lineTo(tipX, tipY + 12);
            ctx.stroke();
          }
          break;
        }
        case 'arrowRain':
        case 'falconBurst':
          ctx.beginPath();
          ctx.moveTo(position.x - 12, position.y - 44);
          ctx.lineTo(position.x, position.y - 16);
          ctx.lineTo(position.x + 12, position.y - 44);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(position.x - 22, position.y - 38);
          ctx.lineTo(position.x - 8, position.y - 14);
          ctx.moveTo(position.x + 22, position.y - 38);
          ctx.lineTo(position.x + 8, position.y - 14);
          ctx.stroke();
          break;
        case 'uppercut':
          ctx.beginPath();
          ctx.moveTo(position.x, position.y + 2);
          ctx.lineTo(position.x, position.y - 34);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(position.x, position.y - 36, 8 + progress * 8, 0, Math.PI * 2);
          ctx.stroke();
          break;
        case 'counterBurst':
        case 'impact':
        default:
          ctx.beginPath();
          ctx.arc(position.x, position.y - 10, 8 + progress * 10, 0, Math.PI * 2);
          ctx.fill();
          break;
      }
      ctx.restore();
    });
  }

  _clampArenaPosition(position, arena, padding) {
    return {
      x: Math.min(arena.x + arena.w - padding, Math.max(arena.x + padding, position.x)),
      y: Math.min(arena.y + arena.h - padding, Math.max(arena.y + padding, position.y)),
    };
  }

  _drawMiniHp(x, y, width, ratio, isSelf) {
    const ctx = this.ctx;
    ctx.fillStyle = '#334155';
    ctx.fillRect(x, y, width, 5);
    ctx.fillStyle = isSelf ? '#34d399' : '#fb7185';
    ctx.fillRect(x, y, width * Math.max(0, ratio), 5);
  }

  _drawNameplate(x, y, width, label, hpRatio, isSelf) {
    const ctx = this.ctx;
    this._roundRect(x, y, width, 22, 8, 'rgba(15, 23, 42, 0.92)');
    ctx.fillStyle = '#f8fafc';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + width / 2, y + 9);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    this._drawMiniHp(x + 6, y + 14, width - 12, hpRatio, isSelf);
  }

  _previewLocalAction(actionKind, text) {
    if (!this._battle.world || !this._battle.localPlayerId) {
      return;
    }
    const entity = this._battle.world.getEntity(this._battle.localPlayerId);
    if (!entity) {
      return;
    }
    if (typeof entity.applyInput === 'function') {
      if (actionKind === 'switch_weapon') {
        entity.applyInput({ move_x: 0, move_y: 0, actions: ['switch_weapon'] }, this._battle.world.logicFrame || 0);
      } else if (actionKind === 'jump') {
        entity.applyInput({ move_x: this._input.moveX, move_y: this._input.moveY, actions: ['jump'] }, this._battle.world.logicFrame || 0);
      } else if (actionKind === 'block') {
        entity.applyInput({ move_x: 0, move_y: 0, actions: ['block'] }, this._battle.world.logicFrame || 0);
      } else if (actionKind === 'weapon' || actionKind.indexOf('skill') === 0) {
        entity.applyInput({ move_x: 0, move_y: 0, actions: [actionKind] }, this._battle.world.logicFrame || 0);
      }
    }
    this._pushDamageText(this._battle.localPlayerId, text, '#bfdbfe');
    if (actionKind === 'block') {
      this._pushCombatEffect({
        type: 'shieldGuard',
        playerId: entity.playerId,
        roleKey: entity.roleKey,
        weaponKey: entity.weaponKey,
        until: now() + 180,
      });
    }
    if (entity.currentAttack && (actionKind === 'weapon' || actionKind.indexOf('skill') === 0)) {
      this._pushCombatEffect({
        type: entity.currentAttack.effectType,
        playerId: entity.playerId,
        roleKey: entity.roleKey,
        weaponKey: entity.weaponKey,
        until: now() + 220,
      });
    }
  }

  _getCameraState() {
    return this._camera;
  }

  _updateCamera() {
    const world = this._battle.world;
    const localPlayer = world && world.localPlayer;
    const startData = this._battle.startData || {};
    const mapWidth = fpToFloat(startData.map_width || GameConfig.MAP_WIDTH);
    const mapHeight = fpToFloat(startData.map_height || GameConfig.MAP_HEIGHT);
    const arena = this._getArenaRect();
    const aspect = Math.max(1, arena.w) / Math.max(1, arena.h);
    const viewHeight = Math.min(mapHeight, Math.max(420, mapHeight * 0.58));
    const viewWidth = Math.min(mapWidth, viewHeight * aspect);
    const halfWidth = viewWidth / 2;
    const halfHeight = viewHeight / 2;
    const targetX = localPlayer ? Math.max(halfWidth, Math.min(mapWidth - halfWidth, fpToFloat(localPlayer.posX))) : mapWidth / 2;
    const targetY = localPlayer ? Math.max(halfHeight, Math.min(mapHeight - halfHeight, fpToFloat(localPlayer.posY))) : mapHeight / 2;

    if (!this._camera.viewWidth) {
      this._camera.centerX = targetX;
      this._camera.centerY = targetY;
    } else {
      this._camera.centerX += (targetX - this._camera.centerX) * 0.24;
      this._camera.centerY += (targetY - this._camera.centerY) * 0.24;
    }
    this._camera.viewWidth = viewWidth;
    this._camera.viewHeight = viewHeight;
    this._camera.mapWidth = mapWidth;
    this._camera.mapHeight = mapHeight;
  }

  _drawMiniMap(arena) {
    if (!this._battle.world) {
      return;
    }
    const ctx = this.ctx;
    const camera = this._getCameraState();
    const panel = {
      x: this.width - 164,
      y: 12,
      w: 150,
      h: 54,
    };
    this._drawCard(panel.x, panel.y, panel.w, panel.h, 'rgba(15, 27, 49, 0.9)', 10);
    const mapX = panel.x + 8;
    const mapY = panel.y + 8;
    const mapW = panel.w - 16;
    const mapH = panel.h - 16;
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1;
    ctx.strokeRect(mapX, mapY, mapW, mapH);

    const cameraLeft = camera.centerX - camera.viewWidth / 2;
    const cameraBottom = camera.centerY - camera.viewHeight / 2;
    ctx.strokeStyle = '#e2e8f0';
    ctx.strokeRect(
      mapX + (cameraLeft / Math.max(1, camera.mapWidth)) * mapW,
      mapY + (1 - ((cameraBottom + camera.viewHeight) / Math.max(1, camera.mapHeight))) * mapH,
      Math.max(8, (camera.viewWidth / Math.max(1, camera.mapWidth)) * mapW),
      Math.max(8, (camera.viewHeight / Math.max(1, camera.mapHeight)) * mapH)
    );

    this._battle.world.getAllEntities().forEach((entity) => {
      ctx.fillStyle = entity.playerId === this._battle.localPlayerId ? '#34d399' : '#f87171';
      ctx.beginPath();
      ctx.arc(
        mapX + (fpToFloat(entity.posX) / Math.max(1, camera.mapWidth)) * mapW,
        mapY + (1 - fpToFloat(entity.posY) / Math.max(1, camera.mapHeight)) * mapH,
        3,
        0,
        Math.PI * 2
      );
      ctx.fill();
    });
  }

  _drawButton(label, x, y, w, h, onPress, radius, fillStyle) {
    this._drawCard(x, y, w, h, fillStyle || '#2563eb', radius || 10);
    this.ctx.fillStyle = '#ffffff';
    this.ctx.font = 'bold 14px sans-serif';
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText(label, x + w / 2, y + h / 2 + 1);
    this.ctx.textAlign = 'left';
    this.ctx.textBaseline = 'alphabetic';
    this.buttons.push({ x, y, w, h, onPress, disabled: !onPress });
  }

  _getLobbyRoomAction(room) {
    if (room.status === 'waiting' && room.current_players < room.max_players) {
      return { canJoin: true, label: '加入', color: '#2563eb' };
    }
    if (room.status === 'playing') {
      return { canJoin: false, label: '对战中', color: '#475569' };
    }
    if (room.status === 'finished' || room.current_players <= 0) {
      return { canJoin: false, label: '已关闭', color: '#475569' };
    }
    if (room.current_players >= room.max_players) {
      return { canJoin: false, label: '满员', color: '#475569' };
    }
    return { canJoin: false, label: '不可用', color: '#475569' };
  }

  _drawCard(x, y, w, h, fillStyle, radius) {
    this._roundRect(x, y, w, h, radius || 12, fillStyle);
  }

  _roundRect(x, y, w, h, r, fillStyle) {
    const ctx = this.ctx;
    if (!ctx.arcTo) {
      ctx.fillStyle = fillStyle;
      ctx.fillRect(x, y, w, h);
      return;
    }
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    ctx.fillStyle = fillStyle;
    ctx.fill();
  }

  _drawFatal(error) {
    if (!this.ctx) {
      return;
    }
    const ctx = this.ctx;
    ctx.fillStyle = '#7f1d1d';
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('Renderer Error', 20, 42);
    ctx.font = '14px sans-serif';
    this._fillWrappedText(error && error.message ? error.message : String(error), 20, 72, this.width - 40, 18);
  }

  _fillWrappedText(text, x, y, maxWidth, lineHeight) {
    const chars = String(text || '').split('');
    let line = '';
    for (let i = 0; i < chars.length; i += 1) {
      const testLine = line + chars[i];
      if (this.ctx.measureText(testLine).width > maxWidth && line) {
        this.ctx.fillText(line, x, y);
        line = chars[i];
        y += lineHeight;
      } else {
        line = testLine;
      }
    }
    if (line) {
      this.ctx.fillText(line, x, y);
    }
  }

  _pointInRect(x, y, rect) {
    return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
  }

  _resolveCanvas(wxApi) {
    const globalCanvas =
      (typeof canvas !== 'undefined' && canvas) ||
      (typeof GameGlobal !== 'undefined' && GameGlobal.canvas) ||
      (typeof GameGlobal !== 'undefined' && GameGlobal.screencanvas) ||
      (typeof GameGlobal !== 'undefined' && GameGlobal.__canvas) ||
      (typeof globalThis !== 'undefined' && globalThis.canvas) ||
      (typeof globalThis !== 'undefined' && globalThis.screencanvas) ||
      (typeof globalThis !== 'undefined' && globalThis.__canvas) ||
      null;

    const canvas = globalCanvas || (wxApi.createCanvas ? wxApi.createCanvas() : null);
    if (typeof GameGlobal !== 'undefined') {
      GameGlobal.canvas = canvas;
    }
    if (typeof globalThis !== 'undefined') {
      globalThis.canvas = canvas;
    }
    return canvas;
  }

  _describeCanvasSource() {
    if (!this.canvas) {
      return 'none';
    }
    if (typeof canvas !== 'undefined' && this.canvas === canvas) {
      return 'global-canvas';
    }
    if (typeof GameGlobal !== 'undefined' && (this.canvas === GameGlobal.canvas || this.canvas === GameGlobal.screencanvas || this.canvas === GameGlobal.__canvas)) {
      return 'gameglobal-canvas';
    }
    if (typeof globalThis !== 'undefined' && (this.canvas === globalThis.canvas || this.canvas === globalThis.screencanvas || this.canvas === globalThis.__canvas)) {
      return 'globalthis-canvas';
    }
    return 'custom-canvas';
  }

}

module.exports = {
  MiniGameRenderer,
};
