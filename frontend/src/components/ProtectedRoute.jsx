import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import ErrorPage from './errors/ErrorPage'

export default function ProtectedRoute({ children, role }) {
  const { user, loading, expired, outage, restore } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-white/20 border-t-cyan-300" />
      </div>
    )
  }
  if (!user && outage !== null) return <ErrorPage code={outage} onRetry={restore} />
  const loginPath = role === 'partner' ? '/partners/login' : '/login'
  if (!user) return <Navigate to={loginPath} replace state={{ from: location, expired }} />
  if (role && user.role !== role) {
    return <Navigate to={loginPath} replace state={{ from: location, roleMismatch: true }} />
  }
  return children
}
