import { fpMul, fpDiv, fpClamp, fpDistance } from '../math/FixedPoint';
import { GameConfig } from './GameConfig';
import { PlayerInput } from '../models/ApiTypes';

export enum PlayerState {
    Idle = 'idle',
    Moving = 'moving',
    AttackStartup = 'attack_startup',
    AttackActive = 'attack_active',
    AttackRecovery = 'attack_recovery',
    Dodging = 'dodging',
    Blocking = 'blocking',
    Stunned = 'stunned',
    Dead = 'dead',
}

export class PlayerEntity {
    playerId: number;
    posX: number = 0;
    posY: number = 0;
    facingRight: boolean = true;
    hp: number;
    state: PlayerState = PlayerState.Idle;
    stateFrames: number = 0;
    isInvincible: boolean = false;

    currentAttack: typeof GameConfig.ATTACK_SLASH | null = null;
    blockStartFrame: number = -1;

    damageDealt: number = 0;
    damageTaken: number = 0;
    kills: number = 0;
    deathFrame: number = -1;

    constructor(playerId: number, spawnX: number, spawnY: number, hp: number) {
        this.playerId = playerId;
        this.posX = spawnX;
        this.posY = spawnY;
        this.hp = hp;
    }

    get isAlive(): boolean {
        return this.state !== PlayerState.Dead;
    }

    applyInput(input: PlayerInput, currentFrame: number): void {
        if (this.state === PlayerState.Dead) return;

        for (const action of input.actions) {
            switch (action) {
                case 'attack':
                    this._tryAttack(currentFrame);
                    break;
                case 'dodge':
                    this._tryDodge();
                    break;
                case 'block':
                    this._tryBlock(currentFrame);
                    break;
            }
        }

        if (this._canMove() && (input.move_x !== 0 || input.move_y !== 0)) {
            this.state = PlayerState.Moving;
            this.stateFrames = 0;
            if (input.move_x > 0) this.facingRight = true;
            else if (input.move_x < 0) this.facingRight = false;
        } else if (this._canMove() && this.state === PlayerState.Moving) {
            this.state = PlayerState.Idle;
            this.stateFrames = 0;
        }
    }

    updateMovement(input: PlayerInput): void {
        if (this.state === PlayerState.Dead) return;

        if (this.state === PlayerState.Moving && (input.move_x !== 0 || input.move_y !== 0)) {
            const len = fpDistance(input.move_x, input.move_y);
            if (len > 0) {
                const dx = fpMul(fpDiv(input.move_x, len), GameConfig.MOVE_SPEED);
                const dy = fpMul(fpDiv(input.move_y, len), GameConfig.MOVE_SPEED);
                this.posX += dx;
                this.posY += dy;
            }
        } else if (this.state === PlayerState.Dodging) {
            const dodgeDx = this.facingRight ? GameConfig.DODGE_SPEED : -GameConfig.DODGE_SPEED;
            this.posX += dodgeDx;
        }

        this.posX = fpClamp(
            this.posX,
            GameConfig.PLAYER_HURTBOX.halfWidth,
            GameConfig.MAP_WIDTH - GameConfig.PLAYER_HURTBOX.halfWidth,
        );
        this.posY = fpClamp(
            this.posY,
            GameConfig.PLAYER_HURTBOX.halfHeight,
            GameConfig.MAP_HEIGHT - GameConfig.PLAYER_HURTBOX.halfHeight,
        );
    }

    updateState(): void {
        this.stateFrames++;

        switch (this.state) {
            case PlayerState.AttackStartup:
                if (this.stateFrames >= this.currentAttack!.startupFrames) {
                    this.state = PlayerState.AttackActive;
                    this.stateFrames = 0;
                }
                break;
            case PlayerState.AttackActive:
                if (this.stateFrames >= this.currentAttack!.activeFrames) {
                    this.state = PlayerState.AttackRecovery;
                    this.stateFrames = 0;
                }
                break;
            case PlayerState.AttackRecovery:
                if (this.stateFrames >= this.currentAttack!.recoveryFrames) {
                    this.state = PlayerState.Idle;
                    this.stateFrames = 0;
                    this.currentAttack = null;
                }
                break;
            case PlayerState.Dodging:
                this.isInvincible = this.stateFrames <= GameConfig.IFRAME_DURATION;
                if (this.stateFrames >= GameConfig.DODGE_DURATION) {
                    this.state = PlayerState.Idle;
                    this.stateFrames = 0;
                    this.isInvincible = false;
                }
                break;
            case PlayerState.Stunned:
                if (this.stateFrames >= GameConfig.PARRY_STUN_FRAMES) {
                    this.state = PlayerState.Idle;
                    this.stateFrames = 0;
                }
                break;
            case PlayerState.Blocking:
                break;
        }
    }

    takeDamage(damage: number, currentFrame: number): number {
        if (this.state === PlayerState.Dead || this.isInvincible) return 0;

        let actualDamage = damage;
        let wasParried = false;

        if (this.state === PlayerState.Blocking) {
            if (currentFrame - this.blockStartFrame < GameConfig.PARRY_WINDOW_FRAMES) {
                wasParried = true;
                actualDamage = 0;
            } else {
                actualDamage = Math.floor(damage * (1 - GameConfig.BLOCK_DAMAGE_REDUCTION));
            }
        }

        this.hp -= actualDamage;
        this.damageTaken += actualDamage;

        if (this.hp <= 0) {
            this.hp = 0;
            this.state = PlayerState.Dead;
            this.deathFrame = currentFrame;
        }

        return wasParried ? -1 : actualDamage;
    }

    stopBlocking(): void {
        if (this.state === PlayerState.Blocking) {
            this.state = PlayerState.Idle;
            this.stateFrames = 0;
        }
    }

    private _canMove(): boolean {
        return this.state === PlayerState.Idle || this.state === PlayerState.Moving;
    }

    private _canAct(): boolean {
        return this.state === PlayerState.Idle || this.state === PlayerState.Moving;
    }

    private _tryAttack(_currentFrame: number): void {
        if (!this._canAct()) return;
        this.state = PlayerState.AttackStartup;
        this.stateFrames = 0;
        this.currentAttack = GameConfig.ATTACK_SLASH;
    }

    private _tryDodge(): void {
        if (!this._canAct()) return;
        this.state = PlayerState.Dodging;
        this.stateFrames = 0;
        this.isInvincible = true;
    }

    private _tryBlock(currentFrame: number): void {
        if (!this._canAct()) return;
        this.state = PlayerState.Blocking;
        this.stateFrames = 0;
        this.blockStartFrame = currentFrame;
    }
}
