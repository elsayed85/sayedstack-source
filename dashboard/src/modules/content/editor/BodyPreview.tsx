/**
 * The preview beside (or instead of) the body editor. "Site" frames the site's own page for the draft
 * (ADR 0018): at the column's own width (the site is responsive, so the text stays readable), or at an exact
 * desktop or phone width scaled down to fit. "Quick" renders locally and needs no network.
 * The quick preview also stands in while the site preview can't be reached.
 */
import {
  ActionIcon,
  Alert,
  Box,
  Button,
  Center,
  Group,
  Loader,
  SegmentedControl,
  Text,
  Tooltip,
} from '@mantine/core';
import { useElementSize, useLocalStorage } from '@mantine/hooks';
import {
  IconArrowsHorizontal,
  IconDeviceDesktop,
  IconDeviceMobile,
  IconExternalLink,
  IconWorldOff,
} from '@tabler/icons-react';
import { useEffect, useRef } from 'react';
import { useShell } from '@/shell';
import classes from './Editor.module.css';
import { Preview } from './Preview';
import type { SitePreviewState } from './useSitePreview';

export type PreviewMode = 'site' | 'quick';
type Device = 'fit' | 'desktop' | 'phone';

/** The widths the site is designed for: a laptop and a common phone. */
const DEVICE_WIDTH: Record<Exclude<Device, 'fit'>, number> = { desktop: 1280, phone: 390 };
const REFRESH = { type: 'sayedstack:preview-refresh' } as const;

export function BodyPreview({
  mode,
  onMode,
  site,
  body,
  title,
}: {
  mode: PreviewMode;
  onMode: (mode: PreviewMode) => void;
  site: SitePreviewState;
  body: string;
  title: string;
}) {
  const [device, setDevice] = useLocalStorage<Device>({
    key: 'dashboard.editor.previewDevice',
    defaultValue: 'fit',
  });
  const showSite = mode === 'site' && !site.error;

  return (
    <Box className={classes.previewPane} data-mode={mode}>
      <Group gap="xs" className={classes.previewBar} wrap="nowrap">
        <SegmentedControl
          size="xs"
          value={mode}
          onChange={(next) => onMode(next as PreviewMode)}
          data={[
            { value: 'site', label: 'Site' },
            { value: 'quick', label: 'Quick' },
          ]}
          aria-label="Preview mode"
        />
        {showSite && (
          <>
            <SegmentedControl
              size="xs"
              value={device}
              onChange={(next) => setDevice(next as Device)}
              data={[
                { value: 'fit', label: <DeviceLabel icon={<IconArrowsHorizontal size={14} />} text="Fit" /> },
                {
                  value: 'desktop',
                  label: <DeviceLabel icon={<IconDeviceDesktop size={14} />} text="Desktop" />,
                },
                { value: 'phone', label: <DeviceLabel icon={<IconDeviceMobile size={14} />} text="Phone" /> },
              ]}
              aria-label="Preview width"
            />
            <Box style={{ flex: 1 }} />
            {site.updating && (
              <Group gap={6} wrap="nowrap" aria-live="polite">
                <Loader size={12} />
                <Text size="xs" c="dimmed">
                  Updating…
                </Text>
              </Group>
            )}
            {site.url && (
              <Tooltip label="Open preview in a new tab">
                <ActionIcon
                  component="a"
                  href={site.url}
                  target="_blank"
                  rel="noopener"
                  variant="subtle"
                  color="gray"
                  aria-label="Open preview in a new tab"
                >
                  <IconExternalLink size={16} />
                </ActionIcon>
              </Tooltip>
            )}
          </>
        )}
      </Group>

      {mode === 'site' && site.error ? (
        <Alert color="gray" variant="light" icon={<IconWorldOff size={16} />} py={8} mb="sm">
          <Group justify="space-between" gap="xs">
            <Text size="sm">The site preview isn’t available right now, so this is the quick preview.</Text>
            <Button size="compact-xs" variant="default" onClick={site.retry}>
              Try again
            </Button>
          </Group>
        </Alert>
      ) : null}

      {showSite ? (
        site.url ? (
          <SiteFrame url={site.url} revision={site.revision} device={device} />
        ) : (
          <Center className={classes.siteFrameBox}>
            <Loader size="sm" aria-label="Starting the preview" />
          </Center>
        )
      ) : (
        <Preview body={body} title={title} />
      )}
    </Box>
  );
}

function DeviceLabel({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <Group gap={4} wrap="nowrap">
      {icon}
      <span>{text}</span>
    </Group>
  );
}

/**
 * The site's page in a frame. After the draft changes it asks the page to reload itself (the page keeps its
 * scroll position); a change that lands while the frame is still loading is sent once it has loaded.
 */
function SiteFrame({ url, revision, device }: { url: string; revision: number; device: Device }) {
  const { config } = useShell();
  const frame = useRef<HTMLIFrameElement>(null);
  const loaded = useRef(false);
  const pending = useRef(false);
  const seen = useRef(revision);
  const { ref: box, width } = useElementSize();
  const siteOrigin = new URL(config.siteUrl).origin;

  useEffect(() => {
    loaded.current = false;
  }, [url]);

  useEffect(() => {
    if (revision <= seen.current) return;
    seen.current = revision;
    const target = frame.current?.contentWindow;
    if (loaded.current && target) {
      target.postMessage(REFRESH, siteOrigin);
      // The page reloads now; until its next load, a message would reach a page not yet listening.
      loaded.current = false;
    } else pending.current = true;
  }, [revision, siteOrigin]);

  const onLoad = () => {
    loaded.current = true;
    if (!pending.current) return;
    pending.current = false;
    frame.current?.contentWindow?.postMessage(REFRESH, siteOrigin);
    loaded.current = false;
  };

  const deviceWidth = device === 'fit' ? null : DEVICE_WIDTH[device];
  const scale = deviceWidth && width > 0 ? Math.min(1, width / deviceWidth) : 1;

  return (
    <div ref={box} className={classes.siteFrameBox} data-device={device}>
      <div className={classes.siteFrameScaler} style={{ width: deviceWidth ? deviceWidth * scale : '100%' }}>
        <iframe
          key={url}
          ref={frame}
          src={url}
          title="Site preview"
          data-device={device}
          className={classes.siteFrame}
          onLoad={onLoad}
          // The site's own origin, so its scripts run; never the dashboard's (frames can't reach the editor).
          sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
          referrerPolicy="no-referrer"
          style={{
            width: deviceWidth ?? '100%',
            height: `${100 / scale}%`,
            transform: `scale(${scale})`,
          }}
        />
      </div>
    </div>
  );
}
