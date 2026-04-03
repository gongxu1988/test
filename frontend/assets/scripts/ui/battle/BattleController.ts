import { _decorator, Component, Node } from 'cc';
import { GameWorld } from '../../game/GameWorld';
import { FrameSyncManager } from '../../game/FrameSyncManager';
import { InputManager } from '../../game/InputManager';
import { fpToFloat } from '../../math/FixedPoint';
import { GameStartData } from '../../models/ApiTypes';
import { WebSocketManager } from '../../managers/WebSocketManager';
import { SceneManager } from '../../managers/SceneManager';
import { HUDController } from './HUDController';
import { CountdownOverlay } from './CountdownOverlay';
import { DeathOverlay } from './DeathOverlay';
import { ResultPanel } from './ResultPanel';
const { ccclass, property } = _decorator;

enum BattleState { Loading, Countdown, Playing, GameOver, Result }

@ccclass('BattleController')
export class BattleController extends Component {
    @property(HUDController) hudController: HUDController = null!;
    @property(CountdownOverlay) countdownOverlay: CountdownOverlay = null!;
    @property(DeathOverlay) deathOverlay: DeathOverlay = null!;
    @property(ResultPanel) resultPanel: ResultPanel = null!;
    @property(Node) reconnectOverlay: Node = null!;

    private _gameWorld: GameWorld | null = null;
    private _frameSyncManager: FrameSyncManager | null = null;
    private _state: BattleState = BattleState.Loading;
    private _localPlayerId: number = 0;

    private _onGameStartCb: ((event: any) => void) | null = null;
    private _onCountdownCb: ((event: any) => void) | null = null;

    onLoad() {
        const startData: GameStartData | undefined = (window as any).__gameStartData;
        this._localPlayerId = (window as any).__localPlayerId || 0;

        if (!startData) {
            this._waitForGameStart();
            return;
        }

        delete (window as any).__gameStartData;
        this._initBattle(startData);
    }

    private _waitForGameStart(): void {
        this._state = BattleState.Loading;

        this._onGameStartCb = (event: any) => {
            if (event.data) {
                this._initBattle(event.data as GameStartData);
            }
        };
        WebSocketManager.instance.on('game_start', this._onGameStartCb);

        this._onCountdownCb = (_event: any) => {};
        WebSocketManager.instance.on('game_countdown', this._onCountdownCb);
    }

    private _initBattle(startData: GameStartData): void {
        this._gameWorld = new GameWorld();
        this._frameSyncManager = new FrameSyncManager(this._gameWorld);
        this._frameSyncManager.init(startData, this._localPlayerId);

        const playerIds = startData.players.map(p => p.id);
        this.hudController.initHUD(this._localPlayerId, playerIds);

        this._frameSyncManager.on('game_over', this._onGameOver.bind(this));
        this._frameSyncManager.on('game_result', this._onGameResult.bind(this));
        this._frameSyncManager.on('player_dead', this._onPlayerDead.bind(this));
        this._frameSyncManager.on('frame', this._onFrame.bind(this));
        this._frameSyncManager.on('hit', this._onHit.bind(this));
        this._frameSyncManager.on('parry', this._onParry.bind(this));

        this.deathOverlay.hide();
        this.resultPanel.hide();
        this.reconnectOverlay.active = false;

        this._state = BattleState.Countdown;
        this.countdownOverlay.show(() => {
            this._state = BattleState.Playing;
            this._frameSyncManager!.start();
        });
    }

    update(_dt: number) {
        if (this._state !== BattleState.Playing) return;
        if (!this._frameSyncManager || !this._gameWorld) return;

        this._frameSyncManager.update();

        if (!WebSocketManager.instance.isConnected) {
            this.reconnectOverlay.active = true;
        } else {
            this.reconnectOverlay.active = false;
        }
    }

    private _onFrame(_frameData: any): void {
        if (!this._gameWorld) return;

        const playerHPs = new Map<number, number>();
        for (const entity of this._gameWorld.getAllEntities()) {
            playerHPs.set(entity.playerId, entity.hp);
        }
        this.hudController.updateFrame(this._gameWorld.logicFrame, playerHPs);
    }

    private _onHit(hitData: any): void {
        if (!this._gameWorld) return;
        const target = this._gameWorld.getEntity(hitData.targetId);
        if (target) {
            const type = hitData.blocked ? 'blocked' : 'normal';
            this.hudController.showDamage(hitData.targetId, hitData.damage, target.posX, target.posY, type);
        }
    }

    private _onParry(parryData: any): void {
        if (!this._gameWorld) return;
        const target = this._gameWorld.getEntity(parryData.targetId);
        if (target) {
            this.hudController.showDamage(parryData.targetId, 0, target.posX, target.posY, 'critical');
        }
    }

    private _onPlayerDead(data: any): void {
        if (data.deadId === this._localPlayerId) {
            this.deathOverlay.show();
        }
    }

    private _onGameOver(_data: any): void {
        this._state = BattleState.GameOver;
        if (this._frameSyncManager) {
            this._frameSyncManager.stop();
        }
        InputManager.instance.reset();

        if (this._gameWorld) {
            const results = this._gameWorld.getResults();
            this._showResult(results.winnerId, results.players);
        }
    }

    private _onGameResult(_data: any): void {
        // Server result (backup — normally uses local deterministic result)
    }

    private _showResult(winnerId: number | null, players: any[]): void {
        this._state = BattleState.Result;
        this.deathOverlay.hide();
        this.resultPanel.show(winnerId, players, this._localPlayerId);
    }

    onDestroy() {
        if (this._frameSyncManager) {
            this._frameSyncManager.destroy();
        }
        if (this._onGameStartCb) {
            WebSocketManager.instance.off('game_start', this._onGameStartCb);
        }
        if (this._onCountdownCb) {
            WebSocketManager.instance.off('game_countdown', this._onCountdownCb);
        }
        InputManager.instance.reset();
    }
}
