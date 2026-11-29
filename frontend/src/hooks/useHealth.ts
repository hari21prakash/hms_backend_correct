import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, isRequestCancelled } from '../services/apiClient';
import { getHealth } from '../services/healthService';
import type { HealthStatus } from '../types/api';

export function useHealth() {
  const [data, setData] = useState<HealthStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  /** Resolves true when fresh data was loaded, false on failure or cancellation. */
  const refresh = useCallback(async (): Promise<boolean> => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;

    setLoading(true);
    setError(null);

    try {
      setData(await getHealth(controller.signal));
      return true;
    } catch (err) {
      if (isRequestCancelled(err)) return false;
      setData(null);
      setError(err instanceof ApiError ? err : new ApiError('An unexpected error occurred.'));
      return false;
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    return () => controllerRef.current?.abort();
  }, [refresh]);

  return { data, loading, error, refresh };
}
