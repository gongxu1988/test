'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { MiniGameRenderer } = require('./renderer');
const { fpFromInt } = require('./native/fixed-point');

function createRuntime() {
  return {
    state: {
      bootReady: true,
      game: {},
      session: { userId: 1 },
      socketStatus: 'connected',
    },
    snapshot() {
      return this.state;
    },
    resetGameStateCalled: 0,
    resetGameState() {
      this.resetGameStateCalled += 1;
    },
    onEvent() {},
    offEvent() {},
    _recordError() {},
    _socket: { send() {} },
  };
}

function createContextRecorder() {
  const texts = [];
  return {
    texts,
    fillStyle: '#000',
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    lineWidth: 1,
    globalAlpha: 1,
    beginPath() {},
    arc() {},
    arcTo() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    fill() {},
    stroke() {},
    ellipse() {},
    fillRect() {},
    strokeRect() {},
    clearRect() {},
    scale() {},
    translate() {},
    save() {},
    restore() {},
    setLineDash() {},
    fillText(text) {
      texts.push(String(text));
    },
  };
}

function createRenderer() {
  const runtime = createRuntime();
  const renderer = new MiniGameRenderer(runtime, null);
  renderer.width = 667;
  renderer.height = 375;
  renderer.ctx = createContextRecorder();
  renderer._battle.active = true;
  renderer._battle.cooldowns = {
    attackUntil: 0,
    dodgeUntil: 0,
    weaponUntil: 0,
    weaponSwitchUntil: 0,
    skill1Until: 0,
    skill2Until: 0,
    skill3Until: 0,
    jumpUntil: 0,
  };
  return { renderer, runtime };
}

test('battle buttons expose large attack button with separated radial skills and side actions', () => {
  const { renderer } = createRenderer();
  const actions = [];
  renderer._input = {
    triggerAction(action) {
      actions.push(action);
    },
    reset() {},
    setMove() {},
  };

  const buttons = renderer._getBattleButtons();

  assert.deepEqual(
    buttons.map((button) => button.id),
    ['weapon', 'skill1', 'skill2', 'skill3', 'switch_weapon', 'jump', 'block']
  );

  buttons[0].onPress();
  buttons[5].onPress();
  buttons[1].onPress();
  buttons[2].onPress();
  buttons[3].onPress();
  buttons[4].onPress();
  buttons[6].onPress();

  assert.deepEqual(actions, ['weapon', 'jump', 'skill1', 'skill2', 'skill3', 'switch_weapon', 'block']);
  assert.ok(buttons[0].radius > buttons[1].radius);
  assert.notEqual(buttons[1].label, '技1');
  assert.ok(buttons[4].cx > buttons[0].cx);
  assert.ok(buttons[4].cy < buttons[5].cy);
  assert.ok(buttons[5].cy < buttons[6].cy);
  assert.ok(buttons[1].cx < buttons[0].cx);
  assert.ok(buttons[2].cy < buttons[1].cy);
  assert.ok(buttons[3].cy < buttons[0].cy);
  const bounds = buttons.reduce((box, button) => ({
    minX: Math.min(box.minX, button.cx - button.radius),
    maxX: Math.max(box.maxX, button.cx + button.radius),
    minY: Math.min(box.minY, button.cy - button.radius),
    maxY: Math.max(box.maxY, button.cy + button.radius),
  }), {
    minX: Number.POSITIVE_INFINITY,
    maxX: Number.NEGATIVE_INFINITY,
    minY: Number.POSITIVE_INFINITY,
    maxY: Number.NEGATIVE_INFINITY,
  });
  assert.ok(bounds.maxX - bounds.minX <= 180);
  assert.ok(bounds.maxY - bounds.minY <= 160);
});

test('battle touch handling triggers manual skills and tap block', () => {
  const { renderer } = createRenderer();
  const actions = [];
  renderer._input = {
    triggerAction(action) {
      actions.push(action);
    },
    reset() {},
    setMove() {},
  };

  const buttons = renderer._getBattleButtons();

  assert.equal(renderer._tryHandleBattleTouchStart(11, buttons[0].cx, buttons[0].cy), true);
  assert.equal(renderer._tryHandleBattleTouchStart(12, buttons[5].cx, buttons[5].cy), true);
  assert.equal(renderer._tryHandleBattleTouchStart(13, buttons[1].cx, buttons[1].cy), true);
  assert.equal(renderer._tryHandleBattleTouchStart(14, buttons[2].cx, buttons[2].cy), true);
  assert.equal(renderer._tryHandleBattleTouchStart(15, buttons[3].cx, buttons[3].cy), true);
  assert.equal(renderer._tryHandleBattleTouchStart(16, buttons[4].cx, buttons[4].cy), true);
  assert.equal(renderer._tryHandleBattleTouchStart(17, buttons[6].cx, buttons[6].cy), true);

  renderer.buttons = buttons.map((button) => ({
    id: button.id,
    x: button.cx - button.radius,
    y: button.cy - button.radius,
    w: button.radius * 2,
    h: button.radius * 2,
    onRelease: button.onRelease,
  }));
  renderer._handleTouchEnd({
    changedTouches: [{ identifier: 17, clientX: buttons[6].cx, clientY: buttons[6].cy }],
  });

  assert.deepEqual(actions, ['weapon', 'jump', 'skill1', 'skill2', 'skill3', 'switch_weapon', 'block']);
});

