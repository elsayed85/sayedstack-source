/**
 * Pick topics (several) or a series (one) and create a missing one in place: type "MCP", press Enter on
 * "Create topic “MCP”". Creating asks Content for the term with an English name and a slug from it.
 */
import { CheckIcon, Combobox, Group, Loader, Pill, PillsInput, Text, useCombobox } from '@mantine/core';
import { IconPlus } from '@tabler/icons-react';
import { useState } from 'react';
import { notifyProblem } from '@/shell';
import { useTermMutations, useTerms } from '../api/hooks';
import { termName, type Term, type TermKind } from '../api/types';
import { slugify } from './slug';

type Props = {
  kind: TermKind;
  label: string;
  value: string[];
  onChange: (ids: string[]) => void;
  max: number;
  error?: React.ReactNode;
  description?: React.ReactNode;
  field: string;
};

export function TermPicker({ kind, label, value, onChange, max, error, description, field }: Props) {
  const terms = useTerms(kind);
  const { create } = useTermMutations(kind);
  const combobox = useCombobox({ onDropdownClose: () => combobox.resetSelectedOption() });
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const noun = kind === 'topics' ? 'topic' : 'series';

  const all = terms.data ?? [];
  const byId = new Map(all.map((t) => [t.id, t]));
  const q = search.trim().toLowerCase();
  const options = all.filter((t) => !q || termName(t).toLowerCase().includes(q) || t.slug.includes(q));
  const exact = all.some((t) => termName(t).toLowerCase() === q || t.slug === slugify(search));
  const full = value.length >= max;

  const toggle = (id: string) => {
    if (value.includes(id)) onChange(value.filter((v) => v !== id));
    else if (max === 1) onChange([id]);
    else if (!full) onChange([...value, id]);
    setSearch('');
    if (max === 1) combobox.closeDropdown();
  };

  const createTerm = async () => {
    const name = search.trim();
    const slug = slugify(name);
    if (!slug) return;
    setCreating(true);
    try {
      const term: Term = await create({ slug, translations: { en: { name, description: '' } } });
      toggle(term.id);
    } catch (e) {
      notifyProblem(e, `Couldn't create the ${noun}`);
    } finally {
      setCreating(false);
    }
  };

  return (
    <Combobox
      store={combobox}
      onOptionSubmit={(v) => (v === '$create' ? void createTerm() : toggle(v))}
      withinPortal
    >
      <Combobox.DropdownTarget>
        <PillsInput
          label={label}
          description={description}
          error={error}
          onClick={() => combobox.openDropdown()}
          rightSection={creating ? <Loader size={14} /> : <Combobox.Chevron />}
        >
          <Pill.Group>
            {value.map((id) => (
              <Pill key={id} withRemoveButton onRemove={() => onChange(value.filter((v) => v !== id))}>
                {byId.get(id) ? termName(byId.get(id) as Term) : '…'}
              </Pill>
            ))}
            {(max > 1 ? !full : value.length === 0) && (
              <Combobox.EventsTarget>
                <PillsInput.Field
                  aria-label={label}
                  data-field={field}
                  value={search}
                  placeholder={value.length ? '' : `Choose or create a ${noun}`}
                  onFocus={() => combobox.openDropdown()}
                  onBlur={() => combobox.closeDropdown()}
                  onChange={(e) => {
                    combobox.updateSelectedOptionIndex();
                    setSearch(e.currentTarget.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Backspace' && search === '' && value.length) onChange(value.slice(0, -1));
                  }}
                />
              </Combobox.EventsTarget>
            )}
          </Pill.Group>
        </PillsInput>
      </Combobox.DropdownTarget>

      <Combobox.Dropdown>
        <Combobox.Options mah={260} style={{ overflowY: 'auto' }}>
          {options.map((t) => (
            <Combobox.Option
              value={t.id}
              key={t.id}
              active={value.includes(t.id)}
              disabled={!value.includes(t.id) && full && max > 1}
            >
              <Group gap="xs" wrap="nowrap">
                {value.includes(t.id) ? <CheckIcon size={12} /> : <span style={{ width: 12 }} />}
                <Text size="sm">{termName(t)}</Text>
              </Group>
            </Combobox.Option>
          ))}
          {q && !exact && slugify(search) && (
            <Combobox.Option value="$create">
              <Group gap="xs" wrap="nowrap">
                <IconPlus size={12} />
                <Text size="sm">
                  Create {noun} “{search.trim()}”
                </Text>
              </Group>
            </Combobox.Option>
          )}
          {options.length === 0 && !q && (
            <Combobox.Empty>No {kind} yet. Type a name to create one.</Combobox.Empty>
          )}
        </Combobox.Options>
        {full && max > 1 && (
          <Combobox.Footer>
            <Text size="xs" c="dimmed">
              At most {max}. Remove one to add another.
            </Text>
          </Combobox.Footer>
        )}
      </Combobox.Dropdown>
    </Combobox>
  );
}
