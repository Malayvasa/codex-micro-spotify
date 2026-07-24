#!/usr/bin/env node
'use strict';

const childProcess = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');

const {
  clearAmbient,
  probeDevice,
  setAmbientSnake,
} = require('./lib/ambient.cjs');
const {
  REDIRECT_URI,
  createConfigStore,
  normalizeConfig,
} = require('./lib/config.cjs');
const {
  deleteRefreshToken,
  getRefreshToken,
  setRefreshToken,
} = require('./lib/keychain.cjs');
const {authorizeSpotify} = require('./lib/oauth-server.cjs');
const {
  createSessionStore,
  isOwnedWorker,
  publicStatus,
} = require('./lib/session-store.cjs');
const {createSpotifyClient} = require('./lib/spotify.cjs');
const {runWorker, shortError} = require('./lib/worker.cjs');

const USAGE = `Usage:
  spotify-lights setup --client-id SPOTIFY_CLIENT_ID
  spotify-lights start
  spotify-lights status [--json]
  spotify-lights stop
  spotify-lights reset --yes
`;

function minimalWorkerEnvironment(env = process.env) {
  return Object.fromEntries(
    ['PATH', 'TMPDIR', 'HOME', 'CODEX_MICRO_HID_BINDING']
      .filter((key) => typeof env[key] === 'string')
      .map((key) => [key, env[key]]),
  );
}

function spawnDetachedWorker(generation, logPath, {
  scriptPath = __filename,
  spawnImpl = childProcess.spawn,
  fsImpl = fs,
} = {}) {
  const logFd = fsImpl.openSync(logPath, 'a', 0o600);
  try {
    const child = spawnImpl(
      process.execPath,
      [scriptPath, 'worker', generation],
      {
        detached: true,
        stdio: ['ignore', logFd, logFd],
        env: minimalWorkerEnvironment(),
      },
    );
    child.unref();
    return {pid: child.pid};
  } finally {
    fsImpl.closeSync(logFd);
  }
}

async function waitUntilReady(generation, store, {
  timeoutMs = 8000,
  pollMs = 100,
  now = Date.now,
  sleep = (milliseconds) =>
    new Promise((resolve) => setTimeout(resolve, milliseconds)),
} = {}) {
  const deadline = now() + timeoutMs;
  let current = store.read();
  while (now() < deadline) {
    current = store.read();
    if (!current || current.generation !== generation) {
      throw new Error('Spotify Lights startup ownership changed unexpectedly');
    }
    if (current.phase === 'error') return current;
    if (
      current.phase === 'running' &&
      typeof current.color === 'string' &&
      current.updatedAt
    ) {
      return current;
    }
    await sleep(pollMs);
  }
  return current;
}

async function waitUntilExit(pid, {
  timeoutMs = 5000,
  pollMs = 100,
  killImpl = process.kill.bind(process),
  now = Date.now,
  sleep = (milliseconds) =>
    new Promise((resolve) => setTimeout(resolve, milliseconds)),
} = {}) {
  const deadline = now() + timeoutMs;
  while (now() < deadline) {
    try {
      killImpl(pid, 0);
    } catch {
      return true;
    }
    await sleep(pollMs);
  }
  return false;
}

function humanStatus(status, prefix = 'Spotify Lights status') {
  const lines = [
    `${prefix}: ${status.active ? 'running' : 'inactive'}`,
    `Setup: ${status.setup ? 'ready' : 'required'}`,
  ];
  if (status.track) lines.push(`Track: ${status.track}`);
  if (status.album) lines.push(`Album: ${status.album}`);
  if (status.color) lines.push(`Color: ${status.color}`);
  if (status.updatedAt) lines.push(`Updated: ${status.updatedAt}`);
  if (status.error) lines.push(`Last error: ${status.error}`);
  return `${lines.join('\n')}\n`;
}

function statusWithSetup(state, {active, setup}) {
  return {
    setup,
    ...publicStatus(state, {active}),
  };
}

