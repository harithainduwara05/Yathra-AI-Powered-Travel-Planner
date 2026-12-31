import { Component } from 'react'
import { useLocation } from 'react-router-dom'
import ErrorPage from './ErrorPage'

class Boundary extends Component {
  state = { failed: false, path: this.props.path }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  // Another address, e.g. after pressing Back: show that page again
  static getDerivedStateFromProps({ path }, state) {
    return path === state.path ? null : { failed: false, path }
  }

  render() {
    return this.state.failed ? <ErrorPage code={500} /> : this.props.children
  }
}

/** Shows the 500 page when a page crashes while rendering, instead of a blank screen. */
export default function ErrorBoundary({ children }) {
  return <Boundary path={useLocation().pathname}>{children}</Boundary>
}
