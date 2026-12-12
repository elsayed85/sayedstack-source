import { Navigate, type RouteObject } from 'react-router';
import { visibleModules, type DashboardModule } from '@/shell';
import { AppLayout } from './layout/AppLayout';
import { NotAuthorized } from './screens/NotAuthorized';
import { NotFound } from './screens/NotFound';
import { RouteError } from './screens/RouteError';

/** The route tree for the modules this token may use. No usable module: every address says so. */
export function buildRoutes(all: DashboardModule[], scopes: string[]): RouteObject[] {
  const modules = visibleModules(all, scopes);
  const first = modules[0];
  if (!first) return [{ path: '*', element: <NotAuthorized /> }];
  return [
    {
      path: '/',
      element: <AppLayout modules={modules} />,
      errorElement: <RouteError />,
      children: [
        { index: true, element: <Navigate to={first.home ?? first.basePath} replace /> },
        ...modules.map((m) => ({ path: m.basePath, children: m.routes, errorElement: <RouteError /> })),
        { path: '*', element: <NotFound /> },
      ],
    },
  ];
}
