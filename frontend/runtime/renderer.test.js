'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { MiniGameRenderer } = require('./renderer');

function createRuntime() {
  return {
    resetCalls: 0,
    resetGameState() {
      this.resetCalls += 1;
    },
    snapshot() {
      return {
        bootReady: true,
        currentRoom: null,
        game: { startData: null },
        session: { userId: 1 },
        socketStatus: 'connected',
      };
    },
  };
}

test('battle buttons expose weapon jump dodge and block actions', () => {
  const renderer = new MiniGameRenderer(createRuntime(), null);
  renderer.width = 375;
  renderer.height = 667;

  const buttons = renderer._getBattleButtons();

  assert.deepEqual(
    buttons.map((button) => button.id),
    ['weapon', 'jump', 'dodge', 'block']
  );
});

test('battle button presses trigger the expected input actions', () => {
  const renderer = new MiniGameRenderer(createRuntime(), null);
  renderer.width = 375;
  renderer.height = 667;

  const buttons = renderer._getBattleButtons();
  const weapon = buttons.find((button) => button.id === 'weapon');
  const jump = buttons.find((button) => button.id === 'jump');
  const block = buttons.find((button) => button.id === 'block');

  weapon.onPress();
  jump.onPress();
  assert.deepEqual(new Set(renderer._input.consumeActions()), new Set(['weapon', 'jump']));

  block.onPress();
  assert.deepEqual(renderer._input.consumeActions(), ['block']);
  block.onRelease();
  assert.deepEqual(renderer._input.consumeActions(), []);
});

test('teardown clears cooldowns and touch state', () => {
  const runtime = createRuntime();
  const renderer = new MiniGameRenderer(runtime, null);
  renderer._battle.cooldowns.weaponUntil = 10;
  renderer._battle.cooldowns.jumpUntil = 20;
  renderer._battle.cooldowns.dodgeUntil = 30;
  renderer._joystickTouchId = 1;
  renderer._blockTouchId = 2;
  renderer._joystickVector = { x: 1, y: 1 };

  renderer._teardownBattle();

  assert.equal(renderer._battle.cooldowns.weaponUntil, 0);
  assert.equal(renderer._battle.cooldowns.jumpUntil, 0);
  assert.equal(renderer._battle.cooldowns.dodgeUntil, 0);
  assert.equal(renderer._joystickTouchId, null);
  assert.equal(renderer._blockTouchId, null);
  assert.deepEqual(renderer._joystickVector, { x: 0, y: 0 });
  assert.equal(runtime.resetCalls, 1);
});
