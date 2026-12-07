import { Component } from "react";
import { useLocation } from "react-router-dom";

class ErrorBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) { console.error("Page failed to load:", error); }
  render() {
    if (this.state.failed) return <div className="page"><section className="commerce-panel" role="alert"><h1>This page could not load</h1><p>Refresh to try again. Your saved orders and account data are unchanged.</p><button className="commerce-primary" onClick={() => window.location.reload()}>Refresh page</button><a className="commerce-secondary" href="/">Go to home</a></section></div>;
    return this.props.children;
  }
}

export default function PageBoundary({ children }) {
  const location = useLocation();
  return <ErrorBoundary key={location.pathname}>{children}</ErrorBoundary>;
}
