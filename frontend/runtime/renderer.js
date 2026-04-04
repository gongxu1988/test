'use strict';

function getWx() {
  return typeof wx !== 'undefined' ? wx : null;
}

class MiniGameRenderer {
  constructor(runtime) {
    this.runtime = runtime;
    this.canvas = null;
    this.ctx = null;
    this.pixelRatio = 1;
    this.width = 0;
    this.height = 0;
    this.buttons = [];
    this._running = false;
    this._boundTouch = null;
    this._frameRequest = null;
  }

  start() {
    const wxApi = getWx();
    if (!wxApi || !wxApi.createCanvas) {
      console.warn('[mini-renderer] wx.createCanvas 不可用');
      return;
    }

    if (this._running) {
      return;
    }

    const systemInfo = wxApi.getSystemInfoSync ? wxApi.getSystemInfoSync() : { screenWidth: 375, screenHeight: 667, pixelRatio: 2 };
    this.pixelRatio = systemInfo.pixelRatio || 2;
    this.width = systemInfo.screenWidth;
    this.height = systemInfo.screenHeight;

    this.canvas = this._resolveCanvas(wxApi);
    this.canvas.width = Math.floor(this.width * this.pixelRatio);
    this.canvas.height = Math.floor(this.height * this.pixelRatio);
    this.ctx = this.canvas.getContext('2d');
    this.ctx.scale(this.pixelRatio, this.pixelRatio);

    this._boundTouch = this._handleTouch.bind(this);
    if (wxApi.onTouchStart) {
      wxApi.onTouchStart(this._boundTouch);
    }

    if (wxApi.setPreferredFramesPerSecond) {
      wxApi.setPreferredFramesPerSecond(30);
    }

    this._running = true;
    this._loop();
  }

  _loop() {
    if (!this._running || !this.ctx) {
      return;
    }

    this._draw();
    this._frameRequest = this._requestFrame(() => this._loop());
  }

  _draw() {
    const state = this.runtime.snapshot();
    const ctx = this.ctx;
    const width = this.width;
    const height = this.height;

    ctx.clearRect(0, 0, width, height);

    const bg = ctx.createLinearGradient ? ctx.createLinearGradient(0, 0, width, height) : null;
    if (bg) {
      bg.addColorStop(0, '#0f172a');
      bg.addColorStop(1, '#1e293b');
      ctx.fillStyle = bg;
    } else {
      ctx.fillStyle = '#0f172a';
    }
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('Mini Runtime HUD', 20, 38);

    ctx.font = '14px sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(`阶段: ${state.bootPhase}`, 20, 64);
    ctx.fillText(`WS: ${state.socketStatus}`, 20, 84);
    ctx.fillText(`用户: ${state.session.userId || '-'}`, 20, 104);
    ctx.fillText(`游戏态: ${state.game.state}`, 20, 124);

    if (state.lastError) {
      ctx.fillStyle = '#fca5a5';
      this._fillWrappedText(state.lastError, 20, 150, width - 40, 18);
    }

    const topButtonsY = state.lastError ? 212 : 160;
    this.buttons = [];
    this._drawButton('刷新房间', 20, topButtonsY, 100, 36, () => this.runtime.refreshRooms());
    this._drawButton('创建房间', 132, topButtonsY, 100, 36, () => {
      const suffix = String(Date.now()).slice(-4);
      this.runtime.createRoom(`房间${suffix}`, 2);
    });
    this._drawButton('重连WS', 244, topButtonsY, 100, 36, async () => {
      this.runtime.disconnectSocket();
      await this.runtime.connectSocket();
    });

    let currentY = topButtonsY + 60;
    currentY = this._drawCurrentRoom(state, currentY);
    currentY = this._drawGamePanel(state, currentY);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText(`房间列表 (${state.rooms.length})`, 20, currentY);

    let y = currentY + 20;
    const cardHeight = 82;
    state.rooms.slice(0, 5).forEach((room) => {
      ctx.fillStyle = '#1e293b';
      this._roundRect(20, y, width - 40, cardHeight, 12, '#1e293b');
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText(room.name || `房间 ${room.id}`, 34, y + 24);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '13px sans-serif';
      ctx.fillText(`ID ${room.id}  ${room.current_players}/${room.max_players}  ${room.status}`, 34, y + 48);
      ctx.fillText(`Owner ${room.owner_id}`, 34, y + 66);

      if (room.status === 'waiting' && room.current_players < room.max_players) {
        this._drawButton('加入', width - 96, y + 22, 56, 32, () => this.runtime.joinRoom(room.id), 8);
      }
      y += cardHeight + 12;
    });

    if (state.rooms.length === 0) {
      ctx.fillStyle = '#64748b';
      ctx.font = '14px sans-serif';
      ctx.fillText('当前没有房间，可以直接创建一个。', 20, y + 8);
    }

    ctx.fillStyle = '#64748b';
    ctx.font = '12px sans-serif';
    ctx.fillText('黑屏已替换为原生调试界面。后续可继续做完整游戏 UI。', 20, height - 18);
  }

