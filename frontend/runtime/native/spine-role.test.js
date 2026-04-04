'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { GameConfig } = require('./game-config');
const {
  buildAnimationCatalog,
  resolveAnimationSpec,
} = require('./spine-role');

test('resolved catalog prefers run jump and weapon clips when they exist', () => {
  const catalog = buildAnimationCatalog(['idle', 'run', 'jump', 'weapon', 'hurt', 'die']);

  assert.equal(resolveAnimationSpec({ state: 'moving', stateFrames: 0 }, catalog).name, 'run');
  assert.equal(resolveAnimationSpec({ state: 'jumping', stateFrames: 1 }, catalog).name, 'jump');
  assert.equal(resolveAnimationSpec({ state: 'attack_active', stateFrames: 0 }, catalog).name, 'weapon');
});

test('resolved catalog falls back safely when aliases are missing', () => {
  const catalog = buildAnimationCatalog(['idle', 'walk', 'skill_combo1']);

  assert.equal(resolveAnimationSpec({ state: 'moving', stateFrames: 0 }, catalog).name, 'walk');
  assert.equal(resolveAnimationSpec({ state: 'jumping', stateFrames: 0 }, catalog).name, 'walk');
  assert.equal(resolveAnimationSpec({ state: 'attack_active', stateFrames: 0 }, catalog).name, 'skill_combo1');
  assert.equal(resolveAnimationSpec({ state: 'stunned', stateFrames: 0 }, catalog).name, 'idle');
});

test('jump spec exposes an arc offset and weapon spec stays non-looping', () => {
  const catalog = buildAnimationCatalog(['idle', 'jump', 'weapon']);

  const jumpSpec = resolveAnimationSpec(
    { state: 'jumping', stateFrames: Math.ceil(GameConfig.JUMP_DURATION / 2) },
    catalog
  );
  const weaponSpec = resolveAnimationSpec({ state: 'attack_active', stateFrames: 0 }, catalog);

  assert.equal(jumpSpec.loop, false);
  assert.ok(jumpSpec.yOffsetPx > 0);
  assert.equal(weaponSpec.loop, false);
  assert.equal(weaponSpec.yOffsetPx, 0);
});
