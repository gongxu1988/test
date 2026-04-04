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

test('weapon and attack inputs share the same action pipeline while skill uses weapon config', () => {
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
  assert.equal(player.displayRole, '法师');
  assert.equal(player.displayWeapon, '魔杖');
  assert.equal(player.displayLoadout, '魔杖');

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

test('sword and bow use distinct weapon animation clips', () => {
  assert.equal(GameConfig.WEAPON_CONFIGS.sword.weaponAttack.animationClip[0], 'weaponskill07_1');
  assert.equal(GameConfig.WEAPON_CONFIGS.bow.weaponAttack.animationClip[0], 'weaponskill02_1');
});

test('block lasts for one second per tap and then ends automatically', () => {
  const player = new PlayerEntity(1, fpFromInt(100), fpFromInt(100), GameConfig.PLAYER_HP, 'warrior');

  player.applyInput({ move_x: 0, move_y: 0, actions: ['block'] }, 0);
  assert.equal(player.state, PlayerState.Blocking);

  for (let frame = 0; frame < GameConfig.BLOCK_DURATION - 1; frame += 1) {
    player.updateState();
  }
  assert.equal(player.state, PlayerState.Blocking);

  player.updateState();
  assert.equal(player.state, PlayerState.Idle);
});

test('taking non-lethal damage enters hurt state before recovering', () => {
  const player = new PlayerEntity(1, fpFromInt(100), fpFromInt(100), GameConfig.PLAYER_HP, 'warrior');
  const dealt = player.takeDamage(12, 3);

  assert.equal(dealt, 12);
  assert.equal(player.state, PlayerState.Hurt);

  for (let frame = 0; frame < GameConfig.HURT_DURATION; frame += 1) {
    player.updateState();
  }
  assert.equal(player.state, PlayerState.Idle);
});

test('joystick jump travels roughly two body lengths in the chosen direction', () => {
  const player = new PlayerEntity(1, fpFromInt(100), fpFromInt(100), GameConfig.PLAYER_HP, 'warrior');
  const startX = player.posX;
  const startY = player.posY;

  player.applyInput({ move_x: fpFromInt(1), move_y: fpFromInt(1), actions: ['jump'] }, 0);
  for (let index = 0; index < GameConfig.JUMP_DURATION; index += 1) {
    player.updateMovement({ move_x: 0, move_y: 0, actions: [] });
    player.updateState();
  }

  assert.ok(player.posX - startX >= fpFromInt(33));
  assert.ok(player.posY - startY >= fpFromInt(33));
});