  _drawCurrentRoom(state, startY) {
    const ctx = this.ctx;
    const width = this.width;
    const room = state.currentRoom;

    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('当前房间', 20, startY);

    const cardY = startY + 16;
    this._roundRect(20, cardY, width - 40, 90, 12, '#172033');
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText(room ? room.name || `房间 ${room.id}` : '尚未加入房间', 34, cardY + 24);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '13px sans-serif';

    if (room) {
      ctx.fillText(`ID ${room.id}  ${room.current_players}/${room.max_players}  ${room.status}`, 34, cardY + 48);
      ctx.fillText(`房主 ${room.owner_id}`, 34, cardY + 68);
      if (room.owner_id === state.session.userId && room.status === 'waiting') {
        this._drawButton('开始', width - 92, cardY + 18, 52, 28, () => this.runtime.startGame(room.id), 8);
      } else {
        this._drawButton('离开', width - 92, cardY + 18, 52, 28, () => this.runtime.leaveRoom(room.id), 8);
      }
    } else {
      ctx.fillText('先创建房间，或从下方列表加入一个房间。', 34, cardY + 48);
    }

    return cardY + 112;
  }

  _drawGamePanel(state, startY) {
    const ctx = this.ctx;
    const width = this.width;

    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('游戏状态', 20, startY);

    const panelY = startY + 16;
    this._roundRect(20, panelY, width - 40, 84, 12, '#111827');
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(`状态: ${state.game.state}`, 34, panelY + 24);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '13px sans-serif';

    if (state.game.countdown) {
      ctx.fillText(`倒计时: ${state.game.countdown}`, 34, panelY + 48);
    } else if (state.game.startData) {
      const players = Array.isArray(state.game.startData.players) ? state.game.startData.players.length : 0;
      ctx.fillText(`已收到 game_start，玩家数: ${players}`, 34, panelY + 48);
    } else if (state.game.lastFrame) {
      ctx.fillText(`最新帧: ${state.game.lastFrame.frame_id || '-'}`, 34, panelY + 48);
    } else if (state.game.result) {
      ctx.fillText('结果已返回', 34, panelY + 48);
    } else {
      ctx.fillText('等待房间开始游戏事件。', 34, panelY + 48);
    }

    return panelY + 106;
  }

  _drawButton(label, x, y, w, h, onPress, radius) {
    this._roundRect(x, y, w, h, radius || 10, '#2563eb');
    this.ctx.fillStyle = '#ffffff';
    this.ctx.font = 'bold 14px sans-serif';
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText(label, x + w / 2, y + h / 2 + 1);
    this.ctx.textAlign = 'left';
    this.ctx.textBaseline = 'alphabetic';
    this.buttons.push({ x, y, w, h, onPress });
  }

  _roundRect(x, y, w, h, r, fillStyle) {
    const ctx = this.ctx;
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

  _handleTouch(event) {
    if (!event || !event.touches || event.touches.length === 0) {
      return;
    }

    const touch = event.touches[0];
    const x = touch.clientX;
    const y = touch.clientY;
    const button = this.buttons.find((item) => x >= item.x && x <= item.x + item.w && y >= item.y && y <= item.y + item.h);
    if (!button) {
      return;
    }

    Promise.resolve(button.onPress()).catch((error) => {
      this.runtime._recordError(error.message || String(error));
    });
  }

  _resolveCanvas(wxApi) {
    const globalCanvas =
      (typeof GameGlobal !== 'undefined' && GameGlobal.canvas) ||
      (typeof globalThis !== 'undefined' && globalThis.canvas) ||
      null;

    const canvas = globalCanvas || wxApi.createCanvas();
    if (typeof GameGlobal !== 'undefined') {
      GameGlobal.canvas = canvas;
    }
    if (typeof globalThis !== 'undefined') {
      globalThis.canvas = canvas;
    }
    return canvas;
  }

  _requestFrame(callback) {
    if (this.canvas && this.canvas.requestAnimationFrame) {
      return this.canvas.requestAnimationFrame(callback);
    }
    if (typeof requestAnimationFrame === 'function') {
      return requestAnimationFrame(callback);
    }
    return setTimeout(callback, 33);
  }
}

module.exports = {
  MiniGameRenderer,
};
