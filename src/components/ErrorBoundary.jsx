import React from 'react';
import { AlertOctagon } from 'lucide-react';

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    const errMsg = String(error?.message || error || '');
    if (errMsg.includes('dynamically imported module') || errMsg.includes('Loading chunk') || errMsg.includes('Failed to fetch')) {
      const lastReload = sessionStorage.getItem('ds_auto_reload_time');
      const now = Date.now();
      if (!lastReload || now - parseInt(lastReload, 10) > 10000) {
        sessionStorage.setItem('ds_auto_reload_time', String(now));
        window.location.reload();
      }
    }
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('[ErrorBoundary caught error]:', error, errorInfo);
  }

  handleReload = () => {
    this.setState({ hasError: false, error: null });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#0a0a0c',
          color: '#ffffff',
          fontFamily: 'system-ui, -apple-system, sans-serif',
          padding: '2rem',
          textAlign: 'center'
        }}>
          <div style={{
            marginBottom: '1rem',
            opacity: 0.85
          }}>
            <AlertOctagon size={44} strokeWidth={1.5} aria-hidden="true" />
          </div>
          <h2 style={{ fontSize: '1.5rem', fontWeight: 600, marginBottom: '0.5rem' }}>
            Something went wrong
          </h2>
          <p style={{ color: '#888888', maxWidth: '400px', marginBottom: '1.5rem', fontSize: '0.9rem' }}>
            The application encountered a temporary error. Tap below to reload seamlessly.
          </p>
          {this.state.error && (
            <div style={{ color: '#ef4444', backgroundColor: 'rgba(239,68,68,0.1)', padding: '0.5rem 1rem', borderRadius: '8px', fontSize: '0.82rem', marginBottom: '1rem', maxWidth: '500px', wordBreak: 'break-word' }}>
              {import.meta.env.DEV
                ? String(this.state.error.stack || this.state.error.message || this.state.error)
                : String(this.state.error.message || 'An unexpected rendering issue occurred.')}
            </div>
          )}
          <button
            onClick={this.handleReload}
            style={{
              backgroundColor: '#ffffff',
              color: '#000000',
              border: 'none',
              borderRadius: '8px',
              padding: '0.6rem 1.5rem',
              fontWeight: 600,
              cursor: 'pointer',
              fontSize: '0.9rem'
            }}
          >
            Reload VIT Life
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
export default ErrorBoundary;
