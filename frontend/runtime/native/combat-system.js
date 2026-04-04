'use strict';

const { CollisionSystem } = require('./collision-system');
const { PlayerState } = require('./player-entity');

class CombatSystem {
  static _isTargetInsideRangedLane(attacker, target, attack) {
    const aimX = Number(attacker.attackAimX || (attacker.facingRight ? 1000 : -1000));
    const aimY = Number(attacker.attackAimY || 0);
    const dx = Number(target.posX - attacker.posX);
    const dy = Number(target.posY - attacker.posY);
    const maxForward = Number(attack.rangeX || (attack.hitbox.offsetX + attack.hitbox.halfWidth));
    const maxLateral = Number(attack.rangeY || Math.max(attack.hitbox.halfHeight * 6, attack.hitbox.offsetX / 2));
    const forward = ((dx * aimX) + (dy * aimY)) / 1000;
    const lateral = Math.abs((dx * aimY) - (dy * aimX)) / 1000;
    return forward >= 0 && forward <= maxForward && lateral <= maxLateral;
  }

  static resolveAttacks(entities, currentFrame) {
    const results = [];
    const alreadyHit = new Set();

    entities.forEach((attacker) => {
      if (attacker.state !== PlayerState.AttackActive || !attacker.currentAttack) {
        return;
      }

      const hitbox = CollisionSystem.getHitbox(attacker, attacker.currentAttack);
      const attack = attacker.currentAttack;
      const attackKind = attacker.currentActionKind || (attack && attack.actionKey) || 'weapon';

      entities.forEach((target) => {
        if (target.playerId === attacker.playerId || !target.isAlive) {
          return;
        }

        const hitKey = `${attacker.playerId}-${attacker.currentAttackId || 0}-${target.playerId}`;
        if (alreadyHit.has(hitKey) || (typeof attacker.hasHitTarget === 'function' && attacker.hasHitTarget(target.playerId))) {
          return;
        }

        if (attack.attackType === 'ranged') {
          if (!CombatSystem._isTargetInsideRangedLane(attacker, target, attack)) {
            return;
          }
        } else {
          const hurtbox = CollisionSystem.getHurtbox(target);
          if (!CollisionSystem.overlap(hitbox, hurtbox)) {
            return;
          }
        }
        const blocked = target.state === PlayerState.Blocking;
        const actualDamage = target.takeDamage(attack, currentFrame);
        if (actualDamage === -1) {
          const counterDamage = attacker.receiveDirectDamage(target.roleConfig.parryCounterDamage, currentFrame);
          attacker.state = PlayerState.Stunned;
          attacker.stateFrames = 0;
          if (typeof attacker._resetAttackState === 'function') {
            attacker._resetAttackState();
          } else {
            attacker.currentAttack = null;
            attacker.currentActionKind = '';
          }
          target.damageDealt += counterDamage;
          if (attacker.hp <= 0) {
            target.kills += 1;
          }
          results.push({
            attackerId: attacker.playerId,
            targetId: target.playerId,
            defenderId: target.playerId,
            damage: 0,
            parried: true,
            blocked: false,
            attackKind,
            attackType: attack ? attack.attackType : 'melee',
            effectType: attack ? attack.effectType : 'slash',
            attackerRoleKey: attacker.roleKey,
            defenderRoleKey: target.roleKey,
            counterDamage,
            counterTargetId: attacker.playerId,
            countered: counterDamage > 0,
          });
        } else {
          if (attack.knocksDown && typeof target.applyKnockdown === 'function' && target.hp > 0) {
            target.applyKnockdown(currentFrame);
          }
          attacker.damageDealt += actualDamage;
          if (target.hp <= 0) {
            attacker.kills += 1;
          }
          results.push({
            attackerId: attacker.playerId,
            targetId: target.playerId,
            defenderId: target.playerId,
            damage: actualDamage,
            parried: false,
            blocked,
            attackKind,
            attackType: attack.attackType,
            effectType: attack.effectType,
            knockedDown: Boolean(attack.knocksDown && target.hp > 0),
            attackerRoleKey: attacker.roleKey,
            defenderRoleKey: target.roleKey,
            counterDamage: 0,
            counterTargetId: 0,
            countered: false,
          });
        }

        alreadyHit.add(hitKey);
        if (typeof attacker.markHitTarget === 'function') {
          attacker.markHitTarget(target.playerId);
        }
      });
    });

    return results;
  }
}

module.exports = {
  CombatSystem,
};
