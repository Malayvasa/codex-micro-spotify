'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const CLI_PATH = path.resolve(
  __dirname,
  '../plugins/codex-micro-spotify/skills/spotifylights/scripts/spotify-lights.cjs',
);
const CLIENT_ID = '0123456789abcdef0123456789abcdef';
const CONFIG = {
  version: 1,
  clientId: CLIENT_ID,
  redirectUri: 'http://127.0.0.1:43819/callback',
};

function captureOutput() {
  const stdout = [];
  const stderr = [];
  return {
    stdout: {write: (value) => stdout.push(String(value))},
    stderr: {write: (value) => stderr.push(String(value))},
    stdoutText: () => stdout.join(''),
    stderrText: () => stderr.join(''),
  };
}

function memoryConfig(initial = null) {
  let value = initial;
  return {
    read: () => value,
    write(next) {
      value = {...next};
      return value;
    },
    remove() {
      value = null;
    },
  };
}

function memoryStore(initial = null) {
  let value = initial;
  return {
    logPath: '/tmp/codex-micro-spotify-test.log',
    read: () => value,
    write(next) {
      value = JSON.parse(JSON.stringify(next));
      return value;
    },
    updateForGeneration(generation, updater) {
      if (!value || value.generation !== generation) return false;
      value = updater(value);
      return true;
    },
    remove() {
      value = null;
    },
  };
}

function baseDependencies(overrides = {}) {
  const output = captureOutput();
  return {
    output,
    dependencies: {
      platform: 'darwin',
      stdout: output.stdout,
      stderr: output.stderr,
      configStore: memoryConfig(),
      store: memoryStore(),
      getRefreshTokenImpl: async () => null,
      setRefreshTokenImpl: async () => {},
      deleteRefreshTokenImpl: async () => {},
      probeDeviceImpl: async () => ({connected: true}),
      setAmbientSnakeImpl: async () => {},
      clearAmbientImpl: async () => {},
      sleepImpl: async () => {},
      isOwned: async () => false,
      ...overrides,
    },
  };
}

test('setup authorizes, persists, and runs a short hardware check', async () => {
  const {main} = require(CLI_PATH);
  const configStore = memoryConfig();
  const tokens = [];
  const events = [];
  const {dependencies, output} = baseDependencies({
    configStore,
    authorizeSpotifyImpl: async ({clientId}) => {
      events.push(`authorize:${clientId}`);
      return {
        accessToken: 'access-value',
        refreshToken: 'refresh-value',
        expiresIn: 3600,
      };
    },
    setRefreshTokenImpl: async (token) => tokens.push(token),
    probeDeviceImpl: async () => events.push('probe'),
    setAmbientSnakeImpl: async (color) => events.push(`set:${color}`),
    clearAmbientImpl: async () => events.push('clear'),
    sleepImpl: async (milliseconds) => events.push(`sleep:${milliseconds}`),
  });

  assert.equal(
    await main(['setup', '--client-id', CLIENT_ID], dependencies),
    0,
  );
  assert.deepEqual(configStore.read(), CONFIG);
  assert.deepEqual(tokens, ['refresh-value']);
  assert.deepEqual(events, [
    'probe',
    `authorize:${CLIENT_ID}`,
    'set:#1DB954',
    'sleep:2000',
    'clear',
  ]);
  assert.match(output.stdoutText(), /ready/i);
  assert.doesNotMatch(output.stdoutText(), /refresh-value|access-value/);
});

test('start refuses incomplete setup', async () => {
  const {main} = require(CLI_PATH);
  const {dependencies, output} = baseDependencies();

  assert.equal(await main(['start'], dependencies), 1);
  assert.match(output.stderrText(), /setup/i);
});

