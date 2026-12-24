import { createServer } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { once } from 'node:events';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { open, readFile, realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { advertiseLaptop, canViewPairingPage, pairingPage } from './laptop-pairing.mjs';
import { loadLaptopUpdateSigner } from './laptop-update-signing.mjs';
import { isLaptopHost, laptopAddress, matchesRequestHost } from './laptop-network.mjs';
import { isHotspotClient, startLaptopHotspot } from './laptop-hotspot.mjs';
import { createPrivateLaptopTls } from './laptop-private-tls.mjs';
import {
  LaptopServerConfigurationError,
  laptopServerOptions,
  laptopServerFailureMessage,
} from './laptop-server-options.mjs';

const defaultRoot = fileURLToPath(
  new URL('../../packages/map/src/assets/state-packages/US', import.meta.url),
);
const privateRoot = fileURLToPath(
  new URL('../../PrivateData/mobile-state-packages/US', import.meta.url),
);
const maximumBytes = 3 * 1024 ** 3;

function validatePin(pin, privatePackages) {
  if (
    !pin ||
    !/^[A-Z]{2}$/.test(pin.state) ||
    pin.file !== `${pin.state}/state.sqlite` ||
    pin.channel !== (privatePackages ? 'private' : 'public') ||
    pin.classification !== (privatePackages ? 'PRIVATE_USER' : 'SOURCE_REDISTRIBUTABLE') ||
    typeof pin.name !== 'string' ||
    pin.name.length > 80 ||
    !/^[a-f0-9]{64}$/.test(pin.sha256) ||
    !Number.isSafeInteger(pin.bytes) ||
    pin.bytes <= 0 ||
    pin.bytes > maximumBytes ||
    !Number.isSafeInteger(pin.installedBytes) ||
    pin.installedBytes < pin.bytes ||
    pin.installedBytes > maximumBytes ||
    (privatePackages &&
      (!Number.isSafeInteger(pin.tilesBytes) ||
        pin.tilesBytes <= 127 ||
        pin.installedBytes !== pin.bytes + pin.tilesBytes ||
        !/^[a-f0-9]{64}$/.test(pin.tilesSha256) ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(pin.generatedAt) ||
        pin.schemaVersion !== 1))
  )
    throw new Error('Invalid state package inventory.');
}

async function verifiedFile(root, pin, signal) {
  signal?.throwIfAborted();
  const target = await realpath(resolve(root, pin.file));
  const offset = relative(root, target);
  if (isAbsolute(offset) || offset === '..' || offset.startsWith(`..${sep}`))
    throw new Error('State file is outside the public package directory.');
  const handle = await open(target, 'r');
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size !== pin.bytes) throw new Error('State package size mismatch.');
    const hash = createHash('sha256');
    // Larger sequential reads reduce filesystem calls while hashing the full inventory.
    const stream = handle.createReadStream({
      start: 0,
      autoClose: false,
      highWaterMark: Math.min(pin.bytes, 1024 * 1024),
      signal,
    });
    for await (const chunk of stream) hash.update(chunk);
    signal?.throwIfAborted();
    if (hash.digest('hex') !== pin.sha256) throw new Error('State package checksum mismatch.');
    return handle;
  } catch (error) {
    await handle.close();
    throw error;
  }
}

