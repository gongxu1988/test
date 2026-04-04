'use strict';

const config = require('./config');
const { request } = require('./http');
const { MiniGameSocket } = require('./socket');

function getWx() {
  return typeof wx !== 'undefined' ? wx : null;
}

function nowIso() {
  return new Date().toISOString();
}

class MiniGameRuntime {
  constructor() {
    this.state = {
      bootPhase: 'idle',
      bootReady: false,
      transportMode: config.getTransportMode(),
      apiBaseUrl: config.getApiBaseUrl(),
      wsBaseUrl: config.getWebSocketBaseUrl(),
      cloudContainer: config.getCloudContainerConfig(),
      session: {
        token: '',
        userId: 0,
      },
      health: null,
      rooms: [],
      currentRoom: null,
      socketStatus: 'idle',
      events: [],
      game: {
        state: 'idle',
        countdown: 0,
        startData: null,
        lastFrame: null,
        result: null,
      },
      logs: [],
      lastError: '',
    };
    this._socket = null;
    this._bootPromise = null;
    this._lifecycleBound = false;
    this._listeners = new Map();
    this._roomRefreshTimer = null;
    this._roomRefreshInFlight = false;
  }

  bootstrap() {
    if (this._bootPromise) {
      return this._bootPromise;
    }

    this._bootPromise = this._doBootstrap();
    return this._bootPromise;
  }

  async _doBootstrap() {
    this._refreshConfig();
    this._bindLifecycle();
    this._restoreSession();
    this._setPhase('booting');

    const wxApi = getWx();
    if (!wxApi) {
      throw new Error('当前环境缺少 wx 对象，无法启动小游戏 runtime');
    }

    this._log('info', '原生小游戏 runtime 启动', {
      transportMode: this.state.transportMode,
      apiBaseUrl: this.state.apiBaseUrl,
      wsBaseUrl: this.state.wsBaseUrl,
      cloudContainer: this.state.cloudContainer,
    });

    try {
      wxApi.setKeepScreenOn({ keepScreenOn: true });
    } catch (error) {
      this._log('warn', '设置常亮屏失败', { error: error.message });
    }

    if (this.state.transportMode === 'direct-cloud') {
      this._log('info', '当前使用云托管公网地址直连链路', {
        apiBaseUrl: this.state.apiBaseUrl,
        wsBaseUrl: this.state.wsBaseUrl,
      });
    } else if (config.hasApiOverride()) {
      this._log('warn', '当前未走云调用，正在使用显式覆盖地址', {
        apiBaseUrl: this.state.apiBaseUrl,
      });
    }

    await this.healthCheck();

    if (!this.state.session.token) {
      await this.login();
    }

    await this.connectSocket();
    this._ensureRoomRefreshLoop();

    this._setPhase('ready');
    this._toast('链路已接通', 'success');
    this._prefetchRooms();
    return this.snapshot();
  }

  _bindLifecycle() {
    if (this._lifecycleBound) {
      return;
    }

    const wxApi = getWx();
    if (!wxApi) {
      return;
    }

    if (wxApi.onShow) {
      wxApi.onShow(() => {
        this._log('info', '小游戏回到前台');
      });
    }

    if (wxApi.onHide) {
      wxApi.onHide(() => {
        this._log('info', '小游戏进入后台');
        this._autoLeaveCurrentRoom('hide');
      });
    }

    if (wxApi.onError) {
      wxApi.onError((error) => {
        this._recordError(typeof error === 'string' ? error : JSON.stringify(error));
      });
    }

    this._lifecycleBound = true;
  }

  _refreshConfig() {
    this.state.transportMode = config.getTransportMode();
    this.state.apiBaseUrl = config.getApiBaseUrl();
    this.state.wsBaseUrl = config.getWebSocketBaseUrl();
    this.state.cloudContainer = config.getCloudContainerConfig();
  }

  _restoreSession() {
    const token = config.readStorage(config.SESSION_TOKEN_KEY) || '';
    const userId = Number(config.readStorage(config.SESSION_USER_ID_KEY) || 0);

    if (token) {
      this.state.session.token = token;
      this.state.session.userId = userId;
      this._log('info', '恢复本地会话', { userId });
    }
  }

  _persistSession(token, userId) {
    this.state.session.token = token;
    this.state.session.userId = userId;
    config.writeStorage(config.SESSION_TOKEN_KEY, token);
    config.writeStorage(config.SESSION_USER_ID_KEY, String(userId));
  }

  _clearSession() {
    this.state.session.token = '';
    this.state.session.userId = 0;
    config.removeStorage(config.SESSION_TOKEN_KEY);
    config.removeStorage(config.SESSION_USER_ID_KEY);
  }

