'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { fpFromInt } = require('./fixed-point');
const { GameConfig } = require('./game-config');
const { CombatSystem } = require('./combat-system');
const { PlayerEntity, PlayerState } = require('./player-entity');

function createPlayers(attackerRole, targetRole) {
  const attacker = new PlayerEntity(1, fpFromInt(100), fpFromInt(100), GameConfig.PLAYER_HP, attackerRole || 'warrior');
  const target = new PlayerEntity(2, fpFromInt(128), fpFromInt(100), GameConfig.PLAYER_HP, targetRole || 'warrior');
  attacker.facingRight = true;
  return { attacker, target };
}

function enterAttackActive(entity, action) {
  entity.applyInput({ move_x: 0, move_y: 0, actions: [action || 'weapon'] }, 0);
  for (let index = 0; index < 4; index += 1) {
    entity.updateState();
    if (entity.state === PlayerState.AttackActive) {
      break;
    }
  }
  assert.equal(entity.state, PlayerState.AttackActive);
}

test('active weapon window still deals damage on hit', () => {
  const { attacker, target } = createPlayers('warrior', 'warrior');
  enterAttackActive(attacker, 'weapon');

  const results = CombatSystem.resolveAttacks([attacker, target], 10);

  assert.equal(results.length, 1);
  assert.equal(results[0].damage, GameConfig.WEAPON_CONFIGS.sword.weaponAttack.damage);
  assert.equal(results[0].attackKind, 'weapon');
  assert.equal(results[0].attackType, 'melee');
  assert.equal(results[0].parried, false);
});

test('mage skill uses ranged attack metadata', () => {
  const { attacker, target } = createPlayers('mage', 'warrior');
  target.posX = fpFromInt(190);
  attacker.applyInput({ move_x: 0, move_y: 0, actions: ['skill3'] }, 0);
  attacker.refreshTargeting([attacker, target]);
  for (let index = 0; index < 4; index += 1) {
    attacker.updateState();
    if (attacker.state === PlayerState.AttackActive) {
      break;
    }
  }

  const results = CombatSystem.resolveAttacks([attacker, target], 10);

  assert.equal(results.length, 1);
  assert.equal(results[0].attackKind, 'skill3');
  assert.equal(results[0].attackType, 'ranged');
  assert.equal(results[0].effectType, 'arcaneSeal');
});

test('ranged attacks do not hit targets outside their effective distance', () => {
  const { attacker, target } = createPlayers('mage', 'warrior');
  target.posX = fpFromInt(420);
  attacker.applyInput({ move_x: 0, move_y: 0, actions: ['weapon'] }, 0);
  attacker.refreshTargeting([attacker, target]);
  for (let index = 0; index < 4; index += 1) {
    attacker.updateState();
    if (attacker.state === PlayerState.AttackActive) {
      break;
    }
  }

  const results = CombatSystem.resolveAttacks([attacker, target], 10);

  assert.equal(results.length, 0);
  assert.equal(target.hp, GameConfig.PLAYER_HP);
});

test('perfect parry triggers shield counter damage and stuns attacker', () => {
  const { attacker, target } = createPlayers('warrior', 'archer');
  enterAttackActive(attacker, 'weapon');
  target.applyInput({ move_x: 0, move_y: 0, actions: ['block'] }, 20);

  const results = CombatSystem.resolveAttacks([attacker, target], 20);

  assert.equal(results.length, 1);
  assert.equal(results[0].parried, true);
  assert.equal(results[0].countered, true);
  assert.equal(results[0].counterTargetId, attacker.playerId);
  assert.equal(results[0].counterDamage, GameConfig.ROLE_CONFIGS.archer.parryCounterDamage);
  assert.equal(attacker.state, PlayerState.Stunned);
  assert.equal(attacker.hp, GameConfig.PLAYER_HP - GameConfig.ROLE_CONFIGS.archer.parryCounterDamage);
});