// The CLI uses a fixed asset directory for each channel; tests may supply a synthetic root.
export async function createLaptopPackageServer({
  privateTls,
  root = privateTls ? privateRoot : defaultRoot,
  token = randomBytes(16).toString('hex'),
  signer,
  pairingEndpoint,
  hotspot,
  signal,
} = {}) {
  signal?.throwIfAborted();
  if (!/^[a-f0-9]{32}$/.test(token)) throw new Error('Invalid pairing code.');
  const pairingAddress = pairingEndpoint
    ? laptopAddress(pairingEndpoint.host, pairingEndpoint.port).replace(
        /^http:/,
        privateTls ? 'https:' : 'http:',
      )
    : null;
  const directory = await realpath(root);
  const inventory = JSON.parse(await readFile(resolve(directory, 'loader-inventory.json'), 'utf8'));
  if (
    inventory.schemaVersion !== 1 ||
    (privateTls && inventory.channel !== 'private') ||
    !Array.isArray(inventory.states) ||
    inventory.states.length > 50
  )
    throw new Error('Invalid state package inventory.');
  const packages = new Map();
  const missing = [];
  const seen = new Set();
  for (const pin of inventory.states) {
    signal?.throwIfAborted();
    validatePin(pin, Boolean(privateTls));
    if (seen.has(pin.state)) throw new Error('Duplicate state package.');
    seen.add(pin.state);
    try {
      const handle = await verifiedFile(directory, pin, signal);
      await handle.close();
      packages.set(pin.state, pin);
    } catch {
      signal?.throwIfAborted();
      missing.push(pin.state);
    }
  }
  signal?.throwIfAborted();
  const catalog = JSON.stringify(
    privateTls
      ? {
          schemaVersion: 3,
          channel: 'private',
          packages: [...packages.values()].map(
            ({
              state,
              name,
              bytes,
              installedBytes,
              sha256,
              tilesBytes,
              tilesSha256,
              generatedAt,
            }) => ({
              state,
              name,
              bytes,
              installedBytes,
              sha256,
              tilesBytes,
              tilesSha256,
              generatedAt,
            }),
          ),
        }
      : signer
        ? {
            schemaVersion: 2,
            signingKey: signer.identity,
            packages: await signer.seal([...packages.values()]),
          }
        : {
            schemaVersion: 1,
            packages: [...packages.values()].map(
              ({ state, name, bytes, installedBytes, sha256 }) => ({
                state,
                name,
                bytes,
                installedBytes,
                sha256,
              }),
            ),
          },
  );
  if (Buffer.byteLength(catalog) > 64 * 1024) throw new Error('Public catalog is too large.');
  const expected = Buffer.from(`Bearer ${token}`);
  const handleRequest = async (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    const fail = (status, message) => {
      response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end(message);
    };
    const address = request.socket.remoteAddress?.replace(/^::ffff:/, '');
    // Reject browser origins and rebinding hosts; never send CORS headers or tokens in URLs.
    if (
      (!isLaptopHost(address ?? '') && address !== '127.0.0.1' && address !== '::1') ||
      !matchesRequestHost(request.headers.host, request.socket) ||
      (hotspot && address !== '127.0.0.1' && !isHotspotClient(address, hotspot)) ||
      request.headers.origin ||
      request.headers['transfer-encoding'] ||
      (request.headers['content-length'] && request.headers['content-length'] !== '0')
    )
      return fail(403, 'Local app connections only.');
    if (request.url === '/pair') {
      if (request.method !== 'GET') return fail(405, 'Read-only package server.');
      if (
        !canViewPairingPage(
          address,
          request.socket.localAddress?.replace(/^::ffff:/, ''),
          request.headers['sec-fetch-site'],
        )
      )
        return fail(403, 'Open the pairing page on the laptop itself.');
      try {
        const page = await pairingPage(
          pairingAddress ?? laptopAddress(request.socket.localAddress, request.socket.localPort),
          token,
          signer?.identity.keyId,
          hotspot,
          privateTls?.anchorCertificate,
        );
        response.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Security-Policy':
            "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
          'X-Frame-Options': 'DENY',
          'Referrer-Policy': 'no-referrer',
        });
        return response.end(page);
      } catch {
        return fail(500, 'Pairing page unavailable. Use the terminal pairing code.');
      }
    }
    if (privateTls && !request.socket.encrypted) return fail(403, 'Private pairing requires TLS.');
    const supplied = Buffer.from(request.headers.authorization ?? '');
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected))
      return fail(401, 'Pairing code required.');
    if (request.method !== 'GET') return fail(405, 'Read-only package server.');
    if (request.url === '/v1/catalog') {
      response.writeHead(200, {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(catalog),
      });
      return response.end(catalog);
    }
    const state = /^\/v1\/packages\/([A-Z]{2})$/.exec(request.url ?? '')?.[1];
    const pin = packages.get(state);
    if (!pin) return fail(404, 'State package unavailable.');
    const client = new AbortController();
    const abort = () => {
      if (!response.writableFinished) client.abort();
    };
    response.once('close', abort);
    const transfer = signal ? AbortSignal.any([signal, client.signal]) : client.signal;
    let handle;
    try {
      handle = await verifiedFile(directory, pin, transfer);
      if (response.destroyed) return;
      response.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Length': pin.bytes,
      });
      await pipeline(
        handle.createReadStream({ start: 0, end: pin.bytes - 1, autoClose: false }),
        response,
        { signal: transfer },
      );
    } catch {
      if (!response.headersSent && !response.destroyed)
        fail(409, 'State file changed or is unavailable. Restore it and restart the server.');
      else response.destroy();
    } finally {
      response.off('close', abort);
      await handle?.close();
    }
  };
  const server = privateTls
    ? createHttpsServer(
        { key: privateTls.key, cert: privateTls.cert, minVersion: 'TLSv1.2' },
        handleRequest,
      )
    : createServer(handleRequest);
  server.requestTimeout = 30_000;
  server.headersTimeout = 15_000;
  server.maxConnections = 4;
  server.on('clientError', (_error, socket) => socket.destroy());
  return { server, token, availableStates: [...packages.keys()], missingStates: missing };
}

