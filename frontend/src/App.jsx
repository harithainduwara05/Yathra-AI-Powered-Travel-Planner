import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation, useParams } from 'react-router-dom'
import DashboardLayout from './components/dashboard/DashboardLayout'
import ErrorBoundary from './components/errors/ErrorBoundary'
import ErrorPage from './components/errors/ErrorPage'
import { isOutage } from './components/errors/codes'
import ProtectedRoute from './components/ProtectedRoute'
import { Spinner } from './components/ui/States'
import { AuthProvider } from './context/AuthContext'
import { LoginIntroProvider } from './context/LoginIntroContext'
import { ProfileProvider, useProfile } from './context/ProfileContext'
import Bookings from './pages/dashboard/Bookings'
import Alerts from './pages/dashboard/Alerts'
import Overview from './pages/dashboard/Overview'
import Profile from './pages/dashboard/Profile'
import TripDetail from './pages/dashboard/TripDetail'
import TripForm from './pages/dashboard/TripForm'
import Trips from './pages/dashboard/Trips'
import Landing from './pages/Landing'
import Login from './pages/Login'
import Onboarding from './pages/Onboarding'
import Signup from './pages/Signup'

// The partner site loads only when someone opens /partners
const PartnerLanding = lazy(() => import('./pages/partners/PartnerLanding'))
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'))
const Legal = lazy(() => import('./pages/Legal'))
const PartnerJoin = lazy(() => import('./pages/partners/PartnerJoin'))
const PartnerLayout = lazy(() => import('./components/partners/PartnerLayout'))
const PartnerOverview = lazy(() => import('./pages/partners/PartnerOverview'))
const PartnerServices = lazy(() => import('./pages/partners/PartnerServices'))
const PartnerBookings = lazy(() => import('./pages/partners/PartnerBookings'))
const PartnerBusiness = lazy(() => import('./pages/partners/PartnerBusiness'))

// Start each page at the top (hash links like /#explore still scroll to their section)
function ScrollToTop() {
  const { pathname, hash } = useLocation()
  useEffect(() => {
    if (!hash) window.scrollTo(0, 0)
  }, [pathname, hash])
  return null
}

// When the server is down there is nothing to show on any signed-in page
function UnlessDown({ children }) {
  const { error, errorStatus, retry } = useProfile()
  return error && isOutage(errorStatus) ? <ErrorPage code={errorStatus} onRetry={retry} /> : children
}

// The error pages by number, for a web server's own error redirects and for checking how they look
function ErrorByCode() {
  const { code } = useParams()
  return <ErrorPage code={/^(0|404|5\d\d)$/.test(code) ? Number(code) : 404} />
}

// Every signed-in page: requires login, then loads preferences and destinations once
function SignedIn() {
  return (
    <ProtectedRoute role="traveller">
      <ProfileProvider>
        <UnlessDown><Outlet /></UnlessDown>
      </ProfileProvider>
    </ProtectedRoute>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <LoginIntroProvider>
        <BrowserRouter>
          <ScrollToTop />
          <ErrorBoundary>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<Signup />} />
            <Route path="/forgot-password" element={<Suspense fallback={<Spinner full />}><ForgotPassword /></Suspense>} />
            <Route path="/terms" element={<Suspense fallback={<Spinner full />}><Legal page="terms" /></Suspense>} />
            <Route path="/privacy" element={<Suspense fallback={<Spinner full />}><Legal page="privacy" /></Suspense>} />
            <Route path="/register" element={<Navigate to="/signup" replace />} />
            <Route element={<SignedIn />}>
              <Route path="/onboarding" element={<Onboarding />} />
              <Route path="/dashboard" element={<DashboardLayout />}>
                <Route index element={<Overview />} />
                <Route path="trips" element={<Trips />} />
                <Route path="trips/new" element={<TripForm />} />
                <Route path="trips/:id" element={<TripDetail />} />
                <Route path="trips/:id/edit" element={<TripForm />} />
                <Route path="bookings" element={<Bookings />} />
                <Route path="alerts" element={<Alerts />} />
                <Route path="profile" element={<Profile />} />
              </Route>
            </Route>
            <Route path="/partners" element={<Suspense fallback={<Spinner full />}><Outlet /></Suspense>}>
              <Route index element={<PartnerLanding />} />
              <Route path="login" element={<Login portal="partner" />} />
              <Route path="forgot-password" element={<ForgotPassword portal="partner" />} />
              <Route path="join" element={<PartnerJoin />} />
              <Route path="dashboard" element={<ProtectedRoute role="partner"><PartnerLayout /></ProtectedRoute>}>
                <Route index element={<PartnerOverview />} />
                <Route path="services" element={<PartnerServices />} />
                <Route path="bookings" element={<PartnerBookings />} />
                <Route path="business" element={<PartnerBusiness />} />
              </Route>
            </Route>
            <Route path="/error/:code" element={<ErrorByCode />} />
            <Route path="*" element={<ErrorPage code={404} />} />
          </Routes>
          </ErrorBoundary>
        </BrowserRouter>
      </LoginIntroProvider>
    </AuthProvider>
  )
}
