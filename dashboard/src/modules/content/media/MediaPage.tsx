/** `/content/media`: every uploaded image, newest first. Drop to upload; copy a URL or a ready Figure. */
import { ActionIcon, Button, Card, Group, Image, SimpleGrid, Skeleton, Text, Tooltip } from '@mantine/core';
import { Dropzone } from '@mantine/dropzone';
import { IconCode, IconLink, IconPhoto, IconPhotoUp } from '@tabler/icons-react';
import { useState } from 'react';
import { EmptyState, ErrorState, notifyDone, notifyProblem, Page, PageHeader } from '@/shell';
import { useMediaPages } from '../api/hooks';
import type { Media } from '../api/types';
import { IMAGE_TYPES } from './upload';
import { useUpload } from './useUpload';

const size = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

async function copy(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text);
    notifyDone(`${what} copied`);
  } catch (e) {
    notifyProblem(e, `Couldn't copy the ${what.toLowerCase()}`);
  }
}

function MediaCard({ media }: { media: Media }) {
  const figure = `<Figure src="${media.url}" alt="" caption="" />`;
  return (
    <Card withBorder padding={0} data-media={media.id}>
      <Card.Section>
        <Image src={media.url} alt="" h={140} fit="cover" loading="lazy" />
      </Card.Section>
      <Group p="xs" gap={4} wrap="nowrap" justify="space-between">
        <div style={{ minWidth: 0 }}>
          <Text size="sm" fw={500} truncate>
            {media.original_filename}
          </Text>
          <Text size="xs" c="dimmed">
            {size(media.size_bytes)}
            {media.width && media.height ? ` · ${media.width}×${media.height}` : ''}
          </Text>
        </div>
        <Group gap={2} wrap="nowrap">
          <Tooltip label="Copy URL">
            <ActionIcon aria-label="Copy URL" onClick={() => void copy(media.url, 'URL')}>
              <IconLink size={16} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label="Copy as a Figure for a post body">
            <ActionIcon aria-label="Copy Figure snippet" onClick={() => void copy(figure, 'Figure')}>
              <IconCode size={16} />
            </ActionIcon>
          </Tooltip>
        </Group>
      </Group>
    </Card>
  );
}

export function MediaPage() {
  const pages = useMediaPages();
  const { upload } = useUpload();
  const [uploading, setUploading] = useState(0);

  const accept = async (files: File[]) => {
    setUploading(files.length);
    for (const file of files) {
      try {
        await upload(file);
      } catch (e) {
        notifyProblem(e, "Couldn't upload");
      }
      setUploading((n) => n - 1);
    }
  };

  const items = pages.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <Page>
      <PageHeader
        title="Media"
        description="Images for covers, social previews and post bodies. In a post you can also paste or drop images straight into the text."
      />
      <Dropzone
        onDrop={(files) => void accept(files)}
        accept={IMAGE_TYPES}
        loading={uploading > 0}
        inputProps={{ 'aria-label': 'Upload images' }}
        mb="lg"
        p="lg"
      >
        <Group justify="center" gap="md" style={{ pointerEvents: 'none' }}>
          <IconPhotoUp size={32} stroke={1.4} />
          <div>
            <Text>Drop images here or click to choose</Text>
            <Text size="sm" c="dimmed">
              PNG, JPEG, WebP, GIF, AVIF or SVG, up to 5 MB each
            </Text>
          </div>
        </Group>
      </Dropzone>

      {pages.isPending ? (
        <SimpleGrid cols={{ base: 2, sm: 3, lg: 4 }}>
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} h={190} />
          ))}
        </SimpleGrid>
      ) : pages.isError ? (
        <ErrorState error={pages.error} onRetry={() => void pages.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<IconPhoto size={24} />}
          title="No images yet"
          message="Drop some above, or paste them into a post while you write."
        />
      ) : (
        <>
          <SimpleGrid cols={{ base: 2, sm: 3, lg: 4 }}>
            {items.map((m) => (
              <MediaCard key={m.id} media={m} />
            ))}
          </SimpleGrid>
          {pages.hasNextPage && (
            <Group justify="center" mt="lg">
              <Button
                variant="default"
                loading={pages.isFetchingNextPage}
                onClick={() => void pages.fetchNextPage()}
              >
                Load more
              </Button>
            </Group>
          )}
        </>
      )}
    </Page>
  );
}
