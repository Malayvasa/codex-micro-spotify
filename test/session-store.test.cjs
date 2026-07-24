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

test('default session state lives under Application Support', () => {
  const {defaultRootDir} = require(STORE_PATH);

  assert.match(
    defaultRootDir(),
    /Library\/Application Support\/Codex Micro Spotify\/session$/,
  );
});

function state(overrides = {}) {
  return {
    version: 1,
    generation: 'generation-a',
    pid: 123,
    phase: 'running',
    track: {
      id: 'track-id',
      name: 'Track name',
      artist: 'Artist',
      album: 'Album',
      artworkUrl: 'https://image.test/art.jpg',
      source: 'playing',
    },
    color: '#12AB34',
    updatedAt: '2026-07-24T12:00:00.000Z',
    error: null,
    ...overrides,
  };
}

test('session store writes atomically with private permissions', (t) => {
  const {createSessionStore} = require(STORE_PATH);
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-store-test-'));
  t.after(() => fs.rmSync(temporary, {recursive: true, force: true}));
  const rootDir = path.join(temporary, 'session');
  const store = createSessionStore({rootDir});

  store.write(state());

  assert.deepEqual(store.read(), state());
  assert.equal(fs.statSync(rootDir).mode & 0o777, 0o700);
  assert.equal(fs.statSync(store.statePath).mode & 0o777, 0o600);
});

test('session store strips undeclared secret fields', (t) => {
  const {createSessionStore} = require(STORE_PATH);
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-store-test-'));
  t.after(() => fs.rmSync(rootDir, {recursive: true, force: true}));
  const store = createSessionStore({rootDir});

  store.write(state({
    accessToken: 'secret-value',
    error: {message: 'brief', at: 'now', count: 2, stack: 'secret-stack'},
  }));

  const raw = fs.readFileSync(store.statePath, 'utf8');
  assert.doesNotMatch(raw, /secret-value|secret-stack|accessToken/);
  assert.deepEqual(store.read().error, {message: 'brief', at: 'now', count: 2});
});

test('generation updates reject stale owners', (t) => {
  const {createSessionStore} = require(STORE_PATH);
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-store-test-'));
  t.after(() => fs.rmSync(rootDir, {recursive: true, force: true}));
  const store = createSessionStore({rootDir});
  store.write(state());

  assert.equal(
    store.updateForGeneration('old', (current) => ({
      ...current,
      color: '#FFFFFF',
    })),
    false,
  );
  assert.equal(store.read().color, '#12AB34');
});

test('session remove is idempotent and clears persisted state', (t) => {
  const {createSessionStore} = require(STORE_PATH);
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-store-test-'));
  t.after(() => fs.rmSync(rootDir, {recursive: true, force: true}));
  const store = createSessionStore({rootDir});
  store.write(state());

  store.remove();
  store.remove();

  assert.equal(store.read(), null);
});

test('publicStatus hides process and artwork details', () => {
  const {publicStatus} = require(STORE_PATH);

  assert.deepEqual(publicStatus(state(), {active: true}), {
    active: true,
    phase: 'running',
    track: 'Track name — Artist',
    album: 'Album',
    color: '#12AB34',
    source: 'playing',
    updatedAt: '2026-07-24T12:00:00.000Z',
    error: null,
  });
});

test('isOwnedWorker verifies the exact worker generation', async () => {
  const {isOwnedWorker} = require(STORE_PATH);
  const calls = [];

  assert.equal(await isOwnedWorker(state(), {
    scriptPath: '/skill/spotify-lights.cjs',
    killImpl: (pid, signal) => calls.push({pid, signal}),
    execFileImpl(file, args, options, callback) {
      callback(
        null,
        '/usr/bin/node /skill/spotify-lights.cjs worker generation-a\n',
        '',
      );
    },
  }), true);
  assert.deepEqual(calls, [{pid: 123, signal: 0}]);
});
