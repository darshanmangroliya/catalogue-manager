import { Component } from 'react'
import { AlertTriangle, RefreshCw } from 'lucide-react'

// If one page crashes, show a message with a retry button instead of a blank screen. The sidebar keeps working.
export default class ErrorBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('Page crashed:', error, info?.componentStack)
  }

  componentDidUpdate(prev) {
    // Moving to another page clears the error.
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null })
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="card mx-auto mt-10 max-w-lg p-6 text-center">
        <AlertTriangle className="mx-auto h-8 w-8 text-amber-500" />
        <p className="mt-3 font-semibold text-slate-900">This page hit a problem</p>
        <p className="mt-1 text-sm text-slate-500">{String(this.state.error?.message || this.state.error)}</p>
        <button className="btn-secondary mt-4" onClick={() => this.setState({ error: null })}>
          <RefreshCw className="h-4 w-4" /> Try again
        </button>
      </div>
    )
  }
}
