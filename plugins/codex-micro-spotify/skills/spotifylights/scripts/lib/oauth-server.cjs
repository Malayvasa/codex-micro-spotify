'use strict';

const childProcess = require('node:child_process');
const crypto = require('node:crypto');
const http = require('node:http');

const {REDIRECT_URI} = require('./config.cjs');
const {createOAuthState, createPkce} = require('./pkce.cjs');

const AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const SCOPE = 'user-read-currently-playing';
const CALLBACK_HOST = '127.0.0.1';
const CALLBACK_PORT = 43819;
const CALLBACK_PATH = '/callback';

function buildAuthorizeUrl({
  clientId,
  redirectUri = REDIRECT_URI,
  challenge,
  state,
}) {
  const url = new URL(AUTHORIZE_URL);
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    scope: SCOPE,
    code_challenge_method: 'S256',
    code_challenge: challenge,
    redirect_uri: redirectUri,
    state,
  }).toString();
  return url;
}

function secureStringEqual(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string') return false;
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function validateCallback(url, {
  expectedState,
} = {}) {
  if (!(url instanceof URL) || url.pathname !== CALLBACK_PATH) {
    throw new Error('Spotify callback path is invalid');
  }
  const returnedState = url.searchParams.get('state');
  if (!secureStringEqual(returnedState, expectedState)) {
    throw new Error('Spotify authorization state did not match');
  }
  const oauthError = url.searchParams.get('error');
  if (oauthError) {
    throw new Error(`Spotify authorization was denied: ${oauthError}`);
  }
  const code = url.searchParams.get('code');
  if (!code) throw new Error('Spotify callback did not include an authorization code');
  return code;
}

function openBrowser(url, {
  execFileImpl = childProcess.execFile,
} = {}) {
  return new Promise((resolve, reject) => {
    execFileImpl(
      '/usr/bin/open',
      [String(url)],
      {shell: false, timeout: 10_000, maxBuffer: 16 * 1024},
      (error) => {
        if (error) reject(new Error('Could not open the Spotify authorization page'));
        else resolve();
      },
    );
  });
}

function closeServer(server) {
  if (!server) return Promise.resolve();
  return new Promise((resolve) => {
    server.close(() => resolve());
  });
}

async function exchangeAuthorizationCode({
  clientId,
  code,
  verifier,
  redirectUri = REDIRECT_URI,
  fetchImpl = globalThis.fetch,
}) {
  const response = await fetchImpl(TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      client_id: clientId,
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      code_verifier: verifier,
    }).toString(),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response || !response.ok) {
    throw new Error(
      `Spotify token exchange failed with HTTP ${response ? response.status : 'unknown'}`,
    );
  }
  const payload = await response.json();
  if (
    !payload ||
    typeof payload.access_token !== 'string' ||
    typeof payload.refresh_token !== 'string' ||
    !Number.isFinite(payload.expires_in) ||
    payload.expires_in <= 0
  ) {
    throw new Error('Spotify token response was malformed');
  }
  return {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token,
    expiresIn: payload.expires_in,
  };
}

async function authorizeSpotify({
  clientId,
  redirectUri = REDIRECT_URI,
  createPkceImpl = createPkce,
  createStateImpl = createOAuthState,
  openUrl = (url) => openBrowser(url),
  serverFactory = (handler) => http.createServer(handler),
  fetchImpl = globalThis.fetch,
  timeoutMs = 120_000,
} = {}) {
  const {verifier, challenge} = createPkceImpl();
  const state = createStateImpl();
  const authorizeUrl = buildAuthorizeUrl({
    clientId,
    redirectUri,
    challenge,
    state,
  });

  let server;
  let timer;
  try {
    let resolveCode;
    let rejectCode;
    const codePromise = new Promise((resolve, reject) => {
      resolveCode = resolve;
      rejectCode = reject;
    });

    const handler = (request, response) => {
      if (request.method !== 'GET') {
        response.writeHead(405, {'Content-Type': 'text/plain; charset=utf-8'});
        response.end('Method not allowed');
        return;
      }
      try {
        const callbackUrl = new URL(request.url, redirectUri);
        const code = validateCallback(callbackUrl, {expectedState: state});
        response.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        response.end(
          '<!doctype html><title>Spotify connected</title><p>Spotify connected. You can close this window.</p>',
        );
        resolveCode(code);
      } catch (error) {
        response.writeHead(400, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        response.end(
          '<!doctype html><title>Spotify connection failed</title><p>Spotify connection failed. Return to Codex for details.</p>',
        );
        rejectCode(error);
      }
    };

    server = serverFactory(handler);
    const listening = new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(CALLBACK_PORT, CALLBACK_HOST, resolve);
    });
    timer = setTimeout(
      () => rejectCode(new Error('Spotify authorization timed out')),
      timeoutMs,
    );
    if (typeof timer.unref === 'function') timer.unref();

    await listening;
    await openUrl(authorizeUrl);
    const code = await codePromise;
    return await exchangeAuthorizationCode({
      clientId,
      code,
      verifier,
      redirectUri,
      fetchImpl,
    });
  } finally {
    if (timer) clearTimeout(timer);
    await closeServer(server);
  }
}

module.exports = {
  AUTHORIZE_URL,
  CALLBACK_HOST,
  CALLBACK_PATH,
  CALLBACK_PORT,
  SCOPE,
  TOKEN_URL,
  authorizeSpotify,
  buildAuthorizeUrl,
  exchangeAuthorizationCode,
  openBrowser,
  secureStringEqual,
  validateCallback,
};

