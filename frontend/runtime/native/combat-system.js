'use strict';

const { CollisionSystem } = require('./collision-system');
const { PlayerState } = require('./player-entity');

class CombatSystem {
  static resolveAttacks(entities, currentFrame) {
    const results = [];
    const alreadyHit = new Set();

    entities.forEach((attacker) => {
      if (attacker.state !== PlayerState.AttackActive || !attacker.currentAttack) {
        return;
      }

      const hitbox = CollisionSystem.getHitbox(attacker, attacker.currentAttack);

      entities.forEach((target) => {
        if (target.playerId === attacker.playerId || !target.isAlive) {
          return;
        }

        const hitKey = `${attacker.playerId}-${target.playerId}`;
        if (alreadyHit.has(hitKey)) {
          return;
        }

        const hurtbox = CollisionSystem.getHurtbox(target);
        if (!CollisionSystem.overlap(hitbox, hurtbox)) {
          return;
        }

        const blocked = target.state === PlayerState.Blocking;
        const actualDamage = target.takeDamage(attacker.currentAttack.damage, currentFrame);
        if (actualDamage === -1) {
          const counterDamage = attacker.receiveDirectDamage(target.roleConfig.parryCounterDamage, currentFrame);
          attacker.state = PlayerState.Stunned;
          attacker.stateFrames = 0;
          attacker.currentAttack = null;
          attacker.currentActionKind = '';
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
            attackKind: attacker.currentActionKind || 'weapon',
            attackType: attacker.currentAttack ? attacker.currentAttack.attackType : 'melee',
            effectType: attacker.currentAttack ? attacker.currentAttack.effectType : 'slash',
            attackerRoleKey: attacker.roleKey,
            defenderRoleKey: target.roleKey,
            counterDamage,
            counterTargetId: attacker.playerId,
            countered: counterDamage > 0,
          });
        } else {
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
            attackKind: attacker.currentActionKind || 'weapon',
            attackType: attacker.currentAttack.attackType,
            effectType: attacker.currentAttack.effectType,
            attackerRoleKey: attacker.roleKey,
            defenderRoleKey: target.roleKey,
            counterDamage: 0,
            counterTargetId: 0,
            countered: false,
          });
        }

        alreadyHit.add(hitKey);
      });
    });

    return results;
  }
}

module.exports = {
  CombatSystem,
};
