'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const runtime = require('./app');

function flushPromises() {
  return new Promise((resolve) => setImmediate(resolve));
}

test('game over refreshes current room and room list', async () => {
  runtime.state.currentRoom = { id: 12, status: 'playing' };
  runtime.state.game.state = 'running';

  let refreshedRoomId = 0;
  let refreshRoomsCalls = 0;
  runtime._refreshCurrentRoom = (roomId) => {
    refreshedRoomId = roomId;
  };
  runtime.refreshRooms = () => {
    refreshRoomsCalls += 1;
    return Promise.resolve([]);
  };
  runtime._recordError = () => {};

  runtime._handleSocketMessage({
    type: 'game_over',
    data: { reason: 'timeout' },
  });

  await flushPromises();

  assert.equal(runtime.state.game.state, 'finished');
  assert.deepEqual(runtime.state.game.result, { reason: 'timeout' });
  assert.equal(refreshedRoomId, 12);
  assert.equal(refreshRoomsCalls, 1);
});

test('auto leave allows finished games but blocks active matches', async () => {
  runtime.state.currentRoom = { id: 9 };
  runtime.state.game.state = 'finished';

  const leaveCalls = [];
  runtime.leaveRoom = (roomId) => {
    leaveCalls.push(roomId);
    return Promise.resolve();
  };
  runtime._log = () => {};

  runtime._autoLeaveCurrentRoom('hide');
  await flushPromises();

  runtime.state.currentRoom = { id: 10 };
  runtime.state.game.state = 'running';
  runtime._autoLeaveCurrentRoom('hide');
  await flushPromises();

  assert.deepEqual(leaveCalls, [9]);
});
