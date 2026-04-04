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
  const player = new PlayerEntity(1, fpFromInt(100), fpFromInt(100), GameConfig.PLAYER_HP, 'warrior');

  player.applyInput({ move_x: 0, move_y: 0, actions: ['jump'] }, 0);

  assert.equal(player.state, PlayerState.Jumping);

  tickEntity(player, GameConfig.JUMP_DURATION, { move_x: 0, move_y: 0, actions: [] });
  assert.equal(player.state, PlayerState.Idle);

  player.applyInput({ move_x: fpFromInt(1), move_y: 0, actions: ['jump'] }, 0);
  assert.equal(player.state, PlayerState.Jumping);

  tickEntity(player, GameConfig.JUMP_DURATION, { move_x: fpFromInt(1), move_y: 0, actions: [] });
  assert.equal(player.state, PlayerState.Moving);
});

test('weapon and attack inputs share the same action pipeline while skill uses class config', () => {
  const warrior = new PlayerEntity(1, fpFromInt(100), fpFromInt(100), GameConfig.PLAYER_HP, 'warrior');
  const mage = new PlayerEntity(2, fpFromInt(100), fpFromInt(100), GameConfig.PLAYER_HP, 'mage');

  warrior.applyInput({ move_x: 0, move_y: 0, actions: ['weapon'] }, 0);
  assert.equal(warrior.state, PlayerState.AttackStartup);
  assert.equal(warrior.currentActionKind, 'weapon');
  assert.equal(warrior.currentAttack.effectType, 'slash');

  mage.applyInput({ move_x: 0, move_y: 0, actions: ['attack'] }, 0);
  assert.equal(mage.state, PlayerState.AttackStartup);
  assert.equal(mage.currentActionKind, 'weapon');
  assert.equal(mage.currentAttack.attackType, 'ranged');

  mage.state = PlayerState.Idle;
  mage.stateFrames = 0;
  mage.applyInput({ move_x: 0, move_y: 0, actions: ['skill'] }, 1);
  assert.equal(mage.currentActionKind, 'skill');
  assert.equal(mage.currentAttack.effectType, 'nova');
  assert.equal(mage.currentAttack.attackType, 'ranged');
});
