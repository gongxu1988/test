'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const config = require('../config');
const { resolveAnimationCatalog, computeAirborneOffset, getEntityAnimationSpec } = require('./spine-role');

test('resolveAnimationCatalog prefers concrete run jump and weapon clips when present', () => {
  const resolved = resolveAnimationCatalog(
    new Set([
      'idle',
      'walk',
      'climbdown',
      'hurt',
      'die',
      'weaponskill02_1',
      'weaponskill02_2',
      'weaponskill02_3',
    ]),
    config.getRoleSpineAnimationAliases()
  );

  assert.equal(resolved.run, 'walk');
  assert.equal(resolved.jump, 'climbdown');
  assert.equal(resolved.attackVariants[0].startup, 'weaponskill02_1');
  assert.equal(resolved.attackVariants[0].active, 'weaponskill02_2');
  assert.equal(resolved.attackVariants[0].recovery, 'weaponskill02_3');
});

test('resolveAnimationCatalog falls back safely when aliases are missing', () => {
  const resolved = resolveAnimationCatalog(
    new Set(['idle', 'skill_combo1']),
    config.getRoleSpineAnimationAliases()
  );

  assert.equal(resolved.idle, 'idle');
  assert.equal(resolved.run, 'idle');
  assert.equal(resolved.jump, 'idle');
  assert.equal(resolved.attackVariants[0].startup, 'skill_combo1');
});

test('animation spec exposes airborne offset and non-looping weapon clips', () => {
  const resolved = resolveAnimationCatalog(
    new Set(['idle', 'climbdown', 'weaponskill02_1', 'weaponskill02_2', 'weaponskill02_3']),
    config.getRoleSpineAnimationAliases()
  );
  const instance = { attackVariantIndex: -1 };
  const jumpSpec = getEntityAnimationSpec({ state: 'jumping', stateFrames: 2 }, resolved, instance);

  assert.equal(jumpSpec.name, 'climbdown');
  assert.equal(jumpSpec.loop, false);
  assert.ok(jumpSpec.yOffset > 0);
  assert.ok(computeAirborneOffset({ state: 'jumping', stateFrames: 2 }) > 0);

  const startupSpec = getEntityAnimationSpec({ state: 'attack_startup', stateFrames: 0 }, resolved, instance);
  const activeSpec = getEntityAnimationSpec({ state: 'attack_active', stateFrames: 1 }, resolved, instance);

  assert.equal(startupSpec.name, 'weaponskill02_1');
  assert.equal(activeSpec.name, 'weaponskill02_2');
  assert.equal(activeSpec.loop, false);
});
