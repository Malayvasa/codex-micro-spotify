'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const ARTWORK_PATH = path.resolve(
  __dirname,
  '../plugins/codex-micro-spotify/skills/spotifylights/scripts/lib/artwork.cjs',
);

test('downloadArtworkAsBmp converts bytes with sips and removes temporary files', async (t) => {
  const {downloadArtworkAsBmp} = require(ARTWORK_PATH);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-artwork-test-'));
  t.after(() => fs.rmSync(tmpDir, {recursive: true, force: true}));
  const artwork = Buffer.from('fake-image-bytes');
  const calls = [];

  const result = await downloadArtworkAsBmp('https://image.test/album.jpg', {
    tmpDir,
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      async arrayBuffer() {
        return artwork;
      },
    }),
    execFileImpl(file, args, options, callback) {
      calls.push({file, args, options});
      fs.copyFileSync(args[3], args[5]);
      callback(null, '', '');
    },
  });

  assert.deepEqual(result, artwork);
  assert.equal(calls[0].file, '/usr/bin/sips');
  assert.deepEqual(fs.readdirSync(tmpDir), []);
});

test('downloadArtworkAsBmp rejects an unsuccessful artwork response', async () => {
  const {downloadArtworkAsBmp} = require(ARTWORK_PATH);

  await assert.rejects(
    downloadArtworkAsBmp('https://image.test/missing.jpg', {
      fetchImpl: async () => ({ok: false, status: 404}),
    }),
    /HTTP 404/,
  );
});

