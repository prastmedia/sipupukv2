import React from 'react';

interface ModuleErrorBoundaryProps {
  children: React.ReactNode;
  moduleName: string;
}

interface ModuleErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/**
 * Keeps a malformed legacy/imported row from blanking the entire application.
 * The error is logged for diagnosis and the user gets a recoverable module state.
 */
export class ModuleErrorBoundary extends React.Component<
  ModuleErrorBoundaryProps,
  ModuleErrorBoundaryState
> {
  state: ModuleErrorBoundaryState = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(error: unknown): ModuleErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error instanceof Error ? error.message : 'Kesalahan tidak diketahui',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error(`[SIPUPUK] Modul ${this.props.moduleName} gagal dirender:`, error, info);
  }

  handleRetry = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <section
          role="alert"
          className="m-3 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-slate-800 shadow-sm"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-extrabold">Modul {this.props.moduleName} mengalami kendala</h2>
              <p className="mt-1 text-xs text-slate-600">
                Halaman utama tetap aman. Coba buka ulang modul ini. Jika berulang, catat pesan error dari Console browser.
              </p>
              <p className="mt-2 break-words font-mono text-[10px] text-amber-900">
                {this.state.errorMessage}
              </p>
            </div>
            <button
              type="button"
              onClick={this.handleRetry}
              className="shrink-0 rounded-lg bg-amber-700 px-4 py-2 text-xs font-bold text-white transition hover:bg-amber-800"
            >
              Coba Buka Ulang
            </button>
          </div>
        </section>
      );
    }

    return this.props.children;
  }
}
