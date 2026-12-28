import { lazy, Suspense } from 'react'
import { Routes, Route, useLocation } from 'react-router-dom'
import Layout from './components/layout/Layout'
import ProtectedRoute from './components/ProtectedRoute'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import { LanguageProvider, useLanguage } from './i18n/LanguageContext'
import { ToastProvider } from './contexts/ToastContext'
import { OperationalProvider, useOperational } from './contexts/OperationalContext'
import { OmnichannelProvider } from './components/NotificationPreviewModal'

const Home = lazy(() => import('./pages/Home'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Expedicao = lazy(() => import('./pages/Expedicao'))
const Producao = lazy(() => import('./pages/Producao'))
const Historico = lazy(() => import('./pages/Historico'))
const TVMode = lazy(() => import('./pages/TVMode'))
const NPSAdmin = lazy(() => import('./pages/NPSAdmin'))
const IoT = lazy(() => import('./pages/IoT'))
const Logistica = lazy(() => import('./pages/Logistica'))
const Estoque = lazy(() => import('./pages/Estoque'))
const Motorista = lazy(() => import('./pages/Motorista'))
const Rastreabilidade = lazy(() => import('./pages/Rastreabilidade'))
const Usuarios = lazy(() => import('./pages/Usuarios'))
const Login = lazy(() => import('./pages/Login'))
const AIPanel = lazy(() =>
  import('./components/AIPanel').then(({ AIPanel: panel }) => ({ default: panel }))
)

function RouteFallback() {
  const { t } = useLanguage()
  return (
    <div className="flex min-h-[50vh] items-center justify-center" role="status" aria-label={t('common.loading')}>
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-[#009B98] border-t-transparent" />
    </div>
  )
}

function AppContent() {
  const location = useLocation()
  const isTVMode = location.pathname === '/tv'
  const isLogin = location.pathname === '/login'
  const isMotorista = location.pathname === '/motorista'
  const { isAuthenticated, user } = useAuth()
  const { selectedDate, selectedPlant, selectedPlantFilter } = useOperational()

  // Show AIPanel for gestores and expedidores (not on TV/Login/Motorista)
  const showAI =
    isAuthenticated &&
    !isTVMode &&
    !isLogin &&
    !isMotorista &&
    (user?.perfil === 'gestor' || user?.perfil === 'expedidor')

  return (
    <>
      <Suspense fallback={<RouteFallback />}>
      <Routes>
        {/* Public routes */}
        <Route path="/login" element={<Login />} />
        <Route path="/motorista" element={<Motorista />} />

        {/* TV Mode — accessible by all authenticated users */}
        <Route path="/tv" element={
          <ProtectedRoute requiredPath="/tv">
            <TVMode />
          </ProtectedRoute>
        } />
        
        {/* Protected routes inside Layout */}
        <Route element={<Layout />}>
          <Route path="/" element={
            <ProtectedRoute requiredPath="/">
              <Home />
            </ProtectedRoute>
          } />
          <Route path="/dashboard" element={
            <ProtectedRoute requiredPath="/dashboard">
              <Dashboard />
            </ProtectedRoute>
          } />
          <Route path="/expedicao" element={
            <ProtectedRoute requiredPath="/expedicao">
              <Expedicao />
            </ProtectedRoute>
          } />
          <Route path="/producao" element={
            <ProtectedRoute requiredPath="/producao">
              <Producao />
            </ProtectedRoute>
          } />
          <Route path="/historico" element={
            <ProtectedRoute requiredPath="/historico">
              <Historico />
            </ProtectedRoute>
          } />
          <Route path="/nps" element={
            <ProtectedRoute requiredPath="/nps">
              <NPSAdmin />
            </ProtectedRoute>
          } />
          <Route path="/iot" element={
            <ProtectedRoute requiredPath="/iot">
              <IoT />
            </ProtectedRoute>
          } />
          <Route path="/logistica" element={
            <ProtectedRoute requiredPath="/logistica">
              <Logistica />
            </ProtectedRoute>
          } />
          <Route path="/estoque" element={
            <ProtectedRoute requiredPath="/estoque">
              <Estoque />
            </ProtectedRoute>
          } />
          <Route path="/rastreabilidade" element={
            <ProtectedRoute requiredPath="/rastreabilidade">
              <Rastreabilidade />
            </ProtectedRoute>
          } />
          <Route path="/usuarios" element={
            <ProtectedRoute requiredPath="/usuarios">
              <Usuarios />
            </ProtectedRoute>
          } />
        </Route>
      </Routes>
      </Suspense>
      
      {/* AI Panel — only for gestores/expedidores, synced with active date/plant */}
      {showAI && (
        <Suspense fallback={null}>
          <AIPanel date={selectedDate} planta={selectedPlantFilter} plantaLabel={selectedPlant.name} />
        </Suspense>
      )}
    </>
  )
}

export default function App() {
  return (
    <LanguageProvider>
      <AuthProvider>
        <ToastProvider>
          <OperationalProvider>
            <OmnichannelProvider>
              <AppContent />
            </OmnichannelProvider>
          </OperationalProvider>
        </ToastProvider>
      </AuthProvider>
    </LanguageProvider>
  )
}
