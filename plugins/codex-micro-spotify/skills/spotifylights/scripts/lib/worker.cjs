'use strict';

const {performance} = require('node:perf_hooks');

const {setAmbientSnake} = require('./ambient.cjs');
const {downloadArtworkAsBmp} = require('./artwork.cjs');
const {
  boostHexColor,
  dominantHexFromBmp,
} = require('./color-thief.cjs');

const POLL_INTERVAL_MS = 1000;
const FRAME_CADENCE_MS = 750;

function shortError(error) {
  return String(error && error.message ? error.message : error)
    .trim()
    .slice(0, 300);
}

function validColor(color) {
  return typeof color === 'string' && /^#[0-9A-F]{6}$/.test(color);
}

function staleResult() {
  return {action: 'stale'};
}

function recordError({generation, store, error, timestamp}) {
  const message = shortError(error);
  const latest = store.read();
  if (!latest || latest.generation !== generation) return null;

  const sameError = latest.error && latest.error.message === message;
  const count = sameError ? latest.error.count + 1 : 1;
  if (!sameError) {
    store.appendLog(`${timestamp.toISOString()} ${message}`);
  }
  const updated = store.updateForGeneration(generation, (owned) => ({
    ...owned,
    phase: 'error',
    error: {message, at: timestamp.toISOString(), count},
  }));
  return updated ? message : null;
}

async function refreshColor({
  generation,
  store,
  getCurrentlyPlaying,
  artworkToBmp = downloadArtworkAsBmp,
  dominantFromImage = dominantHexFromBmp,
  enhanceColor = boostHexColor,
  now = () => new Date(),
}) {
  const current = store.read();
  if (!current || current.generation !== generation) return staleResult();
  if (typeof getCurrentlyPlaying !== 'function') {
    throw new TypeError('Spotify currently-playing reader is required');
  }

  try {
    const nextTrack = await getCurrentlyPlaying();
    const latest = store.read();
    if (!latest || latest.generation !== generation) return staleResult();
    if (nextTrack === null) return {action: 'paused'};

    const unchanged =
      latest.track &&
      latest.track.id === nextTrack.id &&
      latest.track.artworkUrl === nextTrack.artworkUrl &&
      validColor(latest.color);
    if (unchanged) return {action: 'unchanged'};

    const bmp = await artworkToBmp(nextTrack.artworkUrl);
    const detectedColor = dominantFromImage(bmp);
    const color = enhanceColor(detectedColor);
    if (!validColor(color)) {
      throw new Error(
        'Album artwork did not produce an uppercase dominant hex color',
      );
    }

    const beforeUpdate = store.read();
    if (!beforeUpdate || beforeUpdate.generation !== generation) {
      return staleResult();
    }
    const updated = store.updateForGeneration(generation, (owned) => ({
      ...owned,
      phase: 'running',
      track: nextTrack,
      color,
      error: null,
    }));
    return updated ? {action: 'refreshed'} : staleResult();
  } catch (error) {
    const message = recordError({
      generation,
      store,
      error,
      timestamp: now(),
    });
    return message
      ? {action: 'retry', error: message}
      : staleResult();
  }
}

async function renderDominantSnake({
  generation,
  store,
  setFrame = setAmbientSnake,
  now = () => new Date(),
}) {
  const current = store.read();
  if (!current || current.generation !== generation) {
    return {action: 'stale', color: null, error: null};
  }
  if (!validColor(current.color)) {
    return {action: 'waiting', color: null, error: null};
  }

  const color = current.color;
  const beforeWrite = store.read();
  if (!beforeWrite || beforeWrite.generation !== generation) {
    return {action: 'stale', color: null, error: null};
  }

  try {
    await setFrame(color);
    const timestamp = now();
    const updated = store.updateForGeneration(generation, (owned) => ({
      ...owned,
      phase: 'running',
      color,
      updatedAt: timestamp.toISOString(),
      error: null,
    }));
    return updated
      ? {action: 'rendered', color, error: null}
      : {action: 'stale', color: null, error: null};
  } catch (error) {
    const message = recordError({
      generation,
      store,
      error,
      timestamp: now(),
    });
    return message
      ? {action: 'retry', color, error: message}
      : {action: 'stale', color: null, error: null};
  }
}

function advanceDeadline(deadline, interval, currentTime) {
  let next = deadline;
  do {
    next += interval;
  } while (next <= currentTime);
  return next;
}

async function runWorker({
  generation,
  store,
  spotifyClient,
  maxFrames = Infinity,
  sleepImpl,
  processImpl = process,
  monotonicNow = () => performance.now(),
  refreshColorImpl = refreshColor,
  renderDominantSnakeImpl = renderDominantSnake,
  ...workerDependencies
}) {
  const getCurrentlyPlaying = workerDependencies.getCurrentlyPlaying ||
    (spotifyClient &&
      typeof spotifyClient.getCurrentlyPlaying === 'function' &&
      (() => spotifyClient.getCurrentlyPlaying()));

  let stopped = false;
  let wakeSleep = null;
  const stop = () => {
    stopped = true;
    if (wakeSleep) wakeSleep();
  };
  processImpl.on('SIGTERM', stop);
  processImpl.on('SIGINT', stop);
  store.updateForGeneration(generation, (current) => ({
    ...current,
    pid: processImpl.pid,
    phase: 'running',
  }));

  const wait = sleepImpl || ((milliseconds) => new Promise((resolve) => {
    const timer = setTimeout(() => {
      wakeSleep = null;
      resolve();
    }, milliseconds);
    wakeSleep = () => {
      clearTimeout(timer);
      wakeSleep = null;
      resolve();
    };
  }));

  let nextPollAt = 0;
  let nextFrameAt = 0;
  let frameScheduleStarted = false;
  let frames = 0;

  try {
    while (!stopped && frames < maxFrames) {
      let currentTime = monotonicNow();

      if (currentTime >= nextPollAt) {
        const refreshed = await refreshColorImpl({
          generation,
          store,
          getCurrentlyPlaying,
          ...workerDependencies,
        });
        if (refreshed.action === 'stale') break;
        currentTime = monotonicNow();
        nextPollAt = advanceDeadline(
          nextPollAt,
          POLL_INTERVAL_MS,
          currentTime,
        );
      }

      if (currentTime >= nextFrameAt) {
        const frameStartedAt = currentTime;
        const rendered = await renderDominantSnakeImpl({
          generation,
          store,
          ...workerDependencies,
        });
        frames += 1;
        if (rendered.action === 'stale' || stopped || frames >= maxFrames) {
          break;
        }
        currentTime = monotonicNow();
        if (!frameScheduleStarted) {
          frameScheduleStarted = true;
          nextFrameAt = frameStartedAt + FRAME_CADENCE_MS;
        } else {
          nextFrameAt = advanceDeadline(
            nextFrameAt,
            FRAME_CADENCE_MS,
            currentTime,
          );
        }
      }

      currentTime = monotonicNow();
      const delay = Math.max(
        0,
        Math.min(nextPollAt, nextFrameAt) - currentTime,
      );
      await wait(delay);
    }
  } finally {
    processImpl.removeListener('SIGTERM', stop);
    processImpl.removeListener('SIGINT', stop);
  }
}

module.exports = {
  FRAME_CADENCE_MS,
  POLL_INTERVAL_MS,
  advanceDeadline,
  recordError,
  refreshColor,
  renderDominantSnake,
  runWorker,
  shortError,
  validColor,
};

