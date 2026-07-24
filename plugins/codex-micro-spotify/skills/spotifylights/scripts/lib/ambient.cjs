'use strict';

const {
  CodexMicroHid,
  createAmbientSnakeConfig,
  createOffAmbientConfig,
} = require('../vendor/codex-micro-hid.cjs');
const {
  withHidWriteLock,
} = require('../vendor/hid-write-lock.cjs');

function validateColor(color) {
  if (typeof color !== 'string' || !/^#[0-9A-F]{6}$/.test(color)) {
    throw new TypeError('Ambient color must be a six-digit uppercase hex value');
  }
  return color;
}

function validateSpeed(speed) {
  if (!Number.isFinite(speed) || speed < 0 || speed > 1) {
    throw new TypeError('Ambient speed must be a number from 0 through 1');
  }
  return speed;
}

async function withConnectedDevice(callback, {
  Device = CodexMicroHid,
  withLock = withHidWriteLock,
} = {}) {
  return withLock(async () => {
    const device = new Device();
    await device.connect();
    try {
      return await callback(device);
    } finally {
      await device.close();
    }
  });
}

async function setAmbientSnake(color, {
  speed = 0.85,
  Device = CodexMicroHid,
  withLock = withHidWriteLock,
} = {}) {
  const normalizedColor = validateColor(color);
  const normalizedSpeed = validateSpeed(speed);
  return withConnectedDevice(
    (device) => device.setLightingConfig(
      createAmbientSnakeConfig(normalizedColor, normalizedSpeed),
    ),
    {Device, withLock},
  );
}

async function clearAmbient({
  Device = CodexMicroHid,
  withLock = withHidWriteLock,
} = {}) {
  return withConnectedDevice(
    (device) => device.setLightingConfig(createOffAmbientConfig()),
    {Device, withLock},
  );
}

async function probeDevice({Device = CodexMicroHid} = {}) {
  const device = new Device();
  await device.connect();
  try {
    return {connected: true};
  } finally {
    await device.close();
  }
}

module.exports = {
  clearAmbient,
  probeDevice,
  setAmbientSnake,
  validateColor,
  validateSpeed,
};

