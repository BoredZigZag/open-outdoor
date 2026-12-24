import { parseLaptopHost } from './laptop-address';

export interface LaptopStatePackage {
  readonly state: string;
  readonly name: string;
  readonly sha256: string;
  readonly bytes: number;
  readonly installedBytes: number;
  readonly generatedAt?: string;
  readonly revision?: number;
  readonly requiresTrust?: boolean;
  readonly signed?: boolean;
}

export interface LaptopCatalog {
  readonly packages: readonly LaptopStatePackage[];
  readonly channel?: 'private';
  readonly unsupportedCount: number;
  readonly blockedCount?: number;
  readonly signerFingerprint?: string;
  readonly signerTrusted?: boolean;
  readonly canTrustSigner?: boolean;
}

export interface LaptopTransferProgress {
  readonly phase: 'idle' | 'connecting' | 'downloading' | 'verifying';
  readonly receivedBytes: number;
  readonly totalBytes: number;
}

/** Accept literal unicast IPv4/IPv6 addresses: no DNS, URL secrets or alternate origins. */
export function validateLaptopAddress(address: string): string {
  const input = address.trim();
  const match = /^http:\/\/(\[[^\]]+\]|\d{1,3}(?:\.\d{1,3}){3}):(\d{4,5})\/?$/.exec(input);
  const raw = match?.[1] ?? '';
  const parsed = parseLaptopHost(raw.startsWith('[') ? raw.slice(1, -1) : raw);
  const port = Number(match?.[2]);
  if (input.length > 160 || !parsed || port < 1024 || port > 65535)
    throw new Error(
      'Enter the laptop address shown in its terminal, such as http://192.168.1.20:8765.',
    );
  return `http://${parsed.ipv6 ? `[${parsed.host}]` : parsed.host}:${port}`;
}

export function validateLaptopConnection(
  address: string,
  pairingCode: string,
  signerFingerprint = '',
) {
  const normalized = validateLaptopAddress(address);
  const code = pairingCode.trim().toLowerCase();
  if (!/^[a-f0-9]{32}$/.test(code))
    throw new Error('Paste the 32-character pairing code shown in the laptop terminal.');
  const fingerprint = signerFingerprint.trim().toLowerCase().replace(/\s/g, '');
  if (fingerprint && !/^[a-f0-9]{64}$/.test(fingerprint))
    throw new Error(
      'Enter the complete 64-character signing fingerprint shown on the laptop pairing page.',
    );
  return {
    address: normalized,
    pairingCode: code,
    ...(fingerprint ? { signerFingerprint: fingerprint } : {}),
  };
}

export function validatePrivateLaptopConnection(
  address: string,
  pairingCode: string,
  anchor: string,
) {
  const input = address.trim();
  if (
    !/^https:\/\/(?:10\.|192\.168\.|172\.(?:1[6-9]|2[0-9]|3[01])\.)/.test(input) ||
    anchor.length < 128 ||
    anchor.length > 768 ||
    anchor.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(anchor)
  )
    throw new Error('Scan the private pairing QR code from the laptop on its Wi-Fi hotspot.');
  const connection = validateLaptopConnection(input.replace(/^https:/, 'http:'), pairingCode);
  return {
    address: connection.address.replace(/^http:/, 'https:'),
    pairingCode: connection.pairingCode,
    anchorCertificate: anchor,
  };
}

export interface DiscoveredLaptop {
  readonly name: string;
  readonly address: string;
}

export function parseLaptopPairingQr(raw: string) {
  try {
    if (raw.length > 1024) throw new Error();
    const value = JSON.parse(raw);
    if (
      value.type !== 'open-outdoor-laptop' ||
      (value.version !== 1 && value.version !== 2 && value.version !== 3) ||
      typeof value.address !== 'string' ||
      typeof value.pairingCode !== 'string'
    )
      throw new Error();
    if (value.version === 3) {
      if (typeof value.anchorCertificate !== 'string') throw new Error();
      return validatePrivateLaptopConnection(
        value.address,
        value.pairingCode,
        value.anchorCertificate,
      );
    }
    if (
      value.version === 2 &&
      (typeof value.signerFingerprint !== 'string' ||
        !/^[a-f0-9]{64}$/.test(value.signerFingerprint))
    )
      throw new Error();
    return validateLaptopConnection(
      value.address,
      value.pairingCode,
      value.version === 2 ? value.signerFingerprint : '',
    );
  } catch {
    throw new Error('Scan the pairing QR code shown by the Open Outdoor laptop server.');
  }
}

export function parseDiscoveredLaptops(raw: string): readonly DiscoveredLaptop[] {
  if (raw.length > 8192) throw new Error('Nearby laptop list is too large.');
  const values = JSON.parse(raw);
  if (!Array.isArray(values) || values.length > 20)
    throw new Error('Nearby laptop list is invalid.');
  const seen = new Set<string>();
  return values.flatMap((value) => {
    if (
      !value ||
      typeof value.name !== 'string' ||
      value.name.length > 80 ||
      /[\u0000-\u001f\u007f]/.test(value.name) ||
      typeof value.address !== 'string'
    )
      return [];
    let address: string;
    try {
      address = validateLaptopAddress(value.address);
    } catch {
      return [];
    }
    if (seen.has(address)) return [];
    seen.add(address);
    return [{ name: value.name, address }];
  });
}

export function laptopTransferMessage(progress: LaptopTransferProgress): string | null {
  if (progress.phase === 'verifying')
    return 'Verifying the state package and installing it for offline use…';
  if (progress.phase !== 'downloading' || progress.totalBytes <= 0) return null;
  const received = Math.min(progress.receivedBytes, progress.totalBytes);
  return `Downloading state: ${(received / 1048576).toFixed(1)} of ${(progress.totalBytes / 1048576).toFixed(1)} MiB (${Math.floor((received / progress.totalBytes) * 100)}%). Keep the app open.`;
}
