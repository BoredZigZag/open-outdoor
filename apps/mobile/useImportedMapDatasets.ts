import { useEffect, useRef, useState } from 'react';
import {
  parseMapDataset,
  restoreMapDatasets,
  serializeMapDatasets,
  type ImportedMapDataset,
} from '@open-outdoor/map';
import { nativeSpikes } from './nativeSpikes';

export function useImportedMapDatasets() {
  const [datasets, setDatasets] = useState<ImportedMapDataset[]>([]);
  const [loadState, setLoadState] = useState<'loading' | 'failed' | 'ready'>('loading');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const current = useRef<ImportedMapDataset[] | null>(null);
  const inFlight = useRef(false);
  const mounted = useRef(true);

  function publish(next: ImportedMapDataset[]) {
    current.current = next;
    if (mounted.current) {
      setDatasets(next);
      setLoadState('ready');
    }
  }

  useEffect(() => {
    mounted.current = true;
    if (!nativeSpikes.mapImportAvailable) {
      setStatus('Install the IPA with dataset import to enable this feature.');
      return () => {
        mounted.current = false;
      };
    }
    let cancelled = false;
    void nativeSpikes
      .loadMapDatasets()
      .then((payload) => {
        if (cancelled) return;
        publish(restoreMapDatasets(payload));
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setLoadState('failed');
        setStatus(
          'Saved datasets could not load: ' +
            (error instanceof Error ? error.message : String(error)),
        );
      });
    return () => {
      cancelled = true;
      mounted.current = false;
    };
  }, []);

  async function save(next: ImportedMapDataset[]) {
    await nativeSpikes.saveMapDatasets(serializeMapDatasets(next));
    publish(next);
  }

  async function operation<T>(
    run: (datasets: ImportedMapDataset[]) => Promise<T>,
    recovery = false,
  ): Promise<T | undefined> {
    if (!mounted.current || inFlight.current) return undefined;
    // A delayed reset confirmation must never replace a successfully restored store.
    const existing = current.current;
    if (recovery ? loadState !== 'failed' || existing !== null : existing === null)
      return undefined;
    inFlight.current = true;
    setBusy(true);
    try {
      return await run(existing ?? []);
    } catch (error) {
      if (mounted.current) setStatus(error instanceof Error ? error.message : String(error));
      return undefined;
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  const prepareDataset = () =>
    operation(async (existing) => {
      setStatus('Choose a GeoJSON dataset from Files.');
      const selected = await nativeSpikes.pickMapDataset();
      if (selected === null) {
        if (mounted.current) setStatus('Import cancelled.');
        return undefined;
      }
      if (existing.some((dataset) => dataset.id === selected.id))
        throw new Error('This exact dataset is already imported.');
      if (mounted.current) setStatus('Checking dataset…');
      const dataset = parseMapDataset(selected.text, selected.id, selected.name);
      serializeMapDatasets([...existing, dataset]);
      if (mounted.current) setStatus('Ready to import.');
      return dataset;
    });

  const commitDataset = (dataset: ImportedMapDataset) =>
    operation(async (existing) => {
      if (existing.some((entry) => entry.id === dataset.id))
        throw new Error('This exact dataset is already imported.');
      await save([...existing, dataset]);
      if (mounted.current)
        setStatus(
          `Imported ${dataset.collection.features.length.toLocaleString()} features from ${dataset.name}.`,
        );
      return dataset;
    });

  const toggleDataset = (id: string) =>
    operation(async (existing) => {
      await save(
        existing.map((dataset) =>
          dataset.id === id ? { ...dataset, visible: !dataset.visible } : dataset,
        ),
      );
      if (mounted.current) setStatus('Dataset visibility saved.');
    });

  const removeDataset = (id: string) =>
    operation(async (existing) => {
      await save(existing.filter((dataset) => dataset.id !== id));
      if (mounted.current) setStatus('Dataset removed. Your place notes and recordings are kept.');
    });

  const retryRestore = () =>
    operation(async () => {
      const payload = await nativeSpikes.loadMapDatasets();
      publish(restoreMapDatasets(payload));
      if (mounted.current) setStatus('Saved datasets loaded.');
    }, true);

  const resetDatasets = () =>
    operation(async () => {
      await save([]);
      if (mounted.current) setStatus('Imported dataset storage cleared. Choose your files again.');
    }, true);

  return {
    datasets,
    ready: loadState === 'ready',
    restoreFailed: loadState === 'failed',
    busy,
    status,
    retryRestore,
    prepareDataset,
    commitDataset,
    toggleDataset,
    removeDataset,
    resetDatasets,
  };
}

export type ImportedMapDatasetsService = ReturnType<typeof useImportedMapDatasets>;
