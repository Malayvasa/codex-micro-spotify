'use strict';

const quantize = require('../vendor/quantize.cjs');
const {decodeBmp} = require('./bmp.cjs');

class PaletteError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PaletteError';
  }
}

function createPixelArray(data, pixelCount, quality = 10) {
  if (!Number.isInteger(quality) || quality < 1) {
    throw new PaletteError('Palette quality must be a positive integer');
  }
  const pixels = [];
  for (let index = 0; index < pixelCount; index += quality) {
    const offset = index * 4;
    const red = data[offset];
    const green = data[offset + 1];
    const blue = data[offset + 2];
    const alpha = data[offset + 3];
    const isOpaque = alpha >= 125;
    const isWhite = red > 250 && green > 250 && blue > 250;
    if (isOpaque && !isWhite) pixels.push([red, green, blue]);
  }
  return pixels;
}

function paletteFromBmp(buffer, {colorCount = 6, quality = 10} = {}) {
  if (!Number.isInteger(colorCount) || colorCount < 2 || colorCount > 256) {
    throw new PaletteError('Palette color count must be between 2 and 256');
  }
  const image = decodeBmp(buffer);
  const pixels = createPixelArray(
    image.data,
    image.width * image.height,
    quality,
  );
  if (pixels.length === 0) {
    throw new PaletteError('Album artwork has no eligible pixels');
  }
  const colorMap = quantize(pixels, colorCount);
  const palette = colorMap && colorMap.palette();
  if (!Array.isArray(palette) || palette.length === 0 || !palette[0]) {
    throw new PaletteError('Could not extract an album-art palette');
  }
  return palette;
}

function rgbToHex([red, green, blue]) {
  return `#${[red, green, blue]
    .map((channel) => channel.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`;
}

function hexToRgb(color) {
  if (typeof color !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(color)) {
    throw new TypeError('Color must be a six-digit hex value');
  }
  return [1, 3, 5].map((offset) =>
    Number.parseInt(color.slice(offset, offset + 2), 16)
  );
}

function rgbToHsv([red, green, blue]) {
  const channels = [red, green, blue].map((channel) => channel / 255);
  const [r, g, b] = channels;
  const maximum = Math.max(...channels);
  const minimum = Math.min(...channels);
  const delta = maximum - minimum;
  let hue = 0;
  if (delta !== 0) {
    if (maximum === r) hue = 60 * (((g - b) / delta) % 6);
    else if (maximum === g) hue = 60 * ((b - r) / delta + 2);
    else hue = 60 * ((r - g) / delta + 4);
  }
  if (hue < 0) hue += 360;
  return [
    hue,
    maximum === 0 ? 0 : delta / maximum,
    maximum,
  ];
}

function hsvToRgb([hue, saturation, value]) {
  const chroma = value * saturation;
  const intermediate = chroma * (1 - Math.abs(((hue / 60) % 2) - 1));
  const offset = value - chroma;
  let channels;
  if (hue < 60) channels = [chroma, intermediate, 0];
  else if (hue < 120) channels = [intermediate, chroma, 0];
  else if (hue < 180) channels = [0, chroma, intermediate];
  else if (hue < 240) channels = [0, intermediate, chroma];
  else if (hue < 300) channels = [intermediate, 0, chroma];
  else channels = [chroma, 0, intermediate];
  return channels.map((channel) => Math.round((channel + offset) * 255));
}

function boostHexColor(color, {
  saturationMultiplier = 1.5,
  brightnessMultiplier = 1.2,
} = {}) {
  if (
    !Number.isFinite(saturationMultiplier) ||
    saturationMultiplier <= 0 ||
    !Number.isFinite(brightnessMultiplier) ||
    brightnessMultiplier <= 0
  ) {
    throw new TypeError('Color boost multipliers must be positive numbers');
  }
  const [hue, saturation, value] = rgbToHsv(hexToRgb(color));
  return rgbToHex(hsvToRgb([
    hue,
    Math.min(1, saturation * saturationMultiplier),
    Math.min(1, value * brightnessMultiplier),
  ]));
}

function paletteHexFromBmp(buffer) {
  const palette = paletteFromBmp(buffer, {
    colorCount: 6,
    quality: 10,
  });
  if (palette.length !== 6) {
    throw new PaletteError(
      `Expected six palette colors; received ${palette.length}`,
    );
  }
  return palette.map(rgbToHex);
}

function dominantHexFromBmp(buffer) {
  return paletteHexFromBmp(buffer)[0];
}

module.exports = {
  PaletteError,
  createPixelArray,
  paletteFromBmp,
  paletteHexFromBmp,
  dominantHexFromBmp,
  boostHexColor,
};
