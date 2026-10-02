import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

const styles: Record<string, string> = {
  draft: 'bg-muted text-muted-foreground',
  running: 'bg-primary/15 text-primary',
  paused: 'bg-accent/20 text-accent-foreground',
  completed: 'bg-secondary text-secondary-foreground',
};

export function StatusBadge({ status }: { status: string }) {
  return <Badge className={cn('capitalize border-0', styles[status] ?? styles.draft)}>{status}</Badge>;
}