  _setPhase(phase) {
    this.state.bootPhase = phase;
    if (phase === 'ready') {
      this.state.bootReady = true;
    }
    this._log('info', `阶段切换: ${phase}`);
  }

  _log(level, message, meta) {
    const entry = {
      level,
      message,
      meta: meta || null,
      at: nowIso(),
    };
    this.state.logs.push(entry);
    if (this.state.logs.length > 100) {
      this.state.logs.shift();
    }

    const method = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
    method(`[mini-runtime] ${message}`, meta || '');
  }

  _recordError(message) {
    this.state.lastError = message;
    this._log('error', message);
  }

  _toast(title, icon) {
    const wxApi = getWx();
    if (!wxApi || !wxApi.showToast) {
      return;
    }

    wxApi.showToast({
      title,
      icon: icon || 'none',
      duration: 1500,
    });
  }

  async healthCheck() {
    this._setPhase('health-check');
    const result = await request({
      method: 'GET',
      path: '/api/health',
    });
    this.state.health = result;
    this._log('info', '健康检查成功', result);
    return result;
  }

  async login() {
    this._setPhase('wechat-login');
    const wxApi = getWx();
    if (!wxApi || !wxApi.login) {
      throw new Error('wx.login 不可用');
    }

    const loginResult = await new Promise((resolve, reject) => {
      wxApi.login({
        timeout: 5000,
        success: resolve,
        fail(err) {
          reject(new Error((err && err.errMsg) || '微信登录失败'));
        },
      });
    });

    const response = await request({
      method: 'POST',
      path: '/api/auth/login',
      data: {
        code: loginResult.code,
      },
    });

    const token =
      (response && response.token) ||
      (response && response.data && response.data.token) ||
      '';
    const userId =
      (response && response.user_id) ||
      (response && response.data && response.data.user_id) ||
      0;

    if (!token) {
      this._log('error', '登录响应未包含 token', response);
      throw new Error('登录响应未包含 token');
    }

    this._persistSession(token, userId);
    this._log('info', '后端登录成功', { userId });
    return response;
  }

  async refreshRooms(query) {
    this._setPhase('list-rooms');
    try {
      const rooms = await request({
        method: 'GET',
        path: '/api/rooms',
        query: Object.assign({ page: 1, page_size: 20 }, query || {}),
        timeout: 15000,
        retries: 2,
      });
      this.state.rooms = Array.isArray(rooms) ? rooms : [];
      if (this.state.lastError === '房间列表加载超时，可进入后手动刷新') {
        this.state.lastError = '';
      }
      this._log('info', '房间列表已刷新', { count: this.state.rooms.length });
      return this.state.rooms;
    } catch (error) {
      this.state.rooms = [];
      this.state.lastError = '房间列表加载超时，可进入后手动刷新';
      this._log('warn', '房间列表加载失败', {
        message: error.message || String(error),
      });
      return [];
    }
  }

  async createRoom(name, maxPlayers) {
    const room = await request({
      method: 'POST',
      path: '/api/rooms',
      token: this.state.session.token,
      data: {
        name,
        max_players: maxPlayers || 2,
      },
    });
    this.state.currentRoom = room;
    this._log('info', '创建房间成功', room);
    await this.subscribeRoom(room.id);
    await this.refreshRooms();
    return room;
  }

  async getRoom(roomId) {
    return request({
      method: 'GET',
      path: `/api/rooms/${roomId}`,
    });
  }

  async joinRoom(roomId) {
    const room = await request({
      method: 'POST',
      path: `/api/rooms/${roomId}/join`,
      token: this.state.session.token,
      data: {},
    });
    this.state.currentRoom = room;
    await this.subscribeRoom(room.id);
    await this.refreshRooms();
    this._log('info', '加入房间成功', room);
    return room;
  }

  async leaveRoom(roomId) {
    const isCurrentRoom = this.state.currentRoom && this.state.currentRoom.id === roomId;
    if (isCurrentRoom) {
      this.unsubscribeRoom();
      this.resetGameState();
      this.state.currentRoom = null;
    }

    try {
      const result = await request({
        method: 'POST',
        path: `/api/rooms/${roomId}/leave`,
        token: this.state.session.token,
        data: {},
      });
      this._log('info', '离开房间成功', result);
      return result;
    } finally {
      this.refreshRooms().catch((error) => {
        this._log('warn', '离房后刷新房间失败', {
          message: error.message || String(error),
          roomId,
        });
      });
    }
  }

