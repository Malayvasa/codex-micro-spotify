'use strict';

const crypto = require('node:crypto');

function base64url(value) {
  return Buffer.from(value).toString('base64url');
}

function challengeForVerifier(verifier, {
  createHash = crypto.createHash,
} = {}) {
  if (
    typeof verifier !== 'string' ||
    verifier.length < 43 ||
    verifier.length > 128 ||
    !/^[A-Za-z0-9._~-]+$/.test(verifier)
  ) {
    throw new TypeError('PKCE verifier must be 43 to 128 URL-safe characters');
  }
  return createHash('sha256').update(verifier).digest('base64url');
}

function createPkce({
  randomBytes = crypto.randomBytes,
  createHash = crypto.createHash,
} = {}) {
  const verifier = base64url(randomBytes(48));
  return {
    verifier,
    challenge: challengeForVerifier(verifier, {createHash}),
  };
}

function createOAuthState({
  randomBytes = crypto.randomBytes,
} = {}) {
  return base64url(randomBytes(24));
}

module.exports = {
  base64url,
  challengeForVerifier,
  createOAuthState,
  createPkce,
};

