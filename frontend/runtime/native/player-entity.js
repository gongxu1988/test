'use strict';

const { fpMul, fpDiv, fpClamp, fpDistance } = require('./fixed-point');
const { GameConfig } = require('./game-config');

const PlayerState = {
  Idle: 'idle',
  Moving: 'moving',
  Jumping: 'jumping',
  AttackStartup: 'attack_startup',
  AttackActive: 'attack_active',
  AttackRecovery: 'attack_recovery',
  Dodging: 'dodging',
  Blocking: 'blocking',
  Stunned: 'stunned',
  Dead: 'dead',
};

class PlayerEntity {
  constructor(playerId, spawnX, spawnY, hp) {
    this.playerId = playerId;
    this.posX = spawnX;
    this.posY = spawnY;
    this.facingRight = true;
    this.hp = hp;
    this.state = PlayerState.Idle;
    this.stateFrames = 0;
    this.isInvincible = false;
    this.currentAttack = null;
    this.blockStartFrame = -1;
    this.damageDealt = 0;
    this.damageTaken = 0;
    this.kills = 0;
    this.deathFrame = -1;
    this.jumpVectorX = 0;
    this.jumpVectorY = 0;
    this._lastMoveActive = false;
  }

  get isAlive() {
    return this.state !== PlayerState.Dead;
  }

  applyInput(input, currentFrame) {
    if (this.state === PlayerState.Dead) {
      return;
    }

    const moveX = input && input.move_x ? input.move_x : 0;
    const moveY = input && input.move_y ? input.move_y : 0;
    this._lastMoveActive = moveX !== 0 || moveY !== 0;

    (input.actions || []).forEach((action) => {
      switch (action) {
        case 'attack':
        case 'weapon':
          this._tryAttack();
          break;
        case 'jump':
          this._tryJump(moveX, moveY);
          break;
        case 'dodge':
          this._tryDodge();
          break;
        case 'block':
          this._tryBlock(currentFrame);
          break;
        default:
          break;
      }
    });

    if (this._canMove() && this._lastMoveActive) {
      this.state = PlayerState.Moving;
      this.stateFrames = 0;
      if (moveX > 0) {
        this.facingRight = true;
      } else if (moveX < 0) {
        this.facingRight = false;
      }
    } else if (this._canMove() && this.state === PlayerState.Moving) {
      this.state = PlayerState.Idle;
      this.stateFrames = 0;
    }
  }

  updateMovement(input) {
    if (this.state === PlayerState.Dead) {
      return;
    }

    if (this.state === PlayerState.Moving && (input.move_x !== 0 || input.move_y !== 0)) {
      const len = fpDistance(input.move_x, input.move_y);
      if (len > 0) {
        const dx = fpMul(fpDiv(input.move_x, len), GameConfig.MOVE_SPEED);
        const dy = fpMul(fpDiv(input.move_y, len), GameConfig.MOVE_SPEED);
        this.posX += dx;
        this.posY += dy;
      }
    } else if (this.state === PlayerState.Jumping) {
      this.posX += fpMul(this.jumpVectorX, GameConfig.JUMP_SPEED);
      this.posY += fpMul(this.jumpVectorY, GameConfig.JUMP_SPEED);
    } else if (this.state === PlayerState.Dodging) {
      this.posX += this.facingRight ? GameConfig.DODGE_SPEED : -GameConfig.DODGE_SPEED;
    }

    this.posX = fpClamp(this.posX, GameConfig.PLAYER_HURTBOX.halfWidth, GameConfig.MAP_WIDTH - GameConfig.PLAYER_HURTBOX.halfWidth);
    this.posY = fpClamp(this.posY, GameConfig.PLAYER_HURTBOX.halfHeight, GameConfig.MAP_HEIGHT - GameConfig.PLAYER_HURTBOX.halfHeight);
  }

  updateState() {
    this.stateFrames += 1;

    switch (this.state) {
      case PlayerState.AttackStartup:
        if (this.stateFrames >= this.currentAttack.startupFrames) {
          this.state = PlayerState.AttackActive;
          this.stateFrames = 0;
        }
        break;
      case PlayerState.AttackActive:
        if (this.stateFrames >= this.currentAttack.activeFrames) {
          this.state = PlayerState.AttackRecovery;
          this.stateFrames = 0;
        }
        break;
      case PlayerState.AttackRecovery:
        if (this.stateFrames >= this.currentAttack.recoveryFrames) {
          this.state = PlayerState.Idle;
          this.stateFrames = 0;
          this.currentAttack = null;
        }
        break;
      case PlayerState.Jumping:
        if (this.stateFrames >= GameConfig.JUMP_DURATION) {
          this.state = this._lastMoveActive ? PlayerState.Moving : PlayerState.Idle;
          this.stateFrames = 0;
          this.jumpVectorX = 0;
          this.jumpVectorY = 0;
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
      default:
        break;
    }
  }

  takeDamage(damage, currentFrame) {
    if (this.state === PlayerState.Dead || this.isInvincible) {
      return 0;
    }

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

  stopBlocking() {
    if (this.state === PlayerState.Blocking) {
      this.state = PlayerState.Idle;
      this.stateFrames = 0;
    }
  }

  _canMove() {
    return this.state === PlayerState.Idle || this.state === PlayerState.Moving;
  }

  _canAct() {
    return this.state === PlayerState.Idle || this.state === PlayerState.Moving;
  }

  _tryAttack() {
    if (!this._canAct()) {
      return;
    }
    this.state = PlayerState.AttackStartup;
    this.stateFrames = 0;
    this.currentAttack = GameConfig.WEAPON_SLASH || GameConfig.ATTACK_SLASH;
  }

  _tryJump(moveX, moveY) {
    if (!this._canAct()) {
      return;
    }
    this.state = PlayerState.Jumping;
    this.stateFrames = 0;
    this.isInvincible = false;
    if (moveX > 0) {
      this.facingRight = true;
    } else if (moveX < 0) {
      this.facingRight = false;
    }

    const length = fpDistance(moveX, moveY);
    if (length > 0) {
      this.jumpVectorX = fpDiv(moveX, length);
      this.jumpVectorY = fpDiv(moveY, length);
      return;
    }

    this.jumpVectorX = this.facingRight ? 1 : -1;
    this.jumpVectorY = 0;
  }

  _tryDodge() {
    if (!this._canAct()) {
      return;
    }
    this.state = PlayerState.Dodging;
    this.stateFrames = 0;
    this.isInvincible = true;
  }

  _tryBlock(currentFrame) {
    if (!this._canAct()) {
      return;
    }
    this.state = PlayerState.Blocking;
    this.stateFrames = 0;
    this.blockStartFrame = currentFrame;
  }
}

module.exports = {
  PlayerEntity,
  PlayerState,
};
