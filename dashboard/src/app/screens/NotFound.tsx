import { Button } from '@mantine/core';
import { IconMapOff } from '@tabler/icons-react';
import { Link } from 'react-router';
import { EmptyState, Page } from '@/shell';

export function NotFound() {
  return (
    <Page>
      <EmptyState
        icon={<IconMapOff size={24} />}
        title="Page not found"
        message="The address may be mistyped, or the item was deleted."
        action={
          <Button component={Link} to="/" variant="default">
            Go to the start
          </Button>
        }
      />
    </Page>
  );
}
