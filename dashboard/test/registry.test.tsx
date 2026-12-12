/** Adding a module needs only its folder and one registry entry (brief, "Done when"). */
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { requestedScopes, visibleModules, type DashboardModule } from '@/shell';
import { renderApp } from './render';

const Icon = () => null;

const stub: DashboardModule = {
  id: 'stub',
  label: 'Stub',
  scopes: ['stub:read'],
  basePath: '/stub',
  home: '/stub',
  routes: [{ index: true, element: <h1>Stub home</h1> }],
  nav: [{ label: 'Stub things', path: '/stub', icon: Icon }],
  commands: () => [{ id: 'stub-hello', label: 'Say hello', run: () => undefined }],
};

const other: DashboardModule = {
  id: 'other',
  label: 'Other',
  scopes: ['other:admin'],
  basePath: '/other',
  home: '/other',
  routes: [{ index: true, element: <h1>Other home</h1> }],
  nav: [{ label: 'Other things', path: '/other', icon: Icon }],
};

describe('module registry', () => {
  it("shows a module's nav badge", async () => {
    const badgeModule = {
      ...stub,
      nav: [{ label: 'Stub things', path: '/stub', icon: Icon, useBadge: () => 4 }],
    };
    const { unmount } = renderApp({ modules: [badgeModule], scopes: ['stub:read'] });
    expect(await screen.findByText('4')).toBeInTheDocument();
    unmount();
    renderApp({
      modules: [
        { ...badgeModule, nav: [{ label: 'Stub things', path: '/stub', icon: Icon, useBadge: () => 0 }] },
      ],
      scopes: ['stub:read'],
    });
    expect(screen.queryByText('0')).not.toBeInTheDocument();
  });
  it('requests the union of every module scope, once each, sorted', () => {
    expect(requestedScopes([stub, other, { ...stub, id: 'again' }])).toBe('other:admin stub:read');
  });

  it('shows a module only when the token carries one of its scopes', () => {
    expect(visibleModules([stub, other], ['stub:read']).map((m) => m.id)).toEqual(['stub']);
  });

  it('routes and navigates to a newly registered module', async () => {
    renderApp({ modules: [other, stub], scopes: ['stub:read'], path: '/' });
    expect(await screen.findByRole('heading', { name: 'Stub home' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Stub things/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Other things/ })).not.toBeInTheDocument();
  });

  it('shows the not-authorized screen for a token with none of the dashboard scopes', async () => {
    renderApp({ modules: [other, stub], scopes: ['account'], path: '/stub' });
    expect(await screen.findByText("This account can't use the dashboard")).toBeInTheDocument();
    expect(screen.getByText(/elsayed85/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
  });

  it('answers an unknown address with a not-found page inside the layout', async () => {
    renderApp({ modules: [stub], scopes: ['stub:read'], path: '/nowhere' });
    expect(await screen.findByText('Page not found')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Stub things/ })).toBeInTheDocument();
  });
});
