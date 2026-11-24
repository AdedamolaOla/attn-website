import test from 'node:test';
import assert from 'node:assert/strict';
import { createSignupHandler } from '../api/beta-signup.js';

const endpoint = 'https://meetattn.com/api/beta-signup';
const post = (email, origin = 'https://meetattn.com') => new Request(endpoint, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Accept: 'application/json', Origin: origin },
  body: JSON.stringify({ email }),
});

test('waits for storage and returns a confirmation without echoing the address', async () => {
  const stored = [];
  const handler = createSignupHandler(async (email) => stored.push(email));
  const response = await handler(post('  Tester+1@EXAMPLE.COM  '));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { ok: true });
  assert.deepEqual(stored, ['tester+1@example.com']);
});

test('blocks bad addresses, cross-origin submissions, and oversized requests', async () => {
  const handler = createSignupHandler(() => assert.fail('Unexpected write'));
  for (const email of ['', 'bad', 'hello@host', 'a..b@example.com', 123, 'a'.repeat(4096)]) {
    assert.equal((await handler(post(email))).status, 400);
  }
  assert.equal((await handler(post('user@example.com', 'https://other.example'))).status, 403);
  assert.equal((await handler(new Request(endpoint))).status, 405);
});

test('returns retryable feedback when private storage fails', async () => {
  const handler = createSignupHandler(() => { throw new Error('Private storage is unavailable'); });
  const response = await handler(post('tester@example.com'));
  assert.equal(response.status, 503);
  assert.equal((await response.json()).ok, false);
});

test('browser form fallback redirects after a confirmed write', async () => {
  const handler = createSignupHandler(() => {});
  const response = await handler(new Request(endpoint, {
    method: 'POST', body: new URLSearchParams({ email: 'tester@example.com' }),
  }));
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/joined/');
});
