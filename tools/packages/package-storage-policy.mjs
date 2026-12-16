import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function prohibitedPackageFiles(paths) {
  return paths.filter(
    (path) =>
      (/^public-packages\//i.test(path) &&
        !/^public-packages\/US\/(?:open-outdoor-US-(?:[A-Z]{2}|index)\.zip|open-outdoor-public-(?:backup-receipt|release-manifest)\.json|SHA256SUMS\.txt|README\.md)$/.test(
          path,
        )) ||
      /^(?:PrivateData\/|\.scratch\/|\.tmp-public-agency\/)/i.test(path) ||
      /^packages\/map\/src\/assets\/state-packages\/US\/[A-Z]{2}\/(?:outdoors\.geojson|index\.json|state\.sqlite|parts\/)/.test(
        path,
      ),
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const files = execFileSync('git', ['ls-files', '-z'], {
    cwd: resolve(import.meta.dirname, '../..'),
    encoding: 'utf8',
  })
    .split('\0')
    .filter(Boolean);
  const blocked = prohibitedPackageFiles(files);
  if (blocked.length) {
    console.error(`Unexpected package files or private datasets in Git:\n${blocked.join('\n')}`);
    process.exitCode = 1;
  } else console.log('Package storage policy passed for public archives and unpacked datasets');
}