test('switch weapon preview does not apply a second local weapon swap', () => {
  const { renderer } = createRenderer();
  let applyCount = 0;
  renderer._battle.localPlayerId = 1;
  renderer._battle.world = {
    getEntity() {
      return {
        applyInput() {
          applyCount += 1;
        },
      };
    },
  };

  renderer._previewLocalAction('switch_weapon', '切换');

  assert.equal(applyCount, 0);
});

test('battle HUD, effects and teardown track weapon skill and shield-counter state', () => {
  const { renderer, runtime } = createRenderer();
  renderer._battle.phase = 'playing';
  renderer._battle.localPlayerId = 1;
  renderer._battle.cooldowns.weaponUntil = Date.now() + 400;
  renderer._battle.cooldowns.skill1Until = Date.now() + 700;
  renderer._battle.cooldowns.skill2Until = Date.now() + 400;
  renderer._battle.cooldowns.skill3Until = Date.now() + 500;
  renderer._battle.cooldowns.weaponSwitchUntil = Date.now() + 200;
  renderer._battle.cooldowns.jumpUntil = Date.now() + 500;
  renderer._battle.frameSync = { destroy() {} };
  renderer._blockTouchId = 9;
  renderer._joystickTouchId = 8;
  renderer._joystickVector = { x: 1, y: 1 };
  renderer._battle.world = {
    getEntity(playerId) {
      return this.getAllEntities().find((entity) => entity.playerId === playerId) || null;
    },
    getAllEntities() {
      return [{
        playerId: 1,
        posX: fpFromInt(100),
        posY: fpFromInt(120),
        currentTargetId: 2,
        roleKey: 'mage',
        roleConfig: { shortLabel: '法', label: '法师' },
        weaponKey: 'wand',
        weaponConfig: { shortLabel: '杖', label: '魔杖', weaponAttack: { hitbox: { offsetX: fpFromInt(108), halfWidth: fpFromInt(24), halfHeight: fpFromInt(16) } } },
        currentActionKind: 'skill3',
        currentAttack: {
          attackType: 'ranged',
          hitbox: { offsetX: fpFromInt(108), halfWidth: fpFromInt(24), halfHeight: fpFromInt(16) },
          projectileSprites: ['frame_001', 'frame_002'],
          projectileScale: 0.18,
        },
        state: 'attack_active',
        hp: 88,
        isAlive: true,
        facingRight: true,
      }, {
        playerId: 2,
        posX: fpFromInt(200),
        posY: fpFromInt(120),
        hp: 100,
        isAlive: true,
      }];
    },
    logicFrame: 12,
    localPlayer: { state: 'attack_active', hp: 88, displayRole: '法师', displayWeapon: '魔杖' },
  };

  renderer._drawBattleHud(renderer._battle, renderer._battle.world.localPlayer, { y: 84, h: 280 });
  renderer._syncActionEffects();
  renderer._spawnRangedEffectForHit({ attackerId: 1, targetId: 2, attackType: 'ranged' });
  renderer._previewLocalAction('block', '盾');
  renderer._previewLocalAction('skill1', '技1');

  assert.ok(renderer.ctx.texts.some((text) => text.indexOf('武器 魔杖') >= 0));
  assert.ok(renderer._battle.effects.some((effect) => effect.type === 'projectile'));

  renderer._spineRole = {
    hasRegion() {
      return true;
    },
    drawRegion() {
      return true;
    },
  };
  renderer._drawBattleEffects({ x: 20, y: 84, w: 200, h: 200 });

  renderer._teardownBattle();

  assert.equal(renderer._battle.cooldowns.weaponUntil, 0);
  assert.equal(renderer._battle.cooldowns.skill1Until, 0);
  assert.equal(renderer._battle.cooldowns.weaponSwitchUntil, 0);
  assert.equal(renderer._battle.cooldowns.jumpUntil, 0);
  assert.equal(renderer._blockTouchId, null);
  assert.equal(renderer._joystickTouchId, null);
  assert.deepEqual(renderer._joystickVector, { x: 0, y: 0 });
  assert.equal(runtime.resetGameStateCalled, 1);
});

