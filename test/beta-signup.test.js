import test from 'node:test';
import assert from 'node:assert/strict';
import { createSignupHandler, domainAcceptsMail } from '../api/beta-signup.js';

const endpoint = 'https://meetattn.com/api/beta-signup';
const acceptsMail = async () => true;
const dnsFailure = (code) => async () => { throw Object.assign(new Error(code), { code }); };
const post = (email, origin = 'https://meetattn.com') => new Request(endpoint, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Accept: 'application/json', Origin: origin },
  body: JSON.stringify({ email }),
});

test('waits for storage and returns a confirmation without echoing the address', async () => {
  const stored = [];
  const handler = createSignupHandler(async (email) => stored.push(email), async (domain) => {
    assert.equal(domain, 'example.com');
    return true;
  });
  const response = await handler(post('  Tester+1@EXAMPLE.COM  '));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { ok: true });
  assert.deepEqual(stored, ['tester+1@example.com']);
});

test('blocks bad addresses, cross-origin submissions, and oversized requests', async () => {
  const handler = createSignupHandler(
    () => assert.fail('Unexpected write'),
    () => assert.fail('Unexpected domain lookup'),
  );
  for (const email of ['', 'bad', 'hello@host', 'a..b@example.com', 123, 'a'.repeat(4096)]) {
    assert.equal((await handler(post(email))).status, 400);
  }
  assert.equal((await handler(post('user@example.com', 'https://other.example'))).status, 403);
  assert.equal((await handler(new Request(endpoint))).status, 405);
});

test('returns retryable feedback when private storage fails', async () => {
  const handler = createSignupHandler(() => { throw new Error('Private storage is unavailable'); }, acceptsMail);
  const response = await handler(post('tester@example.com'));
  assert.equal(response.status, 503);
  assert.equal((await response.json()).ok, false);
});

test('browser form fallback redirects after a confirmed write', async () => {
  const handler = createSignupHandler(() => {}, acceptsMail);
  const response = await handler(new Request(endpoint, {
    method: 'POST', body: new URLSearchParams({ email: 'tester@example.com' }),
  }));
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/joined/');
});

test('rejects domains that cannot receive mail before writing a signup', async () => {
  const handler = createSignupHandler(() => assert.fail('Unexpected write'), async () => false);
  const response = await handler(post('tester@missing.invalid'));
  const result = await response.json();
  assert.equal(response.status, 422);
  assert.equal(result.ok, false);
  assert.match(result.message, /Check your address and try again/);

  const fallback = await handler(new Request(endpoint, {
    method: 'POST', body: new URLSearchParams({ email: 'tester@missing.invalid' }),
  }));
  assert.equal(fallback.status, 422);
  assert.match(await fallback.text(), /Check your address and try again/);
});

test('asks users to retry when the domain check is unavailable', async () => {
  const handler = createSignupHandler(() => assert.fail('Unexpected write'), dnsFailure('ETIMEOUT'));
  const response = await handler(post('tester@example.com'));
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    ok: false, message: 'We couldn’t check your email address right now. Try again in a moment.',
  });
});

test('accepts an MX server and rejects missing domains and null MX', async () => {
  const fallback = () => assert.fail('Unexpected address lookup');
  const resolve = (resolveMx) => domainAcceptsMail('example.com', { resolveMx, resolve4: fallback, resolve6: fallback });
  assert.equal(await resolve(async () => [{ priority: 10, exchange: 'mail.example.com' }]), true);
  assert.equal(await resolve(dnsFailure('ENOTFOUND')), false);
  for (const exchange of ['', '.']) {
    assert.equal(await resolve(async () => [{ priority: 0, exchange }]), false);
  }
});

test('checks address records for domains with no MX and propagates temporary DNS errors', async () => {
  const missing = dnsFailure('ENODATA');
  const resolve = (resolve4, resolve6) => domainAcceptsMail('example.com', { resolveMx: missing, resolve4, resolve6 });
  assert.equal(await resolve(async () => ['192.0.2.10'], missing), true);
  assert.equal(await resolve(missing, async () => ['2001:db8::1']), true);
  assert.equal(await resolve(missing, missing), false);
  await assert.rejects(resolve(missing, dnsFailure('ETIMEOUT')), { code: 'ETIMEOUT' });
  await assert.rejects(domainAcceptsMail('example.com', { resolveMx: dnsFailure('ESERVFAIL') }), { code: 'ESERVFAIL' });
});
