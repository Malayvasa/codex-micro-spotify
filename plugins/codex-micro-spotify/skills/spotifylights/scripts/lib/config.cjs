'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const REDIRECT_URI = 'http://127.0.0.1:43819/callback';
const ALLOWED_FIELDS = new Set(['version', 'clientId', 'redirectUri']);

function defaultRootDir() {
  return path.join(
    os.homedir(),
    'Library',
    'Application Support',
    'Codex Micro Spotify',
  );
}

function normalizeConfig(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    throw new TypeError('Spotify config must be an object');
  }
  for (const key of Object.keys(config)) {
    if (!ALLOWED_FIELDS.has(key)) {
      throw new TypeError(`Unknown config field: ${key}`);
    }
  }
  if (config.version !== 1) {
    throw new TypeError('Spotify config version must be 1');
  }
  if (
    typeof config.clientId !== 'string' ||
    !/^[A-Za-z0-9]{16,128}$/.test(config.clientId)
  ) {
    throw new TypeError('Spotify Client ID must be 16 to 128 letters or digits');
  }
  if (config.redirectUri !== REDIRECT_URI) {
    throw new TypeError(`Spotify redirect URI must be ${REDIRECT_URI}`);
  }
  return {
    version: 1,
    clientId: config.clientId,
    redirectUri: REDIRECT_URI,
  };
}

function createConfigStore({
  rootDir = defaultRootDir(),
  fsImpl = fs,
} = {}) {
  const configPath = path.join(rootDir, 'config.json');

  function ensureRoot() {
    fsImpl.mkdirSync(rootDir, {recursive: true, mode: 0o700});
    fsImpl.chmodSync(rootDir, 0o700);
  }

  function read() {
    try {
      const parsed = JSON.parse(fsImpl.readFileSync(configPath, 'utf8'));
      return normalizeConfig(parsed);
    } catch (error) {
      if (error && error.code === 'ENOENT') return null;
      throw error;
    }
  }

  function write(config) {
    const normalized = normalizeConfig(config);
    ensureRoot();
    const temporary = `${configPath}.${crypto.randomUUID()}.tmp`;
    try {
      fsImpl.writeFileSync(
        temporary,
        `${JSON.stringify(normalized, null, 2)}\n`,
        {encoding: 'utf8', mode: 0o600},
      );
      fsImpl.chmodSync(temporary, 0o600);
      fsImpl.renameSync(temporary, configPath);
      fsImpl.chmodSync(configPath, 0o600);
    } finally {
      try {
        fsImpl.unlinkSync(temporary);
      } catch (error) {
        if (!error || error.code !== 'ENOENT') throw error;
      }
    }
    return normalized;
  }

  function remove() {
    try {
      fsImpl.unlinkSync(configPath);
    } catch (error) {
      if (!error || error.code !== 'ENOENT') throw error;
    }
  }

  return {
    configPath,
    rootDir,
    read,
    remove,
    write,
  };
}

module.exports = {
  REDIRECT_URI,
  createConfigStore,
  defaultRootDir,
  normalizeConfig,
};

