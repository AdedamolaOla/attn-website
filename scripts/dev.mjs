import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, extname, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { createSignupHandler } from '../api/beta-signup.js';

const publicDir = fileURLToPath(new URL('../public/', import.meta.url));
const dataDir = new URL('../.data/', import.meta.url);
const port = Number(process.env.PORT ?? 4173);
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };

const signup = createSignupHandler(async (email) => {
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  const id = createHash('sha256').update(email).digest('hex');
  try {
    await writeFile(new URL(`${id}.json`, dataDir), JSON.stringify({ email, signedUpAt: new Date().toISOString() }), {
      flag: 'wx', mode: 0o600,
    });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
});

createServer(async (incoming, outgoing) => {
  try {
    const url = new URL(incoming.url, `http://${incoming.headers.host}`);
    if (url.pathname.replace(/\/$/, '') === '/api/beta-signup') {
      const body = ['POST', 'PUT', 'PATCH'].includes(incoming.method) ? Readable.toWeb(incoming) : undefined;
      const response = await signup(new Request(url, { method: incoming.method, headers: incoming.headers, body, ...(body && { duplex: 'half' }) }));
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(Buffer.from(await response.arrayBuffer()));
      return;
    }

    const pathname = decodeURIComponent(url.pathname);
    const path = resolve(publicDir, `.${pathname.endsWith('/') ? pathname + 'index.html' : pathname}`);
    if (!path.startsWith(publicDir.endsWith(sep) ? publicDir : publicDir + sep)) {
      outgoing.writeHead(404).end();
      return;
    }
    const data = await readFile(path);
    outgoing.writeHead(200, { 'Content-Type': types[extname(path)] ?? 'application/octet-stream' });
    outgoing.end(incoming.method === 'HEAD' ? undefined : data);
  } catch {
    outgoing.writeHead(404).end('Not found');
  }
}).listen(port, '127.0.0.1', () => process.stdout.write(`attn is available at http://127.0.0.1:${port}\n`));
