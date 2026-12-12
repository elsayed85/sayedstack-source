import { Stack, Switch, Text, Textarea, TextInput } from '@mantine/core';
import { useShell } from '@/shell';
import { ImageDrop } from '../../media/ImageDrop';
import { livePostUrl } from '../../site';
import { useEditor } from '../context';
import { Counter } from '../CountedInput';
import { MAX } from '../form';
import { SearchPreview } from '../SearchPreview';

export function SeoPanel() {
  const { draft } = useEditor();
  const { config } = useShell();
  const { form } = draft;
  const v = form.values;
  const title = v.seo.title || v.title;
  const description = v.seo.description || v.description;
  const [low, high] = MAX.seoDescription;

  return (
    <Stack gap="md">
      <SearchPreview
        url={livePostUrl(config.siteUrl, v.lang, v.slug || 'slug')}
        title={title}
        description={description}
      />
      <TextInput
        label="SEO title"
        data-field="seo.title"
        placeholder={v.title || 'Falls back to the title'}
        description={<Counter length={title.length} max={MAX.seoTitle} />}
        {...form.getInputProps('seo.title')}
      />
      <Textarea
        label="Meta description"
        data-field="seo.description"
        placeholder={v.description || 'Falls back to the description'}
        autosize
        minRows={2}
        description={<Counter length={description.length} min={low} max={high} />}
        {...form.getInputProps('seo.description')}
      />
      <ImageDrop
        label="Social image"
        field="seo.social_image_url"
        hint="1200×630 PNG or JPEG, for link previews."
        expected={{ width: 1200, height: 630 }}
        url={v.seo.social_image_url}
        onChange={(url) => form.setFieldValue('seo.social_image_url', url)}
      />
      {v.seo.social_image_url && (
        <TextInput
          label="Social image alt text"
          data-field="seo.social_image_alt"
          {...form.getInputProps('seo.social_image_alt')}
        />
      )}
      <TextInput
        label="Canonical URL"
        data-field="seo.canonical_url"
        placeholder="https://"
        description="Only for posts first published elsewhere."
        {...form.getInputProps('seo.canonical_url')}
      />
      <Switch
        label="Hide from search engines (noindex)"
        data-field="seo.noindex"
        {...form.getInputProps('seo.noindex', { type: 'checkbox' })}
      />
      <Text size="xs" c="dimmed">
        Language alternates come from the translation key.
      </Text>
    </Stack>
  );
}
