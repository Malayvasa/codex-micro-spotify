'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const {createBmp} = require('./fixtures.cjs');
const BMP_PATH = path.resolve(
  __dirname,
  '../plugins/codex-micro-spotify/skills/spotifylights/scripts/lib/bmp.cjs',
);
const COLOR_PATH = path.resolve(
  __dirname,
  '../plugins/codex-micro-spotify/skills/spotifylights/scripts/lib/color-thief.cjs',
);

test('decodeBmp preserves padded bottom-up RGB rows', () => {
  const {decodeBmp} = require(BMP_PATH);
  const bmp = createBmp({
    width: 3,
    height: 2,
    pixels: [
      [255, 0, 0], [0, 255, 0], [0, 0, 255],
      [1, 2, 3], [4, 5, 6], [7, 8, 9],
    ],
  });

  assert.deepEqual([...decodeBmp(bmp).data], [
    255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255,
    1, 2, 3, 255, 4, 5, 6, 255, 7, 8, 9, 255,
  ]);
});

test('boostHexColor preserves hue and boosts vividness', () => {
  const {boostHexColor} = require(COLOR_PATH);

  assert.equal(boostHexColor('#336699'), '#005CB8');
  assert.equal(boostHexColor('#808080'), '#9A9A9A');
  assert.equal(boostHexColor('#FF0000'), '#FF0000');
});

test('dominantHexFromBmp emits an uppercase dominant palette color', () => {
  const {dominantHexFromBmp} = require(COLOR_PATH);
  const pixels = Array.from({length: 120}, (_, index) => [
    (index * 31) % 240,
    (index * 47) % 240,
    (index * 73) % 240,
    255,
  ]);
  const color = dominantHexFromBmp(
    createBmp({width: 12, height: 10, pixels}),
  );

  assert.match(color, /^#[0-9A-F]{6}$/);
});

test('dominantHexFromBmp rejects artwork with no eligible pixels', () => {
  const {PaletteError, dominantHexFromBmp} = require(COLOR_PATH);
  const bmp = createBmp({
    width: 10,
    height: 10,
    bitsPerPixel: 32,
    pixels: Array.from({length: 100}, () => [255, 255, 255, 0]),
  });

  assert.throws(() => dominantHexFromBmp(bmp), PaletteError);
});