  async startGame(roomId) {
    const result = await request({
      method: 'POST',
      path: `/api/rooms/${roomId}/start`,
      token: this.state.session.token,
      data: {},
    });
    if (this.state.currentRoom && this.state.currentRoom.id === roomId) {
      this.state.currentRoom.status = 'playing';
    }
    this._log('info', '开始游戏请求已发送', result);
    return result;
  }

  async connectSocket() {
    this._setPhase('websocket');

    if (!this.state.session.token) {
      throw new Error('缺少 token，无法建立 WebSocket');
    }

    if (!this._socket) {
      this._socket = new MiniGameSocket({
        token: this.state.session.token,
        onStatus: (status, detail) => {
          this.state.socketStatus = status;
          this._log('info', `WebSocket 状态: ${status}`, detail || null);
        },
        onMessage: (payload) => {
          this.state.events.push(payload);
          if (this.state.events.length > 50) {
            this.state.events.shift();
          }
          this._handleSocketMessage(payload);
          this._log('info', '收到 WebSocket 消息', payload);
        },
      });
    }

    await this._socket.connect();
    this._socket.send({
      type: 'runtime_ping',
      data: {
        at: nowIso(),
        source: 'native-minigame-runtime',
      },
    });
    return true;
  }

  disconnectSocket() {
    if (!this._socket) {
      return;
    }

    this._socket.close();
    this.state.socketStatus = 'closed';
  }

  onEvent(eventType, handler) {
    if (!this._listeners.has(eventType)) {
      this._listeners.set(eventType, []);
    }
    this._listeners.get(eventType).push(handler);
  }

  offEvent(eventType, handler) {
    const handlers = this._listeners.get(eventType);
    if (!handlers) {
      return;
    }
    const index = handlers.indexOf(handler);
    if (index >= 0) {
      handlers.splice(index, 1);
    }
  }

  async subscribeRoom(roomId) {
    if (!roomId) {
      throw new Error('缺少 roomId，无法订阅房间');
    }

    if (!this._socket || this.state.socketStatus !== 'open') {
      await this.connectSocket();
    }

    this._socket.send({
      type: 'subscribe_room',
      data: {
        room_id: roomId,
      },
    });
    this.state.currentRoom = await this.getRoom(roomId);
    this._log('info', '已发送房间订阅请求', { roomId });
    return this.state.currentRoom;
  }

  unsubscribeRoom() {
    if (!this._socket || this.state.socketStatus !== 'open') {
      return;
    }

    this._socket.send({
      type: 'unsubscribe_room',
      data: {},
    });
    this._log('info', '已发送房间取消订阅请求');
  }

  setApiBaseUrl(url) {
    const normalized = config.setApiOverride(url);
    this.disconnectSocket();
    this._refreshConfig();
    this._log('info', '已更新 API 地址覆盖配置', {
      transportMode: this.state.transportMode,
      apiBaseUrl: normalized || this.state.apiBaseUrl,
      wsBaseUrl: this.state.wsBaseUrl,
    });
    return this.snapshot();
  }

  clearApiBaseUrlOverride() {
    config.setApiOverride('');
    this.disconnectSocket();
    this._refreshConfig();
    this._log('info', '已清除 API 地址覆盖配置', {
      transportMode: this.state.transportMode,
      apiBaseUrl: this.state.apiBaseUrl,
      wsBaseUrl: this.state.wsBaseUrl,
    });
    return this.snapshot();
  }

  setCloudContainerConfig(envId, service) {
    config.setCloudContainerConfig(envId, service);
    this.disconnectSocket();
    this._refreshConfig();
    this._log('info', '已更新云调用配置', {
      transportMode: this.state.transportMode,
      cloudContainer: this.state.cloudContainer,
    });
    return this.snapshot();
  }

  clearCloudContainerConfig() {
    config.clearCloudContainerConfig();
    this.disconnectSocket();
    this._refreshConfig();
    this._log('info', '已清除云调用配置', {
      transportMode: this.state.transportMode,
      cloudContainer: this.state.cloudContainer,
    });
    return this.snapshot();
  }

  logout() {
    this._stopRoomRefreshLoop();
    this._autoLeaveCurrentRoom('logout');
    this.disconnectSocket();
    this._clearSession();
    this.resetGameState();
    this.state.currentRoom = null;
    this.state.bootReady = false;
    this.state.bootPhase = 'idle';
    this._bootPromise = null;
    this._log('info', '已清除本地会话');
  }

  resetGameState() {
    this.state.game = {
      state: 'idle',
      countdown: 0,
      startData: null,
      lastFrame: null,
      result: null,
    };
  }

