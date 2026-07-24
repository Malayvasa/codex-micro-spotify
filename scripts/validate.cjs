#!/usr/bin/env node
'use strict';

const childProcess = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const MARKETPLACE_PATH = path.join(
  ROOT,
  '.agents/plugins/marketplace.json',
);
const PLUGIN_ROOT = path.join(ROOT, 'plugins/codex-micro-spotify');
const PLUGIN_PATH = path.join(PLUGIN_ROOT, '.codex-plugin/plugin.json');
const SKILL_ROOT = path.join(PLUGIN_ROOT, 'skills/spotifylights');
const SKILL_PATH = path.join(SKILL_ROOT, 'SKILL.md');
const LAUNCHER_PATH = path.join(SKILL_ROOT, 'scripts/spotify-lights');
const README_PATH = path.join(ROOT, 'README.md');

function fail(message) {
  throw new Error(message);
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    fail(`${path.relative(ROOT, file)} is not valid JSON: ${error.message}`);
  }
}

function walk(directory) {
  return fs.readdirSync(directory, {withFileTypes: true}).flatMap((entry) => {
    const fullPath = path.join(directory, entry.name);
    if (entry.name === '.git' || entry.name === 'test') return [];
    return entry.isDirectory() ? walk(fullPath) : [fullPath];
  });
}

function validateRequiredFiles() {
  for (const file of [
    MARKETPLACE_PATH,
    PLUGIN_PATH,
    SKILL_PATH,
    LAUNCHER_PATH,
    README_PATH,
    path.join(ROOT, 'LICENSE'),
    path.join(SKILL_ROOT, 'agents/openai.yaml'),
    path.join(SKILL_ROOT, 'scripts/spotify-lights.cjs'),
    path.join(SKILL_ROOT, 'scripts/vendor/LICENSE-codex-micro-light.txt'),
    path.join(SKILL_ROOT, 'scripts/vendor/LICENSE-quantize.txt'),
  ]) {
    if (!fs.existsSync(file)) {
      fail(`Required file is missing: ${path.relative(ROOT, file)}`);
    }
  }
  if ((fs.statSync(LAUNCHER_PATH).mode & 0o111) === 0) {
    fail('Spotify Lights launcher is not executable');
  }
}

function validateManifests() {
  const marketplace = readJson(MARKETPLACE_PATH);
  if (marketplace.name !== 'codex-micro-spotify') {
    fail('Marketplace name must be codex-micro-spotify');
  }
  const entry = marketplace.plugins && marketplace.plugins[0];
  if (!entry || entry.name !== 'codex-micro-spotify') {
    fail('Marketplace must expose codex-micro-spotify');
  }
  if (
    !entry.source ||
    entry.source.source !== 'local' ||
    entry.source.path !== './plugins/codex-micro-spotify'
  ) {
    fail('Marketplace source path is invalid');
  }
  if (
    !entry.policy ||
    entry.policy.installation !== 'AVAILABLE' ||
    entry.policy.authentication !== 'ON_INSTALL'
  ) {
    fail('Marketplace policy is invalid');
  }
  if (entry.category !== 'Productivity') {
    fail('Marketplace category must be Productivity');
  }

  const plugin = readJson(PLUGIN_PATH);
  if (plugin.name !== 'codex-micro-spotify') {
    fail('Plugin name must be codex-micro-spotify');
  }
  if (!/^\d+\.\d+\.\d+$/.test(plugin.version)) {
    fail('Plugin version must use strict semantic versioning');
  }
  if (plugin.skills !== './skills/') {
    fail('Plugin skills path must be ./skills/');
  }
}

function validateSkill() {
  const skill = fs.readFileSync(SKILL_PATH, 'utf8');
  if (!skill.startsWith('---\nname: spotifylights\n')) {
    fail('Spotify Lights skill frontmatter is invalid');
  }
  if (!/\ndescription: .+\n---\n/.test(skill)) {
    fail('Spotify Lights skill description is missing');
  }
  if (/\[TODO:|<TODO>|TBD/.test(skill)) {
    fail('Spotify Lights skill contains a placeholder');
  }
}

function validateSyntax() {
  for (const file of walk(PLUGIN_ROOT).filter((value) => value.endsWith('.cjs'))) {
    const result = childProcess.spawnSync(
      process.execPath,
      ['--check', file],
      {encoding: 'utf8'},
    );
    if (result.status !== 0) {
      fail(
        `Syntax check failed for ${path.relative(ROOT, file)}: ${
          result.stderr.trim()
        }`,
      );
    }
  }
  const shell = childProcess.spawnSync(
    '/bin/zsh',
    ['-n', LAUNCHER_PATH],
    {encoding: 'utf8'},
  );
  if (shell.status !== 0) {
    fail(`Launcher syntax check failed: ${shell.stderr.trim()}`);
  }
}

function validateSecurity() {
  const readme = fs.readFileSync(README_PATH, 'utf8');
  if (!readme.includes('http://127.0.0.1:43819/callback')) {
    fail('README must include the exact Spotify redirect URI');
  }
  if (/http:\/\/localhost/i.test(readme)) {
    fail('README must not use the localhost redirect alias');
  }

  const forbidden = [
    /SPOTIFY_CLIENT_SECRET\s*=\s*["'][^"']+/i,
    /"refresh_token"\s*:\s*"[^"]{8,}"/i,
    /"access_token"\s*:\s*"[^"]{8,}"/i,
  ];
  for (const file of walk(ROOT)) {
    if (!/\.(?:cjs|js|json|md|txt|yaml)$/.test(file)) continue;
    const content = fs.readFileSync(file, 'utf8');
    for (const pattern of forbidden) {
      if (pattern.test(content)) {
        fail(`Possible credential found in ${path.relative(ROOT, file)}`);
      }
    }
  }
}

function main() {
  validateRequiredFiles();
  validateManifests();
  validateSkill();
  validateSyntax();
  validateSecurity();
  process.stdout.write('codex-micro-spotify is valid\n');
}

try {
  main();
} catch (error) {
  process.stderr.write(`Validation failed: ${error.message}\n`);
  process.exitCode = 1;
}

