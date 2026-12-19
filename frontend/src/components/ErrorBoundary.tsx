import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected application error occurred.',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('FogGuard ErrorBoundary caught error:', error, errorInfo);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="flex min-h-screen items-center justify-center bg-canvas p-6 text-ink"
        >
          <div className="w-full max-w-md rounded-xl border border-leaf/70 bg-card p-6 shadow-lg">
            <div className="flex items-center gap-3 text-pine">
              <AlertTriangle className="h-7 w-7 shrink-0" aria-hidden="true" />
              <h1 className="text-xl font-bold text-pine">Something went wrong</h1>
            </div>
            <p className="mt-3 text-sm text-ink">{this.state.errorMessage}</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={this.handleReset}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-pine/40 bg-canvas px-4 py-2 text-sm font-semibold text-pine transition-colors hover:bg-leaf/50"
              >
                Try again
              </button>
              <button
                type="button"
                onClick={this.handleReload}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-moss px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-pine hover:text-canvas"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Reload app
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
