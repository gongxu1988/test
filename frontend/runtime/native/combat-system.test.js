'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { fpFromInt } = require('./fixed-point');
const { GameConfig } = require('./game-config');
const { CombatSystem } = require('./combat-system');
const { PlayerEntity, PlayerState } = require('./player-entity');

function createPlayers() {
  const attacker = new PlayerEntity(1, fpFromInt(100), fpFromInt(100), GameConfig.PLAYER_HP);
  const target = new PlayerEntity(2, fpFromInt(128), fpFromInt(100), GameConfig.PLAYER_HP);
  attacker.facingRight = true;
  return { attacker, target };
}

function enterAttackActive(entity) {
  entity.applyInput({ move_x: 0, move_y: 0, actions: ['weapon'] }, 0);
  entity.updateState();
  entity.updateState();
  assert.equal(entity.state, PlayerState.AttackActive);
}

test('active weapon window still deals damage on hit', () => {
  const { attacker, target } = createPlayers();
  enterAttackActive(attacker);

  const results = CombatSystem.resolveAttacks([attacker, target], 10);

  assert.equal(results.length, 1);
  assert.deepEqual(results[0], {
    attackerId: 1,
    targetId: 2,
    damage: GameConfig.ATTACK_SLASH.damage,
    parried: false,
    blocked: false,
  });
});

test('active weapon window still reports blocked results', () => {
  const { attacker, target } = createPlayers();
  enterAttackActive(attacker);
  target.applyInput({ move_x: 0, move_y: 0, actions: ['block'] }, 1);

  const results = CombatSystem.resolveAttacks([attacker, target], GameConfig.PARRY_WINDOW_FRAMES + 5);

  assert.equal(results.length, 1);
  assert.equal(results[0].blocked, true);
  assert.equal(results[0].parried, false);
  assert.equal(results[0].damage, Math.floor(GameConfig.ATTACK_SLASH.damage * (1 - GameConfig.BLOCK_DAMAGE_REDUCTION)));
});

test('active weapon window still reports parried results', () => {
  const { attacker, target } = createPlayers();
  enterAttackActive(attacker);
  target.applyInput({ move_x: 0, move_y: 0, actions: ['block'] }, 20);

  const results = CombatSystem.resolveAttacks([attacker, target], 20);

  assert.equal(results.length, 1);
  assert.deepEqual(results[0], {
    attackerId: 1,
    targetId: 2,
    damage: 0,
    parried: true,
    blocked: false,
  });
  assert.equal(attacker.state, PlayerState.Stunned);
});
