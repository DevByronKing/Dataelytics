import { useLanguage } from '../i18n/LanguageContext';

interface ClientModalProps {
  clienteNome: string;
  onClose: () => void;
}

export default function ClientModal({ clienteNome, onClose }: ClientModalProps) {
  const { t } = useLanguage();

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/45 backdrop-blur-sm p-4" onClick={onClose}>
      <div
        className="myelis-modal w-full max-w-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="myelis-modal-header">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/20 text-white flex items-center justify-center font-bold border border-white/30">
              {clienteNome.substring(0, 2).toUpperCase()}
            </div>
            <div>
              <h3 className="font-bold text-lg text-white leading-tight">{clienteNome}</h3>
              <p className="text-xs text-white/80">Ficha Estratégica do Cliente</p>
            </div>
          </div>
          <button onClick={onClose} className="myelis-modal-close" aria-label={t('common.close')}>✕</button>
        </div>

        <div className="p-4 sm:p-6 space-y-5 overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            <div className="p-4 rounded-xl border" style={{ background: 'var(--color-surface-2)', borderColor: 'var(--border-subtle)' }}>
              <p className="text-[10px] uppercase tracking-wider mb-1" style={{ color: 'var(--color-text-muted)' }}>Status do Contrato</p>
              <p className="text-sm font-bold flex items-center gap-2" style={{ color: 'var(--color-status-ok)' }}>
                <span className="w-2 h-2 rounded-full" style={{ background: 'var(--color-status-ok)' }}></span> Ativo (Risco Baixo)
              </p>
            </div>
            <div className="p-4 rounded-xl border" style={{ background: 'var(--color-surface-2)', borderColor: 'var(--border-subtle)' }}>
              <p className="text-[10px] uppercase tracking-wider mb-1" style={{ color: 'var(--color-text-muted)' }}>SLA de Entrega (Mês)</p>
              <p className="text-sm font-bold" style={{ color: 'var(--color-text-primary)' }}>96,5% no prazo</p>
            </div>
            <div className="p-4 rounded-xl border" style={{ background: 'var(--color-surface-2)', borderColor: 'var(--border-subtle)' }}>
              <p className="text-[10px] uppercase tracking-wider mb-1" style={{ color: 'var(--color-text-muted)' }}>Contato Principal</p>
              <p className="text-sm font-bold" style={{ color: 'var(--color-text-primary)' }}>Dr. Marcos (Gestor Hotelaria)</p>
              <p className="text-xs mt-1" style={{ color: 'var(--color-text-muted)' }}>📞 (11) 98888-0000</p>
            </div>
            <div className="p-4 rounded-xl border" style={{ background: 'var(--color-surface-2)', borderColor: 'var(--border-subtle)' }}>
              <p className="text-[10px] uppercase tracking-wider mb-1" style={{ color: 'var(--color-text-muted)' }}>Média Diária Coletada</p>
              <p className="text-sm font-bold" style={{ color: 'var(--color-text-primary)' }}>1.250 kg</p>
            </div>
          </div>

          <div>
            <h4 className="text-sm font-bold mb-3 flex items-center gap-2" style={{ color: 'var(--color-text-primary)' }}>
              <span style={{ color: 'var(--brand-cyan)' }}>■</span> Últimas Ocorrências
            </h4>
            <div className="space-y-2">
              <div className="p-3 rounded-lg text-xs border flex justify-between" style={{ background: 'var(--color-surface-2)', borderColor: 'var(--border-subtle)' }}>
                <span style={{ color: 'var(--color-text-secondary)' }}>Reclamação de enxoval manchado (Lençol)</span>
                <span style={{ color: 'var(--color-text-muted)' }}>Há 3 dias</span>
              </div>
              <div className="p-3 rounded-lg text-xs border flex justify-between" style={{ background: 'var(--color-surface-2)', borderColor: 'var(--border-subtle)' }}>
                <span style={{ color: 'var(--color-text-secondary)' }}>Atraso na entrega (Trânsito - Frota 03)</span>
                <span style={{ color: 'var(--color-text-muted)' }}>Há 1 semana</span>
              </div>
            </div>
          </div>
        </div>

        <div className="p-4 border-t flex justify-end" style={{ borderColor: 'var(--border-subtle)', background: 'var(--color-surface-2)' }}>
          <button onClick={onClose} className="myelis-btn-outline">
            ✕ {t('common.close')}
          </button>
        </div>
      </div>
    </div>
  );
}
