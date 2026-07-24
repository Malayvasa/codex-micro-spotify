'use strict';

const assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const path = require('node:path');
const test = require('node:test');

const OAUTH_PATH = path.resolve(
  __dirname,
  '../plugins/codex-micro-spotify/skills/spotifylights/scripts/lib/oauth-server.cjs',
);

const REDIRECT_URI = 'http://127.0.0.1:43819/callback';

class FakeResponse {
  constructor() {
    this.statusCode = null;
    this.headers = null;
    this.body = '';
  }

  writeHead(statusCode, headers) {
    this.statusCode = statusCode;
    this.headers = headers;
  }

  end(body = '') {
    this.body += body;
  }
}

class FakeServer extends EventEmitter {
  constructor(handler, callbackUrl) {
    super();
    this.handler = handler;
    this.callbackUrl = callbackUrl;
    this.closed = false;
  }

  listen(port, host, callback) {
    this.port = port;
    this.host = host;
    callback();
    setImmediate(() => {
      this.response = new FakeResponse();
      this.handler(
        {method: 'GET', url: this.callbackUrl},
        this.response,
      );
    });
    return this;
  }

  close(callback) {
    this.closed = true;
    if (callback) callback();
  }
}

test('buildAuthorizeUrl requests only currently-playing access with PKCE', () => {
  const {buildAuthorizeUrl} = require(OAUTH_PATH);
  const url = buildAuthorizeUrl({
    clientId: 'client-id',
    redirectUri: REDIRECT_URI,
    challenge: 'challenge',
    state: 'state',
  });

  assert.equal(url.origin, 'https://accounts.spotify.com');
  assert.equal(url.pathname, '/authorize');
  assert.equal(url.searchParams.get('client_id'), 'client-id');
  assert.equal(url.searchParams.get('redirect_uri'), REDIRECT_URI);
  assert.equal(url.searchParams.get('scope'), 'user-read-currently-playing');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('code_challenge'), 'challenge');
  assert.equal(url.searchParams.get('response_type'), 'code');
});

test('validateCallback rejects a mismatched OAuth state', () => {
  const {validateCallback} = require(OAUTH_PATH);

  assert.throws(
    () => validateCallback(
      new URL('http://127.0.0.1:43819/callback?code=auth&state=wrong'),
      {expectedState: 'expected'},
    ),
    /state/i,
  );
});

test('authorizeSpotify completes callback and token exchange without a secret', async () => {
  const {
    authorizeSpotify,
  } = require(OAUTH_PATH);
  const opened = [];
  const tokenRequests = [];
  let server;

  const result = await authorizeSpotify({
    clientId: '0123456789abcdef0123456789abcdef',
    createPkceImpl: () => ({
      verifier: 'verifier-value',
      challenge: 'challenge-value',
    }),
    createStateImpl: () => 'expected-state',
    openUrl: async (url) => opened.push(String(url)),
    serverFactory: (handler) => {
      server = new FakeServer(
        handler,
        '/callback?code=authorization-code&state=expected-state',
      );
      return server;
    },
    fetchImpl: async (url, options) => {
      tokenRequests.push({url, options});
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            access_token: 'access-value',
            refresh_token: 'refresh-value',
            expires_in: 3600,
            token_type: 'Bearer',
          };
        },
      };
    },
  });

  assert.deepEqual(result, {
    accessToken: 'access-value',
    refreshToken: 'refresh-value',
    expiresIn: 3600,
  });
  assert.equal(server.host, '127.0.0.1');
  assert.equal(server.port, 43819);
  assert.equal(server.closed, true);
  assert.equal(server.response.statusCode, 200);
  assert.match(server.response.body, /connected/i);
  assert.equal(opened.length, 1);
  assert.match(opened[0], /^https:\/\/accounts\.spotify\.com\/authorize\?/);
  assert.equal(tokenRequests[0].url, 'https://accounts.spotify.com/api/token');
  const body = new URLSearchParams(tokenRequests[0].options.body);
  assert.equal(body.get('grant_type'), 'authorization_code');
  assert.equal(body.get('code'), 'authorization-code');
  assert.equal(body.get('code_verifier'), 'verifier-value');
  assert.equal(body.get('client_id'), '0123456789abcdef0123456789abcdef');
  assert.equal(body.get('client_secret'), null);
});

