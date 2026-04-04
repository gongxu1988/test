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

function enterAttackActive(entity, target, action) {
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
  enterAttackActive(attacker, target, 'weapon');

  const results = CombatSystem.resolveAttacks([attacker, target], 10);

  assert.equal(results.length, 1);
  assert.equal(results[0].damage, GameConfig.WEAPON_CONFIGS.sword.weaponAttack.damage);
  assert.equal(results[0].attackKind, 'weapon');
  assert.equal(results[0].attackType, 'melee');
  assert.equal(results[0].parried, false);
});

test('same attack instance does not apply damage twice across active frames', () => {
  const { attacker, target } = createPlayers('warrior', 'warrior');
  enterAttackActive(attacker, target, 'weapon');

  const first = CombatSystem.resolveAttacks([attacker, target], 10);
  const hpAfterFirst = target.hp;
  const second = CombatSystem.resolveAttacks([attacker, target], 11);

  assert.equal(first.length, 1);
  assert.equal(second.length, 0);
  assert.equal(target.hp, hpAfterFirst);
});

test('mage skill uses ranged attack metadata', () => {
  const { attacker, target } = createPlayers('mage', 'warrior');
  target.posX = fpFromInt(190);
  attacker.applyInput({ move_x: 0, move_y: 0, actions: ['skill3'] }, 0);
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

test('skill3 applies knockdown on a successful hit', () => {
  const { attacker, target } = createPlayers('warrior', 'warrior');
  target.posY = fpFromInt(128);
  attacker.applyInput({ move_x: fpFromInt(1), move_y: fpFromInt(1), actions: ['skill3'] }, 0);
  for (let index = 0; index < 4; index += 1) {
    attacker.updateState();
    if (attacker.state === PlayerState.AttackActive) {
      break;
    }
  }

  const results = CombatSystem.resolveAttacks([attacker, target], 10);

  assert.equal(results.length, 1);
  assert.equal(results[0].knockedDown, true);
  assert.equal(target.state, PlayerState.Knocked);
});

test('blocking against a skill hit triggers parry even outside the perfect window', () => {
  const { attacker, target } = createPlayers('mage', 'warrior');
  target.posX = fpFromInt(180);
  target.applyInput({ move_x: 0, move_y: 0, actions: ['block'] }, 0);
  target.stateFrames = GameConfig.PARRY_WINDOW_FRAMES + 3;
  attacker.applyInput({ move_x: 0, move_y: 0, actions: ['skill2'] }, 0);
  for (let index = 0; index < 4; index += 1) {
    attacker.updateState();
    if (attacker.state === PlayerState.AttackActive) {
      break;
    }
  }

  const results = CombatSystem.resolveAttacks([attacker, target], 20);

  assert.equal(results.length, 1);
  assert.equal(results[0].parried, true);
  assert.equal(results[0].countered, true);
});

test('ranged attacks do not hit targets outside their effective distance', () => {
  const { attacker, target } = createPlayers('mage', 'warrior');
  target.posX = fpFromInt(820);
  attacker.applyInput({ move_x: 0, move_y: 0, actions: ['weapon'] }, 0);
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

test('ranged attacks use a broad forward arc instead of a thin straight line', () => {
  const attacker = new PlayerEntity(1, fpFromInt(100), fpFromInt(100), GameConfig.PLAYER_HP, 'mage');
  const forwardTarget = new PlayerEntity(2, fpFromInt(220), fpFromInt(100), GameConfig.PLAYER_HP, 'warrior');
  const offAxisTarget = new PlayerEntity(3, fpFromInt(210), fpFromInt(120), GameConfig.PLAYER_HP, 'warrior');
  const rearTarget = new PlayerEntity(4, fpFromInt(40), fpFromInt(100), GameConfig.PLAYER_HP, 'warrior');

  attacker.applyInput({ move_x: fpFromInt(1), move_y: 0, actions: ['weapon'] }, 0);
  for (let index = 0; index < 4; index += 1) {
    attacker.updateState();
    if (attacker.state === PlayerState.AttackActive) {
      break;
    }
  }

  const results = CombatSystem.resolveAttacks([attacker, forwardTarget, offAxisTarget, rearTarget], 10);

  assert.equal(results.length, 2);
  assert.ok(results.some((result) => result.targetId === forwardTarget.playerId));
  assert.ok(results.some((result) => result.targetId === offAxisTarget.playerId));
  assert.ok(!results.some((result) => result.targetId === rearTarget.playerId));
});

test('sword sector is wider near the player and tapers at long range', () => {
  const attacker = new PlayerEntity(1, fpFromInt(100), fpFromInt(100), GameConfig.PLAYER_HP, 'warrior');
  const closeWideTarget = new PlayerEntity(2, fpFromInt(142), fpFromInt(140), GameConfig.PLAYER_HP, 'warrior');
  const farNarrowTarget = new PlayerEntity(3, fpFromInt(238), fpFromInt(178), GameConfig.PLAYER_HP, 'warrior');

  attacker.applyInput({ move_x: fpFromInt(1), move_y: 0, actions: ['weapon'] }, 0);
  for (let index = 0; index < 4; index += 1) {
    attacker.updateState();
    if (attacker.state === PlayerState.AttackActive) {
      break;
    }
  }

  const results = CombatSystem.resolveAttacks([attacker, closeWideTarget, farNarrowTarget], 10);

  assert.equal(results.length, 1);
  assert.equal(results[0].targetId, closeWideTarget.playerId);
});

test('perfect parry triggers shield counter damage and stuns attacker', () => {
  const { attacker, target } = createPlayers('warrior', 'archer');
  enterAttackActive(attacker, target, 'weapon');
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
