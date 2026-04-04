'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const config = require('../config');
const { SpineRoleRenderer, resolveAnimationCatalog, computeAirborneOffset, getEntityAnimationSpec } = require('./spine-role');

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

test('resolveAnimationCatalog supports fuzzy attack alias matching', () => {
  const resolved = resolveAnimationCatalog(
    new Set(['idle', 'weaponskill02_combo']),
    config.getRoleSpineAnimationAliases()
  );

  assert.equal(resolved.attackVariants[0].startup, 'weaponskill02_combo');
});

test('animation spec exposes airborne offset and non-looping weapon clips', () => {
  const resolved = resolveAnimationCatalog(
    new Set(['idle', 'climbdown', 'weaponskill02_1', 'weaponskill02_2', 'weaponskill02_3', 'weaponskill05_123']),
    config.getRoleSpineAnimationAliases()
  );
  const instance = { attackVariantIndex: -1 };
  const jumpSpec = getEntityAnimationSpec({ state: 'jumping', stateFrames: 2 }, resolved, instance);

  assert.equal(jumpSpec.name, 'climbdown');
  assert.equal(jumpSpec.loop, false);
  assert.ok(jumpSpec.yOffset > 0);
  assert.ok(computeAirborneOffset({ state: 'jumping', stateFrames: 2 }) > 0);

  const startupSpec = getEntityAnimationSpec({
    state: 'attack_startup',
    stateFrames: 0,
    currentActionKind: 'weapon',
    currentAttack: {
      animationPhases: {
        startup: ['weaponskill02_1'],
        active: ['weaponskill02_2'],
        recovery: ['weaponskill02_3'],
      },
    },
  }, resolved, instance);
  const activeSpec = getEntityAnimationSpec({
    state: 'attack_active',
    stateFrames: 1,
    currentActionKind: 'skill3',
    currentAttack: {
      animationClip: ['weaponskill05_123'],
      animationPhases: {
        startup: ['weaponskill05_123'],
        active: ['weaponskill05_123'],
        recovery: ['idle'],
      },
    },
  }, resolved, instance);

  assert.equal(startupSpec.name, 'weaponskill02_1');
  assert.equal(activeSpec.name, 'weaponskill05_123');
  assert.equal(activeSpec.loop, false);
});

test('animation clip stays fixed across attack phases for a weapon action', () => {
  const resolved = resolveAnimationCatalog(
    new Set(['idle', 'weaponskill07_1', 'weaponskill07_2', 'weaponskill07_3']),
    config.getRoleSpineAnimationAliases()
  );
  const instance = { attackVariantIndex: -1 };
  const attack = {
    animationClip: ['weaponskill07_1'],
    animationPhases: {
      startup: ['weaponskill07_1'],
      active: ['weaponskill07_2'],
      recovery: ['weaponskill07_3'],
    },
  };

  const startupSpec = getEntityAnimationSpec({
    state: 'attack_startup',
    currentActionKind: 'weapon',
    currentAttack: attack,
  }, resolved, instance);
  const activeSpec = getEntityAnimationSpec({
    state: 'attack_active',
    currentActionKind: 'weapon',
    currentAttack: attack,
  }, resolved, instance);
  const recoverySpec = getEntityAnimationSpec({
    state: 'attack_recovery',
    currentActionKind: 'weapon',
    currentAttack: attack,
  }, resolved, instance);

  assert.equal(startupSpec.name, 'weaponskill07_1');
  assert.equal(activeSpec.name, 'weaponskill07_1');
  assert.equal(recoverySpec.name, 'weaponskill07_1');
});

test('drawRegion resolves drawable assets from skin attachments when atlas lookup misses', () => {
  const calls = [];
  const renderer = new SpineRoleRenderer({
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    drawImage() {
      calls.push(Array.from(arguments));
    },
    globalAlpha: 1,
  });

  renderer._isReady = true;
  renderer._image = {};
  renderer._atlas = {
    findRegion(name) {
      return name === 'atlas_only'
        ? { x: 0, y: 0, width: 8, height: 8, originalWidth: 8, originalHeight: 8 }
        : null;
    },
  };
  renderer._skeletonData = {
    skins: [{
      getAttachments() {
        return [{
          name: 'Weapon_Arrow',
          attachment: {
            name: 'Weapon_Arrow',
            path: 'bow/arrow',
            region: { x: 12, y: 18, width: 40, height: 14, originalWidth: 48, originalHeight: 16 },
          },
        }];
      },
    }],
  };
  renderer._drawableRegionCache = new Map();

  assert.equal(renderer.hasRegion('Weapon_Arrow'), true);
  assert.equal(renderer.hasRegion('bow/arrow'), true);
  assert.equal(renderer.drawRegion('Weapon_Arrow', 10, 20, {}), true);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].slice(1, 5), [12, 18, 40, 14]);
});
