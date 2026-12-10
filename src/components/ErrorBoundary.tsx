import { Component, type ErrorInfo, type ReactNode } from 'react';
import { clearAllSavedState } from '../storage/persistence';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected rendering error.',
    };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Jetlag Terminator ErrorBoundary caught:', error, info);
  }

  handleReset = (): void => {
    clearAllSavedState();
    window.location.reload();
  };

  override render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div
          className="app-shell"
          style={{
            display: 'grid',
            placeItems: 'center',
            minHeight: '80vh',
          }}
        >
          <div className="panel" style={{ maxWidth: '480px', textAlign: 'center' }}>
            <div className="section-kicker">Recovery Mode</div>
            <h1 className="display-heading" style={{ fontSize: '1.85rem' }}>
              Jetlag Terminator hit an error
            </h1>
            <p
              style={{
                color: 'var(--text-secondary)',
                fontSize: '0.88rem',
                lineHeight: 1.55,
                margin: '12px 0 18px',
              }}
            >
              {this.state.message}
            </p>
            <button type="button" className="btn btn-primary" onClick={this.handleReset}>
              Reset Saved Data & Reload
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
