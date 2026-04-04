'use strict';

const config = require('./config');

function getWx() {
  return typeof wx !== 'undefined' ? wx : null;
}

class MiniGameSocket {
  constructor(options) {
    this._token = options.token;
    this._path = options.path || '/ws';
    this._onStatus = options.onStatus || function noop() {};
    this._onMessage = options.onMessage || function noop() {};
    this._socketTask = null;
    this._connectPromise = null;
  }

  connect() {
    if (this._connectPromise) {
      return this._connectPromise;
    }

    const wxApi = getWx();
    if (!wxApi || !wxApi.connectSocket) {
      return Promise.reject(new Error('wx.connectSocket 不可用'));
    }

    const baseUrl = config.getWebSocketBaseUrl();
    const socketUrl = `${baseUrl}${this._path}?token=${encodeURIComponent(this._token)}`;

    this._connectPromise = new Promise((resolve, reject) => {
      let settled = false;

      this._socketTask = wxApi.connectSocket({
        url: socketUrl,
        timeout: 8000,
      });

      this._onStatus('connecting');

      this._socketTask.onOpen(() => {
        settled = true;
        this._onStatus('open');
        resolve();
      });

      this._socketTask.onMessage((res) => {
        let payload = res.data;
        if (typeof payload === 'string') {
          try {
            payload = JSON.parse(payload);
          } catch (error) {
            payload = { type: 'raw', data: res.data, parseError: error.message };
          }
        }
        this._onMessage(payload);
      });

      this._socketTask.onError((err) => {
        this._onStatus('error', err);
        if (!settled) {
          reject(new Error((err && err.errMsg) || 'WebSocket 连接失败'));
        }
      });

      this._socketTask.onClose((res) => {
        this._onStatus('closed', res);
        this._connectPromise = null;
        this._socketTask = null;
      });
    });

    return this._connectPromise;
  }

  send(payload) {
    if (!this._socketTask) {
      throw new Error('WebSocket 尚未连接');
    }

    this._socketTask.send({
      data: JSON.stringify(payload),
    });
  }

  close() {
    if (!this._socketTask) {
      return;
    }

    this._socketTask.close({
      code: 1000,
      reason: 'runtime shutdown',
    });
    this._socketTask = null;
    this._connectPromise = null;
  }
}

module.exports = {
  MiniGameSocket,
};