test('arena mapping uses broad vertical range for movement', () => {
  const { renderer } = createRenderer();
  renderer._battle.startData = { map_width: fpFromInt(2560), map_height: fpFromInt(1440) };
  renderer._battle.world = {
    localPlayer: {
      posX: fpFromInt(1280),
      posY: fpFromInt(720),
    },
  };
  renderer._updateCamera();
  const arena = renderer._getArenaRect();
  const top = renderer._mapToArena(fpFromInt(1280), fpFromInt(1080), arena);
  const bottom = renderer._mapToArena(fpFromInt(100), 0, arena);
  const center = renderer._mapToArena(fpFromInt(1280), fpFromInt(720), arena);

  assert.ok(bottom.y - top.y > 180);
  assert.ok(center.y > renderer.height * 0.3);
  assert.ok(center.y < renderer.height * 0.7);
});

test('ranged projectile effects only spawn when target is inside attack distance', () => {
  const { renderer } = createRenderer();
  renderer._battle.world = {
    getEntity(playerId) {
      return this.getAllEntities().find((entity) => entity.playerId === playerId) || null;
    },
    getAllEntities() {
      return [{
        playerId: 1,
        posX: fpFromInt(100),
        posY: fpFromInt(120),
        currentTargetId: 2,
        currentAttack: {
          attackType: 'ranged',
          hitbox: { offsetX: fpFromInt(108), halfWidth: fpFromInt(24), halfHeight: fpFromInt(16) },
          projectileSprites: ['frame_001'],
          projectileScale: 0.18,
          projectileDuration: 260,
        },
      }, {
        playerId: 2,
        posX: fpFromInt(190),
        posY: fpFromInt(120),
      }, {
        playerId: 3,
        posX: fpFromInt(860),
        posY: fpFromInt(120),
      }];
    },
  };

  const attacker = renderer._battle.world.getEntity(1);
  const nearTarget = renderer._battle.world.getEntity(2);
  const farTarget = renderer._battle.world.getEntity(3);

  renderer._spawnProjectileForEntity(attacker, nearTarget);
  renderer._spawnProjectileForEntity(attacker, farTarget);

  assert.equal(renderer._battle.effects.length, 1);
  assert.equal(renderer._battle.effects[0].toX, nearTarget.posX);
});

test('projectile effects carry skill-specific metadata and fireballs drop from above', () => {
  const { renderer } = createRenderer();
  renderer._battle.world = {
    getEntity(playerId) {
      return this.getAllEntities().find((entity) => entity.playerId === playerId) || null;
    },
    getAllEntities() {
      return [{
        playerId: 1,
        posX: fpFromInt(100),
        posY: fpFromInt(120),
        currentTargetId: 2,
        weaponKey: 'wand',
        currentActionKind: 'skill3',
        currentAttack: {
          weaponKey: 'wand',
          effectType: 'arcaneSeal',
          attackType: 'ranged',
          hitbox: { offsetX: fpFromInt(108), halfWidth: fpFromInt(24), halfHeight: fpFromInt(16) },
          projectileSprites: ['frame_001'],
          projectileScale: 0.18,
          projectileDuration: 260,
        },
      }, {
        playerId: 2,
        posX: fpFromInt(190),
        posY: fpFromInt(150),
      }];
    },
  };

  const attacker = renderer._battle.world.getEntity(1);
  const target = renderer._battle.world.getEntity(2);
  renderer._spawnProjectileForEntity(attacker, target);

  assert.equal(renderer._battle.effects.length, 1);
  assert.equal(renderer._battle.effects[0].effectType, 'arcaneSeal');
  assert.equal(renderer._battle.effects[0].projectileKind, 'fireball');
  assert.equal(renderer._battle.effects[0].layer, 5);
  assert.ok(renderer._battle.effects[0].drawOffsetY >= 30);
  assert.ok(renderer._battle.effects[0].fromY > renderer._battle.effects[0].toY);
});

test('hit feedback adds residual visuals for weapon identity', () => {
  const { renderer } = createRenderer();
  renderer._battle.world = {
    getEntity(playerId) {
      return this.getAllEntities().find((entity) => entity.playerId === playerId) || null;
    },
    getAllEntities() {
      return [{
        playerId: 2,
        posX: fpFromInt(190),
        posY: fpFromInt(150),
        hp: 100,
        isAlive: true,
      }];
    },
  };

  renderer._spawnHitEffect({
    targetId: 2,
    attackType: 'ranged',
    effectType: 'arcaneSeal',
    parried: false,
    knockedDown: false,
  });

  assert.ok(renderer._battle.effects.some((effect) => effect.type === 'residual'));
  assert.ok(renderer._battle.effects.some((effect) => effect.type === 'burst'));
});
