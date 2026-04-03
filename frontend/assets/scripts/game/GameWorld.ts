import { PlayerEntity, PlayerState } from './PlayerEntity';
import { CombatSystem, HitResult } from './CombatSystem';
import { GameConfig } from './GameConfig';
import { DeterministicRNG } from '../math/DeterministicRNG';
import { FrameData, PlayerInput, GameStartData } from '../models/ApiTypes';

export type GameWorldEventType = 'hit' | 'parry' | 'death' | 'game_over';

export interface GameWorldEvent {
    type: GameWorldEventType;
    data: any;
}

export class GameWorld {
    private _entities: Map<number, PlayerEntity> = new Map();
    private _rng: DeterministicRNG;
    private _logicFrame: number = 0;
    private _localPlayerId: number = 0;
    private _events: GameWorldEvent[] = [];
    private _isGameOver: boolean = false;
    private _gameOverReason: string = '';

    constructor() {
        this._rng = new DeterministicRNG(0);
    }

    init(startData: GameStartData, localPlayerId: number): void {
        this._rng = new DeterministicRNG(startData.seed);
        this._localPlayerId = localPlayerId;
        this._logicFrame = 0;
        this._isGameOver = false;
        this._gameOverReason = '';
        this._entities.clear();
        this._events = [];

        for (const p of startData.players) {
            const entity = new PlayerEntity(p.id, p.spawn_x, p.spawn_y, GameConfig.PLAYER_HP);
            this._entities.set(p.id, entity);
        }
    }

    get logicFrame(): number { return this._logicFrame; }
    get isGameOver(): boolean { return this._isGameOver; }
    get gameOverReason(): string { return this._gameOverReason; }
    get rng(): DeterministicRNG { return this._rng; }
    get localPlayer(): PlayerEntity | undefined { return this._entities.get(this._localPlayerId); }

    getEntity(playerId: number): PlayerEntity | undefined {
        return this._entities.get(playerId);
    }

    getAllEntities(): PlayerEntity[] {
        return Array.from(this._entities.values());
    }

    consumeEvents(): GameWorldEvent[] {
        const events = this._events;
        this._events = [];
        return events;
    }

    tick(frameData: FrameData): void {
        if (this._isGameOver) return;

        for (const input of frameData.inputs) {
            const entity = this._entities.get(input.player_id);
            if (!entity || !entity.isAlive) continue;

            if (entity.state === PlayerState.Blocking && !input.actions.includes('block')) {
                entity.stopBlocking();
            }

            entity.applyInput(input, this._logicFrame);
        }

        for (const input of frameData.inputs) {
            const entity = this._entities.get(input.player_id);
            if (!entity || !entity.isAlive) continue;
            entity.updateMovement(input);
        }

        for (const entity of this._entities.values()) {
            if (entity.isAlive) {
                entity.updateState();
            }
        }

        const aliveEntities = this.getAllEntities().filter(e => e.isAlive);
        const hitResults: HitResult[] = CombatSystem.resolveAttacks(aliveEntities, this._logicFrame);

        for (const hit of hitResults) {
            if (hit.parried) {
                this._events.push({ type: 'parry', data: hit });
            } else {
                this._events.push({ type: 'hit', data: hit });
            }
            const target = this._entities.get(hit.targetId);
            if (target && !target.isAlive) {
                this._events.push({
                    type: 'death',
                    data: { deadId: hit.targetId, killerId: hit.attackerId, frame: this._logicFrame },
                });
            }
        }

        const aliveCount = this.getAllEntities().filter(e => e.isAlive).length;
        if (aliveCount <= 1) {
            this._isGameOver = true;
            this._gameOverReason = 'last_survivor';
            this._events.push({ type: 'game_over', data: { reason: 'last_survivor' } });
        } else if (this._logicFrame >= GameConfig.MAX_FRAMES - 1) {
            this._isGameOver = true;
            this._gameOverReason = 'timeout';
            this._events.push({ type: 'game_over', data: { reason: 'timeout' } });
        }

        this._logicFrame++;
    }

    getResults(): {
        winnerId: number | null;
        players: Array<{
            playerId: number;
            rank: number;
            damageDealt: number;
            damageTaken: number;
            survivalTime: number;
            kills: number;
        }>;
    } {
        const entities = this.getAllEntities();
        entities.sort((a, b) => {
            if (a.isAlive && !b.isAlive) return -1;
            if (!a.isAlive && b.isAlive) return 1;
            if (a.isAlive && b.isAlive) return b.hp - a.hp;
            return b.deathFrame - a.deathFrame;
        });

        const players = entities.map((e, i) => ({
            playerId: e.playerId,
            rank: i + 1,
            damageDealt: e.damageDealt,
            damageTaken: e.damageTaken,
            survivalTime: e.isAlive ? this._logicFrame : e.deathFrame,
            kills: e.kills,
        }));

        const alive = entities.filter(e => e.isAlive);
        let winnerId: number | null = null;
        if (alive.length === 1) {
            winnerId = alive[0].playerId;
        } else if (alive.length > 1) {
            const maxHp = Math.max(...alive.map(e => e.hp));
            const topPlayers = alive.filter(e => e.hp === maxHp);
            winnerId = topPlayers.length === 1 ? topPlayers[0].playerId : null;
        }

        return { winnerId, players };
    }
}
