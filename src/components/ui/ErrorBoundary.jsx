import { Component } from 'react';

// Keeps the shell (sidebar/header) usable if a page crashes while rendering.
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Page crashed:', error, info?.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="alert alert-danger mt-3" role="alert">
        <h5 className="alert-heading">Something went wrong on this page.</h5>
        <p className="mb-2">{this.state.error.message}</p>
        <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => window.location.reload()}>
          Reload page
        </button>
      </div>
    );
  }
}
