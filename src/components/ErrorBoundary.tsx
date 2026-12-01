import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message =
      error instanceof Error
        ? error.message
        : typeof error === 'string'
          ? error
          : 'Unexpected rendering error';
    return { hasError: true, message };
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  private handleResetAndReload = (): void => {
    try {
      window.localStorage?.clear();
    } catch {
      // Ignore storage access errors
    }
    window.location.reload();
  };

  override render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        className="w-screen h-screen flex items-center justify-center p-6 bg-[#0b1c15] text-slate-100"
      >
        <div className="max-w-md w-full rounded-xl border border-emerald-300/20 bg-[#081710] p-6 space-y-4 shadow-2xl">
          <div className="space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-400">
              Display Recovery
            </p>
            <h1 className="font-display text-2xl font-bold tracking-wide text-white">
              Wicket &amp; Willow Encountered an Error
            </h1>
            <p className="text-xs text-slate-300 leading-relaxed">
              {this.state.message || 'The match view failed to initialize cleanly.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5 pt-1">
            <button
              type="button"
              onClick={this.handleReload}
              className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer transition-colors"
            >
              Reload Match
            </button>
            <button
              type="button"
              onClick={this.handleResetAndReload}
              className="px-4 py-2 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-slate-200 text-xs font-semibold cursor-pointer transition-colors"
            >
              Reset Saved Data &amp; Reload
            </button>
          </div>
        </div>
      </div>
    );
  }
}
