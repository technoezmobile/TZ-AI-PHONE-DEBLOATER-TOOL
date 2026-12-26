import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
  sectionName?: string;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Unexpected rendering error.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (typeof console !== 'undefined') {
      console.error(`[ErrorBoundary:${this.props.sectionName ?? 'App'}]`, error, info.componentStack);
    }
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        className="card"
        role="alert"
        style={{
          margin: 24,
          padding: 24,
          border: '1px solid var(--status-negative-border)',
          background: 'var(--status-negative-bg)',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          maxWidth: 640,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--status-negative)', fontWeight: 600 }}>
          <AlertTriangle size={16} />
          <span>{this.props.sectionName ? `${this.props.sectionName} encountered an error` : 'Something went wrong'}</span>
        </div>
        <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', margin: 0 }}>{this.state.message}</p>
        <div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={this.handleReset}>
            <RefreshCw size={13} />
            Retry view
          </button>
        </div>
      </div>
    );
  }
}
