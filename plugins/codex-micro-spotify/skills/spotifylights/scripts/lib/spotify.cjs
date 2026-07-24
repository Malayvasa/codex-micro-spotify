'use strict';

const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const CURRENTLY_PLAYING_URL =
  'https://api.spotify.com/v1/me/player/currently-playing';

class SpotifyApiError extends Error {
  constructor(message, {status = null, code = null} = {}) {
    super(message);
    this.name = 'SpotifyApiError';
    this.status = status;
    this.code = code;
  }
}

function requireText(value, field) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new SpotifyApiError(`Spotify response is missing ${field}`, {
      code: 'malformed_response',
    });
  }
  return value;
}

function chooseLargestImage(images) {
  if (!Array.isArray(images) || images.length === 0) {
    throw new SpotifyApiError('Spotify response is missing album artwork', {
      code: 'malformed_response',
    });
  }
  const candidates = images
    .filter((image) =>
      image &&
      typeof image.url === 'string' &&
      image.url.length > 0
    )
    .map((image) => ({
      ...image,
      area: Number.isFinite(image.width) && Number.isFinite(image.height)
        ? image.width * image.height
        : 0,
    }));
  if (candidates.length === 0) {
    throw new SpotifyApiError('Spotify response has no valid album artwork', {
      code: 'malformed_response',
    });
  }
  return candidates.reduce((largest, image) =>
    image.area > largest.area ? image : largest
  ).url;
}

function normalizeCurrentlyPlaying(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new SpotifyApiError('Spotify playing response was malformed', {
      code: 'malformed_response',
    });
  }
  if (payload.is_playing === false || payload.item == null) return null;
  if (payload.is_playing !== true) {
    throw new SpotifyApiError('Spotify playing response was malformed', {
      code: 'malformed_response',
    });
  }
  const item = payload.item;
  if (item.type !== 'track') return null;
  if (!Array.isArray(item.artists) || item.artists.length === 0) {
    throw new SpotifyApiError('Spotify response is missing track artists', {
      code: 'malformed_response',
    });
  }
  if (!item.album || typeof item.album !== 'object') {
    throw new SpotifyApiError('Spotify response is missing album metadata', {
      code: 'malformed_response',
    });
  }
  return {
    id: requireText(item.id, 'track ID'),
    name: requireText(item.name, 'track name'),
    artist: item.artists
      .map((artist, index) =>
        requireText(artist && artist.name, `artist ${index + 1} name`)
      )
      .join(', '),
    album: requireText(item.album.name, 'album name'),
    artworkUrl: chooseLargestImage(item.album.images),
    source: 'playing',
  };
}

function retryAfterMilliseconds(response) {
  const header = response && response.headers
    ? response.headers.get('retry-after')
    : null;
  const seconds = Number(header);
  if (!Number.isFinite(seconds) || seconds < 0) return 1000;
  return Math.min(60_000, Math.ceil(seconds * 1000));
}

function createSpotifyClient({
  clientId,
  getRefreshToken,
  setRefreshToken,
  fetchImpl = globalThis.fetch,
  now = Date.now,
  sleep = (milliseconds) =>
    new Promise((resolve) => setTimeout(resolve, milliseconds)),
  timeoutMs = 8000,
} = {}) {
  if (typeof clientId !== 'string' || clientId.length === 0) {
    throw new TypeError('Spotify Client ID is required');
  }
  if (typeof getRefreshToken !== 'function') {
    throw new TypeError('Spotify refresh-token reader is required');
  }
  if (typeof setRefreshToken !== 'function') {
    throw new TypeError('Spotify refresh-token writer is required');
  }
  if (typeof fetchImpl !== 'function') {
    throw new TypeError('A fetch implementation is required');
  }

  let accessToken = null;
  let accessTokenExpiresAt = 0;

  async function refreshAccessToken() {
    const refreshToken = await getRefreshToken();
    if (!refreshToken) {
      throw new SpotifyApiError(
        'Spotify authorization is missing; run spotify-lights setup',
        {code: 'setup_required'},
      );
    }
    const response = await fetchImpl(TOKEN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
        client_id: clientId,
      }).toString(),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response || !response.ok) {
      const status = response ? response.status : null;
      if (status === 400 || status === 401) {
        throw new SpotifyApiError(
          'Spotify authorization expired or was revoked; run spotify-lights setup',
          {status, code: 'setup_required'},
        );
      }
      throw new SpotifyApiError(
        `Spotify token refresh failed with HTTP ${status ?? 'unknown'}`,
        {status, code: 'token_refresh_failed'},
      );
    }
    const payload = await response.json();
    if (
      !payload ||
      typeof payload.access_token !== 'string' ||
      !Number.isFinite(payload.expires_in) ||
      payload.expires_in <= 0
    ) {
      throw new SpotifyApiError('Spotify token response was malformed', {
        code: 'malformed_response',
      });
    }
    if (
      typeof payload.refresh_token === 'string' &&
      payload.refresh_token.length > 0 &&
      payload.refresh_token !== refreshToken
    ) {
      await setRefreshToken(payload.refresh_token);
    }
    accessToken = payload.access_token;
    accessTokenExpiresAt = now() + payload.expires_in * 1000;
    return accessToken;
  }

  async function validAccessToken({forceRefresh = false} = {}) {
    if (
      !forceRefresh &&
      accessToken &&
      now() < accessTokenExpiresAt - 60_000
    ) {
      return accessToken;
    }
    return refreshAccessToken();
  }

  async function getCurrentlyPlaying() {
    let token = await validAccessToken();
    let rateLimitRetries = 0;
    let authorizationRetries = 0;

    while (true) {
      const response = await fetchImpl(CURRENTLY_PLAYING_URL, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (response && response.status === 204) return null;
      if (response && response.status === 429 && rateLimitRetries < 1) {
        rateLimitRetries += 1;
        await sleep(retryAfterMilliseconds(response));
        continue;
      }
      if (
        response &&
        response.status === 401 &&
        authorizationRetries < 1
      ) {
        authorizationRetries += 1;
        token = await validAccessToken({forceRefresh: true});
        continue;
      }
      if (!response || !response.ok) {
        const status = response ? response.status : null;
        throw new SpotifyApiError(
          `Spotify currently-playing request failed with HTTP ${status ?? 'unknown'}`,
          {status, code: 'currently_playing_failed'},
        );
      }
      return normalizeCurrentlyPlaying(await response.json());
    }
  }

  return {
    getCurrentlyPlaying,
    refreshAccessToken,
  };
}

module.exports = {
  CURRENTLY_PLAYING_URL,
  SpotifyApiError,
  TOKEN_URL,
  chooseLargestImage,
  createSpotifyClient,
  normalizeCurrentlyPlaying,
  retryAfterMilliseconds,
};

