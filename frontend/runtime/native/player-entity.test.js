'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { fpFromInt } = require('./fixed-point');
const { GameConfig } = require('./game-config');
const { PlayerEntity, PlayerState } = require('./player-entity');

function tickEntity(entity, frames, input) {
  for (let index = 0; index < frames; index += 1) {
    entity.applyInput(input || { move_x: 0, move_y: 0, actions: [] }, index);
    entity.updateMovement(input || { move_x: 0, move_y: 0, actions: [] });
    entity.updateState();
  }
}

test('jump only starts from idle or moving and lands back into idle or moving', () => {
  const player = new PlayerEntity(1, fpFromInt(100), fpFromInt(100), GameConfig.PLAYER_HP);

  player.applyInput({ move_x: 0, move_y: 0, actions: ['jump'] }, 0);

  assert.equal(player.state, PlayerState.Jumping);

  tickEntity(player, GameConfig.JUMP_DURATION, { move_x: 0, move_y: 0, actions: [] });
  assert.equal(player.state, PlayerState.Idle);

  player.applyInput({ move_x: fpFromInt(1), move_y: 0, actions: ['jump'] }, 0);
  assert.equal(player.state, PlayerState.Jumping);

  tickEntity(player, GameConfig.JUMP_DURATION, { move_x: fpFromInt(1), move_y: 0, actions: [] });
  assert.equal(player.state, PlayerState.Moving);

  player.applyInput({ move_x: 0, move_y: 0, actions: ['weapon'] }, 99);
  assert.equal(player.state, PlayerState.AttackStartup);
  player.applyInput({ move_x: 0, move_y: 0, actions: ['jump'] }, 100);
  assert.equal(player.state, PlayerState.AttackStartup);
});

test('weapon and attack inputs share the same action pipeline', () => {
  const viaWeapon = new PlayerEntity(1, fpFromInt(100), fpFromInt(100), GameConfig.PLAYER_HP);
  const viaAttack = new PlayerEntity(2, fpFromInt(100), fpFromInt(100), GameConfig.PLAYER_HP);

  viaWeapon.applyInput({ move_x: 0, move_y: 0, actions: ['weapon'] }, 0);
  viaAttack.applyInput({ move_x: 0, move_y: 0, actions: ['attack'] }, 0);

  assert.equal(viaWeapon.state, PlayerState.AttackStartup);
  assert.equal(viaAttack.state, PlayerState.AttackStartup);
  assert.deepEqual(viaWeapon.currentAttack, viaAttack.currentAttack);

  viaWeapon.updateState();
  viaWeapon.updateState();
  viaAttack.updateState();
  viaAttack.updateState();

  assert.equal(viaWeapon.state, PlayerState.AttackActive);
  assert.equal(viaAttack.state, PlayerState.AttackActive);
});
