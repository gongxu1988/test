'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { MiniGameRenderer } = require('./renderer');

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
    beginPath() {},
    arc() {},
    arcTo() {},
    moveTo() {},
    closePath() {},
    fill() {},
    stroke() {},
    fillRect() {},
    strokeRect() {},
    clearRect() {},
    scale() {},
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
    jumpUntil: 0,
  };
  return { renderer, runtime };
}

test('battle buttons expose jump and weapon aliases while keeping block semantics', () => {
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
    ['weapon', 'jump', 'block']
  );

  buttons[0].onPress();
  buttons[1].onPress();
  buttons[2].onPress();
  buttons[2].onRelease();

  assert.deepEqual(actions, ['attack', 'dodge']);
  assert.deepEqual(held, [
    ['block', true],
    ['block', false],
  ]);
});

test('battle touch handling triggers alias actions and releases held block', () => {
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
  assert.equal(renderer._blockTouchId, 13);

  renderer.buttons = buttons.map((button) => ({
    id: button.id,
    x: button.cx - button.radius,
    y: button.cy - button.radius,
    w: button.radius * 2,
    h: button.radius * 2,
    onRelease: button.onRelease,
  }));
  renderer._handleTouchEnd({
    changedTouches: [{ identifier: 13, clientX: buttons[2].cx, clientY: buttons[2].cy }],
  });

  assert.deepEqual(actions, ['attack', 'dodge']);
  assert.deepEqual(held, [
    ['block', true],
    ['block', false],
  ]);
});

test('battle HUD and teardown track jump and weapon cooldown state', () => {
  const { renderer, runtime } = createRenderer();
  renderer._battle.phase = 'playing';
  renderer._battle.cooldowns.weaponUntil = Date.now() + 400;
  renderer._battle.cooldowns.jumpUntil = Date.now() + 700;
  renderer._battle.cooldowns.attackUntil = renderer._battle.cooldowns.weaponUntil;
  renderer._battle.cooldowns.dodgeUntil = renderer._battle.cooldowns.jumpUntil;
  renderer._battle.frameSync = { destroy() {} };
  renderer._blockTouchId = 9;
  renderer._joystickTouchId = 8;
  renderer._joystickVector = { x: 1, y: 1 };

  renderer._drawBattleHud(renderer._battle, { state: 'jumping', hp: 88 }, { y: 84, h: 280 });

  assert.ok(renderer.ctx.texts.some((text) => text.indexOf('武器冷却') >= 0));
  assert.ok(renderer.ctx.texts.some((text) => text.indexOf('跳跃冷却') >= 0));

  renderer._teardownBattle();

  assert.equal(renderer._battle.cooldowns.weaponUntil, 0);
  assert.equal(renderer._battle.cooldowns.jumpUntil, 0);
  assert.equal(renderer._battle.cooldowns.attackUntil, 0);
  assert.equal(renderer._battle.cooldowns.dodgeUntil, 0);
  assert.equal(renderer._blockTouchId, null);
  assert.equal(renderer._joystickTouchId, null);
  assert.deepEqual(renderer._joystickVector, { x: 0, y: 0 });
  assert.equal(runtime.resetGameStateCalled, 1);
});