async function stopSession({
  store,
  isOwned,
  killImpl,
  waitForExit,
  clearAmbientImpl,
  randomUUID,
}) {
  const existing = store.read();
  const active = await isOwned(existing);
  const generation = randomUUID();
  store.write({
    version: 1,
    generation,
    pid: null,
    phase: 'stopping',
    track: existing ? existing.track : null,
    color: existing ? existing.color : null,
    updatedAt: existing ? existing.updatedAt : null,
    error: null,
  });
  if (active) {
    try {
      killImpl(existing.pid, 'SIGTERM');
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
    }
    await waitForExit(existing.pid);
  }
  await clearAmbientImpl();
}

function parseCommand(argv) {
  const [command, ...rest] = argv;
  if (command === 'setup' && rest.length === 2 && rest[0] === '--client-id') {
    return {command, clientId: rest[1]};
  }
  if (command === 'start' && rest.length === 0) return {command};
  if (
    command === 'status' &&
    (rest.length === 0 || (rest.length === 1 && rest[0] === '--json'))
  ) {
    return {command, json: rest[0] === '--json'};
  }
  if (command === 'stop' && rest.length === 0) return {command};
  if (command === 'reset' && rest.length === 1 && rest[0] === '--yes') {
    return {command, confirmed: true};
  }
  if (command === 'reset' && rest.length === 0) {
    return {command, confirmed: false};
  }
  if (command === 'worker' && rest.length === 1) {
    return {command, generation: rest[0]};
  }
  return null;
}