  _handleSocketMessage(payload) {
    const type = payload && payload.type;
    const data = payload && payload.data;

    this._emitEvent(type, payload);

    switch (type) {
      case 'room_subscribed':
        if (data && data.room_id) {
          this._refreshCurrentRoom(data.room_id);
        }
        break;
      case 'room_subscribe_failed':
        this._recordError('房间订阅失败');
        break;
      case 'player_joined':
      case 'player_left':
      case 'room_status_changed':
      case 'room_closed':
        if (this.state.currentRoom && this.state.currentRoom.id) {
          this._refreshCurrentRoom(this.state.currentRoom.id);
        }
        if (type === 'room_closed') {
          this.state.currentRoom = null;
          this.resetGameState();
        }
        this.refreshRooms().catch((error) => {
          this._recordError(error.message || String(error));
        });
        break;
      case 'game_start':
        this.state.game.state = 'started';
        this.state.game.startData = data || null;
        if (this.state.currentRoom) {
          this.state.currentRoom.status = 'playing';
        }
        break;
      case 'game_countdown':
        this.state.game.state = 'countdown';
        this.state.game.countdown = Number((data && data.count) || 0);
        break;
      case 'frame_data':
        this.state.game.state = 'running';
        this.state.game.lastFrame = data || null;
        break;
      case 'game_over':
      case 'game_result':
        this.state.game.state = 'finished';
        this.state.game.result = data || null;
        if (this.state.currentRoom && this.state.currentRoom.id) {
          this._refreshCurrentRoom(this.state.currentRoom.id);
        }
        this.refreshRooms().catch((error) => {
          this._recordError(error.message || String(error));
        });
        break;
      case 'room_unsubscribed':
        this.state.currentRoom = null;
        this.resetGameState();
        break;
      default:
        break;
    }
  }

  _refreshCurrentRoom(roomId) {
    this.getRoom(roomId)
      .then((room) => {
        this.state.currentRoom = room;
      })
      .catch((error) => {
        if (error && error.statusCode === 404) {
          this.state.currentRoom = null;
          this.resetGameState();
          return;
        }
        this._recordError(error.message || String(error));
      });
  }

  _prefetchRooms() {
    this.refreshRooms().catch((error) => {
      this._log('warn', '后台预加载房间失败', {
        message: error.message || String(error),
      });
    });
  }

  _ensureRoomRefreshLoop() {
    if (this._roomRefreshTimer) {
      return;
    }

    this._roomRefreshTimer = setInterval(() => {
      this._autoRefreshRoomState();
    }, 4000);
  }

  _stopRoomRefreshLoop() {
    if (!this._roomRefreshTimer) {
      return;
    }
    clearInterval(this._roomRefreshTimer);
    this._roomRefreshTimer = null;
  }

  _autoRefreshRoomState() {
    if (this._roomRefreshInFlight || !this.state.bootReady) {
      return;
    }

    this._roomRefreshInFlight = true;
    const tasks = [this.refreshRooms()];
    if (this.state.currentRoom && this.state.currentRoom.id) {
      tasks.push(this.getRoom(this.state.currentRoom.id).then((room) => {
        this.state.currentRoom = room;
      }).catch((error) => {
        if (error && error.statusCode === 404) {
          this.state.currentRoom = null;
          this.resetGameState();
          return;
        }
        throw error;
      }));
    }

    Promise.all(tasks)
      .catch((error) => {
        this._log('warn', '自动刷新房间状态失败', {
          message: error.message || String(error),
        });
      })
      .finally(() => {
        this._roomRefreshInFlight = false;
      });
  }

  _autoLeaveCurrentRoom(source) {
    const currentRoom = this.state.currentRoom;
    if (!currentRoom || !currentRoom.id) {
      return;
    }

    const gameState = this.state.game && this.state.game.state;
    if (gameState && gameState !== 'idle' && gameState !== 'finished') {
      return;
    }

    this.leaveRoom(currentRoom.id).catch((error) => {
      this._log('warn', `自动退出房间失败: ${source}`, {
        message: error.message || String(error),
        roomId: currentRoom.id,
      });
    });
  }

  _emitEvent(eventType, payload) {
    const handlers = this._listeners.get(eventType);
    if (!handlers || handlers.length === 0) {
      return;
    }

    handlers.slice().forEach((handler) => {
      try {
        handler(payload);
      } catch (error) {
        this._recordError(error.message || String(error));
      }
    });
  }

  snapshot() {
    return JSON.parse(JSON.stringify(this.state));
  }
}

const runtime = new MiniGameRuntime();

if (typeof GameGlobal !== 'undefined') {
  GameGlobal.__MINI_RUNTIME__ = runtime;
}

module.exports = runtime;
