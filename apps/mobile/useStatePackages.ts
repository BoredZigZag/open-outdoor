import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  laptopTransferMessage,
  validateLaptopConnection,
  validatePrivateLaptopConnection,
} from '@open-outdoor/map';
import type {
  InstalledStatePackage,
  OutdoorFeature,
  OutdoorFeatureSummary,
  LaptopCatalog,
  LaptopStatePackage,
  LaptopTransferProgress,
  OutdoorPlaceFilter,
} from '@open-outdoor/map';
import registry from '../../packages/map/src/assets/state-packages/US/loader-inventory.json';
import { nativeSpikes } from './nativeSpikes';

interface StateDetail {
  readonly summary: OutdoorFeatureSummary;
  readonly geometry: OutdoorFeature['geometry'] | null;
  readonly geometryLimited: boolean;
}
const emptyResults: OutdoorFeatureSummary[] = [];

interface LaptopDownload {
  readonly entry: LaptopStatePackage;
  readonly position: number;
  readonly count: number;
  readonly completedBytes: number;
  readonly totalBytes: number;
}

export function useStatePackages(rawQuery: string, filter: OutdoorPlaceFilter = 'all') {
  const [publicPackages, setPublicPackages] = useState<InstalledStatePackage[]>([]);
  const [privatePackages, setPrivatePackages] = useState<InstalledStatePackage[]>([]);
  const packages = useMemo(
    () => [...publicPackages, ...privatePackages],
    [publicPackages, privatePackages],
  );
  const [searchResult, setSearchResult] = useState<{
    query: string;
    filter: OutdoorPlaceFilter;
    packages: readonly InstalledStatePackage[];
    features: OutdoorFeatureSummary[];
    failed: boolean;
  } | null>(null);
  const query = rawQuery.trim();
  const currentSearch =
    searchResult?.query === query &&
    searchResult.filter === filter &&
    searchResult.packages === packages
      ? searchResult
      : null;
  const results = currentSearch?.features ?? emptyResults;
  const [detail, setDetail] = useState<StateDetail | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [laptopCatalog, setLaptopCatalog] = useState<LaptopCatalog | null>(null);
  const [laptopStatus, setLaptopStatus] = useState('');
  const [laptopBusy, setLaptopBusy] = useState(false);
  const [download, setDownload] = useState<LaptopDownload | null>(null);
  const [stopping, setStopping] = useState(false);
  const cancelRequested = useRef(false);
  const [laptopProgress, setLaptopProgress] = useState<LaptopTransferProgress | null>(null);
  const [trustedLaptopSigners, setTrustedLaptopSigners] = useState<readonly string[]>([]);
  const mounted = useRef(true);
  const inFlight = useRef(false);
  const detailRequest = useRef(0);
  const laptopRequest = useRef(0);
  async function refreshTrustedSigners() {
    if (!nativeSpikes.laptopUpdatesAvailable) return;
    const values = JSON.parse(await nativeSpikes.trustedLaptopSigners()) as unknown;
    if (
      !Array.isArray(values) ||
      values.length > 8 ||
      values.some((value) => typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value))
    )
      throw new Error('The saved laptop trust list is invalid.');
    if (mounted.current) setTrustedLaptopSigners(values);
  }
  useEffect(() => {
    void refreshTrustedSigners().catch(() => {});
  }, []);

  useEffect(() => {
    if (!nativeSpikes.laptopPackagesAvailable) return;
    const subscription = AppState.addEventListener('change', (state) => {
      // Permission dialogs briefly make iOS inactive; only leaving the foreground cancels.
      if (state === 'background') {
        laptopRequest.current++;
        setLaptopCatalog(null);
        setLaptopStatus(
          'Laptop disconnected. Keep the app open during a transfer, then reconnect to retry.',
        );
        void nativeSpikes.disconnectLaptopPackages().catch(() => {});
      }
    });
    return () => {
      laptopRequest.current++;
      subscription.remove();
      void nativeSpikes.disconnectLaptopPackages().catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (!download) return;
    let active = true;
    let polling = false;
    const timer = setInterval(() => {
      if (polling) return;
      polling = true;
      void nativeSpikes
        .laptopPackageProgress()
        .then((payload) => {
          if (!active || !mounted.current) return;
          const progress = JSON.parse(payload) as LaptopTransferProgress;
          if (progress.phase === 'downloading' || progress.phase === 'verifying')
            setLaptopProgress(progress);
        })
        .catch(() => {})
        .finally(() => {
          polling = false;
        });
    }, 1000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [download]);

  useEffect(() => {
    mounted.current = true;
    if (!nativeSpikes.statePackagesAvailable) {
      setStatus('Install an app build with state packages to enable this feature.');
      return () => {
        mounted.current = false;
      };
    }
    setStatus('Checking installed state packages…');
    void nativeSpikes
      .loadStatePackages(JSON.stringify(registry.states))
      .then((payload) => {
        if (mounted.current) {
          setPublicPackages(JSON.parse(payload));
          setReady(true);
          setStatus('State packages ready.');
        }
      })
      .catch((error: unknown) => {
        if (mounted.current) setStatus(`State packages could not load: ${String(error)}`);
      });
    if (nativeSpikes.privateLaptopPackagesAvailable) {
      void nativeSpikes
        .loadPrivateStatePackages()
        .then((payload) => {
          if (mounted.current) setPrivatePackages(JSON.parse(payload));
        })
        .catch((error: unknown) => {
          if (mounted.current) setStatus(`Private state catalogs could not load: ${String(error)}`);
        });
    }
    return () => {
      mounted.current = false;
      detailRequest.current++;
    };
  }, []);

  const canSearch =
    ready && !!query && packages.some((entry) => entry.visible && !entry.integrityError);
  useEffect(() => {
    let cancelled = false;
    if (!canSearch || currentSearch) return;
    const timer = setTimeout(() => {
      void nativeSpikes
        .searchStatePackages(query, filter)
        .then((payload) => {
          if (cancelled) return;
          const features = JSON.parse(payload);
          if (!Array.isArray(features)) throw new Error('Invalid search results');
          setSearchResult({ query, filter, packages, features, failed: false });
        })
        .catch(() => {
          if (!cancelled)
            setSearchResult({
              query,
              filter,
              packages,
              features: emptyResults,
              failed: true,
            });
        });
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, filter, canSearch, packages, currentSearch]);

  async function select(id: string): Promise<OutdoorFeatureSummary | null> {
    const request = ++detailRequest.current;
    try {
      const payload = await nativeSpikes.statePackageDetail(id);
      if (!mounted.current || request !== detailRequest.current) return null;
      const next = payload ? (JSON.parse(payload) as StateDetail) : null;
      setDetail(next);
      if (next?.geometryLimited)
        setStatus(
          'This feature’s full geometry is too large to load as a selection. Its map and details remain available.',
        );
      return next?.summary ?? null;
    } catch (error) {
      if (mounted.current && request === detailRequest.current) {
        setDetail(null);
        setStatus(`Feature details failed: ${String(error)}`);
      }
      return null;
    }
  }

  function applyPackages(payload: string, channel: InstalledStatePackage['channel'] = 'public') {
    const installed = JSON.parse(payload) as InstalledStatePackage[];
    detailRequest.current++;
    setDetail(null);
    if (channel === 'private') setPrivatePackages(installed);
    else setPublicPackages(installed);
    setStatus('State packages updated. Your place notes and recordings are kept.');
  }

  async function operation(
    action: () => Promise<string | null>,
    channel: InstalledStatePackage['channel'] = 'public',
  ) {
    if (!ready || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setStatus('Verifying the state package and available storage…');
    try {
      const payload = await action();
      if (mounted.current) {
        if (payload) applyPackages(payload, channel);
        else setStatus('State package selection cancelled.');
      }
    } catch (error) {
      if (mounted.current) setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  const laptopRows = (laptopCatalog?.packages ?? []).map((entry) => {
    const current = (laptopCatalog?.channel === 'private' ? privatePackages : publicPackages).find(
      (item) => item.state === entry.state,
    );
    const installed = current?.sha256 === entry.sha256 && !current.integrityError;
    return { entry, current, installed, eligible: !installed && !entry.requiresTrust };
  });
  const available = laptopRows.filter((row) => row.eligible).map((row) => row.entry);

  async function downloadPackages(queue: readonly LaptopStatePackage[]) {
    if (!ready || !mounted.current || inFlight.current || !queue.length) return;
    const request = ++laptopRequest.current;
    inFlight.current = true;
    cancelRequested.current = false;
    setBusy(true);
    setLaptopBusy(true);
    const totalBytes = queue.reduce((sum, entry) => sum + entry.bytes, 0);
    const channel = laptopCatalog?.channel ?? 'public';
    let completedBytes = 0;
    let completed = 0;
    try {
      for (const entry of queue) {
        if (!mounted.current || request !== laptopRequest.current || cancelRequested.current) break;
        setDownload({
          entry,
          position: completed + 1,
          count: queue.length,
          completedBytes,
          totalBytes,
        });
        setLaptopProgress(null);
        setLaptopStatus('Downloading… Keep the app open.');
        const payload = await nativeSpikes.downloadLaptopPackage(entry.state);
        // Activation can finish while cancellation is waiting on the native installer.
        if (!mounted.current) return;
        applyPackages(payload, channel);
        completedBytes += entry.bytes;
        completed++;
      }
      if (!mounted.current || request !== laptopRequest.current) return;
      setLaptopStatus(
        completed < queue.length
          ? `Transfer cancelled. ${completed} of ${queue.length} installed.`
          : `${completed} ${completed === 1 ? 'package' : 'packages'} ready offline. You can disconnect.`,
      );
    } catch (error) {
      if (!mounted.current || request !== laptopRequest.current) return;
      const reason = error instanceof Error ? error.message : String(error);
      const message = cancelRequested.current
        ? 'Transfer cancelled.'
        : `Could not install ${queue[completed]!.name}. ${reason}`;
      setLaptopStatus(`${message} ${completed} of ${queue.length} installed.`);
      setStatus(message);
    } finally {
      inFlight.current = false;
      if (mounted.current) {
        setBusy(false);
        setLaptopBusy(false);
        setDownload(null);
        setStopping(false);
        setLaptopProgress(null);
      }
    }
  }

  async function cancelLaptop() {
    if (download) {
      cancelRequested.current = true;
      setStopping(true);
    }
    await nativeSpikes.cancelLaptopPackage().catch(() => {});
  }

  async function connectLaptop(
    address: string,
    code: string,
    fingerprint = '',
    certificate = '',
  ): Promise<boolean> {
    if (!ready || inFlight.current || !nativeSpikes.laptopPackagesAvailable) return false;
    let connection;
    try {
      if (certificate && !nativeSpikes.privateLaptopPackagesAvailable)
        throw new Error('Install a build with private laptop catalogs to use this pairing QR.');
      connection = certificate
        ? validatePrivateLaptopConnection(address, code, certificate)
        : validateLaptopConnection(address, code, fingerprint);
    } catch (error) {
      setLaptopStatus(
        error instanceof Error ? error.message : 'Check the laptop address and pairing code.',
      );
      return false;
    }
    const request = ++laptopRequest.current;
    inFlight.current = true;
    setBusy(true);
    setLaptopBusy(true);
    setLaptopCatalog(null);
    setLaptopStatus('Connecting to laptop… Allow Local Network access if asked.');
    try {
      const payload = certificate
        ? await nativeSpikes.connectPrivateLaptopPackages(
            connection.address,
            connection.pairingCode,
            certificate,
          )
        : nativeSpikes.laptopUpdatesAvailable
          ? await nativeSpikes.connectLaptopUpdates(
              connection.address,
              connection.pairingCode,
              'signerFingerprint' in connection ? (connection.signerFingerprint ?? '') : '',
            )
          : await nativeSpikes.connectLaptopPackages(connection.address, connection.pairingCode);
      if (!mounted.current || request !== laptopRequest.current) return false;
      const catalog = JSON.parse(payload) as LaptopCatalog;
      setLaptopCatalog(catalog);
      setLaptopStatus(
        catalog.packages.length
          ? ''
          : certificate
            ? 'Build the private state catalogs on the laptop and reconnect.'
            : 'Restore matching public packages on the laptop and reconnect.',
      );
      return true;
    } catch (error) {
      if (mounted.current && request === laptopRequest.current)
        setLaptopStatus(error instanceof Error ? error.message : 'Could not connect to laptop.');
      return false;
    } finally {
      inFlight.current = false;
      if (mounted.current) {
        setBusy(false);
        setLaptopBusy(false);
        setLaptopProgress(null);
      }
    }
  }

  const disconnectLaptop = useCallback(async () => {
    laptopRequest.current++;
    setLaptopCatalog(null);
    setLaptopStatus('Laptop disconnected. Installed states remain available offline.');
    await nativeSpikes.disconnectLaptopPackages().catch(() => {});
  }, []);
  async function changeLaptopCatalog(action: () => Promise<string>, message: string) {
    if (!mounted.current || !nativeSpikes.laptopUpdatesAvailable || inFlight.current) return;
    inFlight.current = true;
    const request = ++laptopRequest.current;
    setBusy(true);
    setLaptopStatus(message);
    try {
      const catalog = JSON.parse(await action()) as LaptopCatalog;
      await refreshTrustedSigners();
      if (mounted.current && request === laptopRequest.current) {
        setLaptopCatalog(catalog);
        setLaptopStatus(
          catalog.signerTrusted
            ? 'Signed updates are enabled for this laptop. Choose a state to install or update.'
            : 'Laptop update trust is not enabled. Installed maps are kept; newer packages require approval.',
        );
      }
    } catch (error) {
      if (mounted.current && request === laptopRequest.current)
        setLaptopStatus(
          error instanceof Error ? error.message : 'Could not update the laptop package list.',
        );
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  async function revokeSavedLaptopSigner(fingerprint: string) {
    if (
      !nativeSpikes.laptopUpdatesAvailable ||
      inFlight.current ||
      !/^[a-f0-9]{64}$/.test(fingerprint)
    )
      return;
    inFlight.current = true;
    setBusy(true);
    try {
      await nativeSpikes.revokeStateUpdateSigner(fingerprint);
      await refreshTrustedSigners();
      if (mounted.current) {
        setLaptopCatalog((current) =>
          current?.signerFingerprint === fingerprint
            ? {
                ...current,
                signerTrusted: false,
                packages: current.packages.map((entry) => ({ ...entry, requiresTrust: true })),
              }
            : current,
        );
        setLaptopStatus(
          'Laptop update trust removed. Installed maps and rollback history are kept.',
        );
      }
    } catch (error) {
      if (mounted.current)
        setLaptopStatus(
          error instanceof Error ? error.message : 'Could not remove laptop update trust.',
        );
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  return {
    packages,
    privateLaptopAvailable: nativeSpikes.privateLaptopPackagesAvailable === true,
    results,
    searching: canSearch && !currentSearch,
    searchFailed: currentSearch?.failed ?? false,
    retrySearch: () => setSearchResult(null),
    detail,
    ready,
    busy,
    status,
    laptopAvailable: nativeSpikes.laptopPackagesAvailable,
    laptopUpdatesAvailable: nativeSpikes.laptopUpdatesAvailable,
    trustedLaptopSigners,
    revokeSavedLaptopSigner,
    approveLaptopUpdates: () =>
      changeLaptopCatalog(() => nativeSpikes.approveLaptopUpdates(), 'Saving laptop update trust…'),
    revokeLaptopUpdates: () =>
      changeLaptopCatalog(
        () => nativeSpikes.revokeLaptopUpdates(),
        'Removing laptop update trust…',
      ),
    refreshLaptopPackages: () =>
      changeLaptopCatalog(
        () => nativeSpikes.refreshLaptopPackages(),
        'Checking available state updates…',
      ),
    laptopCatalog,
    laptopStatus:
      download && laptopCatalog && laptopProgress
        ? (laptopTransferMessage(laptopProgress) ?? laptopStatus)
        : laptopStatus,
    laptopBusy,
    laptopProgress,
    laptopRows,
    available,
    download,
    stopping,
    connectLaptop,
    disconnectLaptop,
    cancelLaptop,
    installAllFromLaptop: () => downloadPackages(available),
    installFromLaptop: (state: string) =>
      downloadPackages(available.filter((entry) => entry.state === state)),
    select,
    clearSelection: () => {
      detailRequest.current++;
      setDetail(null);
    },
    install: () => operation(() => nativeSpikes.pickStatePackage()),
    change: (
      state: string,
      action: 'visibility' | 'remove' | 'rollback',
      channel: InstalledStatePackage['channel'] = 'public',
    ) =>
      operation(
        () =>
          channel === 'private'
            ? nativeSpikes.changePrivateStatePackage(state, action)
            : nativeSpikes.changeStatePackage(state, action),
        channel,
      ),
  };
}

export type StatePackagesService = ReturnType<typeof useStatePackages>;
