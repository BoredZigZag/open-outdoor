import assert from 'node:assert/strict';
import { test } from 'node:test';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import {
  advertiseLaptop,
  canViewPairingPage,
  pairingPage,
  pairingPayload,
} from '../laptop/laptop-pairing.mjs';

// All addresses, network names and credentials below are synthetic test fixtures.
const address = 'http://192.168.1.20:8765';
const code = 'a'.repeat(32); // Synthetic credential.

test('pairing QR decodes independently to the expected app credentials', async () => {
  const payload = pairingPayload(address, code);
  const { modules } = QRCode.create(payload, { errorCorrectionLevel: 'M' });
  const size = (modules.size + 8) * 6;
  const pixels = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let y = 0; y < modules.size; y++)
    for (let x = 0; x < modules.size; x++) {
      if (!modules.get(y, x)) continue;
      for (let dy = 0; dy < 6; dy++)
        for (let dx = 0; dx < 6; dx++) {
          const at = (((y + 4) * 6 + dy) * size + (x + 4) * 6 + dx) * 4;
          pixels[at] = pixels[at + 1] = pixels[at + 2] = 0;
        }
    }
  assert.equal(jsQR(pixels, size, size)?.data, payload);
  const page = await pairingPage(address, code);
  assert.match(page, /<svg/);
  assert.match(page, /Scan QR code/);
  assert.doesNotMatch(page, /<script|<iframe|src=/);
});

test('the pairing page is restricted to this laptop and first-party browser visits', () => {
  assert.equal(canViewPairingPage('192.168.1.20', '192.168.1.20', 'none'), true);
  assert.equal(canViewPairingPage('192.168.1.21', '192.168.1.20', 'none'), false);
  assert.equal(canViewPairingPage('192.168.1.20', '192.168.1.20', 'cross-site'), false);
  assert.equal(canViewPairingPage('192.168.1.20', '192.168.1.20', 'same-site'), false);
});

test('the laptop-only page explains joining the hotspot and safely escapes Wi-Fi credentials', async () => {
  const hotspot = { networkName: 'Synthetic <Wi-Fi>', passphrase: 'test<&"password' };
  const page = await pairingPage(address, code, undefined, hotspot);
  assert.match(page, /1\. Join the laptop hotspot/);
  assert.match(page, /2\. Pair in Open Outdoor/);
  assert.match(page, /Synthetic &lt;Wi-Fi&gt;/);
  assert.match(page, /test&lt;&amp;&quot;password/);
  assert.ok(!pairingPayload(address, code).includes(hotspot.passphrase));
});

test('signed-update QR carries only public fingerprint metadata alongside the session code', async () => {
  const fingerprint = 'c'.repeat(64);
  assert.deepEqual(JSON.parse(pairingPayload(address, code, fingerprint)), {
    type: 'open-outdoor-laptop',
    version: 2,
    address,
    pairingCode: code,
    signerFingerprint: fingerprint,
  });
  const page = await pairingPage(address, code, fingerprint);
  assert.ok(page.includes(fingerprint));
  assert.doesNotMatch(page, /PRIVATE KEY/);
});

test('private pairing shows the private catalog scanner', async () => {
  const privateAddress = 'https://192.168.137.1:8765';
  const anchor = Buffer.alloc(380, 42).toString('base64');
  assert.deepEqual(JSON.parse(pairingPayload(privateAddress, code, undefined, anchor)), {
    type: 'open-outdoor-laptop',
    version: 3,
    address: privateAddress,
    pairingCode: code,
    anchorCertificate: anchor,
  });
  const page = await pairingPage(privateAddress, code, undefined, undefined, anchor);
  assert.match(page, /Maps → Private data → Download private catalogs, then Scan QR code/);
});

test('Bonjour publishes only the chosen IPv4 interface and never advertises a credential or device name', () => {
  let options,
    config,
    service,
    destroyed = 0,
    stopped = 0;
  class FakeBonjour {
    constructor(value) {
      options = value;
    }
    publish(value) {
      config = value;
      service = {
        records: () => [
          { type: 'A', data: '192.168.1.20' },
          { type: 'A', data: '8.8.8.8' },
          { type: 'AAAA', data: '::1' },
          { type: 'TXT', data: value.txt },
        ],
        stop: (done) => {
          stopped++;
          done();
        },
      };
      return service;
    }
    destroy() {
      destroyed++;
    }
  }
  const stop = advertiseLaptop('192.168.1.20', 8765, { BonjourClass: FakeBonjour });
  assert.deepEqual(options, { interface: '192.168.1.20' });
  assert.equal(config.type, 'openoutdoor');
  assert.deepEqual(config.txt, { v: '1', address });
  assert.match(config.name, /^Open Outdoor laptop [a-f0-9]{8}$/);
  assert.match(config.host, /^open-outdoor-[a-f0-9]{8}\.local$/);
  assert.deepEqual(service.records(), [
    { type: 'A', data: '192.168.1.20' },
    { type: 'TXT', data: config.txt },
  ]);
  stop();
  stop();
  assert.equal(stopped, 1);
  assert.equal(destroyed, 1);
});

test('IPv6 discovery scopes multicast to one interface and publishes only its selected AAAA address', () => {
  let options, config, service;
  class FakeBonjour {
    constructor(value) {
      options = value;
    }
    publish(value) {
      config = value;
      service = {
        records: () => [
          { type: 'A', data: '192.168.1.20' },
          { type: 'AAAA', data: '2001:db8::20' },
          { type: 'AAAA', data: 'fd12::30' },
          { type: 'TXT', data: value.txt },
        ],
        stop: (done) => done(),
      };
      return service;
    }
    destroy() {}
  }
  const stop = advertiseLaptop('2001:db8::20', 8765, {
    BonjourClass: FakeBonjour,
    interfaces: {
      wifi: [
        { address: '2001:db8::20', scopeid: 0 },
        { address: 'fe80::20', scopeid: 12 },
      ],
    },
  });
  assert.deepEqual(options, { type: 'udp6', ip: 'ff02::fb%12', interface: '::%12', bind: '::' });
  assert.equal(config.disableIPv6, false);
  assert.deepEqual(config.txt, { v: '1', address: 'http://[2001:db8::20]:8765' });
  assert.deepEqual(service.records(), [
    { type: 'AAAA', data: '2001:db8::20' },
    { type: 'TXT', data: config.txt },
  ]);
  stop();
});

test('link-local IPv6 discovery strips interface scopes from DNS address records', () => {
  let service, config;
  class FakeBonjour {
    publish(value) {
      config = value;
      service = {
        records: () => [
          { type: 'AAAA', data: 'fe80::20%12' },
          { type: 'AAAA', data: 'fe80::21%12' },
          { type: 'A', data: '192.168.1.20' },
          { type: 'TXT', data: value.txt },
        ],
        stop: (done) => done(),
      };
      return service;
    }
    destroy() {}
  }
  const stop = advertiseLaptop('fe80::20%12', 8765, { BonjourClass: FakeBonjour });
  assert.equal(config.txt.address, 'http://[fe80::20]:8765');
  assert.deepEqual(service.records(), [
    { type: 'AAAA', data: 'fe80::20' },
    { type: 'TXT', data: config.txt },
  ]);
  stop();
});
