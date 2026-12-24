import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { test } from 'node:test';
import { request } from 'node:http';
import { Agent, get as getHttps } from 'node:https';
import { duplexPair } from 'node:stream';
import { connect as connectTls } from 'node:tls';
import { createLaptopPackageServer } from '../laptop/laptop-package-server.mjs';
import { isLaptopHost } from '../laptop/laptop-network.mjs';
import { createPrivateLaptopTls } from '../laptop/laptop-private-tls.mjs';

const token = 'a'.repeat(32); // Synthetic; never a real connection credential.
const bytes = Buffer.from('Synthetic public package; not a real SQLite catalog.');
const pin = (state, body = bytes) => ({
  state,
  name: `Synthetic ${state}`,
  file: `${state}/state.sqlite`,
  channel: 'public',
  classification: 'SOURCE_REDISTRIBUTABLE',
  sha256: createHash('sha256').update(body).digest('hex'),
  bytes: body.length,
  installedBytes: body.length + 256,
});
async function fixture(t, states = [pin('NY')]) {
  const root = await mkdtemp(join(tmpdir(), 'open-outdoor-laptop-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(
    join(root, 'loader-inventory.json'),
    JSON.stringify({ schemaVersion: 1, states }),
  );
  return root;
}
async function stateFile(root, state, data = bytes) {
  await mkdir(join(root, state), { recursive: true });
  await writeFile(join(root, state, 'state.sqlite'), data);
}
async function serve(t, root) {
  const result = await createLaptopPackageServer({ root, token });
  result.server.listen(0, '127.0.0.1');
  await once(result.server, 'listening');
  t.after(() => {
    result.server.close();
    result.server.closeAllConnections();
  });
  const base = `http://127.0.0.1:${result.server.address().port}`;
  const get = (path, options = {}) =>
    fetch(base + path, {
      ...options,
      headers: { Authorization: `Bearer ${token}`, ...options.headers },
    });
  const requestWithHost = (host) =>
    new Promise((accept, reject) => {
      const outgoing = request(
        base + '/v1/catalog',
        { headers: { Host: host, Authorization: `Bearer ${token}` } },
        (response) => {
          response.resume();
          accept(response.statusCode);
        },
      );
      outgoing.on('error', reject);
      outgoing.end();
    });
  return { ...result, get, requestWithHost };
}

test('canonical unicast IPv4 laptop addresses work across network ranges', () => {
  for (const host of [
    '10.0.0.1',
    '172.16.0.1',
    '172.31.255.254',
    '192.168.1.20',
    '100.64.0.0',
    '100.96.1.20',
    '100.127.255.255',
    '169.254.1.20',
    '198.51.100.20',
    '203.0.113.20',
    '100.63.255.255',
    '100.128.0.1',
    '172.15.0.1',
    '172.32.0.1',
  ])
    assert.equal(isLaptopHost(host), true);
  for (const host of [
    '127.0.0.1',
    '0.0.0.0',
    '0.1.2.3',
    '127.1.2.3',
    '224.0.0.1',
    '239.255.255.255',
    '240.0.0.1',
    '255.255.255.255',
    '100.96.256.1',
    '100.096.1.20',
    '192.168.999.1',
    '010.0.0.1',
    '192.168.1.1.example.com',
    '::1',
  ])
    assert.equal(isLaptopHost(host), false, host);
});

test('QR pairing page is laptop-only, uncached, unframeable, and rejects cross-site requests', async (t) => {
  const root = await fixture(t);
  await stateFile(root, 'NY');
  const { get } = await serve(t, root);
  const response = await get('/pair', { headers: { Authorization: '' } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('x-frame-options'), 'DENY');
  assert.match(response.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  const page = await response.text();
  assert.match(page, /<svg/);
  assert.equal(page.includes(token), true);
  assert.equal((await get('/pair', { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
  assert.equal((await get('/pair', { headers: { Origin: 'https://example.com' } })).status, 403);
  assert.equal((await get('/pair', { method: 'POST' })).status, 405);
  assert.equal((await (await get('/v1/catalog')).text()).includes(token), false);
});

test('paired clients list verified public states and download identical bytes', async (t) => {
  const root = await fixture(t, [pin('NY'), pin('CA'), pin('MA')]);
  await stateFile(root, 'NY');
  await stateFile(root, 'MA', Buffer.alloc(bytes.length));
  await writeFile(join(root, 'private.sqlite'), 'Synthetic private data that must never be served');
  const { get, missingStates } = await serve(t, root);
  assert.deepEqual(missingStates, ['CA', 'MA']);
  const response = await get('/v1/catalog');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('access-control-allow-origin'), null);
  const catalog = await response.json();
  assert.equal(catalog.schemaVersion, 1);
  assert.equal(catalog.signingKey, undefined);
  assert.deepEqual(catalog.packages, [
    {
      state: 'NY',
      name: 'Synthetic NY',
      sha256: pin('NY').sha256,
      bytes: bytes.length,
      installedBytes: bytes.length + 256,
    },
  ]);
  assert.equal(JSON.stringify(catalog).includes(root), false);
  const download = await get('/v1/packages/NY');
  assert.equal(download.status, 200);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), bytes);
  for (const path of [
    '/v1/packages/CA',
    '/private.sqlite',
    '/v1/packages/NY?file=private.sqlite',
    '/v1/packages/%2e%2e%2fprivate.sqlite',
  ])
    assert.equal((await get(path)).status, 404);
});

test('the package server serves authenticated IPv6 requests and rejects IPv6 rebinding', async (t) => {
  const root = await fixture(t);
  await stateFile(root, 'NY');
  const { server } = await createLaptopPackageServer({ root, token });
  server.listen(0, '::1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const base = `http://[::1]:${server.address().port}`;
  const headers = { Authorization: `Bearer ${token}` };
  assert.equal((await fetch(base + '/v1/catalog', { headers })).status, 200);
  assert.deepEqual(
    Buffer.from(await (await fetch(base + '/v1/packages/NY', { headers })).arrayBuffer()),
    bytes,
  );
  assert.equal((await fetch(base + '/v1/catalog')).status, 401);
  const reboundStatus = await new Promise((resolve, reject) => {
    const outgoing = request(
      base + '/v1/catalog',
      {
        headers: { ...headers, Host: `[2001:db8::20]:${server.address().port}` },
      },
      (response) => {
        response.resume();
        resolve(response.statusCode);
      },
    );
    outgoing.on('error', reject);
    outgoing.end();
  });
  assert.equal(reboundStatus, 403);
  assert.equal((await fetch(base + '/pair')).status, 200);
});

test('server rejects wrong codes, browser origins, rebinding hosts and writes', async (t) => {
  const root = await fixture(t);
  await stateFile(root, 'NY');
  const { get, requestWithHost } = await serve(t, root);
  assert.equal((await get('/v1/catalog', { headers: { Authorization: '' } })).status, 401);
  assert.equal(
    (await get('/v1/catalog', { headers: { Authorization: `Bearer ${'b'.repeat(32)}` } })).status,
    401,
  );
  assert.equal(
    (await get('/v1/catalog', { headers: { Origin: 'https://example.com' } })).status,
    403,
  );
  assert.equal(await requestWithHost('example.com'), 403);
  assert.equal((await get('/v1/catalog', { method: 'POST' })).status, 405);
  assert.equal(
    (await get('/v1/catalog', { method: 'POST', body: 'unexpected input' })).status,
    403,
  );
});

test('multi-chunk downloads recheck even a partial final block and can retry after repair', async (t) => {
  const data = Buffer.alloc(2 * 1024 * 1024 + 17, 0x71);
  const root = await fixture(t, [pin('NY', data)]);
  await stateFile(root, 'NY', data);
  const { get } = await serve(t, root);
  const damaged = Buffer.from(data);
  damaged[damaged.length - 1] = 0;
  await stateFile(root, 'NY', damaged);
  assert.equal((await get('/v1/packages/NY')).status, 409);
  await stateFile(root, 'NY', data);
  const response = await get('/v1/packages/NY');
  assert.equal(response.status, 200);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), data);
});

test('changed packages cannot be served after catalog verification', async (t) => {
  const root = await fixture(t);
  await stateFile(root, 'NY');
  const { get } = await serve(t, root);
  await stateFile(root, 'NY', Buffer.alloc(bytes.length));
  assert.equal((await get('/v1/packages/NY')).status, 409);
});

test('cancelling package verification rejects startup instead of treating files as missing', async (t) => {
  const root = await fixture(t);
  await stateFile(root, 'NY');
  const controller = new AbortController();
  const started = createLaptopPackageServer({ root, token, signal: controller.signal });
  // Abort while startup is awaiting filesystem work, rather than before it is called.
  controller.abort(new Error('Synthetic verification cancellation'));
  await assert.rejects(started, (error) => error === controller.signal.reason);
});

test('inventory cannot advertise private, duplicate or path-traversing packages', async (t) => {
  for (const states of [
    [{ ...pin('NY'), channel: 'private' }],
    [{ ...pin('NY'), classification: 'PERMISSION_REQUIRED' }],
    [{ ...pin('NY'), file: '../private.sqlite' }],
    [pin('NY'), pin('NY')],
    [{ ...pin('NY'), bytes: 3 * 1024 ** 3 + 1 }],
  ]) {
    const root = await fixture(t, states);
    await assert.rejects(createLaptopPackageServer({ root, token }));
  }
});

test('public state folders cannot point outside the package root', async (t) => {
  const root = await fixture(t);
  const external = await fixture(t);
  await writeFile(join(external, 'state.sqlite'), bytes);
  await symlink(external, join(root, 'NY'), process.platform === 'win32' ? 'junction' : 'dir');
  const { availableStates, missingStates } = await createLaptopPackageServer({ root, token });
  assert.deepEqual(availableStates, []);
  assert.deepEqual(missingStates, ['NY']);
});

test('private catalog and package bytes require the same TLS session and a pairing code', async (t) => {
  let privateTls;
  try {
    privateTls = await createPrivateLaptopTls('127.0.0.1');
  } catch (error) {
    if (error.message.startsWith('Private sharing requires OpenSSL 3'))
      return t.skip(error.message);
    throw error;
  }
  const root = await fixture(t);
  const state = {
    ...pin('NY'),
    schemaVersion: 1,
    channel: 'private',
    classification: 'PRIVATE_USER',
    tilesBytes: 256,
    tilesSha256: 'b'.repeat(64),
    generatedAt: '2026-10-01T00:00:00Z',
  };
  await writeFile(
    join(root, 'loader-inventory.json'),
    JSON.stringify({ schemaVersion: 1, channel: 'private', states: [state] }),
  );
  await stateFile(root, 'NY');
  await assert.rejects(
    createLaptopPackageServer({ root, token }),
    /Invalid state package inventory/,
  );
  const { server } = await createLaptopPackageServer({ root, token, privateTls });
  // Use the real TLS and HTTPS stacks without machine-specific TLS inspection on loopback.
  server.prependListener('secureConnection', (socket) => {
    Object.defineProperties(socket, {
      localAddress: { value: '127.0.0.1' },
      remoteAddress: { value: '127.0.0.1' },
      localPort: { value: 8765 },
    });
  });
  const base = 'https://127.0.0.1:8765';
  const read = (path, authorization, ca = privateTls.ca) =>
    new Promise((resolve, reject) => {
      const agent = new Agent({ keepAlive: false });
      agent.createConnection = (options) => {
        const [local, peer] = duplexPair();
        server.emit('connection', peer);
        return connectTls({ ...options, socket: local, ca });
      };
      const headers = authorization ? { Authorization: `Bearer ${authorization}` } : {};
      const outgoing = getHttps(base + path, { agent, headers }, (response) => {
        const chunks = [];
        response.on('data', (value) => chunks.push(value));
        response.on('end', () =>
          resolve({ status: response.statusCode, body: Buffer.concat(chunks) }),
        );
        response.on('error', reject);
      });
      outgoing.once('close', () => agent.destroy());
      outgoing.on('error', reject);
    });
  await assert.rejects(read('/v1/catalog', token, []));
  assert.equal((await read('/v1/catalog')).status, 401);
  assert.equal((await read('/v1/packages/NY')).status, 401);
  const catalog = JSON.parse((await read('/v1/catalog', token)).body);
  assert.equal(catalog.schemaVersion, 3);
  assert.equal(catalog.channel, 'private');
  assert.equal(catalog.packages[0].tilesSha256, state.tilesSha256);
  assert.deepEqual((await read('/v1/packages/NY', token)).body, bytes);
});
