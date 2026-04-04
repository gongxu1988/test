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
      socketStatus: 'idle',
      events: [],
      logs: [],
      lastError: '',
    };
    this._socket = null;
    this._bootPromise = null;
    this._lifecycleBound = false;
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

    this._initCloud();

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

    if (this.state.transportMode === 'cloud-container') {
      this._log('info', '当前使用 wx.cloud 云调用链路，无需域名白名单', {
        cloudContainer: this.state.cloudContainer,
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

    await this.refreshRooms();
    await this.connectSocket();

    this._setPhase('ready');
    this._toast('链路已接通', 'success');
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

  _initCloud() {
    const wxApi = getWx();
    if (!wxApi || !wxApi.cloud || !wxApi.cloud.init) {
      if (this.state.transportMode === 'cloud-container') {
        this._log('warn', '已配置云调用，但当前环境不支持 wx.cloud，调用可能失败');
      }
      return;
    }

    try {
      wxApi.cloud.init({
        env: this.state.cloudContainer.envId || undefined,
        traceUser: true,
      });
      this._log('info', 'wx.cloud 初始化完成', this.state.cloudContainer);
    } catch (error) {
      this._log('warn', 'wx.cloud 初始化失败', { error: error.message });
    }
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
    const rooms = await request({
      method: 'GET',
      path: '/api/rooms',
      query: Object.assign({ page: 1, page_size: 20 }, query || {}),
    });
    this.state.rooms = Array.isArray(rooms) ? rooms : [];
    this._log('info', '房间列表已刷新', { count: this.state.rooms.length });
    return this.state.rooms;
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
    this._log('info', '创建房间成功', room);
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
    this._log('info', '加入房间成功', room);
    return room;
  }

  async leaveRoom(roomId) {
    const result = await request({
      method: 'POST',
      path: `/api/rooms/${roomId}/leave`,
      token: this.state.session.token,
      data: {},
    });
    this._log('info', '离开房间成功', result);
    return result;
  }

  async startGame(roomId) {
    const result = await request({
      method: 'POST',
      path: `/api/rooms/${roomId}/start`,
      token: this.state.session.token,
      data: {},
    });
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
    this._initCloud();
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
    this._initCloud();
    this._log('info', '已清除云调用配置', {
      transportMode: this.state.transportMode,
      cloudContainer: this.state.cloudContainer,
    });
    return this.snapshot();
  }

  logout() {
    this.disconnectSocket();
    this._clearSession();
    this._log('info', '已清除本地会话');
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
