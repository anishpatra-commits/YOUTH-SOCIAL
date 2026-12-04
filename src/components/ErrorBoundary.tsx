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

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#EAF2FB] dark:bg-[#05070E] text-[#0F172A] dark:text-[#F8FAFC] flex items-center justify-center p-6">
          <div className="max-w-lg w-full liquid-glass-material liquid-specular-rim rounded-[28px] p-8">
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              Something needs a quick reset
            </h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              We encountered an application error while syncing your study workspace.
            </p>
            <pre className="mt-4 p-3.5 rounded-2xl glass-subcard text-xs font-mono text-slate-700 dark:text-slate-300 overflow-x-auto whitespace-pre-wrap">
              {this.state.message}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 px-5 py-2.5 glass-pill-primary text-sm cursor-pointer"
            >
              Reload Studio
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
