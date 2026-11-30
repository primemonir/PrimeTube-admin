import React from 'react';

/**
 * Keeps one failing view from blanking the whole console.
 * `resetKey` changes (e.g. the active page) clear the error so navigation recovers automatically.
 */
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null, resetKey: props.resetKey };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  static getDerivedStateFromProps(props, state) {
    if (props.resetKey !== state.resetKey) return { error: null, resetKey: props.resetKey };
    return null;
  }

  componentDidCatch(error, info) {
    // Intentionally no network reporting: error text can contain admin data.
    if (typeof this.props.onError === 'function') this.props.onError(error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;
    const { scope = 'page', onHome } = this.props;
    return (
      <div className="error-boundary" role="alert">
        <h2>Something went wrong</h2>
        <p>{scope === 'app' ? 'The console hit an unexpected error.' : 'This page hit an unexpected error. The rest of the console is still working.'}</p>
        <div className="error-boundary-actions">
          {onHome && <button type="button" className="secondary-btn" onClick={onHome}>Go to Dashboard</button>}
          <button type="button" className="primary-btn" onClick={() => window.location.reload()}>Reload</button>
        </div>
      </div>
    );
  }
}
