import { useEffect } from 'react'

interface DemoModalProps {
  title: string
  onClose: () => void
}

interface TelemetryDetail {
  badge: string
  resumo: string
  metricas: { label: string; valor: string; cor?: string }[]
  recomendacao: string
}

function getTelemetryDetail(title: string): TelemetryDetail {
  const t = title.toLowerCase()

  if (t.includes('máquinas ativas')) {
    return {
      badge: 'Telemetria Industrial CLP',
      resumo: '3 de 5 equipamentos principais em regime produtivo contínuo; Secadora B disponível em standby para absorção de pico.',
      metricas: [
        { label: 'Em Operação', valor: '3 un.', cor: 'var(--color-status-ok)' },
        { label: 'Standby (Ociosa)', valor: '1 un.', cor: 'var(--color-status-warning)' },
        { label: 'Em Manutenção', valor: '1 un. (M-03)', cor: 'var(--color-status-danger)' },
      ],
      recomendacao: 'Redirecionar lotes leves de hotelaria para a Secadora B enquanto o túnel contínuo M-03 conclui manutenção preventiva.',
    }
  }

  if (t.includes('oee')) {
    return {
      badge: 'Padrão World-Class OEE',
      resumo: 'OEE calculado em tempo real pela composição Disponibilidade (97,3%) × Performance (95,6%) × Qualidade (98,3%).',
      metricas: [
        { label: 'Disponibilidade', valor: '97.3%', cor: 'var(--color-status-info)' },
        { label: 'Performance', valor: '95.6%', cor: 'var(--color-elis-teal)' },
        { label: 'Índice Qualidade', valor: '98.3%', cor: 'var(--color-status-ok)' },
      ],
      recomendacao: 'Acima do benchmark industrial têxtil (85%). Manter cadência de alimentação nas Calandras 1 e 2.',
    }
  }

  if (t.includes('consumo')) {
    return {
      badge: 'Eficiência Energética',
      resumo: 'Monitoramento instantâneo dos inversores e aquecimento térmico das secadoras e calandras.',
      metricas: [
        { label: 'Carga Térmica', valor: '37.4 kW', cor: 'var(--color-status-warning)' },
        { label: 'Consumo Específico', valor: '0.19 kWh/kg', cor: 'var(--color-status-ok)' },
        { label: 'Fator de Potência', valor: '0.96', cor: 'var(--color-elis-teal)' },
      ],
      recomendacao: 'Consumo específico por kg lavado 6% abaixo do teto da planta. Evitar partidas em vazio fora de janela.',
    }
  }

  if (t.includes('sobrecarga')) {
    return {
      badge: 'Impacto Débito D-1',
      resumo: 'Horas adicionais de máquina alocadas hoje para processar o passivo herdado do turno anterior.',
      metricas: [
        { label: 'Calandra 2', valor: '+1.5 h', cor: 'var(--color-status-warning)' },
        { label: 'Secadora A', valor: '+2.0 h', cor: 'var(--color-status-danger)' },
        { label: 'Capacidade Absorvida', valor: '3.5 h totais', cor: 'var(--color-status-danger)' },
      ],
      recomendacao: 'Ativar Secadora B por 90 minutos elimina 70% da fila acumulada antes das saídas hospitalares da tarde.',
    }
  }

  if (t.includes('prazo')) {
    return {
      badge: 'SLA On-Time Delivery',
      resumo: 'Índice consolidado de pontualidade da frota dedicada e agregada nas janelas contratuais de doca.',
      metricas: [
        { label: 'Hospitais Críticos', valor: '94.2%', cor: 'var(--color-status-ok)' },
        { label: 'Rede Hoteleira', valor: '88.5%', cor: 'var(--color-elis-teal)' },
        { label: 'Meta Regional CNN', valor: '≥ 94.0%', cor: 'var(--color-status-warning)' },
      ],
      recomendacao: 'Antecipar conferência RFID em 20 min nas rotas de pico urbano para elevar OTD global acima de 94%.',
    }
  }

  if (t.includes('atraso')) {
    return {
      badge: 'Monitoramento de Desvio',
      resumo: 'Veículos com desvio de ETA superior a 15 minutos devido a retenção viária ou aguardo de complemento na doca.',
      metricas: [
        { label: 'Retenção Trânsito', valor: '2 rotas', cor: 'var(--color-status-warning)' },
        { label: 'Aguardo Acabamento', valor: '1 rota', cor: 'var(--color-status-danger)' },
        { label: 'Atraso Médio', valor: '24 min', cor: 'var(--color-status-danger)' },
      ],
      recomendacao: 'Notificar recepção hospitalar proativamente via Central Omnichannel para liberar doca prioritária na chegada.',
    }
  }

  return {
    badge: 'Telemetria Operacional Frota',
    resumo: 'Consolidação em tempo real da malha logística atendida a partir da planta Regional CNN.',
    metricas: [
      { label: 'Ocupação Média VUC', valor: '91.4%', cor: 'var(--color-status-ok)' },
      { label: 'Custo Médio / km', valor: 'R$ 4,18', cor: 'var(--color-elis-teal)' },
      { label: 'Disponibilidade Frota', valor: '80.0% (4/5)', cor: 'var(--color-status-info)' },
    ],
    recomendacao: 'Consolidar pequenos complementos de carga acima de 94% evita despacho de VUC extra avulso.',
  }
}

export default function DemoModal({ title, onClose }: DemoModalProps) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [onClose])

  useEffect(() => {
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = ''
    }
  }, [])

  const detail = getTelemetryDetail(title)

  return (
    <div className="kpi-modal-overlay" onClick={onClose}>
      <div className="kpi-modal-container" style={{ maxWidth: '520px' }} onClick={e => e.stopPropagation()}>
        <div className="kpi-modal-header">
          <div>
            <h3>{title}</h3>
            <span
              className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full mt-1"
              style={{ background: 'rgba(0,155,152,0.15)', color: 'var(--color-elis-teal)' }}
            >
              {detail.badge}
            </span>
          </div>
          <button className="modal-close-btn" onClick={onClose} aria-label="Fechar">
            ✕
          </button>
        </div>

        <div className="kpi-modal-body space-y-4">
          <p className="text-xs leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
            {detail.resumo}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {detail.metricas.map((m, i) => (
              <div
                key={i}
                className="p-3 rounded-xl flex sm:flex-col items-center justify-between sm:justify-center text-left sm:text-center"
                style={{ background: 'var(--color-surface-3)', border: '1px solid var(--border-subtle)' }}
              >
                <p className="text-[11px] sm:text-[10px] sm:order-2 sm:mt-1 uppercase tracking-wider" style={{ color: 'var(--color-text-muted)' }}>
                  {m.label}
                </p>
                <p className="font-mono text-sm sm:text-base font-extrabold sm:order-1" style={{ color: m.cor || 'var(--color-text-primary)' }}>
                  {m.valor}
                </p>
              </div>
            ))}
          </div>

          <div
            className="p-3.5 rounded-xl text-xs leading-relaxed"
            style={{
              background: 'rgba(0, 155, 152, 0.08)',
              border: '1px solid rgba(0, 155, 152, 0.25)',
              color: 'var(--color-text-primary)',
            }}
          >
            <strong style={{ color: 'var(--color-elis-teal)' }}>💡 Recomendação Operacional:</strong>{' '}
            {detail.recomendacao}
          </div>

          <div className="flex justify-end">
            <button
              onClick={onClose}
              className="px-5 py-2 rounded-lg text-xs font-bold text-white transition-transform hover:scale-105"
              style={{ background: 'var(--color-elis-teal)' }}
            >
              Fechar
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
