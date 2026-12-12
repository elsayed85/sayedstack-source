import { identity } from '../src/data/identity.ts';
import { careerStart, education, experience } from '../src/data/experience.ts';
import {
  formatDuration,
  formatPeriod,
  monthsBetween,
  spanOf,
  yearsSince,
} from '../src/lib/experience-format.ts';

const groups = experience.map((group) => {
  const span = spanOf(group.roles);
  return {
    name: group.name,
    earlier: Boolean(group.earlier),
    meta: group.earlier
      ? `${span.start.slice(0, 4)} - ${span.end?.slice(0, 4)}`
      : [group.location, formatDuration(monthsBetween(span.start, span.end), 'en')]
          .filter(Boolean)
          .join(' · '),
    roles: group.roles.map((role) => ({
      title: role.company ? `${role.title}, ${role.company}` : role.title,
      period: `${formatPeriod(role.start, role.end, 'en')} · ${formatDuration(monthsBetween(role.start, role.end), 'en')}`,
      summary: role.summary ?? '',
      bullets: role.bullets,
    })),
  };
});

process.stdout.write(
  JSON.stringify({
    identity: {
      ...identity,
      resumeSummary: identity.resumeSummary.replaceAll('{years}', String(yearsSince(careerStart))),
    },
    groups,
    education,
  }),
);
