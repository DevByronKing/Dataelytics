import { Link, useNavigate } from 'react-router-dom'
import { useAuth, getPrimaryOperationalRoute } from '../contexts/AuthContext'

export default function Home() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const targetRoute = getPrimaryOperationalRoute(user?.perfil)
  const ctaLabel =
    user?.perfil === 'expedidor'
      ? 'Acessar Farol da Expedição'
      : user?.perfil === 'comum'
      ? 'Acessar Painel Operacional'
      : 'Acessar Dashboard Executivo'

  return (
    <div
      className="w-full flex flex-col items-center overflow-x-hidden rounded-2xl sm:rounded-3xl relative p-5 sm:p-10 md:p-14"
      style={{
        minHeight: 'calc(100dvh - 115px)',
        background: 'linear-gradient(135deg, var(--color-surface-0) 0%, var(--color-surface-1) 100%)',
        animation: 'var(--animate-zoom-in)',
        boxShadow: 'var(--glass-shadow)',
        border: '1px solid var(--glass-border)',
      }}
    >
      <div
        className="absolute top-[-10%] left-[-10%] w-[40%] h-[50%] rounded-full opacity-15 blur-[110px] pointer-events-none"
        style={{ background: 'var(--color-elis-teal)' }}
      />
      <div
        className="absolute bottom-[-10%] right-[-10%] w-[30%] h-[40%] rounded-full opacity-15 blur-[110px] pointer-events-none"
        style={{ background: 'var(--color-elis-blue)' }}
      />

      <div className="my-auto flex flex-col items-center w-full z-10 relative">
        <div className="flex flex-col items-center text-center max-w-4xl w-full mb-8 sm:mb-12">
          <h1 className="text-2xl sm:text-5xl md:text-6xl font-extrabold tracking-tight text-[color:var(--color-text-primary)] leading-tight mb-4 sm:mb-6">
            Não mostramos apenas o que aconteceu. <br className="hidden sm:inline" />{' '}
            <span style={{ color: 'var(--color-elis-teal)' }}>
              Mostramos o risco antes da quebra de SLA.
            </span>
          </h1>
          <p className="text-xs sm:text-base max-w-2xl mb-7 sm:mb-10 leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
            Visibilidade ponta a ponta de Produção, Expedição, Estoque e Débito D-1 com arquitetura 100% desacoplada do COALA e pronta para escala em todas as plantas da Regional CNN.
          </p>

          <div className="w-full sm:w-auto flex flex-col sm:flex-row justify-center gap-3 sm:gap-4">
            <button
              onClick={() => navigate(targetRoute)}
              className="w-full sm:w-auto justify-center px-6 sm:px-7 py-3.5 sm:py-4 rounded-xl text-sm sm:text-base font-bold text-white transition-all hover:scale-105 shadow-[0_0_24px_rgba(0,155,152,0.35)] flex items-center gap-2"
              style={{ background: 'var(--color-elis-teal)' }}
            >
              {ctaLabel}
              <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
              </svg>
            </button>
            <Link
              to="/tv"
              className="w-full sm:w-auto justify-center px-6 sm:px-7 py-3.5 sm:py-4 rounded-xl text-sm sm:text-base font-bold transition-all hover:scale-105 flex items-center gap-2 card-glass text-[color:var(--color-text-primary)] no-underline"
            >
              <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
              Abrir Modo TV Fábrica
            </Link>
          </div>
        </div>

        {/* Feature Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 sm:gap-5 max-w-5xl w-full mt-2">
          <div className="card-glass p-6 rounded-2xl">
            <div className="text-2xl mb-3">🛡️</div>
            <h3 className="text-base font-bold mb-1.5" style={{ color: 'var(--color-text-primary)' }}>
              Zero Dependência Direta do COALA
            </h3>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
              Ingestão desacoplada via planilhas operacionais e conectores em lote, blindando a performance do ERP legado.
            </p>
          </div>

          <div className="card-glass p-6 rounded-2xl">
            <div className="text-2xl mb-3">⚡</div>
            <h3 className="text-base font-bold mb-1.5" style={{ color: 'var(--color-text-primary)' }}>
              Controle Real de Meta 94% & Débito D-1
            </h3>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
              Rastreamento em tempo real do passivo herdado do turno anterior e travas visuais contra ruptura hospitalar.
            </p>
          </div>

          <div className="card-glass p-6 rounded-2xl">
            <div className="text-2xl mb-3">🤖</div>
            <h3 className="text-base font-bold mb-1.5" style={{ color: 'var(--color-text-primary)' }}>
              Copiloto IA 360° & ROI Multi-Planta
            </h3>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
              Diagnóstico agêntico unificando doca, estoque crítico e tradução direta de eficiência em economia de margem.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
