import { useMemo } from 'react';
import { useShell, type ApiClient } from '@/shell';
import type { paths } from './schema';

export type ContentApi = ApiClient<paths>;

export function useContentApi(): ContentApi {
  const { apiClient } = useShell();
  return useMemo(() => apiClient<paths>(), [apiClient]);
}
