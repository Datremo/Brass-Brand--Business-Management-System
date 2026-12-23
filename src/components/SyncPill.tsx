import { Check, CloudOff, Loader2, AlertTriangle, FlaskConical } from 'lucide-react';
import { useNavigate } from 'react-router';
import { useAuth } from '@/auth/AuthProvider';
import { useSyncStatus } from '@/data/hooks';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';

export function SyncPill() {
  const { t } = useI18n();
  const { state } = useAuth();
  const status = useSyncStatus();
  const navigate = useNavigate();
  const isDemo = state.status === 'ready' && state.isDemo;

  let tone = 'bg-fill text-muted-strong';
  let icon = <Check className="h-3.5 w-3.5" />;
  let label = t('sync.synced');
  if (isDemo) {
    tone = 'bg-primary-soft text-primary-ink';
    icon = <FlaskConical className="h-3.5 w-3.5" />;
    label = t('sync.demo');
  } else if (!status || status.state === 'syncing' || status.state === 'idle') {
    icon = <Loader2 className="h-3.5 w-3.5 animate-spin" />;
    label = t('sync.syncing');
  } else if (status.state === 'offline') {
    tone = 'bg-owes-bg text-owes-fg';
    icon = <CloudOff className="h-3.5 w-3.5" />;
    label = t('sync.offline');
  } else if (status.state === 'error') {
    tone = 'bg-owes-bg text-owes-fg';
    icon = <AlertTriangle className="h-3.5 w-3.5" />;
    label = t('sync.error');
  } else if (status.pending > 0) {
    icon = <Loader2 className="h-3.5 w-3.5 animate-spin" />;
    label = t('sync.syncing');
  }

  return (
    <button
      type="button"
      onClick={() => navigate('/settings?s=sync')}
      className={cn('flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-semibold min-[400px]:px-3', tone)}
      aria-label={label}
    >
      {icon}
      <span className="hidden max-w-[9.5rem] truncate min-[400px]:inline lg:inline">{label}</span>
    </button>
  );
}
