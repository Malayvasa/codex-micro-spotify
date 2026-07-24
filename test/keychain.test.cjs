'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const KEYCHAIN_PATH = path.resolve(
  __dirname,
  '../plugins/codex-micro-spotify/skills/spotifylights/scripts/lib/keychain.cjs',
);

function fakeExec(handler) {
  return (file, args, options, callback) => {
    handler({file, args, options, callback});
  };
}

test('setRefreshToken writes the refresh token to the named Keychain item', async () => {
  const {setRefreshToken} = require(KEYCHAIN_PATH);
  const calls = [];

  await setRefreshToken('refresh-value', {
    execFileImpl: fakeExec((call) => {
      calls.push(call);
      call.callback(null, '', '');
    }),
  });

  assert.equal(calls[0].file, '/usr/bin/security');
  assert.deepEqual(calls[0].args, [
    'add-generic-password',
    '-U',
    '-s',
    'codex-micro-spotify',
    '-a',
    'spotify-refresh-token',
    '-w',
    'refresh-value',
  ]);
  assert.equal(calls[0].options.shell, false);
});

test('getRefreshToken returns the Keychain value', async () => {
  const {getRefreshToken} = require(KEYCHAIN_PATH);

  const token = await getRefreshToken({
    execFileImpl: fakeExec(({callback}) => callback(null, 'refresh-value\n', '')),
  });

  assert.equal(token, 'refresh-value');
});

test('getRefreshToken maps Keychain item-not-found to null', async () => {
  const {getRefreshToken} = require(KEYCHAIN_PATH);
  const error = Object.assign(new Error('item missing'), {code: 44});

  const token = await getRefreshToken({
    execFileImpl: fakeExec(({callback}) => callback(error, '', 'missing')),
  });

  assert.equal(token, null);
});

test('deleteRefreshToken is idempotent for a missing Keychain item', async () => {
  const {deleteRefreshToken} = require(KEYCHAIN_PATH);
  const error = Object.assign(new Error('item missing'), {code: 44});

  await deleteRefreshToken({
    execFileImpl: fakeExec(({callback}) => callback(error, '', 'missing')),
  });
});

test('Keychain failures never echo a token value', async () => {
  const {setRefreshToken} = require(KEYCHAIN_PATH);
  const error = Object.assign(new Error('security failed'), {code: 1});

  await assert.rejects(
    setRefreshToken('highly-sensitive-value', {
      execFileImpl: fakeExec(({callback}) =>
        callback(error, '', 'security tool diagnostic')),
    }),
    (caught) => {
      assert.doesNotMatch(caught.message, /highly-sensitive-value/);
      assert.match(caught.message, /Keychain operation failed/);
      return true;
    },
  );
});

