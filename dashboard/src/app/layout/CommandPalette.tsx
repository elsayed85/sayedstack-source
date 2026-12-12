import { Spotlight, type SpotlightActionGroupData } from '@mantine/spotlight';
import { useMantineColorScheme } from '@mantine/core';
import { IconArrowRight, IconLogout, IconMoon, IconSearch } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { notifyProblem, useShell, type Command, type CommandContext, type DashboardModule } from '@/shell';

/** ⌘K: every module's actions and pages, plus what modules find for the typed text (e.g. posts). */
export function CommandPalette({ modules }: { modules: DashboardModule[] }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { session } = useShell();
  const { toggleColorScheme } = useMantineColorScheme();
  const [query, setQuery] = useState('');
  const ctx: CommandContext = useMemo(
    () => ({ navigate: (to) => navigate(to), queryClient }),
    [navigate, queryClient],
  );

  const groups = useMemo(() => {
    const toAction = (c: Command) => ({
      id: c.id,
      label: c.label,
      description: c.description,
      keywords: c.keywords,
      leftSection: c.icon,
      rightSection: c.shortcut,
      onClick: () => c.run(ctx),
    });
    const found: Command[] = query.trim() ? modules.flatMap((m) => m.search?.(query.trim(), ctx) ?? []) : [];
    const actions = modules.flatMap((m) => m.commands?.(ctx) ?? []);
    const pages: Command[] = modules.flatMap((m) =>
      m.nav.map((n) => ({
        id: `go:${n.path}`,
        label: `Go to ${n.label}`,
        group: 'Go to',
        icon: <IconArrowRight size={16} />,
        run: () => navigate(n.path),
      })),
    );
    const general: Command[] = [
      {
        id: 'scheme',
        label: 'Switch light / dark',
        group: 'General',
        icon: <IconMoon size={16} />,
        run: toggleColorScheme,
      },
      {
        id: 'signout',
        label: 'Sign out',
        group: 'General',
        icon: <IconLogout size={16} />,
        run: () =>
          void session
            .signOut()
            .then(() => window.location.assign('/'))
            .catch((e: unknown) => notifyProblem(e, "Couldn't sign out")),
      },
    ];
    const byGroup = new Map<string, Command[]>();
    for (const c of [...found, ...actions, ...pages, ...general]) {
      const g = c.group ?? 'Actions';
      byGroup.set(g, [...(byGroup.get(g) ?? []), c]);
    }
    return [...byGroup].map(([group, commands]): SpotlightActionGroupData => ({
      group,
      actions: commands.map(toAction),
    }));
  }, [modules, query, ctx, navigate, session, toggleColorScheme]);

  return (
    <Spotlight
      actions={groups}
      query={query}
      onQueryChange={setQuery}
      shortcut={['mod + K']}
      nothingFound="Nothing found"
      highlightQuery
      limit={40}
      scrollable
      maxHeight={480}
      searchProps={{ leftSection: <IconSearch size={18} />, placeholder: 'Search posts, actions and pages…' }}
    />
  );
}
