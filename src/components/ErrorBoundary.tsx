import { Component, type ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { en, mr } from '@/i18n/strings';

/** Last-resort error screen. Data lives in IndexedDB, so a reload is always safe. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error(error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    const lang = (typeof localStorage !== 'undefined' && localStorage.getItem('koli-lang')) === 'en' ? en : mr;
    return (
      <div className="pt-safe flex min-h-dvh flex-col items-center justify-center bg-canvas px-8 text-center">
        <AlertTriangle className="mb-4 h-10 w-10 text-warning-fg" />
        <p className="max-w-[32ch] text-[16px] text-ink">{lang['err.UNKNOWN']}</p>
        <button
          type="button"
          onClick={() => {
            this.setState({ error: null });
            window.location.assign('/');
          }}
          className="mt-6 h-12 rounded-[14px] bg-primary px-6 text-[16px] font-semibold text-white"
        >
          {lang['action.retry']}
        </button>
      </div>
    );
  }
}
