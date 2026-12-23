import { useCallback, useEffect, useRef, useState } from 'react';
import {
  api,
  ApiError,
  type DataPrep,
  type Dataset,
  type DataSource,
  type DataStatus,
  type StepCatalog,
} from '@/api';
import { i18n, useLanguage } from '@/i18n';

export interface DataResources {
  /** What the server can do; null while loading. */
  status: DataStatus | null;
  statusError: string | null;
  /** Ask the server again what it can do (e.g. after installing pandas). */
  reloadStatus: () => void;
  /** All step types; null while loading (and when data preparation is unavailable). */
  catalog: StepCatalog | null;
  catalogError: string | null;
  /** The user's imported tables; null until loaded (or when logged out). */
  sources: DataSource[] | null;
  /** The user's preparations; null until loaded (or when logged out). */
  preps: DataPrep[] | null;
  listsError: string | null;
  /** The training datasets of the user and the ones shared with them; null until loaded. */
  datasets: Dataset[] | null;
  datasetsError: string | null;
  /** Load whatever failed again (status, catalog, lists). */
  retry: () => void;
  /** Add a table, or replace it if it is listed. */
  putSource: (source: DataSource) => void;
  dropSource: (id: number) => void;
  /** Add a preparation (at the top), or replace it in place if it is listed. */
  putPrep: (prep: DataPrep) => void;
  dropPrep: (id: number) => void;
  /** Add a training dataset (at the top), or replace it in place if it is listed. */
  putDataset: (dataset: Dataset) => void;
  dropDataset: (id: number) => void;
}

function put<T extends { id: number }>(list: T[] | null, item: T): T[] {
  const current = list ?? [];
  return current.some((entry) => entry.id === item.id)
    ? current.map((entry) => (entry.id === item.id ? item : entry))
    : [item, ...current];
}

/**
 * Everything the Data page needs besides the open preparation: server capabilities, the step
 * catalog, and the user's tables, preparations and training datasets. Lists are only loaded
 * when the server supports data preparation: the user's own, or for a visitor without an account
 * (`examples`) the examples of the guest demo (tables and preparations only).
 */
export function useDataResources(loggedIn: boolean, examples = false): DataResources {
  const [status, setStatus] = useState<DataStatus | null>(null);
  // The step descriptions come in the app's language.
  const language = useLanguage();
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusRequest, setStatusRequest] = useState(0);
  const [catalog, setCatalog] = useState<StepCatalog | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [catalogRequest, setCatalogRequest] = useState(0);
  const [sources, setSources] = useState<DataSource[] | null>(null);
  const [preps, setPreps] = useState<DataPrep[] | null>(null);
  const [listsError, setListsError] = useState<string | null>(null);
  const [listsRequest, setListsRequest] = useState(0);
  const [datasets, setDatasets] = useState<Dataset[] | null>(null);
  const [datasetsError, setDatasetsError] = useState<string | null>(null);
  const [datasetsRequest, setDatasetsRequest] = useState(0);
  // Bumped by every local change of the lists: a list request that started before it would
  // undo the change, so its response is replaced by a new request.
  const version = useRef(0);
  const datasetsVersion = useRef(0);

  const available = Boolean(status?.available);
  const active = (loggedIn || examples) && available;

  useEffect(() => {
    const controller = new AbortController();
    setStatusError(null);
    api.data
      .status(controller.signal)
      .then(setStatus)
      .catch((error: Error) => {
        if (controller.signal.aborted) {
          return;
        }
        setStatusError(
          error instanceof ApiError && error.status === 404
            ? i18n.t('ui.data.useDataResources.thisServerDoesNotSupport')
            : error.message
        );
      });
    return () => controller.abort();
  }, [statusRequest]);

  useEffect(() => {
    if (!available) {
      return undefined;
    }
    const controller = new AbortController();
    setCatalogError(null);
    api.data
      .steps(controller.signal)
      .then(setCatalog)
      .catch((error: Error) => {
        if (!controller.signal.aborted) {
          setCatalogError(error.message);
        }
      });
    return () => controller.abort();
  }, [available, catalogRequest, language]);

  useEffect(() => {
    version.current += 1;
    if (!active) {
      setSources(null);
      setPreps(null);
      setListsError(null);
      return undefined;
    }
    const controller = new AbortController();
    const started = version.current;
    setListsError(null);
    const data = loggedIn ? api.data : api.exampleData;
    Promise.all([data.sources.list(controller.signal), data.preps.list(controller.signal)])
      .then(([sourceList, prepList]) => {
        if (controller.signal.aborted) {
          return;
        }
        if (version.current !== started) {
          setListsRequest((n) => n + 1);
          return;
        }
        setSources(sourceList);
        setPreps(prepList);
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted) {
          setListsError(error.message);
        }
      });
    return () => controller.abort();
  }, [active, loggedIn, listsRequest]);

  // On its own: the preparations work without the list of the training datasets.
  const listDatasets = loggedIn && available;
  useEffect(() => {
    datasetsVersion.current += 1;
    setDatasetsError(null);
    if (!listDatasets) {
      setDatasets(null);
      return undefined;
    }
    const controller = new AbortController();
    const started = datasetsVersion.current;
    api.training.datasets
      .list(controller.signal)
      .then((list) => {
        if (controller.signal.aborted) {
          return;
        }
        if (datasetsVersion.current !== started) {
          setDatasetsRequest((n) => n + 1);
          return;
        }
        setDatasets(list);
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted) {
          setDatasetsError(error.message);
        }
      });
    return () => controller.abort();
  }, [listDatasets, datasetsRequest]);

  const reloadStatus = useCallback(() => setStatusRequest((n) => n + 1), []);
  const retry = useCallback(() => {
    if (statusError) {
      setStatusRequest((n) => n + 1);
    }
    if (catalogError) {
      setCatalogRequest((n) => n + 1);
    }
    if (listsError) {
      setListsRequest((n) => n + 1);
    }
    if (datasetsError) {
      setDatasetsRequest((n) => n + 1);
    }
  }, [statusError, catalogError, listsError, datasetsError]);

  const putSource = useCallback((source: DataSource) => {
    version.current += 1;
    setSources((list) => put(list, source));
  }, []);
  const dropSource = useCallback((id: number) => {
    version.current += 1;
    setSources((list) => list?.filter((source) => source.id !== id) ?? null);
  }, []);
  const putPrep = useCallback((prep: DataPrep) => {
    version.current += 1;
    setPreps((list) => put(list, prep));
  }, []);
  const dropPrep = useCallback((id: number) => {
    version.current += 1;
    setPreps((list) => list?.filter((prep) => prep.id !== id) ?? null);
  }, []);
  const putDataset = useCallback((dataset: Dataset) => {
    datasetsVersion.current += 1;
    setDatasets((list) => put(list, dataset));
  }, []);
  const dropDataset = useCallback((id: number) => {
    datasetsVersion.current += 1;
    setDatasets((list) => list?.filter((dataset) => dataset.id !== id) ?? null);
  }, []);

  return {
    status,
    statusError,
    reloadStatus,
    catalog,
    catalogError,
    sources,
    preps,
    listsError,
    datasets,
    datasetsError,
    retry,
    putSource,
    dropSource,
    putPrep,
    dropPrep,
    putDataset,
    dropDataset,
  };
}
