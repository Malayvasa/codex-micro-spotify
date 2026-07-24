'use strict';

const childProcess = require('node:child_process');

const SECURITY_PATH = '/usr/bin/security';
const SERVICE = 'codex-micro-spotify';
const ACCOUNT = 'spotify-refresh-token';
const ITEM_NOT_FOUND = 44;

function security(args, {
  execFileImpl = childProcess.execFile,
} = {}) {
  return new Promise((resolve, reject) => {
    execFileImpl(
      SECURITY_PATH,
      args,
      {
        shell: false,
        timeout: 10_000,
        maxBuffer: 16 * 1024,
        encoding: 'utf8',
      },
      (error, stdout = '', stderr = '') => {
        if (error) {
          error.securityStderr = String(stderr).trim().slice(0, 200);
          reject(error);
          return;
        }
        resolve(String(stdout));
      },
    );
  });
}

function isItemNotFound(error) {
  return Number(error && error.code) === ITEM_NOT_FOUND;
}

function keychainFailure(error) {
  const diagnostic = error && error.securityStderr
    ? `: ${error.securityStderr}`
    : '';
  return new Error(`Keychain operation failed${diagnostic}`);
}

async function setRefreshToken(token, options = {}) {
  if (typeof token !== 'string' || token.trim() === '') {
    throw new TypeError('Spotify refresh token must be a non-empty string');
  }
  try {
    await security([
      'add-generic-password',
      '-U',
      '-s',
      SERVICE,
      '-a',
      ACCOUNT,
      '-w',
      token,
    ], options);
  } catch (error) {
    throw keychainFailure(error);
  }
}

async function getRefreshToken(options = {}) {
  try {
    const token = await security([
      'find-generic-password',
      '-s',
      SERVICE,
      '-a',
      ACCOUNT,
      '-w',
    ], options);
    const normalized = token.trim();
    return normalized || null;
  } catch (error) {
    if (isItemNotFound(error)) return null;
    throw keychainFailure(error);
  }
}

async function deleteRefreshToken(options = {}) {
  try {
    await security([
      'delete-generic-password',
      '-s',
      SERVICE,
      '-a',
      ACCOUNT,
    ], options);
  } catch (error) {
    if (isItemNotFound(error)) return;
    throw keychainFailure(error);
  }
}

module.exports = {
  ACCOUNT,
  SECURITY_PATH,
  SERVICE,
  deleteRefreshToken,
  getRefreshToken,
  setRefreshToken,
};

