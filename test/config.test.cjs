'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const CONFIG_PATH = path.resolve(
  __dirname,
  '../plugins/codex-micro-spotify/skills/spotifylights/scripts/lib/config.cjs',
);

test('config stores only non-secret fields with protected permissions', (t) => {
  const {createConfigStore} = require(CONFIG_PATH);
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-config-test-'));
  t.after(() => fs.rmSync(rootDir, {recursive: true, force: true}));
  const store = createConfigStore({rootDir});
  const config = {
    version: 1,
    clientId: '0123456789abcdef0123456789abcdef',
    redirectUri: 'http://127.0.0.1:43819/callback',
  };

  store.write(config);

  assert.deepEqual(store.read(), config);
  assert.equal(fs.statSync(rootDir).mode & 0o777, 0o700);
  assert.equal(fs.statSync(store.configPath).mode & 0o777, 0o600);
  assert.doesNotMatch(fs.readFileSync(store.configPath, 'utf8'), /token|secret/i);
});

test('config rejects credentials and unknown fields', (t) => {
  const {createConfigStore} = require(CONFIG_PATH);
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-config-test-'));
  t.after(() => fs.rmSync(rootDir, {recursive: true, force: true}));
  const store = createConfigStore({rootDir});

  assert.throws(
    () => store.write({
      version: 1,
      clientId: '0123456789abcdef0123456789abcdef',
      redirectUri: 'http://127.0.0.1:43819/callback',
      refreshToken: 'must-not-be-written',
    }),
    /unknown config field/i,
  );
  assert.equal(store.read(), null);
});

test('config remove is idempotent', (t) => {
  const {createConfigStore} = require(CONFIG_PATH);
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-config-test-'));
  t.after(() => fs.rmSync(rootDir, {recursive: true, force: true}));
  const store = createConfigStore({rootDir});

  store.remove();
  store.write({
    version: 1,
    clientId: '0123456789abcdef0123456789abcdef',
    redirectUri: 'http://127.0.0.1:43819/callback',
  });
  store.remove();
  store.remove();

  assert.equal(store.read(), null);
});

