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
  Knocked: 'knocked',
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
    this.pendingAttack = null;
    this.pendingActionKind = '';
    this.pendingSkillSlot = 0;
    this.blockStartFrame = -1;
    this.damageDealt = 0;
    this.damageTaken = 0;
    this.kills = 0;
    this.deathFrame = -1;
    this.jumpVectorX = 0;
    this.jumpVectorY = 0;
    this.lastInputAimX = 0;
    this.lastInputAimY = 0;
    this.attackAimX = 1000;
    this.attackAimY = 0;
    this.currentAttackId = 0;
    this._attackHitTargets = new Set();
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
    if (moveX !== 0 || moveY !== 0) {
      this.lastInputAimX = moveX;
      this.lastInputAimY = moveY;
    }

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

    const resolvedInput = this._resolveMovementInput(input);
    const moveX = resolvedInput.move_x || 0;
    const moveY = resolvedInput.move_y || 0;

    if (this._canMove()) {
      if (moveX !== 0 || moveY !== 0) {
        this.state = PlayerState.Moving;
        this.stateFrames = 0;
        if (moveX > 0) {
          this.facingRight = true;
        } else if (moveX < 0) {
          this.facingRight = false;
        }
      } else if (this.state === PlayerState.Moving) {
        this.state = PlayerState.Idle;
        this.stateFrames = 0;
      }
    }

    if (this.state === PlayerState.Moving && (moveX !== 0 || moveY !== 0)) {
      const len = fpDistance(moveX, moveY);
      if (len > 0) {
        const dx = fpMul(fpDiv(moveX, len), GameConfig.MOVE_SPEED);
        const dy = fpMul(fpDiv(moveY, len), GameConfig.MOVE_SPEED);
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
          this._resetAttackState();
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
      case PlayerState.Knocked:
        if (this.stateFrames >= GameConfig.KNOCKDOWN_DURATION) {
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

  takeDamage(damageOrAttack, currentFrame) {
    if (this.state === PlayerState.Dead || this.isInvincible) {
      return 0;
    }

    const incomingAttack =
      damageOrAttack && typeof damageOrAttack === 'object'
        ? damageOrAttack
        : null;
    const incomingDamage = incomingAttack ? Number(incomingAttack.damage || 0) : Number(damageOrAttack || 0);
    let actualDamage = incomingDamage;
    let wasParried = false;

    if (this.state === PlayerState.Blocking) {
      if ((incomingAttack && incomingAttack.kind === 'skill') || currentFrame - this.blockStartFrame < GameConfig.PARRY_WINDOW_FRAMES) {
        wasParried = true;
        actualDamage = 0;
      } else {
        actualDamage = Math.floor(incomingDamage * (1 - GameConfig.BLOCK_DAMAGE_REDUCTION));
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

  applyKnockdown(currentFrame) {
    if (!this.isAlive) {
      return;
    }
    this.state = PlayerState.Knocked;
    this.stateFrames = 0;
    this.blockStartFrame = currentFrame;
    this._resetAttackState();
  }

  _applyDamage(damage, currentFrame) {
    this.hp -= damage;
    this.damageTaken += damage;
    if (this.hp <= 0) {
      this.hp = 0;
      this.state = PlayerState.Dead;
      this.deathFrame = currentFrame;
      this.stateFrames = 0;
      this._resetAttackState();
      return;
    }
    if (this.state !== PlayerState.Blocking) {
      this.state = PlayerState.Hurt;
      this.stateFrames = 0;
      this._resetAttackState();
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
    this._queueAttack(this.weaponConfig.weaponAttack, 'weapon', 0);
    this._startQueuedAttack();
  }

  _trySkill(slot) {
    if (!this._canAct()) {
      return;
    }
    const attack = this.availableSkills[Math.max(0, slot - 1)];
    if (!attack) {
      return;
    }
    this._queueAttack(attack, attack.actionKey, attack.skillSlot);
    this._startQueuedAttack();
  }

  _trySwitchWeapon() {
    if (this.state === PlayerState.Dead || this.state === PlayerState.Stunned ||
      this.state === PlayerState.AttackStartup || this.state === PlayerState.AttackActive || this.state === PlayerState.AttackRecovery) {
      return;
    }
    if (this.state === PlayerState.Blocking) {
      this.stopBlocking();
    }
    this._resetAttackState();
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
    if (!this.isAlive) {
      return;
    }

    if (!this.currentTargetId) {
      return;
    }

    const lockedTarget = (entities || []).find((entity) => entity && entity.isAlive && entity.playerId === this.currentTargetId);
    if (!lockedTarget) {
      this._clearAttackTarget();
      return;
    }

    this.currentTargetX = lockedTarget.posX;
    this.currentTargetY = lockedTarget.posY;
    this.facingRight = lockedTarget.posX >= this.posX;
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
    this._resetAttackState();
    this.state = PlayerState.Dodging;
    this.stateFrames = 0;
    this.isInvincible = true;
  }

  _tryBlock(currentFrame) {
    if (!(this._canAct() || this.state === PlayerState.Blocking)) {
      return;
    }
    this._clearPendingAttack();
    this.state = PlayerState.Blocking;
    this.stateFrames = 0;
    this.blockStartFrame = currentFrame;
  }

  hasHitTarget(targetId) {
    return this._attackHitTargets.has(Number(targetId || 0));
  }

  markHitTarget(targetId) {
    this._attackHitTargets.add(Number(targetId || 0));
  }

  _queueAttack(attack, actionKind, skillSlot) {
    this.pendingAttack = attack || null;
    this.pendingActionKind = actionKind || 'weapon';
    this.pendingSkillSlot = Number(skillSlot || 0);
  }

  _startQueuedAttack() {
    if (!this.pendingAttack || !this._canAct()) {
      return false;
    }
    this.state = PlayerState.AttackStartup;
    this.stateFrames = 0;
    this.currentAttack = this.pendingAttack;
    this.currentActionKind = this.pendingActionKind || 'weapon';
    this.currentSkillSlot = this.pendingSkillSlot || 0;
    this._resolveAttackAim();
    this.currentAttackId += 1;
    this._attackHitTargets.clear();
    this._clearPendingAttack();
    return true;
  }

  _clearPendingAttack() {
    this.pendingAttack = null;
    this.pendingActionKind = '';
    this.pendingSkillSlot = 0;
  }

  _resetAttackState() {
    this.currentAttack = null;
    this.currentActionKind = '';
    this.currentSkillSlot = 0;
    this.attackAimX = this.facingRight ? 1000 : -1000;
    this.attackAimY = 0;
    this._attackHitTargets.clear();
    this._clearPendingAttack();
    this._clearAttackTarget();
  }

  _resolveMovementInput(input) {
    const rawMoveX = input && input.move_x ? input.move_x : 0;
    const rawMoveY = input && input.move_y ? input.move_y : 0;
    return { move_x: rawMoveX, move_y: rawMoveY };
  }

  _isTargetInAttackRange(dx, dy, attack) {
    if (!attack || !attack.hitbox) {
      return false;
    }
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);
    if (attack.attackType === 'ranged') {
      const maxDx = attack.rangeX || (attack.hitbox.offsetX + attack.hitbox.halfWidth);
      const maxDy = attack.rangeY || Math.max(attack.hitbox.halfHeight * 6, attack.hitbox.offsetX / 2);
      return absDx <= maxDx && absDy <= maxDy;
    }
    const maxDx = (attack.rangeX || (attack.hitbox.offsetX + attack.hitbox.halfWidth)) + GameConfig.PLAYER_HURTBOX.halfWidth;
    const maxDy = (attack.rangeY || attack.hitbox.halfHeight) + GameConfig.PLAYER_HURTBOX.halfHeight;
    return absDx <= maxDx && absDy <= maxDy;
  }

  _resolveAttackAim() {
    const dx = this.lastInputAimX || (this.currentTargetId ? this.currentTargetX - this.posX : 0);
    const dy = this.lastInputAimY || (this.currentTargetId ? this.currentTargetY - this.posY : 0);
    const len = fpDistance(dx, dy);
    if (len > 0) {
      this.attackAimX = fpDiv(dx, len);
      this.attackAimY = fpDiv(dy, len);
      if (dx !== 0) {
        this.facingRight = dx > 0;
      }
      return;
    }
    this.attackAimX = this.facingRight ? 1000 : -1000;
    this.attackAimY = 0;
  }
}

module.exports = {
  PlayerEntity,
  PlayerState,
};
