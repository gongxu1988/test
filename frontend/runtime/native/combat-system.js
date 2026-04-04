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

        const actualDamage = target.takeDamage(attacker.currentAttack.damage, currentFrame);
        if (actualDamage === -1) {
          attacker.state = PlayerState.Stunned;
          attacker.stateFrames = 0;
          attacker.currentAttack = null;
          results.push({
            attackerId: attacker.playerId,
            targetId: target.playerId,
            damage: 0,
            parried: true,
            blocked: false,
          });
        } else {
          attacker.damageDealt += actualDamage;
          if (target.hp <= 0) {
            attacker.kills += 1;
          }
          results.push({
            attackerId: attacker.playerId,
            targetId: target.playerId,
            damage: actualDamage,
            parried: false,
            blocked: target.state === PlayerState.Blocking,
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
