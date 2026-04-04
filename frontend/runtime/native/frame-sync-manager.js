'use strict';

class FrameSyncManager {
  constructor(runtime, gameWorld, inputManager) {
    this._runtime = runtime;
    this._gameWorld = gameWorld;
    this._inputManager = inputManager;
    this._localPlayerId = 0;
    this._isRunning = false;
    this._confirmedFrame = -1;
    this._frameBuffer = [];
    this._eventCallbacks = new Map();
    this._lastSentFrame = -1;

    this._onFrameData = this._onFrameData.bind(this);
    this._onGameOver = this._onGameOver.bind(this);
    this._onGameResult = this._onGameResult.bind(this);
  }

  init(startData, localPlayerId) {
    this._localPlayerId = localPlayerId;
    this._isRunning = false;
    this._confirmedFrame = -1;
    this._frameBuffer = [];
    this._lastSentFrame = -1;
    this._gameWorld.init(startData, localPlayerId);
    this._runtime.onEvent('frame_data', this._onFrameData);
    this._runtime.onEvent('game_over', this._onGameOver);
    this._runtime.onEvent('game_result', this._onGameResult);
  }

  start() {
    this._isRunning = true;
  }

  stop() {
    this._isRunning = false;
  }

  destroy() {
    this.stop();
    this._runtime.offEvent('frame_data', this._onFrameData);
    this._runtime.offEvent('game_over', this._onGameOver);
    this._runtime.offEvent('game_result', this._onGameResult);
    this._eventCallbacks.clear();
  }

  on(eventType, callback) {
    if (!this._eventCallbacks.has(eventType)) {
      this._eventCallbacks.set(eventType, []);
    }
    this._eventCallbacks.get(eventType).push(callback);
  }

  update() {
    if (!this._isRunning) {
      return;
    }
    this._sendLocalInput();
    this._processFrameBuffer();
  }

  _sendLocalInput() {
    const nextFrameId = this._confirmedFrame + 1;
    if (nextFrameId === this._lastSentFrame) {
      return;
    }
    this._lastSentFrame = nextFrameId;

    this._runtime._socket.send({
      type: 'frame_input',
      data: {
        frame_id: nextFrameId,
        player_id: this._localPlayerId,
        move_x: this._inputManager.moveX,
        move_y: this._inputManager.moveY,
        actions: this._inputManager.consumeActions(),
      },
    });
  }

  _processFrameBuffer() {
    this._frameBuffer.sort((a, b) => a.frame_id - b.frame_id);

    while (this._frameBuffer.length > 0) {
      const next = this._frameBuffer[0];
      if (next.frame_id === this._confirmedFrame + 1) {
        this._frameBuffer.shift();
        this._confirmedFrame = next.frame_id;
        this._gameWorld.tick(next);
        this._emit('frame', next);

        this._gameWorld.consumeEvents().forEach((event) => {
          if (event.type === 'game_over') {
            this._emit('game_over', event.data);
          } else if (event.type === 'death') {
            if (event.data.deadId === this._localPlayerId) {
              this._runtime._socket.send({
                type: 'player_dead',
                data: {
                  killer_id: event.data.killerId,
                  frame_id: event.data.frame,
                },
              });
            }
            this._emit('player_dead', event.data);
          } else if (event.type === 'hit') {
            this._emit('hit', event.data);
          } else if (event.type === 'parry') {
            this._emit('parry', event.data);
          }
        });
      } else if (next.frame_id <= this._confirmedFrame) {
        this._frameBuffer.shift();
      } else {
        break;
      }
    }
  }

  _onFrameData(event) {
    if (event && event.data) {
      this._frameBuffer.push(event.data);
      if (!this._isRunning) {
        this.start();
      }
    }
  }

  _onGameOver(event) {
    this._isRunning = false;
    this._emit('game_over', event && event.data ? event.data : null);
  }

  _onGameResult(event) {
    this._emit('game_result', event && event.data ? event.data : null);
  }

  _emit(eventType, payload) {
    const handlers = this._eventCallbacks.get(eventType);
    if (!handlers) {
      return;
    }
    handlers.forEach((handler) => handler(payload));
  }
}

module.exports = {
  FrameSyncManager,
};
