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

test('horizontal movement uses doubled base speed', () => {
  const player = new PlayerEntity(1, fpFromInt(100), fpFromInt(100), GameConfig.PLAYER_HP, 'warrior');
  player.applyInput({ move_x: fpFromInt(1), move_y: 0, actions: [] }, 0);
  player.updateMovement({ move_x: fpFromInt(1), move_y: 0, actions: [] });

  assert.equal(player.posX, fpFromInt(110));
});

test('weapon and attack inputs share the same action pipeline while skill uses class config', () => {
  const warrior = new PlayerEntity(1, fpFromInt(100), fpFromInt(100), GameConfig.PLAYER_HP, 'warrior');
  const mage = new PlayerEntity(2, fpFromInt(100), fpFromInt(100), GameConfig.PLAYER_HP, 'mage');

  warrior.applyInput({ move_x: 0, move_y: 0, actions: ['weapon'] }, 0);
  assert.equal(warrior.state, PlayerState.AttackStartup);
  assert.equal(warrior.currentActionKind, 'weapon');
  assert.equal(warrior.currentAttack.effectType, 'swordSlash');
  assert.equal(warrior.displayWeapon, '剑');

  mage.applyInput({ move_x: 0, move_y: 0, actions: ['attack'] }, 0);
  assert.equal(mage.state, PlayerState.AttackStartup);
  assert.equal(mage.currentActionKind, 'weapon');
  assert.equal(mage.currentAttack.attackType, 'ranged');
  assert.equal(mage.displayWeapon, '魔杖');

  mage.state = PlayerState.Idle;
  mage.stateFrames = 0;
  mage.applyInput({ move_x: 0, move_y: 0, actions: ['skill3'] }, 1);
  assert.equal(mage.currentActionKind, 'skill3');
  assert.equal(mage.currentSkillSlot, 3);
  assert.equal(mage.currentAttack.effectType, 'arcaneSeal');
  assert.equal(mage.currentAttack.attackType, 'ranged');
});

test('switch weapon rotates loadout and exposes three manual skills', () => {
  const player = new PlayerEntity(1, fpFromInt(100), fpFromInt(100), GameConfig.PLAYER_HP, 'warrior');

  assert.equal(player.weaponKey, 'sword');
  assert.equal(player.availableSkills.length, 3);
  assert.equal(player.displayRole, '战士');

  player.applyInput({ move_x: 0, move_y: 0, actions: ['switch_weapon'] }, 0);
  assert.equal(player.weaponKey, 'wand');
  assert.equal(player.displayRole, '战士');
  assert.equal(player.displayWeapon, '魔杖');

  player.applyInput({ move_x: 0, move_y: 0, actions: ['skill3'] }, 1);
  assert.equal(player.currentActionKind, 'skill3');
  assert.equal(player.currentAttack.effectType, 'arcaneSeal');
});

test('ranged attacks lock onto the nearest target automatically', () => {
  const mage = new PlayerEntity(1, fpFromInt(100), fpFromInt(100), GameConfig.PLAYER_HP, 'mage');
  const nearTarget = new PlayerEntity(2, fpFromInt(180), fpFromInt(110), GameConfig.PLAYER_HP, 'warrior');
  const farTarget = new PlayerEntity(3, fpFromInt(420), fpFromInt(160), GameConfig.PLAYER_HP, 'warrior');

  mage.applyInput({ move_x: 0, move_y: 0, actions: ['weapon'] }, 0);
  mage.refreshTargeting([mage, nearTarget, farTarget]);

  assert.equal(mage.currentTargetId, 2);
  assert.equal(mage.facingRight, true);
});
