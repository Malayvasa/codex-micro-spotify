'use strict';

const childProcess = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function defaultRootDir() {
  return path.join(
    os.homedir(),
    'Library',
    'Application Support',
    'Codex Micro Spotify',
    'session',
  );
}

function cleanTrack(track) {
  if (!track) return null;
  return {
    id: track.id,
    name: track.name,
    artist: track.artist,
    album: track.album,
    artworkUrl: track.artworkUrl,
    source: track.source,
  };
}

function cleanError(error) {
  if (!error) return null;
  return {
    message: String(error.message || '').slice(0, 300),
    at: error.at,
    count: Number.isInteger(error.count) ? error.count : 1,
  };
}

function cleanColor(color) {
  return typeof color === 'string' && /^#[0-9A-F]{6}$/.test(color)
    ? color
    : null;
}

function cleanState(state) {
  return {
    version: 1,
    generation: state.generation,
    pid: Number.isInteger(state.pid) ? state.pid : null,
    phase: state.phase,
    track: cleanTrack(state.track),
    color: cleanColor(state.color),
    updatedAt: state.updatedAt || null,
    error: cleanError(state.error),
  };
}

function createSessionStore({
  rootDir = defaultRootDir(),
  fsImpl = fs,
} = {}) {
  const statePath = path.join(rootDir, 'state.json');
  const logPath = path.join(rootDir, 'session.log');
  const lockPath = path.join(rootDir, '.state-lock');
  const waitArray = new Int32Array(new SharedArrayBuffer(4));

  function ensureRoot() {
    fsImpl.mkdirSync(rootDir, {recursive: true, mode: 0o700});
    fsImpl.chmodSync(rootDir, 0o700);
  }

  function withLock(callback) {
    ensureRoot();
    let locked = false;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      try {
        fsImpl.mkdirSync(lockPath, {mode: 0o700});
        locked = true;
        break;
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
        Atomics.wait(waitArray, 0, 0, 10);
      }
    }
    if (!locked) throw new Error('Timed out waiting for Spotify Lights state lock');
    try {
      return callback();
    } finally {
      fsImpl.rmdirSync(lockPath);
    }
  }

  function readUnlocked() {
    try {
      return JSON.parse(fsImpl.readFileSync(statePath, 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  }

  function writeUnlocked(nextState) {
    ensureRoot();
    const temporary = `${statePath}.${crypto.randomUUID()}.tmp`;
    fsImpl.writeFileSync(
      temporary,
      `${JSON.stringify(cleanState(nextState), null, 2)}\n`,
      {mode: 0o600},
    );
    fsImpl.chmodSync(temporary, 0o600);
    fsImpl.renameSync(temporary, statePath);
    fsImpl.chmodSync(statePath, 0o600);
    return cleanState(nextState);
  }

  function read() {
    return readUnlocked();
  }

  function write(nextState) {
    return withLock(() => writeUnlocked(nextState));
  }

  function updateForGeneration(generation, updater) {
    return withLock(() => {
      const current = readUnlocked();
      if (!current || current.generation !== generation) return false;
      const next = updater(current);
      if (!next || next.generation !== generation) {
        throw new Error('A generation update cannot change ownership');
      }
      writeUnlocked(next);
      return true;
    });
  }

  function appendLog(line) {
    ensureRoot();
    fsImpl.appendFileSync(logPath, `${line}\n`, {encoding: 'utf8', mode: 0o600});
    fsImpl.chmodSync(logPath, 0o600);
  }

  function remove() {
    fsImpl.rmSync(rootDir, {recursive: true, force: true});
  }

  return {
    rootDir,
    statePath,
    logPath,
    read,
    remove,
    write,
    updateForGeneration,
    appendLog,
  };
}

function execFileText(file, args, {
  execFileImpl = childProcess.execFile,
} = {}) {
  return new Promise((resolve, reject) => {
    execFileImpl(
      file,
      args,
      {shell: false, timeout: 2000, maxBuffer: 16 * 1024},
      (error, stdout = '') => {
        if (error) reject(error);
        else resolve(String(stdout).trim());
      },
    );
  });
}

async function isOwnedWorker(state, {
  scriptPath,
  killImpl = process.kill.bind(process),
  execFileImpl = childProcess.execFile,
} = {}) {
  if (
    !state ||
    !Number.isInteger(state.pid) ||
    state.pid <= 1 ||
    typeof state.generation !== 'string' ||
    state.generation.length === 0 ||
    typeof scriptPath !== 'string' ||
    scriptPath.length === 0
  ) {
    return false;
  }
  try {
    killImpl(state.pid, 0);
  } catch {
    return false;
  }
  try {
    const command = await execFileText(
      '/bin/ps',
      ['-p', String(state.pid), '-o', 'command='],
      {execFileImpl},
    );
    return command.includes(`${scriptPath} worker ${state.generation}`);
  } catch {
    return false;
  }
}

function publicStatus(state, {active = false} = {}) {
  const track = state && state.track;
  return {
    active,
    phase: state && !(state.phase === 'stopping' && !active)
      ? state.phase
      : 'inactive',
    track: track ? `${track.name} — ${track.artist}` : null,
    album: track ? track.album : null,
    color: state ? state.color : null,
    source: track ? track.source : null,
    updatedAt: state ? state.updatedAt : null,
    error: state && state.error ? state.error.message : null,
  };
}

module.exports = {
  createSessionStore,
  defaultRootDir,
  isOwnedWorker,
  publicStatus,
};
