/**
 * The contract between the shell and a domain module (ADR 0016). A module lists its routes, navigation,
 * commands and the scopes it needs; `app/registry.ts` lists the modules. Nothing else changes to add one.
 */
import type { QueryClient } from '@tanstack/react-query';
import type { ComponentType, ReactNode } from 'react';
import type { RouteObject } from 'react-router';

export type CommandContext = {
  navigate: (path: string) => void;
  queryClient: QueryClient;
};

export type Command = {
  id: string;
  label: string;
  description?: string;
  /** Heading the palette groups this command under. */
  group?: string;
  /** Shown as a hint, e.g. "N". The module binds the key itself. */
  shortcut?: string;
  icon?: ReactNode;
  /** Extra words that should find it. */
  keywords?: string[];
  run: (ctx: CommandContext) => void;
};

export type NavEntry = {
  label: string;
  path: string;
  icon: ComponentType<{ size?: number | string; stroke?: number }>;
  shortcut?: string;
  useBadge?: () => number | undefined;
};

export interface DashboardModule {
  id: string;
  /** Navigation group heading. */
  label: string;
  /** The module shows when the token carries ANY of these. */
  scopes: string[];
  basePath: string;
  /** Child routes, relative to `basePath`. */
  routes: RouteObject[];
  nav: NavEntry[];
  /** Static actions for the command palette. */
  commands?: (ctx: CommandContext) => Command[];
  /** Results for what the user typed in the palette (e.g. posts by title). */
  search?: (query: string, ctx: CommandContext) => Command[];
  /** Where the app lands when this is the first visible module. */
  home?: string;
  /** Listed in the shortcut sheet (`?`). The module binds the keys itself. */
  shortcuts?: { keys: string; label: string; group: string }[];
}

export function visibleModules(all: DashboardModule[], scopes: string[]): DashboardModule[] {
  const granted = new Set(scopes);
  return all.filter((m) => m.scopes.some((s) => granted.has(s)));
}

export function requestedScopes(all: DashboardModule[]): string {
  return [...new Set(all.flatMap((m) => m.scopes))].sort().join(' ');
}
