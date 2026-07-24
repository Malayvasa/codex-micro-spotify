'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const AMBIENT_PATH = path.resolve(
  __dirname,
  '../plugins/codex-micro-spotify/skills/spotifylights/scripts/lib/ambient.cjs',
);

function loadAmbient() {
  return require(AMBIENT_PATH);
}

function fakeDevice(writes, events) {
  return class FakeDevice {
    async connect() {
      events.push('connect');
    }

    async setLightingConfig(value) {
      events.push('write');
      writes.push(value);
    }

    async close() {
      events.push('close');
    }
  };
}

test('setAmbientSnake writes only the complete ambient snake config', async () => {
  const {setAmbientSnake} = loadAmbient();
  const writes = [];
  const events = [];
  const lockEvents = [];

  await setAmbientSnake('#23748B', {
    speed: 0.85,
    Device: fakeDevice(writes, events),
    withLock: async (callback) => {
      lockEvents.push('lock');
      const result = await callback();
      lockEvents.push('unlock');
      return result;
    },
  });

  assert.deepEqual(events, ['connect', 'write', 'close']);
  assert.deepEqual(lockEvents, ['lock', 'unlock']);
  assert.deepEqual(writes, [{
    keys: {e: 0, b: 0, s: 0, m: 0, c: 0},
    ambient: {e: 2, b: 1, s: 0.85, m: 0, c: 0x23748B},
  }]);
});

test('clearAmbient writes a complete off config', async () => {
  const {clearAmbient} = loadAmbient();
  const writes = [];
  const events = [];

  await clearAmbient({
    Device: fakeDevice(writes, events),
    withLock: async (callback) => callback(),
  });

  assert.deepEqual(writes, [{
    keys: {e: 0, b: 0, s: 0, m: 0, c: 0},
    ambient: {e: 0, b: 0, s: 0, m: 0, c: 0},
  }]);
  assert.deepEqual(events, ['connect', 'write', 'close']);
});

test('probeDevice connects and closes without writing lighting state', async () => {
  const {probeDevice} = loadAmbient();
  const writes = [];
  const events = [];

  assert.deepEqual(
    await probeDevice({Device: fakeDevice(writes, events)}),
    {connected: true},
  );
  assert.deepEqual(writes, []);
  assert.deepEqual(events, ['connect', 'close']);
});

test('setAmbientSnake rejects malformed colors before connecting', async () => {
  const {setAmbientSnake} = loadAmbient();
  const events = [];

  await assert.rejects(
    setAmbientSnake('spotify-green', {
      Device: fakeDevice([], events),
      withLock: async (callback) => callback(),
    }),
    /six-digit uppercase hex/i,
  );
  assert.deepEqual(events, []);
});

