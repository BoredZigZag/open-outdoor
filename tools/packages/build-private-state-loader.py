"""Build the active private state snapshots into laptop-only mobile catalogs."""
import argparse
import hashlib
import importlib
import json
import math
import os
import pathlib
import re
import sqlite3
from concurrent.futures import ProcessPoolExecutor, as_completed
from contextlib import closing

from shapely.geometry import shape

loader = importlib.import_module('build-state-loader')
ROOT = loader.ROOT
SOURCE = ROOT / 'PrivateData' / 'catalogs' / 'US'
OUTPUT = ROOT / 'PrivateData' / 'mobile-state-packages' / 'US'
MAX_BYTES = 3 * 1024 ** 3


def verified_artifact(current, descriptor):
    name = descriptor['file']
    target = (current / name).resolve(strict=True)
    if pathlib.Path(name).name != name or target.parent != current:
        raise ValueError('Private artifact escapes its active snapshot directory')
    result = target.read_bytes()
    if len(result) != descriptor['bytes'] or hashlib.sha256(result).hexdigest() != descriptor['sha256']:
        raise ValueError('Private artifact does not match its manifest')
    return result


def source_descriptors(state):
    code, name = state['code'], state['name']
    current = SOURCE / name / 'current'
    if current.resolve(strict=True) != current:
        raise ValueError('Private snapshot directory must be local to PrivateData')
    ny = code == 'NY'
    manifest = json.loads((current / ('manifest.json' if ny else 'agency-ioverlander.manifest.json'))
                          .read_text(encoding='utf-8'))
    if (manifest['schemaVersion'] != 1 or manifest['classification'] != 'PRIVATE_USER'
            or (ny and manifest['bundleId'] != 'private-ioverlander-new-york')
            or (not ny and (manifest['publicDistribution'] is not False or manifest['state'] != code))):
        raise ValueError('Input is not an active private state snapshot')
    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z', manifest['generatedAt']):
        raise ValueError('Private snapshot packaging date is invalid')
    artifacts = {item['file']: item for item in manifest.get('artifacts', [])}
    geo = artifacts['new-york-outdoors.composed.geojson'] if ny else manifest['output']
    index = artifacts.get('new-york-outdoors.composed.index.json')
    attachments = {key: value for key, value in {
        'community-enrichments': manifest.get('publicDeduplication', {}).get('enrichments'),
        'visitor-references': manifest.get('visitorReferences'),
        'hike-profiles': artifacts.get('new-york-hikes.private.json'),
    }.items() if value is not None}
    return current, manifest, geo, index, attachments


def make_private(state, resume):
    current, manifest, geo, index, attachments = source_descriptors(state)
    code, name = state['code'], state['name']
    target = OUTPUT / code / 'state.sqlite'
    source = verified_artifact(current, geo)
    source_hashes = {key: item['sha256'] for key, item in attachments.items()}
    info = {'schemaVersion': 1, 'channel': 'private', 'classification': 'PRIVATE_USER',
            'state': code, 'name': name, 'sourceSha256': geo['sha256'],
            'generatedAt': manifest['generatedAt'], 'sourceAttachments': source_hashes,
            'sourceIndexSha256': index['sha256'] if index else None}
    if resume and target.is_file():
        try:
            previous = verify_catalog(target)
            prior_sources = {key: value for key, value in previous['sourceAttachments'].items()
                             if key != 'unmapped-features'}
            if (prior_sources == source_hashes and all(previous.get(key) == value
                    for key, value in info.items() if key != 'sourceAttachments')):
                return previous
        except (KeyError, ValueError, sqlite3.Error):
            pass
    collection = json.loads(source)
    if collection['type'] != 'FeatureCollection':
        raise ValueError('Expected a private GeoJSON feature collection')
    features = collection['features']
    expected_count = manifest['publicDeduplication']['summary']['total'] if code == 'NY' else geo['featureCount']
    if not features or len(features) != expected_count:
        raise ValueError('Private snapshot feature count differs from its manifest')
    indexed = ({entry['id']: entry for entry in json.loads(verified_artifact(current, index))['features']}
               if index else {})
    summaries = {}
    mapped = []
    unmapped = []
    for ordinal, feature in enumerate(features, 1):
        identifier = feature['id']
        if not isinstance(identifier, str) or not identifier:
            raise ValueError('Private snapshot has an invalid feature identity')
        bounds = list(shape(feature['geometry']).bounds)
        if len(bounds) != 4 or not all(math.isfinite(value) for value in bounds):
            unmapped.append(feature)
            continue
        properties = {**feature['properties'], **indexed.get(identifier, {}).get('properties', {})}
        if properties.get('kind') not in ('boundary', 'land', 'poi', 'road', 'trail'):
            raise ValueError('Private snapshot has an unsupported feature kind')
        if identifier in summaries:
            properties['sourceFeatureId'] = identifier
            fingerprint = hashlib.sha256(loader.compact(feature).encode('utf-8')).hexdigest()[:16]
            identifier = f'{identifier}:private-{fingerprint}-{ordinal}'
            properties['id'] = identifier
            feature = {**feature, 'id': identifier, 'properties': properties}
        summaries[identifier] = {'id': identifier, 'bounds': bounds, 'properties': properties}
        mapped.append(feature)
    payloads = {key: verified_artifact(current, descriptor) for key, descriptor in attachments.items()}
    if unmapped:
        payloads['unmapped-features'] = loader.compact({'type': 'FeatureCollection', 'features': unmapped}).encode('utf-8')
        info['sourceAttachments']['unmapped-features'] = hashlib.sha256(payloads['unmapped-features']).hexdigest()
        info['unmappedFeatureCount'] = len(unmapped)
    if not mapped:
        raise ValueError('Private snapshot has no mappable features')
    target.parent.mkdir(parents=True, exist_ok=True)
    return loader.write_catalog(target, mapped, summaries, {**info, 'featureCount': len(mapped)},
        loader.MAX_ZOOM, 'Private outdoor reference sources',
        'Personal offline catalog. See individual feature sources for attribution and access information.', payloads)


