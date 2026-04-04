'use strict';

const { fpMul, fpDiv, fpClamp, fpDistance } = require('./fixed-point');
const { GameConfig, buildAttackVisualSignature } = require('./game-config');

const PlayerState = {
  Idle: 'idle',
  Moving: 'moving',
  Jumping: 'jumping',
  AttackStartup: 'attack_startup',
  AttackActive: 'attack_active',
  AttackRecovery: 'attack_recovery',
  Dodging: 'dodging',
  Blocking: 'blocking',
  Hurt: 'hurt',
  Stunned: 'stunned',
  Dead: 'dead',
};

class PlayerEntity {
  constructor(playerId, spawnX, spawnY, hp, roleKey, weaponKey) {
    this.playerId = playerId;
    this.posX = spawnX;
    this.posY = spawnY;
    this.facingRight = true;
    this.hp = hp;
    this.roleKey = roleKey || GameConfig.ROLE_ROTATION[0];
    this.roleConfig = GameConfig.ROLE_CONFIGS[this.roleKey] || GameConfig.ROLE_CONFIGS.warrior;
    this.weaponKey = '';
    this.weaponConfig = GameConfig.WEAPON_CONFIGS.sword;
    this.state = PlayerState.Idle;
    this.stateFrames = 0;
    this.isInvincible = false;
    this.currentAttack = null;
    this.currentActionKind = '';
    this.currentSkillSlot = 0;
    this.currentTargetId = 0;
    this.currentTargetX = 0;
    this.currentTargetY = 0;
    this.blockStartFrame = -1;
    this.damageDealt = 0;
    this.damageTaken = 0;
    this.kills = 0;
    this.deathFrame = -1;
    this.jumpVectorX = 0;
    this.jumpVectorY = 0;
    this._lastMoveActive = false;

    const initialWeapon = weaponKey || this._resolveWeaponForRole(roleKey);
    this._equipWeapon(initialWeapon);
  }

  get isAlive() {
    return this.state !== PlayerState.Dead;
  }

  get displayRole() {
    return this.roleConfig.label;
  }

  get displayWeapon() {
    return this.weaponConfig.label;
  }

  get displayLoadout() {
    return this.weaponConfig.label;
  }

