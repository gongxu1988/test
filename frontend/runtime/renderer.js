'use strict';

const { fpToFloat, FP_SCALE } = require('./native/fixed-point');
const {
  resolveAttackAimDirection,
  getAttackRangeExtents,
  getAttackSectorProfile,
  getAttackHalfAngle,
} = require('./native/attack-geometry');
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
    this._frameShakeOffset = { x: 0, y: 0 };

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
      shakeUntil: 0,
      shakeStrength: 0,
      impactUntil: 0,
      impactStrength: 0,
      cooldowns: {
        attackUntil: 0,
        weaponUntil: 0,
        weaponSwitchUntil: 0,
        skill1Until: 0,
        skill2Until: 0,
        skill3Until: 0,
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
    this._frameShakeOffset = this._getCameraShakeOffset();
    const impact = this._getImpactPulse();

    this._drawCard(84, 12, 148, 42, 'rgba(15, 27, 49, 0.88)');
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('横屏战斗', 102, 37);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '11px sans-serif';
    ctx.fillText(`房间 ${battle.roomId || (state.currentRoom && state.currentRoom.id) || '-'}`, 102, 52);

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
      ctx.save();
      if (impact > 0) {
        const centerX = arena.x + arena.w / 2;
        const centerY = arena.y + arena.h / 2;
        const scale = 1 + impact * 0.018;
        ctx.translate(centerX, centerY);
        ctx.scale(scale, scale);
        ctx.translate(-centerX, -centerY);
      }
      const entities = battle.world.getAllEntities().slice().sort((left, right) => left.posY - right.posY);
      const localPlayerEntity = typeof battle.world.getEntity === 'function'
        ? battle.world.getEntity(battle.localPlayerId)
        : entities.find((entity) => entity.playerId === battle.localPlayerId) || null;
      this._drawAttackRange(arena, localPlayerEntity);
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
          position.x - 38,
          nameplateY,
          76,
          `P${entity.playerId} ${entity.weaponConfig.shortLabel}`,
          entity.hp / GameConfig.PLAYER_HP,
          entity.playerId === battle.localPlayerId
        );
      });
      ctx.restore();
    }

    this._drawBattleEffects(arena);
    if (impact > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.12, impact * 0.12)})`;
      ctx.fillRect(arena.x, arena.y, arena.w, arena.h);
    }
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
    const profile = this._getActionProfile(localPlayer);
    const panelW = Math.min(520, Math.max(360, this.width * 0.56));
    const panelH = 64;
    const panelX = Math.round((this.width - panelW) / 2);
    const panelY = 10;
    this._drawCard(panelX, panelY, panelW, panelH, 'rgba(19, 37, 61, 0.9)');
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText('战斗信息', panelX + 16, panelY + 16);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.fillText(`逻辑帧 ${battle.world ? battle.world.logicFrame : 0}  状态 ${localPlayer ? localPlayer.state : '-'}`, panelX + 16, panelY + 32);
    ctx.fillText(`武器 ${localPlayer ? localPlayer.displayWeapon : '-'}  普攻 ${profile.attack ? profile.attack.label : '-'}`, panelX + 16, panelY + 48);

    const rightX = panelX + Math.floor(panelW * 0.45);
    const weaponUntil = battle.cooldowns.weaponUntil || battle.cooldowns.attackUntil;
    const switchUntil = battle.cooldowns.weaponSwitchUntil || 0;
    const jumpUntil = battle.cooldowns.jumpUntil || battle.cooldowns.dodgeUntil;
    const skillSummary = profile.skills.map((skill, index) =>
      `${skill.label} ${this._toCooldownText(battle.cooldowns[`skill${index + 1}Until`] || 0)}`
    ).join('  ');
    ctx.fillText(`普攻 ${this._toCooldownText(weaponUntil)}  切武器 ${this._toCooldownText(switchUntil)}`, rightX, panelY + 22);
    ctx.fillText(skillSummary || '无可用技能', rightX, panelY + 38);
    ctx.fillText(`跳跃 ${this._toCooldownText(jumpUntil)}  格挡 1.0s`, rightX, panelY + 54);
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
      if (button.title) {
        ctx.fillStyle = disabled ? '#64748b' : '#cbd5e1';
        ctx.font = '10px sans-serif';
        ctx.fillText(button.title, button.cx, button.cy - button.radius - 10);
      }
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
        ctx.fillText(`#${player.rank} 玩家 ${player.player_id}  武器 ${player.weapon_label || '-'}`, 54, y + 22);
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
      this._spawnRangedEffectForHit(hit);
      this._spawnHitEffect(hit);
      this._pushDamageText(hit.targetId, hit.damage > 0 ? `-${hit.damage}` : '挡', hit.parried ? '#fbbf24' : '#fca5a5');
      if (hit.knockedDown) {
        this._pushDamageText(hit.targetId, '击倒', '#ffffff');
      }
    });
    frameSync.on('parry', (hit) => {
      this._spawnRangedEffectForHit(hit);
      this._spawnHitEffect(hit);
      this._pushDamageText(hit.targetId, '盾反', '#ef4444');
      if (hit.counterDamage > 0 && hit.counterTargetId) {
        this._pushDamageText(hit.counterTargetId, `-${hit.counterDamage}`, '#fbbf24');
      }
    });
    frameSync.on('player_dead', (data) => {
      this._spawnDeathEffect(data.deadId);
      this._pushDamageText(data.deadId, '击倒', '#ffffff');
    });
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
    this._battle.shakeUntil = 0;
    this._battle.shakeStrength = 0;
    this._battle.impactUntil = 0;
    this._battle.impactStrength = 0;
    this._battle.cooldowns.attackUntil = 0;
    this._battle.cooldowns.weaponUntil = 0;
    this._battle.cooldowns.weaponSwitchUntil = 0;
    this._battle.cooldowns.skill1Until = 0;
    this._battle.cooldowns.skill2Until = 0;
    this._battle.cooldowns.skill3Until = 0;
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
    this._battle.shakeUntil = 0;
    this._battle.shakeStrength = 0;
    this._battle.impactUntil = 0;
    this._battle.impactStrength = 0;
    this._battle.cooldowns.attackUntil = 0;
    this._battle.cooldowns.weaponUntil = 0;
    this._battle.cooldowns.weaponSwitchUntil = 0;
    this._battle.cooldowns.skill1Until = 0;
    this._battle.cooldowns.skill2Until = 0;
    this._battle.cooldowns.skill3Until = 0;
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

  _getActionProfile(entity) {
    const runtimeEntity =
      (entity && (entity.weaponConfig || entity.availableSkills) ? entity : null) ||
      (this._battle.world && this._battle.localPlayerId ? this._battle.world.getEntity(this._battle.localPlayerId) : null) ||
      (this._battle.world ? this._battle.world.localPlayer : null);
    const fallbackWeapon = GameConfig.WEAPON_CONFIGS.sword;
    const attack = runtimeEntity && runtimeEntity.weaponConfig ? runtimeEntity.weaponConfig.weaponAttack : null;
    const skills = runtimeEntity && runtimeEntity.availableSkills
      ? runtimeEntity.availableSkills
      : (runtimeEntity && runtimeEntity.weaponConfig && runtimeEntity.weaponConfig.skills
        ? runtimeEntity.weaponConfig.skills.slice(0, 3)
        : fallbackWeapon.skills.slice(0, 3));
    return {
      attack: attack || fallbackWeapon.weaponAttack,
      skills,
    };
  }

  _toCooldownText(until) {
    return `${Math.max(0, Math.ceil((until - now()) / 100) / 10)}s`;
  }

  _shortSkillLabel(skill, fallbackIndex) {
    if (!skill || !skill.label) {
      return `${fallbackIndex + 1}`;
    }
    return String(skill.label).slice(0, 2);
  }

  _getBattleButtons() {
    const attackX = this.width - 104;
    const attackY = this.height - 132;
    const profile = this._getActionProfile();
    const weaponUntil = this._battle.cooldowns.weaponUntil || this._battle.cooldowns.attackUntil;
    const jumpUntil = this._battle.cooldowns.jumpUntil || this._battle.cooldowns.dodgeUntil;
    const switchUntil = this._battle.cooldowns.weaponSwitchUntil || 0;

    const buttons = [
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
          const until = now() + ((profile.attack && profile.attack.cooldownMs) || 600);
          this._battle.cooldowns.attackUntil = until;
          this._battle.cooldowns.weaponUntil = until;
          this._previewLocalAction('weapon', profile.attack ? profile.attack.label : '普攻');
          this._input.triggerAction('weapon');
        },
      },
      {
        id: 'switch_weapon',
        label: '切',
        cx: attackX + 66,
        cy: attackY - 82,
        radius: 16,
        color: '#f59e0b',
        disabled: () => switchUntil > now(),
        onPress: () => {
          if (switchUntil > now()) {
            return;
          }
          this._battle.cooldowns.weaponSwitchUntil = now() + 220;
          this._previewLocalAction('switch_weapon', '切换');
          this._input.triggerAction('switch_weapon');
        },
      },
      {
        id: 'jump',
        label: '跳',
        cx: attackX + 66,
        cy: attackY - 42,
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
        cx: attackX + 66,
        cy: attackY - 2,
        radius: 13,
        color: '#0f766e',
        onPress: () => {
          this._previewLocalAction('block', '格挡');
          this._input.triggerAction('block');
        },
      },
    ];

    const skillPositions = [
      { cx: attackX - 62, cy: attackY - 34, color: '#7c3aed' },
      { cx: attackX - 34, cy: attackY - 68, color: '#8b5cf6' },
      { cx: attackX + 10, cy: attackY - 74, color: '#9333ea' },
    ];
    profile.skills.forEach((skill, index) => {
      const slot = index + 1;
      const cooldownKey = `skill${slot}Until`;
      const position = skillPositions[index];
      buttons.splice(slot, 0, {
        id: `skill${slot}`,
        label: this._shortSkillLabel(skill, index),
        cx: position.cx,
        cy: position.cy,
        radius: 13,
        color: position.color,
        title: skill.label,
        disabled: () => (this._battle.cooldowns[cooldownKey] || 0) > now(),
        onPress: () => {
          if ((this._battle.cooldowns[cooldownKey] || 0) > now()) {
            return;
          }
          this._battle.cooldowns[cooldownKey] = now() + (skill.cooldownMs || 1200);
          this._previewLocalAction(`skill${slot}`, skill.label);
          this._input.triggerAction(`skill${slot}`);
        },
      });
    });

    return buttons;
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
    const shake = this._frameShakeOffset || { x: 0, y: 0 };
    const left = camera.centerX - camera.viewWidth / 2;
    const bottom = camera.centerY - camera.viewHeight / 2;
    const horizontalRatio = (fpToFloat(posX) - left) / Math.max(1, camera.viewWidth);
    const verticalRatio = (fpToFloat(posY) - bottom) / Math.max(1, camera.viewHeight);
    const paddingTop = 54;
    const paddingBottom = 8;
    const usableHeight = Math.max(40, arena.h - paddingTop - paddingBottom);
    return {
      x: arena.x + horizontalRatio * arena.w + shake.x,
      y: arena.y + paddingTop + (1 - verticalRatio) * usableHeight + shake.y,
    };
  }

  _syncActionEffects() {
    const world = this._battle.world;
    const activeIds = new Set();
    world.getAllEntities().forEach((entity) => {
      activeIds.add(entity.playerId);
      const signature = `${entity.state}:${entity.currentActionKind}:${entity.currentSkillSlot || 0}`;
      const previous = this._entityEffectCache.get(entity.playerId);
      if (previous !== signature) {
        this._entityEffectCache.set(entity.playerId, signature);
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

  _pushAnchorEffect(playerId, spriteNames, options) {
    if (!this._battle.world || !spriteNames || !spriteNames.length) {
      return;
    }
    const entity = this._battle.world.getEntity(playerId);
    if (!entity) {
      return;
    }
    this._pushCombatEffect({
      type: 'sprite',
      anchorId: playerId,
      offsetY: (options && options.offsetY) || 0,
      spriteNames,
      width: (options && options.width) || 52,
      height: (options && options.height) || 52,
      until: now() + ((options && options.duration) || 220),
    });
  }

  _pushBurstEffect(playerId, options) {
    if (!this._battle.world) {
      return;
    }
    const entity = this._battle.world.getEntity(playerId);
    if (!entity) {
      return;
    }
    this._pushCombatEffect({
      type: 'burst',
      anchorId: playerId,
      layer: (options && options.layer) || 2,
      offsetY: (options && options.offsetY) || -14,
      radius: (options && options.radius) || 26,
      palette: (options && options.palette) || null,
      shape: (options && options.shape) || 'ring',
      until: now() + ((options && options.duration) || 160),
    });
  }

  _pushResidualEffect(playerId, options) {
    if (!this._battle.world) {
      return;
    }
    const entity = this._battle.world.getEntity(playerId);
    if (!entity) {
      return;
    }
    this._pushCombatEffect({
      type: 'residual',
      anchorId: playerId,
      layer: (options && options.layer) || 1,
      offsetY: (options && options.offsetY) || -10,
      radius: (options && options.radius) || 24,
      palette: (options && options.palette) || null,
      shape: (options && options.shape) || 'ring',
      until: now() + ((options && options.duration) || 220),
    });
  }

  _shakeBattle(strength, durationMs) {
    this._battle.shakeStrength = Math.max(this._battle.shakeStrength || 0, strength || 0);
    this._battle.shakeUntil = Math.max(this._battle.shakeUntil || 0, now() + (durationMs || 80));
  }

  _impactBattle(strength, durationMs) {
    this._battle.impactStrength = Math.max(this._battle.impactStrength || 0, strength || 0);
    this._battle.impactUntil = Math.max(this._battle.impactUntil || 0, now() + (durationMs || 70));
  }

  _getHitEffectSprites(hit) {
    if (!hit) {
      return [];
    }
    switch (hit.effectType) {
      case 'arcaneSeal':
        return ['frame_002', 'frame_015', 'frame_011'];
      case 'arcaneBeam':
        return ['frame_011', 'frame_015', 'frame_006'];
      case 'meteorOrb':
        return ['frame_015', 'frame_006', 'frame_011'];
      case 'arrowRain':
        return ['frame_015', 'frame_004', 'frame_006'];
      case 'piercingShot':
        return ['frame_011', 'frame_004', 'frame_006'];
      case 'volley':
        return ['frame_004', 'frame_015', 'frame_006'];
      case 'meteorSlash':
        return ['frame_015', 'frame_006', 'frame_004'];
      case 'bladeStorm':
        return ['frame_011', 'frame_015', 'frame_004'];
      case 'shockwave':
        return ['frame_004', 'frame_006', 'frame_011'];
      case 'shoulderRush':
        return ['frame_006', 'frame_015', 'frame_004'];
      default:
        if (hit.attackType === 'ranged') {
          return hit.attackerRoleKey === 'mage'
            ? ['frame_015', 'frame_011', 'frame_006']
            : ['Weapon_Arrow', 'frame_006'];
        }
        return ['frame_006', 'frame_005', 'frame_004'];
    }
  }

  _getHitFeedbackProfile(hit) {
    switch (hit && hit.effectType) {
      case 'meteorSlash':
        return {
          spriteWidth: 76,
          spriteHeight: 76,
          spriteDuration: 260,
          shake: 13,
          shakeMs: 175,
          impact: 1,
          impactMs: 115,
          burstRadius: 34,
          burstShape: 'cross',
          burstPalette: { core: 'rgba(255,255,255,0.22)', glow: 'rgba(251, 146, 60, 0.65)' },
          residualShape: 'slash',
          residualRadius: 28,
          residualDuration: 120,
          residualPalette: { core: 'rgba(255,255,255,0.08)', glow: 'rgba(251, 146, 60, 0.45)' },
        };
      case 'chargeSlash':
      case 'meteorOrb':
      case 'falconBurst':
        return {
          spriteWidth: 74,
          spriteHeight: 74,
          spriteDuration: 238,
          shake: 10,
          shakeMs: 148,
          impact: 0.88,
          impactMs: 98,
          burstRadius: 32,
          burstShape: 'ring',
          burstPalette: { core: 'rgba(255,255,255,0.2)', glow: 'rgba(248, 113, 113, 0.62)' },
          residualShape: hit && hit.effectType === 'meteorOrb' ? 'sigil' : (hit && hit.effectType === 'falconBurst' ? 'streak' : 'slash'),
          residualRadius: hit && hit.effectType === 'meteorOrb' ? 30 : 26,
          residualDuration: hit && hit.effectType === 'meteorOrb' ? 260 : 150,
          residualPalette: hit && hit.effectType === 'meteorOrb'
            ? { core: 'rgba(255,255,255,0.1)', glow: 'rgba(248, 113, 113, 0.48)' }
            : { core: 'rgba(255,255,255,0.08)', glow: 'rgba(248, 113, 113, 0.4)' },
        };
      case 'bladeStorm':
      case 'shockwave':
      case 'shoulderRush':
        return {
          spriteWidth: 70,
          spriteHeight: 70,
          spriteDuration: 220,
          shake: 8,
          shakeMs: 118,
          impact: 0.72,
          impactMs: 72,
          burstRadius: 30,
          burstShape: 'ring',
          burstPalette: { core: 'rgba(255,255,255,0.18)', glow: 'rgba(251, 191, 36, 0.5)' },
          residualShape: 'slash',
          residualRadius: 24,
          residualDuration: 110,
          residualPalette: { core: 'rgba(255,255,255,0.06)', glow: 'rgba(251, 191, 36, 0.34)' },
        };
      case 'swordSlash':
      case 'impact':
      case 'comboBurst':
      case 'chiWave':
        return {
          spriteWidth: 58,
          spriteHeight: 58,
          spriteDuration: 165,
          shake: 4,
          shakeMs: 78,
          impact: 0.38,
          impactMs: 42,
          burstRadius: 20,
          burstShape: 'ring',
          burstPalette: { core: 'rgba(255,255,255,0.15)', glow: 'rgba(251, 191, 36, 0.38)' },
          residualShape: 'slash',
          residualRadius: 18,
          residualDuration: 90,
          residualPalette: { core: 'rgba(255,255,255,0.05)', glow: 'rgba(251, 191, 36, 0.26)' },
        };
      case 'piercingShot':
        return {
          spriteWidth: 56,
          spriteHeight: 56,
          spriteDuration: 160,
          shake: 4,
          shakeMs: 82,
          impact: 0.42,
          impactMs: 48,
          burstRadius: 18,
          burstShape: 'line',
          burstPalette: { core: 'rgba(255,255,255,0.18)', glow: 'rgba(103, 232, 249, 0.62)' },
          residualShape: 'streak',
          residualRadius: 26,
          residualDuration: 180,
          residualPalette: { core: 'rgba(255,255,255,0.05)', glow: 'rgba(103, 232, 249, 0.42)' },
        };
      case 'arrowRain':
      case 'volley':
        return {
          spriteWidth: 60,
          spriteHeight: 60,
          spriteDuration: 170,
          shake: 5,
          shakeMs: 88,
          impact: 0.46,
          impactMs: 54,
          burstRadius: 22,
          burstShape: 'feather',
          burstPalette: { core: 'rgba(255,255,255,0.18)', glow: 'rgba(245, 158, 11, 0.56)' },
          residualShape: 'streak',
          residualRadius: 24,
          residualDuration: 170,
          residualPalette: { core: 'rgba(255,255,255,0.05)', glow: 'rgba(245, 158, 11, 0.38)' },
        };
      case 'arcaneSeal':
        return {
          spriteWidth: 66,
          spriteHeight: 66,
          spriteDuration: 200,
          shake: 6,
          shakeMs: 100,
          impact: 0.56,
          impactMs: 62,
          burstRadius: 28,
          burstShape: 'square',
          burstPalette: { core: 'rgba(245, 208, 254, 0.18)', glow: 'rgba(216, 180, 254, 0.7)' },
          residualShape: 'sigil',
          residualRadius: 26,
          residualDuration: 240,
          residualPalette: { core: 'rgba(245, 208, 254, 0.08)', glow: 'rgba(216, 180, 254, 0.5)' },
        };
      case 'meteorOrb':
      case 'arcaneBeam':
      case 'nova':
        return {
          spriteWidth: 68,
          spriteHeight: 68,
          spriteDuration: 210,
          shake: 7,
          shakeMs: 108,
          impact: 0.62,
          impactMs: 70,
          burstRadius: 30,
          burstShape: 'ring',
          burstPalette: { core: 'rgba(255,255,255,0.2)', glow: 'rgba(96, 165, 250, 0.62)' },
          residualShape: 'sigil',
          residualRadius: 28,
          residualDuration: 220,
          residualPalette: { core: 'rgba(255,255,255,0.08)', glow: 'rgba(96, 165, 250, 0.44)' },
        };
      default:
        return {
          spriteWidth: hit && hit.attackType === 'ranged' ? 54 : 62,
          spriteHeight: hit && hit.attackType === 'ranged' ? 54 : 62,
          spriteDuration: hit && hit.attackType === 'ranged' ? 180 : 220,
          shake: hit && hit.parried ? 8 : (hit && hit.knockedDown ? 10 : 5),
          shakeMs: hit && hit.parried ? 120 : (hit && hit.knockedDown ? 145 : 95),
          impact: hit && hit.parried ? 1 : (hit && hit.knockedDown ? 0.9 : 0.5),
          impactMs: hit && hit.parried ? 85 : (hit && hit.knockedDown ? 95 : 55),
          burstRadius: hit && hit.attackType === 'ranged' ? 20 : 24,
          burstShape: 'ring',
          burstPalette: { core: 'rgba(255,255,255,0.16)', glow: 'rgba(255,255,255,0.4)' },
          residualShape: hit && hit.attackType === 'ranged' ? 'streak' : 'slash',
          residualRadius: hit && hit.attackType === 'ranged' ? 20 : 18,
          residualDuration: hit && hit.attackType === 'ranged' ? 150 : 90,
          residualPalette: { core: 'rgba(255,255,255,0.04)', glow: 'rgba(255,255,255,0.24)' },
        };
    }
  }

  _spawnHitEffect(hit) {
    if (!hit || !hit.targetId) {
      return;
    }
    const profile = this._getHitFeedbackProfile(hit);
    this._pushAnchorEffect(hit.targetId, this._getHitEffectSprites(hit), {
      width: profile.spriteWidth,
      height: profile.spriteHeight,
      duration: profile.spriteDuration,
      offsetY: -14,
    });
    this._pushBurstEffect(hit.targetId, {
      radius: profile.burstRadius,
      shape: profile.burstShape,
      palette: profile.burstPalette,
      duration: Math.max(120, profile.spriteDuration - 20),
      offsetY: -12,
    });
    this._pushResidualEffect(hit.targetId, {
      radius: profile.residualRadius,
      shape: profile.residualShape,
      palette: profile.residualPalette,
      duration: profile.residualDuration,
      offsetY: hit.attackType === 'ranged' ? -6 : -10,
    });
    this._shakeBattle(profile.shake, profile.shakeMs);
    this._impactBattle(profile.impact, profile.impactMs);
  }

  _spawnDeathEffect(playerId) {
    this._pushAnchorEffect(playerId, ['frame_015', 'frame_011', 'frame_006'], {
      width: 88,
      height: 88,
      duration: 360,
      offsetY: -18,
    });
    this._shakeBattle(12, 180);
    this._impactBattle(1, 110);
  }

  _spawnRangedEffectForHit(hit) {
    if (!hit || hit.attackType !== 'ranged' || !this._battle.world) {
      return;
    }
    const attacker = this._battle.world.getEntity(hit.attackerId);
    const target = this._battle.world.getEntity(hit.targetId);
    if (!attacker || !target) {
      return;
    }
    this._spawnProjectileForEntity(attacker, target);
  }

  _drawBattleEffects(arena) {
    (this._battle.effects || []).slice().sort((left, right) => {
      const leftLayer = Number(left && left.layer ? left.layer : 0);
      const rightLayer = Number(right && right.layer ? right.layer : 0);
      if (leftLayer !== rightLayer) {
        return leftLayer - rightLayer;
      }
      return Number(left.startedAt || 0) - Number(right.startedAt || 0);
    }).forEach((effect) => {
      const progress = Math.min(1, Math.max(0, (now() - effect.startedAt) / Math.max(1, effect.until - effect.startedAt)));
      if (effect.type === 'sprite') {
        const anchor = effect.anchorId && this._battle.world ? this._battle.world.getEntity(effect.anchorId) : null;
        if (!anchor) {
          return;
        }
        const position = this._mapToArena(anchor.posX, anchor.posY, arena);
        const spriteNames = effect.spriteNames || [];
        const frameIndex = Math.min(
          spriteNames.length - 1,
          Math.max(0, Math.floor(progress * Math.max(1, spriteNames.length)))
        );
        const spriteName = spriteNames[frameIndex] || spriteNames[0];
        if (!spriteName || !this._spineRole || (this._spineRole.hasRegion && !this._spineRole.hasRegion(spriteName))) {
          return;
        }
        this._spineRole.drawRegion(spriteName, position.x, position.y + (effect.offsetY || 0), {
          width: effect.width,
          height: effect.height,
          alpha: Math.max(0.25, 1 - progress * 0.75),
        });
        return;
      }
      if (effect.type === 'burst') {
        const anchor = effect.anchorId && this._battle.world ? this._battle.world.getEntity(effect.anchorId) : null;
        if (!anchor) {
          return;
        }
        const position = this._mapToArena(anchor.posX, anchor.posY, arena);
        this._drawBurstEffect(effect, position.x, position.y + (effect.offsetY || 0), progress);
        return;
      }
      if (effect.type === 'residual') {
        const anchor = effect.anchorId && this._battle.world ? this._battle.world.getEntity(effect.anchorId) : null;
        if (!anchor) {
          return;
        }
        const position = this._mapToArena(anchor.posX, anchor.posY, arena);
        this._drawResidualEffect(effect, position.x, position.y + (effect.offsetY || 0), progress);
        return;
      }
      if (effect.type !== 'projectile') {
        return;
      }
      const worldX = effect.fromX + (effect.toX - effect.fromX) * progress;
      const worldY = effect.fromY + (effect.toY - effect.fromY) * progress;
      const position = this._mapToArena(worldX, worldY, arena);
      this._drawProjectileEffect(effect, position.x, position.y - 18 - (effect.drawOffsetY || 0), progress);
    });
  }

  _findAutoTarget(entity) {
    if (!this._battle.world || !entity) {
      return null;
    }
    let nearest = null;
    let bestScore = Number.MAX_SAFE_INTEGER;
    this._battle.world.getAllEntities().forEach((candidate) => {
      if (!candidate || !candidate.isAlive || candidate.playerId === entity.playerId) {
        return;
      }
      const score = Math.abs(candidate.posX - entity.posX) + Math.abs(candidate.posY - entity.posY);
      if (score < bestScore) {
        bestScore = score;
        nearest = candidate;
      }
    });
    return nearest;
  }

  _spawnProjectileForEntity(entity, explicitTarget) {
    if (!entity || !entity.currentAttack || entity.currentAttack.attackType !== 'ranged') {
      return;
    }
    const target = explicitTarget ||
      ((entity.currentTargetId && this._battle.world && this._battle.world.getEntity(entity.currentTargetId)) || this._findAutoTarget(entity));
    if (!target) {
      return;
    }
    const spriteNames = entity.currentAttack.projectileSprites || [];
    if (!spriteNames.length) {
      return;
    }
    const dx = fpToFloat(target.posX - entity.posX);
    const dy = fpToFloat(target.posY - entity.posY);
    const range = this._getAttackRangeExtents(entity, entity.currentAttack);
    if (Math.abs(dx) > range.rangeX || Math.abs(dy) > range.rangeY) {
      return;
    }
    const weaponKey = entity.weaponKey || (entity.weaponConfig && entity.weaponConfig.key) || entity.currentAttack.weaponKey || '';
    const isArrow = spriteNames[0] === 'Weapon_Arrow' || weaponKey === 'bow';
    const isMeteor = weaponKey === 'wand';
    const fromX = isMeteor ? target.posX : entity.posX;
    const fromY = isMeteor
      ? target.posY + Math.round(Math.max(180, range.rangeY * 3.5) * FP_SCALE)
      : entity.posY;
    const rotation = isMeteor ? (Math.PI / 2) : Math.atan2(-dy, dx);
    const baseSize = entity.currentAttack.projectileScale > 0 ? entity.currentAttack.projectileScale : 0.16;
    const renderProfile = this._getProjectileRenderProfile(entity.currentAttack.effectType || '', isArrow ? 'arrow' : (isMeteor ? 'fireball' : 'orb'));
    this._pushCombatEffect({
      type: 'projectile',
      fromX,
      fromY,
      toX: target.posX,
      toY: target.posY,
      spriteNames,
      width: isArrow ? 60 : Math.max(56, Math.round(232 * baseSize)),
      height: isArrow ? 20 : Math.max(56, Math.round(232 * baseSize)),
      weaponKey,
      projectileKind: isArrow ? 'arrow' : (isMeteor ? 'fireball' : 'orb'),
      effectType: entity.currentAttack.effectType || '',
      actionKind: entity.currentActionKind || '',
      layer: renderProfile.layer,
      drawOffsetY: renderProfile.drawOffsetY,
      rotation,
      flipX: false,
      until: now() + (entity.currentAttack.projectileDuration || 240),
    });
  }

  _getProjectileRenderProfile(effectType, projectileKind) {
    if (projectileKind === 'fireball') {
      if (effectType === 'meteorOrb') {
        return { layer: 5, drawOffsetY: 38 };
      }
      if (effectType === 'arcaneSeal') {
        return { layer: 5, drawOffsetY: 34 };
      }
      return { layer: 4, drawOffsetY: 30 };
    }
    if (projectileKind === 'arrow') {
      if (effectType === 'piercingShot') {
        return { layer: 5, drawOffsetY: 24 };
      }
      if (effectType === 'arrowRain' || effectType === 'falconBurst') {
        return { layer: 5, drawOffsetY: 22 };
      }
      return { layer: 4, drawOffsetY: 18 };
    }
    return { layer: 3, drawOffsetY: 16 };
  }

  _drawProjectileEffect(effect, x, y, progress) {
    const ctx = this.ctx;
    if (!ctx || !effect) {
      return;
    }
    const alpha = Math.max(0.22, 1 - progress * 0.65);
    switch (effect.projectileKind) {
      case 'arrow':
        this._drawArrowProjectile(effect, x, y, alpha);
        return;
      case 'fireball':
        this._drawFireballProjectile(effect, x, y, alpha);
        return;
      default:
        this._drawOrbProjectile(effect, x, y, alpha);
    }
  }

  _drawBurstEffect(effect, x, y, progress) {
    const ctx = this.ctx;
    const radius = Math.max(10, (effect.radius || 24) * (0.45 + progress * 0.8));
    const palette = effect.palette || { core: 'rgba(255,255,255,0.16)', glow: 'rgba(255,255,255,0.42)' };
    const alpha = Math.max(0, 1 - progress);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.strokeStyle = palette.glow;
    ctx.fillStyle = palette.core;
    ctx.lineWidth = 2;
    switch (effect.shape) {
      case 'cross':
        ctx.beginPath();
        ctx.moveTo(-radius, 0);
        ctx.lineTo(radius, 0);
        ctx.moveTo(0, -radius);
        ctx.lineTo(0, radius);
        ctx.stroke();
        break;
      case 'line':
        ctx.beginPath();
        ctx.moveTo(-radius, 0);
        ctx.lineTo(radius, 0);
        ctx.stroke();
        break;
      case 'feather':
        ctx.beginPath();
        ctx.moveTo(-radius * 0.75, -radius * 0.35);
        ctx.lineTo(0, 0);
        ctx.lineTo(-radius * 0.75, radius * 0.35);
        ctx.moveTo(radius * 0.75, -radius * 0.35);
        ctx.lineTo(0, 0);
        ctx.lineTo(radius * 0.75, radius * 0.35);
        ctx.stroke();
        break;
      case 'square':
        ctx.strokeRect(-radius * 0.75, -radius * 0.75, radius * 1.5, radius * 1.5);
        break;
      default:
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, radius * 0.55, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
  }

  _drawResidualEffect(effect, x, y, progress) {
    const ctx = this.ctx;
    const radius = Math.max(10, (effect.radius || 22) * (0.85 + progress * 0.3));
    const palette = effect.palette || { core: 'rgba(255,255,255,0.04)', glow: 'rgba(255,255,255,0.22)' };
    const alpha = Math.max(0, 0.75 - progress * 0.75);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.strokeStyle = palette.glow;
    ctx.fillStyle = palette.core;
    ctx.lineWidth = 2;
    switch (effect.shape) {
      case 'slash':
        ctx.beginPath();
        ctx.moveTo(-radius * 0.8, radius * 0.24);
        ctx.lineTo(radius * 0.8, -radius * 0.24);
        ctx.stroke();
        break;
      case 'streak':
        ctx.beginPath();
        ctx.moveTo(-radius, 0);
        ctx.lineTo(radius, 0);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(-radius * 0.25, 0, radius * 0.16, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'sigil':
        ctx.strokeRect(-radius * 0.7, -radius * 0.7, radius * 1.4, radius * 1.4);
        ctx.beginPath();
        ctx.arc(0, 0, radius * 0.68, 0, Math.PI * 2);
        ctx.stroke();
        break;
      default:
        ctx.beginPath();
        ctx.arc(0, 0, radius * 0.75, 0, Math.PI * 2);
        ctx.stroke();
    }
    ctx.restore();
  }

  _drawArrowProjectile(effect, x, y, alpha) {
    const ctx = this.ctx;
    const palette = this._getProjectilePalette(effect.effectType);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate((effect.rotation || 0) + Math.PI);
    ctx.strokeStyle = palette.glow;
    ctx.lineWidth = effect.effectType === 'piercingShot' ? 3 : 2;
    ctx.beginPath();
    ctx.moveTo(effect.width * 0.82, 0);
    ctx.lineTo(effect.width * 0.38, 0);
    ctx.stroke();
    if (effect.effectType === 'arrowRain') {
      ctx.beginPath();
      ctx.moveTo(effect.width * 0.74, -4);
      ctx.lineTo(effect.width * 0.46, -1);
      ctx.moveTo(effect.width * 0.74, 4);
      ctx.lineTo(effect.width * 0.46, 1);
      ctx.stroke();
    }
    ctx.fillStyle = palette.shaft;
    ctx.fillRect(-effect.width * 0.2, -2, effect.width * 0.68, 4);
    ctx.beginPath();
    ctx.moveTo(-effect.width * 0.5, 0);
    ctx.lineTo(-effect.width * 0.24, -6);
    ctx.lineTo(-effect.width * 0.24, 6);
    ctx.closePath();
    ctx.fillStyle = palette.core;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(effect.width * 0.36, 0);
    ctx.lineTo(effect.width * 0.18, -5);
    ctx.lineTo(effect.width * 0.12, 0);
    ctx.lineTo(effect.width * 0.18, 5);
    ctx.closePath();
    ctx.fillStyle = palette.glow;
    ctx.fill();
    if (effect.effectType === 'piercingShot' || effect.effectType === 'arrowRain') {
      ctx.strokeStyle = palette.glow;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(effect.width * 0.46, 0);
      ctx.lineTo(effect.width * 0.72, 0);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawFireballProjectile(effect, x, y, alpha) {
    const ctx = this.ctx;
    const palette = this._getProjectilePalette(effect.effectType);
    const radius = Math.max(12, Math.round(effect.width * 0.18));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.strokeStyle = palette.glow;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, radius * 1.45);
    ctx.lineTo(0, radius * 2.5);
    if (effect.effectType === 'meteorOrb') {
      ctx.moveTo(-radius * 0.55, radius * 1.15);
      ctx.lineTo(-radius * 0.15, radius * 2.05);
      ctx.moveTo(radius * 0.55, radius * 1.15);
      ctx.lineTo(radius * 0.15, radius * 2.05);
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-radius * 0.8, -radius * 1.8);
    ctx.lineTo(radius * 0.8, -radius * 1.8);
    ctx.lineTo(0, -radius * 0.55);
    ctx.closePath();
    ctx.fillStyle = palette.glow;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = palette.shaft;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.58, 0, Math.PI * 2);
    ctx.fillStyle = palette.core;
    ctx.fill();
    if (effect.effectType === 'arcaneSeal') {
      ctx.strokeStyle = palette.glow;
      ctx.lineWidth = 2;
      ctx.strokeRect(-radius * 1.05, -radius * 1.05, radius * 2.1, radius * 2.1);
    } else if (effect.effectType === 'meteorOrb') {
      ctx.strokeStyle = palette.glow;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, radius * 1.28, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawOrbProjectile(effect, x, y, alpha) {
    const ctx = this.ctx;
    const palette = this._getProjectilePalette(effect.effectType);
    const radius = Math.max(8, Math.round(effect.width * 0.14));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(x, y, radius * 2.1, 0, Math.PI * 2);
    ctx.fillStyle = palette.glow;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = palette.core;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, radius * 1.5, 0, Math.PI * 2);
    ctx.strokeStyle = palette.glow;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  _getProjectilePalette(effectType) {
    switch (effectType) {
      case 'volley':
        return { shaft: '#65a30d', core: '#f8fafc', glow: '#bef264' };
      case 'piercingShot':
        return { shaft: '#0f766e', core: '#e0f2fe', glow: '#67e8f9' };
      case 'arrowRain':
        return { shaft: '#92400e', core: '#fef3c7', glow: '#f59e0b' };
      case 'bolt':
        return { shaft: '#ea580c', core: '#fde68a', glow: 'rgba(251, 146, 60, 0.55)' };
      case 'nova':
        return { shaft: '#7c3aed', core: '#e0e7ff', glow: 'rgba(147, 197, 253, 0.65)' };
      case 'arcaneBeam':
        return { shaft: '#2563eb', core: '#eff6ff', glow: 'rgba(96, 165, 250, 0.65)' };
      case 'arcaneSeal':
        return { shaft: '#9333ea', core: '#f5d0fe', glow: 'rgba(216, 180, 254, 0.75)' };
      case 'meteorOrb':
        return { shaft: '#dc2626', core: '#fde047', glow: 'rgba(248, 113, 113, 0.7)' };
      default:
        return { shaft: '#f97316', core: '#fde047', glow: 'rgba(251, 146, 60, 0.6)' };
    }
  }

  _getAttackRangeExtents(entity, attack) {
    const activeAttack = attack || (entity && entity.currentAttack) || (entity && entity.weaponConfig && entity.weaponConfig.weaponAttack);
    return getAttackRangeExtents(activeAttack);
  }

  _resolveAttackAimDirection(entity) {
    return resolveAttackAimDirection(entity);
  }

  _drawAttackRange(arena, entity) {
    if (!entity || !entity.isAlive) {
      return;
    }
    const attack = entity.currentAttack;
    if (!attack || !attack.hitbox) {
      return;
    }
    if (entity.state !== 'attack_startup' && entity.state !== 'attack_active' && entity.state !== 'attack_recovery') {
      return;
    }
    const ctx = this.ctx;
    const aim = this._resolveAttackAimDirection(entity);
    const normal = { x: -aim.y, y: aim.x };
    const origin = this._mapToArena(entity.posX, entity.posY, arena);
    const profile = getAttackSectorProfile(attack);
    const forwardDistance = profile.outerDistance;
    const screenLift = attack.attackType === 'ranged' ? 8 : 6;
    const steps = attack.attackType === 'ranged' ? 20 : 16;
    const leftBoundary = [];
    const rightBoundary = [];

    for (let index = 0; index <= steps; index += 1) {
      const distanceRatio = index / steps;
      const distance = Math.max(18, Math.round(forwardDistance * distanceRatio));
      const halfAngle = getAttackHalfAngle(profile, distanceRatio);
      const rotation = -halfAngle;
      const sin = Math.sin(rotation);
      const cos = Math.cos(rotation);
      const dirX = (aim.x * cos) + (normal.x * sin);
      const dirY = (aim.y * cos) + (normal.y * sin);
      const leftPoint = this._mapToArena(
        entity.posX + Math.round(dirX * distance),
        entity.posY + Math.round(dirY * distance),
        arena
      );
      leftBoundary.push({ x: leftPoint.x, y: leftPoint.y - screenLift });
    }

    for (let index = steps; index >= 0; index -= 1) {
      const distanceRatio = index / steps;
      const distance = Math.max(18, Math.round(forwardDistance * distanceRatio));
      const halfAngle = getAttackHalfAngle(profile, distanceRatio);
      const rotation = halfAngle;
      const sin = Math.sin(rotation);
      const cos = Math.cos(rotation);
      const dirX = (aim.x * cos) + (normal.x * sin);
      const dirY = (aim.y * cos) + (normal.y * sin);
      const rightPoint = this._mapToArena(
        entity.posX + Math.round(dirX * distance),
        entity.posY + Math.round(dirY * distance),
        arena
      );
      rightBoundary.push({ x: rightPoint.x, y: rightPoint.y - screenLift });
    }

    ctx.save();
    const palette = this._getAttackRangePalette(attack);
    ctx.fillStyle = palette.fill;
    ctx.strokeStyle = palette.stroke;
    ctx.lineWidth = 1.2;
    if (typeof ctx.setLineDash === 'function') {
      ctx.setLineDash([5, 7]);
    }
    ctx.beginPath();
    ctx.moveTo(origin.x, origin.y - screenLift);
    for (let index = 0; index < leftBoundary.length; index += 1) {
      ctx.lineTo(leftBoundary[index].x, leftBoundary[index].y);
    }
    for (let index = 0; index < rightBoundary.length; index += 1) {
      ctx.lineTo(rightBoundary[index].x, rightBoundary[index].y);
    }
    ctx.closePath();
    ctx.fill();
    if (typeof ctx.setLineDash === 'function') {
      ctx.setLineDash([]);
    }
    ctx.stroke();
    ctx.restore();
  }

  _getAttackRangePalette(attack) {
    switch (attack && attack.weaponKey) {
      case 'sword':
        return {
          fill: 'rgba(251, 191, 36, 0.07)',
          stroke: 'rgba(253, 224, 71, 0.16)',
        };
      case 'bow':
        return {
          fill: 'rgba(125, 211, 252, 0.06)',
          stroke: 'rgba(186, 230, 253, 0.15)',
        };
      case 'wand':
        return {
          fill: 'rgba(196, 181, 253, 0.065)',
          stroke: 'rgba(221, 214, 254, 0.16)',
        };
      case 'fist':
        return {
          fill: 'rgba(253, 224, 71, 0.06)',
          stroke: 'rgba(254, 240, 138, 0.15)',
        };
      default:
        return attack && attack.attackType === 'ranged'
          ? { fill: 'rgba(125, 211, 252, 0.07)', stroke: 'rgba(186, 230, 253, 0.16)' }
          : { fill: 'rgba(134, 239, 172, 0.07)', stroke: 'rgba(187, 247, 208, 0.16)' };
    }
  }

  _getCameraShakeOffset() {
    if (!this._battle.shakeUntil || this._battle.shakeUntil <= now()) {
      return { x: 0, y: 0 };
    }
    const strength = this._battle.shakeStrength || 0;
    return {
      x: Math.round((Math.random() * 2 - 1) * strength),
      y: Math.round((Math.random() * 2 - 1) * strength * 0.6),
    };
  }

  _getImpactPulse() {
    if (!this._battle.impactUntil || this._battle.impactUntil <= now()) {
      return 0;
    }
    const remaining = Math.max(0, this._battle.impactUntil - now());
    const duration = Math.max(1, (this._battle.impactStrength || 0) * 100);
    return Math.max(0, Math.min(1, remaining / duration)) * (this._battle.impactStrength || 0);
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
        return;
      } else if (actionKind === 'jump') {
        entity.applyInput({ move_x: this._input.moveX, move_y: this._input.moveY, actions: ['jump'] }, this._battle.world.logicFrame || 0);
      } else if (actionKind === 'block') {
        entity.applyInput({ move_x: 0, move_y: 0, actions: ['block'] }, this._battle.world.logicFrame || 0);
      } else if (actionKind === 'weapon' || actionKind.indexOf('skill') === 0) {
        entity.applyInput({ move_x: 0, move_y: 0, actions: [actionKind] }, this._battle.world.logicFrame || 0);
      }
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
    this._drawButton('退房', panel.x - 74, panel.y + 11, 64, 32, async () => {
      const currentRoom = this.runtime.snapshot().currentRoom;
      if (currentRoom && currentRoom.id) {
        await this.runtime.leaveRoom(currentRoom.id);
      }
      this._teardownBattle();
    }, 10, '#475569');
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
    if (room.status === 'playing' && room.current_players < room.max_players) {
      return { canJoin: true, label: '加入', color: '#0f766e' };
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
