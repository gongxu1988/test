'use strict';

const { isPointInsideAttackSector } = require('./attack-geometry');
const { PlayerState } = require('./player-entity');

class CombatSystem {
  static resolveAttacks(entities, currentFrame) {
    const results = [];
    const alreadyHit = new Set();

    entities.forEach((attacker) => {
      if (attacker.state !== PlayerState.AttackActive || !attacker.currentAttack) {
        return;
      }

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

        if (!isPointInsideAttackSector(attacker, target.posX, target.posY, attack)) {
          return;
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
