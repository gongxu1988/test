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
    fillRect() {},
    strokeRect() {},
    clearRect() {},
    scale() {},
    save() {},
    restore() {},
    fillText(text) {
      texts.push(String(text));
    },
  };
}

function createRenderer() {
  const runtime = createRuntime();
  const renderer = new MiniGameRenderer(runtime, null);
  renderer.width = 375;
  renderer.height = 667;
  renderer.ctx = createContextRecorder();
  renderer._battle.active = true;
  renderer._battle.cooldowns = {
    attackUntil: 0,
    dodgeUntil: 0,
    weaponUntil: 0,
    skillUntil: 0,
    jumpUntil: 0,
  };
  return { renderer, runtime };
}

test('battle buttons expose weapon skill jump and block', () => {
  const { renderer } = createRenderer();
  const actions = [];
  const held = [];
  renderer._input = {
    triggerAction(action) {
      actions.push(action);
    },
    setActionHeld(action, active) {
      held.push([action, active]);
    },
    reset() {},
    setMove() {},
  };

  const buttons = renderer._getBattleButtons();

  assert.deepEqual(
    buttons.map((button) => button.id),
    ['weapon', 'skill', 'jump', 'block']
  );

  buttons[0].onPress();
  buttons[1].onPress();
  buttons[2].onPress();
  buttons[3].onPress();
  buttons[3].onRelease();

  assert.deepEqual(actions, ['weapon', 'skill', 'jump']);
  assert.deepEqual(held, [
    ['block', true],
    ['block', false],
  ]);
});

test('battle touch handling triggers manual skill and releases held block', () => {
  const { renderer } = createRenderer();
  const actions = [];
  const held = [];
  renderer._input = {
    triggerAction(action) {
      actions.push(action);
    },
    setActionHeld(action, active) {
      held.push([action, active]);
    },
    reset() {},
    setMove() {},
  };

  const buttons = renderer._getBattleButtons();

  assert.equal(renderer._tryHandleBattleTouchStart(11, buttons[0].cx, buttons[0].cy), true);
  assert.equal(renderer._tryHandleBattleTouchStart(12, buttons[1].cx, buttons[1].cy), true);
  assert.equal(renderer._tryHandleBattleTouchStart(13, buttons[2].cx, buttons[2].cy), true);
  assert.equal(renderer._tryHandleBattleTouchStart(14, buttons[3].cx, buttons[3].cy), true);
  assert.equal(renderer._blockTouchId, 14);

  renderer.buttons = buttons.map((button) => ({
    id: button.id,
    x: button.cx - button.radius,
    y: button.cy - button.radius,
    w: button.radius * 2,
    h: button.radius * 2,
    onRelease: button.onRelease,
  }));
  renderer._handleTouchEnd({
    changedTouches: [{ identifier: 14, clientX: buttons[3].cx, clientY: buttons[3].cy }],
  });

  assert.deepEqual(actions, ['weapon', 'skill', 'jump']);
  assert.deepEqual(held, [
    ['block', true],
    ['block', false],
  ]);
});

test('battle HUD, effects and teardown track role skill and shield-counter state', () => {
  const { renderer, runtime } = createRenderer();
  renderer._battle.phase = 'playing';
  renderer._battle.cooldowns.weaponUntil = Date.now() + 400;
  renderer._battle.cooldowns.skillUntil = Date.now() + 700;
  renderer._battle.cooldowns.jumpUntil = Date.now() + 500;
  renderer._battle.frameSync = { destroy() {} };
  renderer._blockTouchId = 9;
  renderer._joystickTouchId = 8;
  renderer._joystickVector = { x: 1, y: 1 };
  renderer._battle.world = {
    getEntity() {
      return {
        posX: fpFromInt(100),
        posY: fpFromInt(120),
        roleKey: 'mage',
        roleConfig: { shortLabel: '法', label: '法师' },
        hp: 88,
      };
    },
    getAllEntities() {
      return [{
        playerId: 1,
        posX: fpFromInt(100),
        posY: fpFromInt(120),
        roleKey: 'mage',
        roleConfig: { shortLabel: '法', label: '法师' },
        currentActionKind: 'skill',
        currentAttack: { effectType: 'nova', attackType: 'ranged' },
        state: 'attack_active',
        hp: 88,
        isAlive: true,
        facingRight: true,
      }];
    },
    logicFrame: 12,
    localPlayer: { state: 'attack_active', hp: 88, displayRole: '法师' },
  };

  renderer._drawBattleHud(renderer._battle, renderer._battle.world.localPlayer, { y: 84, h: 280 });
  renderer._syncActionEffects();

  assert.ok(renderer.ctx.texts.some((text) => text.indexOf('技能冷却') >= 0));
  assert.ok(renderer.ctx.texts.some((text) => text.indexOf('职业: 法师') >= 0));
  assert.ok(renderer._battle.effects.some((effect) => effect.type === 'nova'));

  renderer._pushCombatEffect({ type: 'parryShield', playerId: 1, roleKey: 'mage', until: Date.now() + 100 });
  renderer._drawBattleEffects({ x: 20, y: 84, w: 200, h: 200 });

  renderer._teardownBattle();

  assert.equal(renderer._battle.cooldowns.weaponUntil, 0);
  assert.equal(renderer._battle.cooldowns.skillUntil, 0);
  assert.equal(renderer._battle.cooldowns.jumpUntil, 0);
  assert.equal(renderer._blockTouchId, null);
  assert.equal(renderer._joystickTouchId, null);
  assert.deepEqual(renderer._joystickVector, { x: 0, y: 0 });
  assert.equal(runtime.resetGameStateCalled, 1);
});
