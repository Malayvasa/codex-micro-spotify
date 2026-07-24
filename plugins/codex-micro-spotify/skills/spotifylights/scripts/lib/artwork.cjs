'use strict';

const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function execFilePromise(file, args, {
  execFileImpl = childProcess.execFile,
  timeoutMs = 10_000,
} = {}) {
  return new Promise((resolve, reject) => {
    execFileImpl(
      file,
      args,
      {shell: false, timeout: timeoutMs, maxBuffer: 64 * 1024},
      (error, stdout = '', stderr = '') => {
        if (error) {
          const summary = String(stderr || error.message).trim().slice(0, 300);
          reject(new Error(`Artwork conversion failed: ${summary}`));
        } else {
          resolve({stdout: String(stdout), stderr: String(stderr)});
        }
      },
    );
  });
}

async function downloadArtworkAsBmp(url, {
  fetchImpl = globalThis.fetch,
  execFileImpl = childProcess.execFile,
  fsImpl = fs,
  tmpDir = os.tmpdir(),
} = {}) {
  const temporary = fsImpl.mkdtempSync(
    path.join(tmpDir, 'codex-micro-spotify-art-'),
  );
  const inputPath = path.join(temporary, 'album-art');
  const outputPath = path.join(temporary, 'album-art.bmp');
  try {
    const response = await fetchImpl(url, {
      signal: AbortSignal.timeout(8000),
    });
    if (!response || !response.ok) {
      throw new Error(
        `Album artwork request failed with HTTP ${
          response ? response.status : 'unknown'
        }`,
      );
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length === 0) throw new Error('Album artwork was empty');
    fsImpl.writeFileSync(inputPath, bytes, {mode: 0o600});
    await execFilePromise(
      '/usr/bin/sips',
      ['-s', 'format', 'bmp', inputPath, '--out', outputPath],
      {execFileImpl},
    );
    return fsImpl.readFileSync(outputPath);
  } finally {
    fsImpl.rmSync(temporary, {recursive: true, force: true});
  }
}

module.exports = {
  downloadArtworkAsBmp,
  execFilePromise,
};

