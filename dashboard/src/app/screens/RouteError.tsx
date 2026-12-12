import { useRouteError } from 'react-router';
import { ErrorState, Page } from '@/shell';

/** A render error inside a page: show it in place instead of a blank screen. */
export function RouteError() {
  const error = useRouteError();
  return (
    <Page>
      <ErrorState error={error} onRetry={() => window.location.reload()} />
    </Page>
  );
}
