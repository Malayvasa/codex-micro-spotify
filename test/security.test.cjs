'use strict';

const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.resolve(__dirname, '..');

function walk(directory) {
  return fs.readdirSync(directory, {withFileTypes: true}).flatMap((entry) => {
    const fullPath = path.join(directory, entry.name);
    if (entry.name === '.git' || entry.name === 'test') return [];
    return entry.isDirectory() ? walk(fullPath) : [fullPath];
  });
}

test('public README contains exact install and Spotify setup instructions', () => {
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');

  assert.match(
    readme,
    /codex plugin marketplace add Malayvasa\/codex-micro-spotify/,
  );
  assert.match(
    readme,
    /codex plugin add codex-micro-spotify@codex-micro-spotify/,
  );
  assert.match(readme, /http:\/\/127\.0\.0\.1:43819\/callback/);
  assert.doesNotMatch(readme, /http:\/\/localhost/i);
  assert.match(readme, /Client ID/);
  assert.match(readme, /macOS Keychain/);
});

test('shipped files contain no literal Spotify credential values', () => {
  const forbidden = [
    /SPOTIFY_CLIENT_SECRET\s*=\s*["'][^"']+/i,
    /"refresh_token"\s*:\s*"[^"]{8,}"/i,
    /"access_token"\s*:\s*"[^"]{8,}"/i,
  ];

  for (const file of walk(ROOT)) {
    if (!/\.(?:cjs|js|json|md|txt|yaml)$/.test(file)) continue;
    const content = fs.readFileSync(file, 'utf8');
    for (const pattern of forbidden) {
      assert.doesNotMatch(content, pattern, path.relative(ROOT, file));
    }
  }
});

test('repository validator passes the release tree', () => {
  const result = childProcess.spawnSync(
    process.execPath,
    ['scripts/validate.cjs'],
    {cwd: ROOT, encoding: 'utf8'},
  );

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /codex-micro-spotify is valid/);
});

