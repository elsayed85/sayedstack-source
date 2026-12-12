import {
  ActionIcon,
  AppShell,
  Avatar,
  Badge,
  Burger,
  Group,
  Menu,
  NavLink,
  ScrollArea,
  Stack,
  Text,
  Tooltip,
  UnstyledButton,
  useComputedColorScheme,
  useMantineColorScheme,
} from '@mantine/core';
import { useDisclosure, useHotkeys } from '@mantine/hooks';
import { spotlight } from '@mantine/spotlight';
import {
  IconExternalLink,
  IconKeyboard,
  IconLogout,
  IconMoon,
  IconSearch,
  IconSun,
} from '@tabler/icons-react';
import { useEffect } from 'react';
import { Link, Outlet, useLocation } from 'react-router';
import { notifyProblem, Shortcut, useShell, type DashboardModule } from '@/shell';
import { CommandPalette } from './CommandPalette';
import { ShortcutSheet } from './ShortcutSheet';
import classes from './AppLayout.module.css';

function NavBadge({ useBadge }: { useBadge: () => number | undefined }) {
  const count = useBadge();
  return count ? (
    <Badge size="sm" variant="light">
      {count}
    </Badge>
  ) : null;
}

export function AppLayout({ modules }: { modules: DashboardModule[] }) {
  const [navOpen, nav] = useDisclosure(false);
  const [sheetOpen, sheet] = useDisclosure(false);
  const { pathname } = useLocation();
  const { session, config } = useShell();
  const user = session.current()?.user;
  const { toggleColorScheme } = useMantineColorScheme();
  const scheme = useComputedColorScheme('light');

  useEffect(() => nav.close(), [pathname, nav]);
  useHotkeys([['shift+?', sheet.open]]);

  return (
    <AppShell
      header={{ height: 52 }}
      navbar={{ width: 224, breakpoint: 'sm', collapsed: { mobile: !navOpen } }}
      padding={0}
    >
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between" wrap="nowrap" gap="sm">
          <Group gap="sm" wrap="nowrap">
            <Burger opened={navOpen} onClick={nav.toggle} hiddenFrom="sm" size="sm" aria-label="Menu" />
            <Link to="/" className={classes.brand}>
              <span className={classes.logo} aria-hidden />
              <Text fw={650} size="sm">
                SayedStack
              </Text>
            </Link>
          </Group>
          <UnstyledButton
            className={classes.search}
            onClick={() => spotlight.open()}
            aria-label="Search and commands"
          >
            <IconSearch size={15} />
            <Text size="sm" c="dimmed" visibleFrom="xs" style={{ flex: 1 }}>
              Search or jump to…
            </Text>
            <Shortcut keys="mod+k" />
          </UnstyledButton>
          <Group gap={4} wrap="nowrap">
            <Tooltip label="Keyboard shortcuts (?)">
              <ActionIcon onClick={sheet.open} aria-label="Keyboard shortcuts" size="lg" visibleFrom="sm">
                <IconKeyboard size={18} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label={scheme === 'dark' ? 'Light mode' : 'Dark mode'}>
              <ActionIcon onClick={toggleColorScheme} aria-label="Switch light or dark" size="lg">
                {scheme === 'dark' ? <IconSun size={18} /> : <IconMoon size={18} />}
              </ActionIcon>
            </Tooltip>
            <Menu width={220}>
              <Menu.Target>
                <UnstyledButton aria-label="Account" className={classes.avatar}>
                  <Avatar src={user?.picture} alt="" radius="xl" size={28}>
                    {user?.login.slice(0, 1).toUpperCase()}
                  </Avatar>
                </UnstyledButton>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Label>
                  {user?.name}
                  <Text size="xs" c="dimmed">
                    {user?.login}
                  </Text>
                </Menu.Label>
                <Menu.Item
                  component="a"
                  href={config.siteUrl}
                  target="_blank"
                  rel="noopener"
                  leftSection={<IconExternalLink size={16} />}
                >
                  Open the site
                </Menu.Item>
                <Menu.Divider />
                <Menu.Item
                  leftSection={<IconLogout size={16} />}
                  onClick={() =>
                    void session
                      .signOut()
                      .then(() => window.location.assign('/'))
                      .catch((e: unknown) => notifyProblem(e, "Couldn't sign out"))
                  }
                >
                  Sign out
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="xs">
        <AppShell.Section grow component={ScrollArea}>
          <Stack gap="md">
            {modules.map((m) => (
              <Stack key={m.id} gap={2}>
                <Text size="xs" fw={600} c="dimmed" tt="uppercase" px="sm" pt="xs" pb={4}>
                  {m.label}
                </Text>
                {m.nav.map((entry) => (
                  <NavLink
                    key={entry.path}
                    component={Link}
                    to={entry.path}
                    label={entry.label}
                    leftSection={<entry.icon size={18} stroke={1.6} />}
                    rightSection={
                      entry.useBadge ? (
                        <NavBadge useBadge={entry.useBadge} />
                      ) : entry.shortcut ? (
                        <Shortcut keys={entry.shortcut} />
                      ) : undefined
                    }
                    active={pathname === entry.path || pathname.startsWith(`${entry.path}/`)}
                    className={classes.navLink}
                  />
                ))}
              </Stack>
            ))}
          </Stack>
        </AppShell.Section>
      </AppShell.Navbar>

      <AppShell.Main>
        <Outlet />
      </AppShell.Main>

      <CommandPalette modules={modules} />
      <ShortcutSheet opened={sheetOpen} onClose={sheet.close} modules={modules} />
    </AppShell>
  );
}
