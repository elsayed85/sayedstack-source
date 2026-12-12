import { Stack, TextInput } from '@mantine/core';
import { ImageDrop } from '../../media/ImageDrop';
import { useEditor } from '../context';

export function CoverPanel() {
  const { draft } = useEditor();
  const { form } = draft;
  const cover = form.values.cover;
  return (
    <Stack gap="md">
      <ImageDrop
        label="Cover image"
        field="cover"
        hint="Shown before the title and on listing cards. PNG, JPEG or WebP, up to 5 MB."
        url={cover.url}
        onChange={(url) =>
          form.setFieldValue('cover', url ? { ...cover, url } : { url: '', alt: '', credit: '', caption: '' })
        }
      />
      {cover.url && (
        <>
          <TextInput
            label="Alt text"
            data-field="cover.alt"
            withAsterisk
            description="What the image shows, for screen readers."
            {...form.getInputProps('cover.alt')}
          />
          <TextInput
            label="Credit"
            data-field="cover.credit"
            placeholder="Photo by …"
            {...form.getInputProps('cover.credit')}
          />
          <TextInput label="Caption" data-field="cover.caption" {...form.getInputProps('cover.caption')} />
        </>
      )}
    </Stack>
  );
}
