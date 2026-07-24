'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const STORE_PATH = path.resolve(
  __dirname,
  '../plugins/codex-micro-spotify/skills/spotifylights/scripts/lib/session-store.cjs',
);
const WORKER_PATH = path.resolve(
  __dirname,
  '../plugins/codex-micro-spotify/skills/spotifylights/scripts/lib/worker.cjs',
);
const DOMINANT_COLOR = '#005CB8';

function track(overrides = {}) {
  return {
    id: 'track-new',
    name: 'New track',
    artist: 'Artist',
    album: 'Album',
    artworkUrl: 'https://image.test/new.jpg',
    source: 'playing',
    ...overrides,
  };
}

function state(overrides = {}) {
  return {
    version: 1,
    generation: 'generation-a',
    pid: 321,
    phase: 'running',
    track: track({id: 'track-old', artworkUrl: 'https://image.test/old.jpg'}),
    color: DOMINANT_COLOR,
    updatedAt: '2026-07-24T11:59:30.000Z',
    error: null,
    ...overrides,
  };
}

function storeWith(t, initial = state()) {
  const {createSessionStore} = require(STORE_PATH);
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-worker-test-'));
  t.after(() => fs.rmSync(rootDir, {recursive: true, force: true}));
  const store = createSessionStore({rootDir});
  store.write(initial);
  return store;
}

test('refreshColor replaces a changed album with its vivid color', async (t) => {
  const {refreshColor} = require(WORKER_PATH);
  const store = storeWith(t);
  const downloads = [];

  assert.deepEqual(await refreshColor({
    generation: 'generation-a',
    store,
    getCurrentlyPlaying: async () => track(),
    artworkToBmp: async (url) => {
      downloads.push(url);
      return Buffer.from('bmp');
    },
    dominantFromImage: () => '#336699',
  }), {action: 'refreshed'});

  assert.deepEqual(downloads, ['https://image.test/new.jpg']);
  assert.equal(store.read().color, DOMINANT_COLOR);
  assert.equal(store.read().track.id, 'track-new');
});

test('refreshColor keeps the last color while playback is paused', async (t) => {
  const {refreshColor} = require(WORKER_PATH);
  const previous = state();
  const store = storeWith(t, previous);

  assert.deepEqual(await refreshColor({
    generation: 'generation-a',
    store,
    getCurrentlyPlaying: async () => null,
    artworkToBmp: async () => {
      throw new Error('must not download');
    },
  }), {action: 'paused'});
  assert.equal(store.read().color, previous.color);
  assert.deepEqual(store.read().track, previous.track);
});

test('refreshColor reuses unchanged artwork', async (t) => {
  const {refreshColor} = require(WORKER_PATH);
  const currentTrack = track();
  const store = storeWith(t, state({track: currentTrack}));

  assert.deepEqual(await refreshColor({
    generation: 'generation-a',
    store,
    getCurrentlyPlaying: async () => currentTrack,
    artworkToBmp: async () => {
      throw new Error('must not download');
    },
  }), {action: 'unchanged'});
});

test('renderDominantSnake writes one stable color', async (t) => {
  const {renderDominantSnake} = require(WORKER_PATH);
  const store = storeWith(t, state({updatedAt: null}));
  const frames = [];

  const result = await renderDominantSnake({
    generation: 'generation-a',
    store,
    setFrame: async (color) => frames.push(color),
    now: () => new Date('2026-07-24T12:00:00.000Z'),
  });

  assert.deepEqual(result, {
    action: 'rendered',
    color: DOMINANT_COLOR,
    error: null,
  });
  assert.deepEqual(frames, [DOMINANT_COLOR]);
  assert.equal(store.read().updatedAt, '2026-07-24T12:00:00.000Z');
});

test('renderDominantSnake waits quietly before the first track', async (t) => {
  const {renderDominantSnake} = require(WORKER_PATH);
  const store = storeWith(t, state({track: null, color: null}));
  const frames = [];

  assert.deepEqual(await renderDominantSnake({
    generation: 'generation-a',
    store,
    setFrame: async (color) => frames.push(color),
  }), {action: 'waiting', color: null, error: null});
  assert.deepEqual(frames, []);
  assert.equal(store.read().error, null);
});

test('worker polls every second independently of 750ms rendering', async (t) => {
  const {
    FRAME_CADENCE_MS,
    POLL_INTERVAL_MS,
    runWorker,
  } = require(WORKER_PATH);
  const store = storeWith(t);
  let clock = 0;
  const refreshes = [];
  const renders = [];

  await runWorker({
    generation: 'generation-a',
    store,
    maxFrames: 5,
    monotonicNow: () => clock,
    refreshColorImpl: async () => {
      refreshes.push(clock);
      return {action: 'unchanged'};
    },
    renderDominantSnakeImpl: async () => {
      renders.push(clock);
      clock += 50;
      return {action: 'rendered', color: DOMINANT_COLOR};
    },
    sleepImpl: async (milliseconds) => {
      clock += milliseconds;
    },
  });

  assert.equal(POLL_INTERVAL_MS, 1000);
  assert.equal(FRAME_CADENCE_MS, 750);
  assert.deepEqual(refreshes, [0, 1000, 2000, 3000]);
  assert.deepEqual(renders, [0, 750, 1500, 2250, 3000]);
});

test('slow Spotify refresh starts a fresh frame cadence', async (t) => {
  const {runWorker} = require(WORKER_PATH);
  const store = storeWith(t);
  let clock = 0;
  const renders = [];

  await runWorker({
    generation: 'generation-a',
    store,
    maxFrames: 2,
    monotonicNow: () => clock,
    refreshColorImpl: async () => {
      clock += 1200;
      return {action: 'unchanged'};
    },
    renderDominantSnakeImpl: async () => {
      renders.push(clock);
      clock += 50;
      return {action: 'rendered', color: DOMINANT_COLOR};
    },
    sleepImpl: async (milliseconds) => {
      clock += milliseconds;
    },
  });

  assert.deepEqual(renders, [1200, 1950]);
});

