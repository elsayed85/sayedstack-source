import { Badge, Group } from '@mantine/core';
import { LANG_LABEL, LANGS, type Term } from '../api/types';

/** Which languages a term has a name in. */
export function LangDots({ term }: { term: Term }) {
  return (
    <Group gap={4} wrap="nowrap">
      {LANGS.map((l) => {
        const has = Boolean(term.translations[l]?.name);
        return (
          <Badge
            key={l}
            size="sm"
            variant={has ? 'light' : 'outline'}
            color={has ? 'indigo' : 'gray'}
            opacity={has ? 1 : 0.5}
            title={`${LANG_LABEL[l]}: ${has ? 'translated' : 'not translated'}`}
          >
            {l.toUpperCase()}
          </Badge>
        );
      })}
    </Group>
  );
}
