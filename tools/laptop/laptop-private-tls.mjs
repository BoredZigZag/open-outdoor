import { execFile } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { mkdtemp, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { LaptopServerConfigurationError } from './laptop-server-options.mjs';

const run = promisify(execFile);

export async function createPrivateLaptopTls(host) {
  if (isIP(host) !== 4) throw new Error('Expected the laptop hotspot IPv4 address.');
  const temporary = await mkdtemp(join(tmpdir(), 'open-outdoor-private-tls-'));
  const keyPath = join(temporary, 'key.pem');
  const certPath = join(temporary, 'certificate.pem');
  const requestPath = join(temporary, 'request.csr');
  const caKeyPath = join(temporary, 'anchor-key.pem');
  const caPath = join(temporary, 'anchor.pem');
  const configPath = join(temporary, 'server.cnf');
  try {
    const gitOpenSsl = join(
      process.env.ProgramFiles ?? 'C:\\Program Files',
      'Git/mingw64/bin/openssl.exe',
    );
    const executable =
      process.env.OPEN_OUTDOOR_OPENSSL ?? (process.platform === 'win32' ? gitOpenSsl : 'openssl');
    const openssl = (args) => run(executable, args, { windowsHide: true, timeout: 15_000 });
    const keyOptions = [
      '-newkey',
      'ec',
      '-pkeyopt',
      'ec_paramgen_curve:P-256',
      '-sha256',
      '-noenc',
    ];
    await writeFile(
      configPath,
      `[server]
subjectAltName=IP:${host}
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature
extendedKeyUsage=serverAuth
`,
    );
    await openssl([
      'req',
      '-x509',
      ...keyOptions,
      '-days',
      '1',
      '-subj',
      '/CN=Open Outdoor Session',
      '-addext',
      'basicConstraints=critical,CA:TRUE,pathlen:0',
      '-addext',
      'keyUsage=critical,keyCertSign',
      '-keyout',
      caKeyPath,
      '-out',
      caPath,
    ]);
    await openssl([
      'req',
      ...keyOptions,
      '-subj',
      '/CN=Open Outdoor Laptop',
      '-keyout',
      keyPath,
      '-out',
      requestPath,
    ]);
    await openssl([
      'x509',
      '-req',
      '-in',
      requestPath,
      '-CA',
      caPath,
      '-CAkey',
      caKeyPath,
      '-set_serial',
      '2',
      '-days',
      '1',
      '-sha256',
      '-extfile',
      configPath,
      '-extensions',
      'server',
      '-out',
      certPath,
    ]);
    const [key, cert, ca] = await Promise.all([
      readFile(keyPath),
      readFile(certPath),
      readFile(caPath),
    ]);
    const anchorCertificate = new X509Certificate(ca).raw.toString('base64');
    if (anchorCertificate.length > 768)
      throw new Error('Private pairing certificate is too large.');
    return { key, cert, ca, anchorCertificate };
  } catch {
    throw new LaptopServerConfigurationError(
      'Private sharing requires OpenSSL 3. Install Git for Windows or set OPEN_OUTDOOR_OPENSSL to its OpenSSL executable.',
    );
  } finally {
    await Promise.all(
      [keyPath, certPath, requestPath, caKeyPath, caPath, configPath].map((path) =>
        rm(path, { force: true }),
      ),
    );
    await rmdir(temporary);
  }
}