async function runCommand(parsed, dependencies) {
  const stdout = dependencies.stdout || process.stdout;
  const stderr = dependencies.stderr || process.stderr;
  const platform = dependencies.platform || process.platform;
  const configStore = dependencies.configStore || createConfigStore();
  const store = dependencies.store || createSessionStore();
  const getRefreshTokenImpl =
    dependencies.getRefreshTokenImpl || getRefreshToken;
  const setRefreshTokenImpl =
    dependencies.setRefreshTokenImpl || setRefreshToken;
  const deleteRefreshTokenImpl =
    dependencies.deleteRefreshTokenImpl || deleteRefreshToken;
  const authorizeSpotifyImpl =
    dependencies.authorizeSpotifyImpl || authorizeSpotify;
  const probeDeviceImpl = dependencies.probeDeviceImpl || probeDevice;
  const setAmbientSnakeImpl =
    dependencies.setAmbientSnakeImpl || setAmbientSnake;
  const clearAmbientImpl = dependencies.clearAmbientImpl || clearAmbient;
  const sleepImpl = dependencies.sleepImpl ||
    ((milliseconds) =>
      new Promise((resolve) => setTimeout(resolve, milliseconds)));
  const randomUUID = dependencies.randomUUID || crypto.randomUUID;
  const scriptPath = dependencies.scriptPath || __filename;
  const isOwned = dependencies.isOwned ||
    ((state) => isOwnedWorker(state, {scriptPath}));
  const killImpl = dependencies.killImpl || process.kill.bind(process);
  const waitForExitImpl = dependencies.waitForExit ||
    ((pid) => waitUntilExit(pid, {killImpl}));

  if (parsed.command !== 'worker' && platform !== 'darwin') {
    throw new Error('Codex Micro Spotify supports macOS only');
  }

  if (parsed.command === 'setup') {
    const config = normalizeConfig({
      version: 1,
      clientId: parsed.clientId,
      redirectUri: REDIRECT_URI,
    });
    await probeDeviceImpl();
    const authorization = await authorizeSpotifyImpl({
      clientId: config.clientId,
    });
    await setRefreshTokenImpl(authorization.refreshToken);
    configStore.write(config);
    try {
      await setAmbientSnakeImpl('#1DB954');
      await sleepImpl(2000);
    } finally {
      await clearAmbientImpl();
    }
    stdout.write(
      'Codex Micro Spotify is ready. Run spotify-lights start to begin.\n',
    );
    return 0;
  }

  if (parsed.command === 'worker') {
    const config = configStore.read();
    if (!config) throw new Error('Spotify setup is incomplete');
    const createSpotifyClientImpl =
      dependencies.createSpotifyClientImpl || createSpotifyClient;
    const spotifyClient = createSpotifyClientImpl({
      clientId: config.clientId,
      getRefreshToken: getRefreshTokenImpl,
      setRefreshToken: setRefreshTokenImpl,
    });
    await (dependencies.runWorkerImpl || runWorker)({
      generation: parsed.generation,
      store,
      spotifyClient,
    });
    return 0;
  }

  if (parsed.command === 'status') {
    const config = configStore.read();
    const refreshToken = config ? await getRefreshTokenImpl() : null;
    const current = store.read();
    const active = await isOwned(current);
    const status = statusWithSetup(current, {
      active,
      setup: Boolean(config && refreshToken),
    });
    stdout.write(
      parsed.json
        ? `${JSON.stringify(status)}\n`
        : humanStatus(status),
    );
    return 0;
  }

  if (parsed.command === 'start') {
    const config = configStore.read();
    const refreshToken = config ? await getRefreshTokenImpl() : null;
    if (!config || !refreshToken) {
      throw new Error(
        'Spotify setup is incomplete; run spotify-lights setup --client-id YOUR_CLIENT_ID',
      );
    }
    await probeDeviceImpl();
    const existing = store.read();
    if (await isOwned(existing)) {
      stdout.write(humanStatus(
        statusWithSetup(existing, {active: true, setup: true}),
        'Spotify Lights already running',
      ));
      return 0;
    }

    const generation = randomUUID();
    store.write({
      version: 1,
      generation,
      pid: null,
      phase: 'starting',
      track: null,
      color: null,
      updatedAt: null,
      error: null,
    });
    const spawnWorker = dependencies.spawnWorker ||
      ((ownedGeneration, logPath) =>
        spawnDetachedWorker(ownedGeneration, logPath, {scriptPath}));
    const child = spawnWorker(generation, store.logPath);
    store.updateForGeneration(generation, (current) => ({
      ...current,
      pid: child.pid,
    }));
    const waitForReadyImpl = dependencies.waitForReady ||
      ((ownedGeneration) => waitUntilReady(ownedGeneration, store));
    const ready = await waitForReadyImpl(generation);
    const status = statusWithSetup(ready, {active: true, setup: true});
    stdout.write(humanStatus(status, 'Spotify Lights started'));
    return ready && ready.phase === 'error' ? 1 : 0;
  }

  if (parsed.command === 'stop') {
    await stopSession({
      store,
      isOwned,
      killImpl,
      waitForExit: waitForExitImpl,
      clearAmbientImpl,
      randomUUID,
    });
    stdout.write('Spotify Lights stopped; ambient ring cleared.\n');
    return 0;
  }

  if (!parsed.confirmed) {
    stderr.write(
      'Reset removes Spotify authorization. Re-run with reset --yes to confirm.\n',
    );
    return 2;
  }

  let stopError = null;
  try {
    await stopSession({
      store,
      isOwned,
      killImpl,
      waitForExit: waitForExitImpl,
      clearAmbientImpl,
      randomUUID,
    });
  } catch (error) {
    stopError = error;
  }
  await deleteRefreshTokenImpl();
  configStore.remove();
  store.remove();
  if (stopError) throw stopError;
  stdout.write(
    'Codex Micro Spotify reset; local authorization and state removed.\n',
  );
  return 0;
}

async function main(argv, dependencies = {}) {
  const parsed = parseCommand(argv);
  const stderr = dependencies.stderr || process.stderr;
  if (!parsed) {
    stderr.write(USAGE);
    return 2;
  }
  try {
    return await runCommand(parsed, dependencies);
  } catch (error) {
    stderr.write(`Spotify Lights error: ${shortError(error)}\n`);
    return 1;
  }
}

if (require.main === module) {
  main(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      process.stderr.write(`Spotify Lights error: ${shortError(error)}\n`);
      process.exitCode = 1;
    });
}

module.exports = {
  USAGE,
  humanStatus,
  main,
  minimalWorkerEnvironment,
  parseCommand,
  runCommand,
  spawnDetachedWorker,
  statusWithSetup,
  stopSession,
  waitUntilExit,
  waitUntilReady,
};