def verify_catalog(target):
    with closing(sqlite3.connect(target.as_uri() + '?mode=ro', uri=True)) as db:
        data = db.execute("SELECT value FROM metadata WHERE key='manifest'").fetchone()
        info = json.loads(data[0])
        if (info['channel'] != 'private' or info['classification'] != 'PRIVATE_USER'
                or info['schemaVersion'] != 1 or info['maximumZoom'] != loader.MAX_ZOOM
                or db.execute('PRAGMA quick_check').fetchone()[0] != 'ok'
                or db.execute('SELECT count(*) FROM features').fetchone()[0] != info['featureCount']):
            raise ValueError('Private SQLite integrity or classification failed')
        with db.blobopen('assets', 'data', 1, readonly=True) as blob:
            digest = hashlib.sha256()
            while chunk := blob.read(1024 * 1024):
                digest.update(chunk)
            if len(blob) != info['tilesBytes'] or digest.hexdigest() != info['tilesSha256']:
                raise ValueError('Private tile archive checksum mismatch')
        remaining = dict(info['sourceAttachments'])
        if remaining:
            for key, value in db.execute('SELECT name,data FROM attachments'):
                if hashlib.sha256(value).hexdigest() != remaining.pop(key):
                    raise ValueError('Private catalog attachment checksum mismatch')
            if remaining:
                raise ValueError('Private catalog attachments are incomplete')
    del info['notices']
    size = target.stat().st_size
    if size + info['tilesBytes'] > MAX_BYTES:
        raise ValueError('Private mobile catalog exceeds the state size limit')
    return {**info, 'file': f'{info["state"]}/state.sqlite', 'sha256': loader.digest(target),
            'bytes': size, 'installedBytes': size + info['tilesBytes']}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--states', nargs='+')
    parser.add_argument('--workers', type=int, default=2)
    parser.add_argument('--resume', action='store_true')
    args = parser.parse_args()
    states = json.loads((ROOT / 'config/us-state-forestry-agencies.json').read_text(encoding='utf-8'))['states']
    if args.states:
        requested = set(args.states)
        if requested.difference(state['code'] for state in states):
            parser.error('Use two-letter U.S. state codes from the state registry')
        states = [state for state in states if state['code'] in requested]
    OUTPUT.mkdir(parents=True, exist_ok=True)
    inventory = OUTPUT / 'loader-inventory.json'
    entries = {item['state']: item for item in json.loads(inventory.read_text(encoding='utf-8'))['states']} if inventory.exists() else {}
    with ProcessPoolExecutor(max_workers=max(1, min(4, args.workers))) as executor:
        pending = {executor.submit(make_private, state, args.resume): state for state in states}
        failures = []
        for task in as_completed(pending):
            state = pending[task]
            try:
                result = task.result()
                verified = verify_catalog(OUTPUT / result['file'])
                if verified != result:
                    raise ValueError('Private catalog inventory differs from its verified contents')
            except Exception as error:
                print(f'{state["code"]}: {error}', flush=True)
                failures.append(state['code'])
                continue
            entries[state['code']] = result
            staged = inventory.with_suffix('.tmp')
            staged.write_text(json.dumps({'schemaVersion': 1, 'channel': 'private',
                'states': sorted(entries.values(), key=lambda item: item['name'])}, indent=2) + '\n', encoding='utf-8')
            os.replace(staged, inventory)
    print(f'{len(entries)} private mobile catalogs available', flush=True)
    if failures:
        raise SystemExit(f'Private package build needs attention for {", ".join(sorted(failures))}')


if __name__ == '__main__':
    main()
