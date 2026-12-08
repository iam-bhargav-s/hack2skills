import { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('HeliosMesh UI error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="app-shell">
          <div className="panel" style={{ borderColor: 'var(--crimson)' }}>
            <div className="panel-title c-crimson">Simulation Studio Recovery</div>
            <p className="panel-subtitle">
              An unexpected rendering error occurred: {this.state.message}
            </p>
            <button
              className="btn btn-primary"
              style={{ width: 'fit-content' }}
              onClick={() => this.setState({ hasError: false, message: '' })}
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
