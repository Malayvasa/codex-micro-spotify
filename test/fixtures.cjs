'use strict';

function createBmp({
  width,
  height,
  pixels,
  bitsPerPixel = 24,
  topDown = false,
}) {
  if (pixels.length !== width * height) {
    throw new Error('pixels must contain width * height RGBA entries');
  }
  const bytesPerPixel = bitsPerPixel / 8;
  const rowStride = Math.ceil((width * bytesPerPixel) / 4) * 4;
  const imageSize = rowStride * height;
  const buffer = Buffer.alloc(54 + imageSize);
  buffer.write('BM', 0, 'ascii');
  buffer.writeUInt32LE(buffer.length, 2);
  buffer.writeUInt32LE(54, 10);
  buffer.writeUInt32LE(40, 14);
  buffer.writeInt32LE(width, 18);
  buffer.writeInt32LE(topDown ? -height : height, 22);
  buffer.writeUInt16LE(1, 26);
  buffer.writeUInt16LE(bitsPerPixel, 28);
  buffer.writeUInt32LE(0, 30);
  buffer.writeUInt32LE(imageSize, 34);

  for (let storedY = 0; storedY < height; storedY += 1) {
    const sourceY = topDown ? storedY : height - 1 - storedY;
    for (let x = 0; x < width; x += 1) {
      const [red, green, blue, alpha = 255] = pixels[sourceY * width + x];
      const offset = 54 + storedY * rowStride + x * bytesPerPixel;
      buffer[offset] = blue;
      buffer[offset + 1] = green;
      buffer[offset + 2] = red;
      if (bitsPerPixel === 32) buffer[offset + 3] = alpha;
    }
  }
  return buffer;
}

module.exports = {createBmp};

