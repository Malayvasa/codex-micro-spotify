'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const PKCE_PATH = path.resolve(
  __dirname,
  '../plugins/codex-micro-spotify/skills/spotifylights/scripts/lib/pkce.cjs',
);

test('challengeForVerifier matches the RFC 7636 S256 vector', () => {
  const {challengeForVerifier} = require(PKCE_PATH);
  const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';

  assert.equal(
    challengeForVerifier(verifier),
    'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
  );
});

test('createPkce emits a valid high-entropy verifier and matching challenge', () => {
  const {challengeForVerifier, createPkce} = require(PKCE_PATH);
  const {verifier, challenge} = createPkce({
    randomBytes: () => Buffer.alloc(48, 0xab),
  });

  assert.match(verifier, /^[A-Za-z0-9_-]{64}$/);
  assert.equal(challenge, challengeForVerifier(verifier));
});

test('createOAuthState emits a URL-safe random value', () => {
  const {createOAuthState} = require(PKCE_PATH);

  assert.equal(
    createOAuthState({randomBytes: () => Buffer.alloc(24, 0xcd)}),
    'zc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3N',
  );
});