  get availableSkills() {
    const visible = [];
    const seen = new Set();
    (this.weaponConfig.skills || []).forEach((skill) => {
      const signature = buildAttackVisualSignature(skill);
      if (!signature || seen.has(signature)) {
        return;
      }
      seen.add(signature);
      if (visible.length < 3) {
        visible.push(skill);
      }
    });
    return visible;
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
        case 'skill':
        case 'skill1':
          this._trySkill(1);
          break;
        case 'skill2':
          this._trySkill(2);
          break;
        case 'skill3':
          this._trySkill(3);
          break;
        case 'switch_weapon':
          this._trySwitchWeapon();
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
          this.currentActionKind = '';
          this.currentSkillSlot = 0;
          this._clearAttackTarget();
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
      case PlayerState.Blocking:
        if (this.stateFrames >= GameConfig.BLOCK_DURATION) {
          this.state = PlayerState.Idle;
          this.stateFrames = 0;
        }
        break;
      case PlayerState.Hurt:
        if (this.stateFrames >= GameConfig.HURT_DURATION) {
          this.state = PlayerState.Idle;
          this.stateFrames = 0;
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

    if (!wasParried) {
      this._applyDamage(actualDamage, currentFrame);
    }

    return wasParried ? -1 : actualDamage;
  }

  receiveDirectDamage(damage, currentFrame) {
    if (this.state === PlayerState.Dead || damage <= 0) {
      return 0;
    }
    this._applyDamage(damage, currentFrame);
    return damage;
  }

  stopBlocking() {
    if (this.state === PlayerState.Blocking) {
      this.state = PlayerState.Idle;
      this.stateFrames = 0;
    }
  }

  _applyDamage(damage, currentFrame) {
    this.hp -= damage;
    this.damageTaken += damage;
    if (this.hp <= 0) {
      this.hp = 0;
      this.state = PlayerState.Dead;
      this.deathFrame = currentFrame;
      this.stateFrames = 0;
      this.currentAttack = null;
      this.currentActionKind = '';
      this.currentSkillSlot = 0;
      this._clearAttackTarget();
      return;
    }
    if (this.state !== PlayerState.Blocking) {
      this.state = PlayerState.Hurt;
      this.stateFrames = 0;
      this.currentAttack = null;
      this.currentActionKind = '';
      this.currentSkillSlot = 0;
      this._clearAttackTarget();
    }
  }

  _canMove() {
    return this.state === PlayerState.Idle || this.state === PlayerState.Moving;
  }

  _canAct() {
    return this.state === PlayerState.Idle || this.state === PlayerState.Moving;
  }

  _resolveWeaponForRole(roleKey) {
    switch (roleKey) {
      case 'mage':
        return 'wand';
      case 'archer':
        return 'bow';
      default:
        return 'sword';
    }
  }

  _equipWeapon(nextWeaponKey) {
    const weaponKey = GameConfig.WEAPON_CONFIGS[nextWeaponKey] ? nextWeaponKey : 'sword';
    this.weaponKey = weaponKey;
    this.weaponConfig = GameConfig.WEAPON_CONFIGS[weaponKey];
    this.roleKey = this.weaponConfig.roleKey || 'warrior';
    this.roleConfig = GameConfig.ROLE_CONFIGS[this.roleKey] || GameConfig.ROLE_CONFIGS.warrior;
  }

  _tryAttack() {
    if (!this._canAct()) {
      return;
    }
    this.state = PlayerState.AttackStartup;
    this.stateFrames = 0;
    this.currentAttack = this.weaponConfig.weaponAttack;
    this.currentActionKind = 'weapon';
    this.currentSkillSlot = 0;
    this._clearAttackTarget();
  }

  _trySkill(slot) {
    if (!this._canAct()) {
      return;
    }
    const attack = this.availableSkills[Math.max(0, slot - 1)];
    if (!attack) {
      return;
    }
    this.state = PlayerState.AttackStartup;
    this.stateFrames = 0;
    this.currentAttack = attack;
    this.currentActionKind = attack.actionKey;
    this.currentSkillSlot = attack.skillSlot;
    this._clearAttackTarget();
  }

  _trySwitchWeapon() {
    if (this.state === PlayerState.Dead || this.state === PlayerState.Stunned ||
      this.state === PlayerState.AttackStartup || this.state === PlayerState.AttackActive || this.state === PlayerState.AttackRecovery) {
      return;
    }
    if (this.state === PlayerState.Blocking) {
      this.stopBlocking();
    }
    const currentIndex = GameConfig.WEAPON_ROTATION.indexOf(this.weaponKey);
    const nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % GameConfig.WEAPON_ROTATION.length;
    this._equipWeapon(GameConfig.WEAPON_ROTATION[nextIndex]);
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

  refreshTargeting(entities) {
    if (!this.currentAttack || this.currentAttack.attackType !== 'ranged' || !this.isAlive) {
      return;
    }

    let nearest = null;
    let bestDistance = Number.MAX_SAFE_INTEGER;
    (entities || []).forEach((entity) => {
      if (!entity || !entity.isAlive || entity.playerId === this.playerId) {
        return;
      }
      const dx = entity.posX - this.posX;
      const dy = entity.posY - this.posY;
      const score = Math.abs(dx) + Math.abs(dy);
      if (score < bestDistance) {
        nearest = entity;
        bestDistance = score;
      }
    });

    if (!nearest) {
      return;
    }

    this.currentTargetId = nearest.playerId;
    this.currentTargetX = nearest.posX;
    this.currentTargetY = nearest.posY;
    this.facingRight = nearest.posX >= this.posX;
  }

  _clearAttackTarget() {
    this.currentTargetId = 0;
    this.currentTargetX = 0;
    this.currentTargetY = 0;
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
    if (!(this._canAct() || this.state === PlayerState.Blocking)) {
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
