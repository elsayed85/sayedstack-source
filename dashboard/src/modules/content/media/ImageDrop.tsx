/** Drop, paste or pick one image; shows it with its size once uploaded. Used for covers and social images. */
import { ActionIcon, Box, Group, Image, Stack, Text, Tooltip } from '@mantine/core';
import { Dropzone } from '@mantine/dropzone';
import { IconPhotoUp, IconTrash } from '@tabler/icons-react';
import { useState } from 'react';
import { notifyProblem, useShell } from '@/shell';
import { displayImageUrl } from './imageUrl';
import { IMAGE_TYPES, MAX_UPLOAD_BYTES } from './upload';
import { useUpload } from './useUpload';

type Props = {
  url: string;
  onChange: (url: string, meta?: { width: number | null; height: number | null }) => void;
  hint: string;
  label: string;
  field: string;
  /** e.g. 1200×630: shown in orange when the uploaded image differs. */
  expected?: { width: number; height: number };
};

export function ImageDrop({ url, onChange, hint, label, field, expected }: Props) {
  const { upload, uploading } = useUpload();
  const { config } = useShell();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  const accept = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    try {
      const media = await upload(file);
      setSize(media.width && media.height ? { width: media.width, height: media.height } : null);
      onChange(media.url, { width: media.width, height: media.height });
    } catch (e) {
      notifyProblem(e, "Couldn't upload");
    }
  };

  const wrong = expected && size && (size.width !== expected.width || size.height !== expected.height);

  if (url) {
    return (
      <Stack gap={4}>
        <Text size="sm" fw={500}>
          {label}
        </Text>
        <Box pos="relative">
          <Image
            src={displayImageUrl(url, config.siteUrl)}
            alt=""
            radius="sm"
            h={160}
            fit="cover"
            onLoad={(e) =>
              setSize({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })
            }
          />
          <Tooltip label="Remove image">
            <ActionIcon
              pos="absolute"
              top={6}
              right={6}
              variant="filled"
              color="dark"
              aria-label={`Remove ${label.toLowerCase()}`}
              onClick={() => {
                setSize(null);
                onChange('');
              }}
            >
              <IconTrash size={16} />
            </ActionIcon>
          </Tooltip>
        </Box>
        <Group justify="space-between">
          <Text size="xs" c={wrong ? 'orange' : 'dimmed'}>
            {size ? `${size.width}×${size.height}` : ' '}
            {wrong ? ` · expected ${expected.width}×${expected.height}` : ''}
          </Text>
          <Text size="xs" c="dimmed" truncate maw={200}>
            {url.split('/').pop()}
          </Text>
        </Group>
      </Stack>
    );
  }

  return (
    <Stack gap={4}>
      <Text size="sm" fw={500}>
        {label}
      </Text>
      <Dropzone
        onDrop={(files) => void accept(files)}
        onReject={(rejections) =>
          notifyProblem(
            new Error(rejections[0]?.errors[0]?.message ?? 'This file was refused.'),
            "Couldn't upload",
          )
        }
        accept={IMAGE_TYPES}
        maxSize={MAX_UPLOAD_BYTES}
        maxFiles={1}
        multiple={false}
        loading={uploading}
        data-field={field}
        aria-label={`Upload ${label.toLowerCase()}`}
        p="md"
      >
        <Group justify="center" gap="sm" mih={80} style={{ pointerEvents: 'none' }}>
          <IconPhotoUp size={28} stroke={1.4} />
          <div>
            <Text size="sm">Drop an image or click to choose</Text>
            <Text size="xs" c="dimmed">
              {hint}
            </Text>
          </div>
        </Group>
      </Dropzone>
    </Stack>
  );
}
