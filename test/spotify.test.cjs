'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const SPOTIFY_PATH = path.resolve(
  __dirname,
  '../plugins/codex-micro-spotify/skills/spotifylights/scripts/lib/spotify.cjs',
);

const playingFixture = {
  is_playing: true,
  item: {
    type: 'track',
    id: 'track-1',
    name: 'Song',
    artists: [{name: 'Artist'}],
    album: {
      name: 'Album',
      images: [
        {url: 'https://i.scdn.co/image/small', width: 64, height: 64},
        {url: 'https://i.scdn.co/image/large', width: 640, height: 640},
      ],
    },
  },
};

function response({
  status = 200,
  payload,
  headers = {},
} = {}) {
  const normalizedHeaders = new Map(
    Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]),
  );
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        return normalizedHeaders.get(String(name).toLowerCase()) ?? null;
      },
    },
    async json() {
      return payload;
    },
  };
}

function createHarness(queue, overrides = {}) {
  const calls = [];
  const storedRefreshTokens = [];
  const fetchImpl = async (url, options) => {
    calls.push({url, options});
    if (queue.length === 0) throw new Error('Unexpected fetch');
    return queue.shift();
  };
  return {
    calls,
    storedRefreshTokens,
    dependencies: {
      clientId: '0123456789abcdef0123456789abcdef',
      getRefreshToken: async () => 'refresh-value',
      setRefreshToken: async (token) => storedRefreshTokens.push(token),
      fetchImpl,
      now: () => 1_000_000,
      sleep: async () => {},
      ...overrides,
    },
  };
}

test('getCurrentlyPlaying refreshes access and normalizes the largest artwork', async () => {
  const {createSpotifyClient} = require(SPOTIFY_PATH);
  const harness = createHarness([
    response({
      payload: {
        access_token: 'access-value',
        expires_in: 3600,
        token_type: 'Bearer',
      },
    }),
    response({payload: playingFixture}),
  ]);
  const client = createSpotifyClient(harness.dependencies);

  assert.deepEqual(await client.getCurrentlyPlaying(), {
    id: 'track-1',
    name: 'Song',
    artist: 'Artist',
    album: 'Album',
    artworkUrl: 'https://i.scdn.co/image/large',
    source: 'playing',
  });
  assert.equal(
    harness.calls[1].options.headers.Authorization,
    'Bearer access-value',
  );
});

test('getCurrentlyPlaying returns null for HTTP 204', async () => {
  const {createSpotifyClient} = require(SPOTIFY_PATH);
  const harness = createHarness([
    response({
      payload: {
        access_token: 'access-value',
        expires_in: 3600,
      },
    }),
    response({status: 204}),
  ]);

  assert.equal(
    await createSpotifyClient(harness.dependencies).getCurrentlyPlaying(),
    null,
  );
});

test('getCurrentlyPlaying honors Retry-After for one bounded retry', async () => {
  const {createSpotifyClient} = require(SPOTIFY_PATH);
  const waits = [];
  const harness = createHarness([
    response({
      payload: {
        access_token: 'access-value',
        expires_in: 3600,
      },
    }),
    response({status: 429, headers: {'retry-after': '2'}}),
    response({payload: playingFixture}),
  ], {
    sleep: async (milliseconds) => waits.push(milliseconds),
  });

  await createSpotifyClient(harness.dependencies).getCurrentlyPlaying();

  assert.deepEqual(waits, [2000]);
  assert.equal(harness.calls.length, 3);
});

test('rotated refresh tokens replace the Keychain value', async () => {
  const {createSpotifyClient} = require(SPOTIFY_PATH);
  const harness = createHarness([
    response({
      payload: {
        access_token: 'access-value',
        refresh_token: 'rotated-refresh-value',
        expires_in: 3600,
      },
    }),
    response({status: 204}),
  ]);

  await createSpotifyClient(harness.dependencies).getCurrentlyPlaying();

  assert.deepEqual(harness.storedRefreshTokens, ['rotated-refresh-value']);
});

test('one client reuses a non-expired access token', async () => {
  const {createSpotifyClient} = require(SPOTIFY_PATH);
  const harness = createHarness([
    response({
      payload: {
        access_token: 'access-value',
        expires_in: 3600,
      },
    }),
    response({status: 204}),
    response({status: 204}),
  ]);
  const client = createSpotifyClient(harness.dependencies);

  await client.getCurrentlyPlaying();
  await client.getCurrentlyPlaying();

  assert.equal(
    harness.calls.filter((call) =>
      call.url === 'https://accounts.spotify.com/api/token'
    ).length,
    1,
  );
});

test('missing refresh authorization directs the user to setup', async () => {
  const {createSpotifyClient} = require(SPOTIFY_PATH);
  const harness = createHarness([], {
    getRefreshToken: async () => null,
  });

  await assert.rejects(
    createSpotifyClient(harness.dependencies).getCurrentlyPlaying(),
    /setup/i,
  );
  assert.equal(harness.calls.length, 0);
});

