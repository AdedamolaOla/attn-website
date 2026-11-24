import { createHash } from 'node:crypto';
import { Resolver } from 'node:dns/promises';
import { head, put } from '@vercel/blob';

const emailPattern = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const invalidDomain = 'That email domain doesn’t appear to accept email. Check your address and try again.';
const domainCheckUnavailable = 'We couldn’t check your email address right now. Try again in a moment.';
const notSaved = 'We couldn’t save your email. Try again.';

async function readEmail(request) {
  const contentType = request.headers.get('content-type')?.split(';', 1)[0];
  if (!['application/json', 'application/x-www-form-urlencoded'].includes(contentType)) {
    throw new TypeError('Unsupported content type');
  }
  const reader = request.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let byteCount = 0;
  let raw = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      byteCount += value.byteLength;
      if (byteCount > 2048) {
        await reader.cancel();
        throw new RangeError('Request too large');
      }
      raw += decoder.decode(value, { stream: true });
    }
    raw += decoder.decode();
  } finally {
    reader.releaseLock();
  }
  return contentType === 'application/json' ? JSON.parse(raw)?.email : new URLSearchParams(raw).get('email');
}

export async function domainAcceptsMail(domain, resolver = new Resolver({ timeout: 1_500, tries: 1 })) {
  let mailServers = [];
  try {
    mailServers = await resolver.resolveMx(domain);
  } catch (error) {
    if (error.code === 'ENOTFOUND') return false;
    if (error.code !== 'ENODATA') throw error;
  }

  if (mailServers.length > 0) {
    return mailServers.some(({ exchange }) => exchange && exchange !== '.');
  }

  // SMTP falls back to the domain's own address when it has no MX records.
  const addresses = await Promise.allSettled([resolver.resolve4(domain), resolver.resolve6(domain)]);
  if (addresses.some((result) => result.status === 'fulfilled' && result.value.length > 0)) return true;

  const lookupFailure = addresses.find((result) =>
    result.status === 'rejected' && !['ENODATA', 'ENOTFOUND'].includes(result.reason.code));
  if (lookupFailure) throw lookupFailure.reason;
  return false;
}

export async function persistSignup(email) {
  const identifier = createHash('sha256').update(email).digest('hex');
  const pathname = `beta-signups/${identifier}.json`;
  try {
    await put(pathname, JSON.stringify({ email, signedUpAt: new Date().toISOString() }), {
      access: 'private',
      addRandomSuffix: false,
      allowOverwrite: false,
      contentType: 'application/json',
    });
  } catch (error) {
    const existing = await head(pathname).catch(() => null);
    if (!existing) throw error;
  }
}

export function createSignupHandler(save, checkDomain = domainAcceptsMail) {
  return async function signup(request) {
    const acceptsJson = request.headers.get('accept')?.includes('application/json');
    function reply(status, message) {
      const headers = { 'Cache-Control': 'no-store' };
      if (acceptsJson) {
        return Response.json(status === 200 ? { ok: true } : { ok: false, message }, { status, headers });
      }
      if (status === 200) {
        return new Response(null, { status: 303, headers: { ...headers, Location: '/joined/' } });
      }
      return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/site.css"><title>attn — Beta signup</title><main class="info"><h1>Beta signup</h1><p>${message}</p><p><a href="/#beta-signup">Back to signup</a></p></main></html>`, {
        status,
        headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8' },
      });
    }

    if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
    const origin = request.headers.get('origin');
    if (origin && origin !== new URL(request.url).origin) return reply(403, 'Please submit from the attn website.');

    let value;
    try {
      value = await readEmail(request);
    } catch {
      return reply(400, 'Enter a valid email address.');
    }

    const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
    const [local, domain] = email.split('@');
    if (email.length > 254 || local.length > 64 || local.startsWith('.') || local.endsWith('.') ||
        local.includes('..') || !emailPattern.test(email)) return reply(400, 'Enter a valid email address.');

    try {
      if (!(await checkDomain(domain))) return reply(422, invalidDomain);
    } catch {
      return reply(503, domainCheckUnavailable);
    }

    try {
      await save(email);
      return reply(200);
    } catch {
      return reply(503, notSaved);
    }
  };
}

export default { fetch: createSignupHandler(persistSignup) };