export async function startLaptopServer(
  {
    port,
    buildPinned = false,
    privatePackages = false,
    signal,
    onMessage = console.log,
    onFailure = (error) => console.error(laptopServerFailureMessage(error)),
  },
  {
    startHotspot = startLaptopHotspot,
    createPrivateTls = createPrivateLaptopTls,
    loadSigner = loadLaptopUpdateSigner,
    createPackageServer = createLaptopPackageServer,
    advertise = advertiseLaptop,
  } = {},
) {
  const lifetime = new AbortController();
  signal = signal ? AbortSignal.any([signal, lifetime.signal]) : lifetime.signal;
  let signer;
  let hotspot;
  let result;
  let pairingServer;
  let stopDiscovery = () => {};
  let closing;
  const stop = () => void close().catch(onFailure);
  const disconnect = (error) => {
    lifetime.abort(error);
    onFailure(error);
  };
  const close = () => {
    if (!closing)
      closing = (async () => {
        signal.removeEventListener('abort', stop);
        lifetime.abort();
        const errors = [];
        const attempt = async (work) => {
          try {
            await work();
          } catch (error) {
            errors.push(error);
          }
        };
        await attempt(stopDiscovery);
        await Promise.all(
          [result?.server, pairingServer].filter(Boolean).map((server) =>
            attempt(async () => {
              server.closeAllConnections();
              await new Promise((done) => server.close(done));
            }),
          ),
        );
        // Retain ownership until the old helper finishes; a new server must not race cleanup.
        await attempt(() => hotspot?.close());
        await attempt(() => signer?.close());
        if (errors.length) throw errors[0];
      })();
    return closing;
  };
  try {
    signal.throwIfAborted();
    // The identity lock prevents competing servers from owning the same hotspot lifecycle.
    signer = await loadSigner();
    signal.throwIfAborted();
    onMessage('Starting the laptop Wi-Fi hotspot…');
    hotspot = await startHotspot({ port, signal, onMessage, onDisconnect: disconnect });
    signal.throwIfAborted();
    const { host } = hotspot;
    const privateTls = privatePackages ? await createPrivateTls(host) : undefined;
    onMessage(`Verifying local ${privatePackages ? 'private' : 'public'} state packages…`);
    result = await createPackageServer({
      signer: buildPinned || privatePackages ? undefined : signer,
      privateTls,
      pairingEndpoint: { host, port },
      hotspot,
      signal,
    });
    signal.throwIfAborted();
    const { server, availableStates } = result;
    if (!availableStates.length) {
      throw new LaptopServerConfigurationError(
        privatePackages
          ? 'No verified private state.sqlite files found. Build the private mobile catalogs and retry.'
          : 'No verified state.sqlite files found. Restore public packages with pnpm map:public:restore STATE, then retry.',
      );
    }
    server.listen(port, host);
    await once(server, 'listening');
    // Wi-Fi credentials and pairing codes stay on a laptop-only page.
    pairingServer = createServer((request, response) => {
      if (request.url !== '/pair') {
        response.writeHead(404);
        response.end();
        return;
      }
      server.emit('request', request, response);
    });
    pairingServer.listen(0, '127.0.0.1');
    await once(pairingServer, 'listening');
    signal.throwIfAborted();
    server.on('error', disconnect);
    pairingServer.on('error', disconnect);
    if (!privatePackages) {
      try {
        stopDiscovery = advertise(host, port, {
          onError: () => onMessage('Nearby discovery is unavailable. Use QR or manual pairing.'),
        });
      } catch {
        onMessage('Nearby discovery is unavailable. Use QR or manual pairing.');
      }
    }
    const { token, missingStates } = result;
    const address = laptopAddress(host, port).replace(
      /^http:/,
      privatePackages ? 'https:' : 'http:',
    );
    const pairingUrl = `http://127.0.0.1:${pairingServer.address().port}/pair`;
    const mode = privatePackages
      ? 'Private catalogs use the encrypted connection from the current pairing QR.'
      : buildPinned
        ? 'Build-pinned mode: the app installs packages that match its compiled checksums.'
        : `Signing fingerprint: ${signer.identity.keyId}`;
    const appPath = privatePackages
      ? 'Settings → Maps → Private data → Download private catalogs'
      : 'Settings → Maps → Add a map → From laptop';
    onMessage(
      `\nJoin the laptop hotspot on your phone: ${hotspot.networkName}\nOpen the pairing page on this laptop for the hotspot password, then scan the app pairing QR.\nOpen Outdoor → ${appPath}\nPairing page: ${pairingUrl}\nLaptop address: ${address}\n${privatePackages ? '' : `Pairing code: ${token}\n`}${mode}\n${availableStates.length} verified ${privatePackages ? 'private' : 'public'} states available.`,
    );
    if (missingStates.length)
      onMessage(
        `Missing or invalid states: ${missingStates.join(', ')}. Restore them and restart to add them.`,
      );
    onMessage(
      `Keep this terminal open and the phone on the laptop hotspot. Transfers use local ${privatePackages ? 'HTTPS' : 'HTTP'}. Ctrl+C stops sharing; a hotspot started by this server is turned off.`,
    );
    if (!privatePackages)
      onMessage(
        `Phone reachability check: open ${address}/v1/catalog in Safari. "Pairing code required" means the hotspot server is reachable.`,
      );
    signal.addEventListener('abort', stop, { once: true });
    signal.throwIfAborted();
    return { ...result, hotspot, pairingUrl, close };
  } catch (error) {
    await close();
    throw error;
  }
}

async function main() {
  const options = laptopServerOptions(process.argv.slice(2));
  const controller = new AbortController();
  const stop = () => controller.abort();
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  try {
    await startLaptopServer({
      ...options,
      signal: controller.signal,
      onFailure: (error) => {
        console.error(laptopServerFailureMessage(error));
        process.exitCode = 1;
        stop();
      },
    });
  } catch (error) {
    if (!controller.signal.aborted) throw error;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href)
  main().catch((error) => {
    // Never print raw request errors, local filesystem paths or pairing headers.
    console.error(laptopServerFailureMessage(error));
    process.exitCode = 1;
  });
