'use strict';

class BmpFormatError extends Error {
  constructor(message) {
    super(message);
    this.name = 'BmpFormatError';
  }
}

function decodeBmp(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 54) {
    throw new BmpFormatError('BMP data is truncated');
  }
  if (buffer.toString('ascii', 0, 2) !== 'BM') {
    throw new BmpFormatError('BMP signature is invalid');
  }
  const pixelOffset = buffer.readUInt32LE(10);
  const dibSize = buffer.readUInt32LE(14);
  const width = buffer.readInt32LE(18);
  const storedHeight = buffer.readInt32LE(22);
  const planes = buffer.readUInt16LE(26);
  const bitsPerPixel = buffer.readUInt16LE(28);
  const compression = buffer.readUInt32LE(30);
  const height = Math.abs(storedHeight);

  if (dibSize < 40 || width <= 0 || height === 0 || planes !== 1) {
    throw new BmpFormatError('BMP dimensions or header are unsupported');
  }
  if (bitsPerPixel !== 24 && bitsPerPixel !== 32) {
    throw new BmpFormatError(`BMP bit depth ${bitsPerPixel} is unsupported`);
  }
  if (compression !== 0) {
    throw new BmpFormatError('Compressed BMP data is unsupported');
  }
  const bytesPerPixel = bitsPerPixel / 8;
  const rowStride = Math.ceil((width * bytesPerPixel) / 4) * 4;
  const requiredLength = pixelOffset + rowStride * height;
  if (pixelOffset < 54 || requiredLength > buffer.length) {
    throw new BmpFormatError('BMP pixel data is truncated');
  }

  const data = new Uint8ClampedArray(width * height * 4);
  const topDown = storedHeight < 0;
  for (let targetY = 0; targetY < height; targetY += 1) {
    const storedY = topDown ? targetY : height - 1 - targetY;
    for (let x = 0; x < width; x += 1) {
      const source = pixelOffset + storedY * rowStride + x * bytesPerPixel;
      const target = (targetY * width + x) * 4;
      data[target] = buffer[source + 2];
      data[target + 1] = buffer[source + 1];
      data[target + 2] = buffer[source];
      data[target + 3] = bitsPerPixel === 32 ? buffer[source + 3] : 255;
    }
  }
  return {width, height, data};
}

module.exports = {BmpFormatError, decodeBmp};
