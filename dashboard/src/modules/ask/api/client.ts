import { useMemo } from 'react';
import { useShell, type ApiClient } from '@/shell';
import type { paths } from './schema';
export type AskApi = ApiClient<paths>;
export function useAskApi(): AskApi {
  const { apiClient } = useShell();
  return useMemo(() => apiClient<paths>(), [apiClient]);
}
