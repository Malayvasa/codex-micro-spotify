'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.resolve(__dirname, '..');

function readJson(relativePath) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relativePath), 'utf8'));
}

test('marketplace exposes codex-micro-spotify', () => {
  const marketplace = readJson('.agents/plugins/marketplace.json');
  assert.equal(marketplace.name, 'codex-micro-spotify');
  assert.equal(marketplace.interface.displayName, 'Codex Micro Spotify');
  assert.equal(marketplace.plugins[0].name, 'codex-micro-spotify');
  assert.deepEqual(marketplace.plugins[0].source, {
    source: 'local',
    path: './plugins/codex-micro-spotify',
  });
  assert.deepEqual(marketplace.plugins[0].policy, {
    installation: 'AVAILABLE',
    authentication: 'ON_INSTALL',
  });
  assert.equal(marketplace.plugins[0].category, 'Productivity');
});

test('plugin exposes the spotifylights skill', () => {
  const plugin = readJson(
    'plugins/codex-micro-spotify/.codex-plugin/plugin.json',
  );
  assert.equal(plugin.name, 'codex-micro-spotify');
  assert.equal(plugin.version, '0.1.0');
  assert.equal(plugin.skills, './skills/');
});