test('start creates one owned detached worker', async () => {
  const {main} = require(CLI_PATH);
  const store = memoryStore();
  const spawns = [];
  const {dependencies, output} = baseDependencies({
    configStore: memoryConfig(CONFIG),
    store,
    getRefreshTokenImpl: async () => 'refresh-value',
    randomUUID: () => 'generation-new',
    spawnWorker: (generation, logPath) => {
      spawns.push({generation, logPath});
      return {pid: 456};
    },
    waitForReady: async (generation) => ({
      version: 1,
      generation,
      pid: 456,
      phase: 'running',
      track: {
        id: 'track',
        name: 'Song',
        artist: 'Artist',
        album: 'Album',
        artworkUrl: 'https://image.test/album.jpg',
        source: 'playing',
      },
      color: '#23748B',
      updatedAt: '2026-07-24T12:00:00.000Z',
      error: null,
    }),
  });

  assert.equal(await main(['start'], dependencies), 0);
  assert.deepEqual(spawns, [{
    generation: 'generation-new',
    logPath: '/tmp/codex-micro-spotify-test.log',
  }]);
  assert.equal(store.read().pid, 456);
  assert.match(output.stdoutText(), /Song/);
  assert.match(output.stdoutText(), /#23748B/);
});

test('status JSON reports setup and no secrets', async () => {
  const {main} = require(CLI_PATH);
  const {dependencies, output} = baseDependencies({
    configStore: memoryConfig(CONFIG),
    getRefreshTokenImpl: async () => 'refresh-value',
  });

  assert.equal(await main(['status', '--json'], dependencies), 0);
  const status = JSON.parse(output.stdoutText());
  assert.equal(status.setup, true);
  assert.equal(status.active, false);
  assert.doesNotMatch(output.stdoutText(), /refresh-value|accessToken/);
});

test('stop terminates only an owned worker and clears the ring', async () => {
  const {main} = require(CLI_PATH);
  const store = memoryStore({
    version: 1,
    generation: 'generation-a',
    pid: 123,
    phase: 'running',
    track: null,
    color: '#23748B',
    updatedAt: null,
    error: null,
  });
  const signals = [];
  let cleared = 0;
  const {dependencies} = baseDependencies({
    store,
    isOwned: async () => true,
    killImpl: (pid, signal) => signals.push({pid, signal}),
    waitForExit: async () => true,
    clearAmbientImpl: async () => {
      cleared += 1;
    },
    randomUUID: () => 'generation-stop',
  });

  assert.equal(await main(['stop'], dependencies), 0);
  assert.deepEqual(signals, [{pid: 123, signal: 'SIGTERM'}]);
  assert.equal(cleared, 1);
});

test('reset requires confirmation and removes all local authorization', async () => {
  const {main} = require(CLI_PATH);
  const configStore = memoryConfig(CONFIG);
  const store = memoryStore();
  let deleted = 0;
  let cleared = 0;
  const {dependencies} = baseDependencies({
    configStore,
    store,
    getRefreshTokenImpl: async () => 'refresh-value',
    deleteRefreshTokenImpl: async () => {
      deleted += 1;
    },
    clearAmbientImpl: async () => {
      cleared += 1;
    },
  });

  assert.equal(await main(['reset'], dependencies), 2);
  assert.equal(deleted, 0);
  assert.deepEqual(configStore.read(), CONFIG);

  assert.equal(await main(['reset', '--yes'], dependencies), 0);
  assert.equal(deleted, 1);
  assert.equal(configStore.read(), null);
  assert.equal(store.read(), null);
  assert.equal(cleared, 1);
});

test('worker creates the Spotify client from stored config', async () => {
  const {main} = require(CLI_PATH);
  const calls = [];
  const fakeClient = {getCurrentlyPlaying: async () => null};
  const {dependencies} = baseDependencies({
    configStore: memoryConfig(CONFIG),
    createSpotifyClientImpl: (options) => {
      calls.push({type: 'client', options});
      return fakeClient;
    },
    runWorkerImpl: async (options) => {
      calls.push({type: 'worker', options});
    },
  });

  assert.equal(await main(['worker', 'generation-a'], dependencies), 0);
  assert.equal(calls[0].type, 'client');
  assert.equal(calls[0].options.clientId, CLIENT_ID);
  assert.equal(calls[1].type, 'worker');
  assert.equal(calls[1].options.generation, 'generation-a');
  assert.equal(calls[1].options.spotifyClient, fakeClient);
});

