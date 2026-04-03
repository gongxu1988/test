import { WebSocketManager } from '../managers/WebSocketManager';
import { InputManager } from './InputManager';
import { GameWorld } from './GameWorld';
import { FrameData, PlayerInput, GameStartData } from '../models/ApiTypes';

export type FrameSyncEventType = 'game_start' | 'countdown' | 'frame' | 'game_over' | 'game_result' | 'player_dead' | 'hit' | 'parry';

export class FrameSyncManager {
    private _gameWorld: GameWorld;
    private _localPlayerId: number = 0;
    private _isRunning: boolean = false;
    private _confirmedFrame: number = -1;
    private _frameBuffer: FrameData[] = [];
    private _eventCallbacks: Map<string, Function[]> = new Map();

    private _onFrameDataCb: ((event: any) => void) | null = null;
    private _onGameOverCb: ((event: any) => void) | null = null;
    private _onGameResultCb: ((event: any) => void) | null = null;
    private _onPlayerDeadCb: ((event: any) => void) | null = null;

    constructor(gameWorld: GameWorld) {
        this._gameWorld = gameWorld;
    }

    get isRunning(): boolean { return this._isRunning; }
    get confirmedFrame(): number { return this._confirmedFrame; }
    get gameWorld(): GameWorld { return this._gameWorld; }

    init(startData: GameStartData, localPlayerId: number): void {
        this._localPlayerId = localPlayerId;
        this._isRunning = false;
        this._confirmedFrame = -1;
        this._frameBuffer = [];
        this._gameWorld.init(startData, localPlayerId);
        this._registerWebSocketListeners();
    }

    start(): void {
        this._isRunning = true;
    }

    stop(): void {
        this._isRunning = false;
        this._unregisterWebSocketListeners();
    }

    update(): void {
        if (!this._isRunning) return;
        this._sendLocalInput();
        this._processFrameBuffer();
    }

    on(event: FrameSyncEventType, cb: Function): void {
        if (!this._eventCallbacks.has(event)) this._eventCallbacks.set(event, []);
        this._eventCallbacks.get(event)!.push(cb);
    }

    off(event: FrameSyncEventType, cb: Function): void {
        const cbs = this._eventCallbacks.get(event);
        if (!cbs) return;
        const idx = cbs.indexOf(cb);
        if (idx !== -1) cbs.splice(idx, 1);
    }

    destroy(): void {
        this.stop();
        this._eventCallbacks.clear();
    }

    private _sendLocalInput(): void {
        const actions = InputManager.instance.consumeActions();
        const input: PlayerInput = {
            frame_id: this._confirmedFrame + 1,
            player_id: this._localPlayerId,
            move_x: InputManager.instance.moveX,
            move_y: InputManager.instance.moveY,
            actions: actions,
        };
        WebSocketManager.instance.send({ type: 'frame_input', data: input });
    }

    private _processFrameBuffer(): void {
        this._frameBuffer.sort((a, b) => a.frame_id - b.frame_id);

        while (this._frameBuffer.length > 0) {
            const next = this._frameBuffer[0];
            if (next.frame_id === this._confirmedFrame + 1) {
                this._frameBuffer.shift();
                this._confirmedFrame = next.frame_id;
                this._gameWorld.tick(next);
                this._emit('frame', next);

                const worldEvents = this._gameWorld.consumeEvents();
                for (const we of worldEvents) {
                    if (we.type === 'game_over') {
                        this._emit('game_over', we.data);
                    } else if (we.type === 'death') {
                        if (we.data.deadId === this._localPlayerId) {
                            WebSocketManager.instance.send({
                                type: 'player_dead',
                                data: { killer_id: we.data.killerId, frame_id: we.data.frame },
                            });
                        }
                        this._emit('player_dead', we.data);
                    } else if (we.type === 'hit') {
                        this._emit('hit', we.data);
                    } else if (we.type === 'parry') {
                        this._emit('parry', we.data);
                    }
                }
            } else if (next.frame_id <= this._confirmedFrame) {
                this._frameBuffer.shift();
            } else {
                break;
            }
        }
    }

    private _registerWebSocketListeners(): void {
        const ws = WebSocketManager.instance;

        this._onFrameDataCb = (event: any) => {
            if (event.data) {
                this._frameBuffer.push(event.data as FrameData);
            }
        };
        this._onGameOverCb = (event: any) => {
            this._isRunning = false;
            this._emit('game_over', event.data);
        };
        this._onGameResultCb = (event: any) => {
            this._emit('game_result', event.data);
        };
        this._onPlayerDeadCb = (_event: any) => {
            // Server broadcast of other player deaths — handled by GameWorld tick
        };

        ws.on('frame_data', this._onFrameDataCb);
        ws.on('game_over', this._onGameOverCb);
        ws.on('game_result', this._onGameResultCb);
        ws.on('player_dead', this._onPlayerDeadCb);
    }

    private _unregisterWebSocketListeners(): void {
        const ws = WebSocketManager.instance;
        if (this._onFrameDataCb) ws.off('frame_data', this._onFrameDataCb);
        if (this._onGameOverCb) ws.off('game_over', this._onGameOverCb);
        if (this._onGameResultCb) ws.off('game_result', this._onGameResultCb);
        if (this._onPlayerDeadCb) ws.off('player_dead', this._onPlayerDeadCb);
    }

    private _emit(event: string, data: any): void {
        const cbs = this._eventCallbacks.get(event);
        if (!cbs) return;
        for (const cb of cbs) cb(data);
    }
}
