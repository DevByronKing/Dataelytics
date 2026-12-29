import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth, canAccess } from '../contexts/AuthContext'
import { useOperational } from '../contexts/OperationalContext'
import { useToast } from '../contexts/ToastContext'
import { useExpedicao } from '../hooks/useData'

export default function Motorista() {
  const [searchParams] = useSearchParams()
  const { user } = useAuth()
  const backPath = canAccess(user?.perfil, '/logistica') ? '/logistica' : '/expedicao'
  const expParam = searchParams.get('exp') || ''
  const dateParam = searchParams.get('date') || ''
  const plantaParam = searchParams.get('planta') || ''

  const { selectedDate, setSelectedDate, selectedPlantFilter } = useOperational()
  const effectiveDate = dateParam || selectedDate
  const effectivePlanta = plantaParam || selectedPlantFilter

  useEffect(() => {
    if (dateParam && dateParam !== selectedDate) {
      setSelectedDate(dateParam)
    }
  }, [dateParam, selectedDate, setSelectedDate])

  const {
    expedicoes,
    loading,
    error,
    refetch,
    checkinMotorista,
    baixaMotorista,
  } = useExpedicao(effectiveDate, effectivePlanta)

  const toast = useToast()

  const [selectedExpId, setSelectedExpId] = useState<string>(expParam)
  const [motoristaNome, setMotoristaNome] = useState<string>('')
  const [veiculo, setVeiculo] = useState<string>('')
  const [recebedor, setRecebedor] = useState<string>('')
  const [pesoConfirmado, setPesoConfirmado] = useState<number>(0)
  const [showConfirmBaixa, setShowConfirmBaixa] = useState<boolean>(false)
  const [submitting, setSubmitting] = useState<boolean>(false)

  // Keep selected load valid against loaded DB records
  useEffect(() => {
    if (expedicoes.length === 0) return
    if (expParam && expedicoes.some(e => e.id === expParam)) {
      setSelectedExpId(expParam)
      return
    }
    if (selectedExpId && expedicoes.some(e => e.id === selectedExpId)) {
      return
    }
    const nextPending = expedicoes.find(e => e.status !== 'concluido')
    setSelectedExpId((nextPending || expedicoes[0]).id)
  }, [expedicoes, expParam, selectedExpId])

  const activeExp = useMemo(
    () => expedicoes.find(e => e.id === selectedExpId) || null,
    [expedicoes, selectedExpId]
  )

  const activeExpId = activeExp?.id
  const activeExpPesoPrevisto = activeExp?.peso_previsto_kg ?? 0

  useEffect(() => {
    if (activeExpId) {
      setPesoConfirmado(Math.max(0, Math.round(activeExpPesoPrevisto)))
      setShowConfirmBaixa(false)
    }
  }, [activeExpId, activeExpPesoPrevisto])

  const isDone = activeExp?.status === 'concluido'
  const hasCheckin = Boolean(activeExp?.observacoes?.includes('[CHECKIN_DOCA'))
  const nextPending = expedicoes.find(e => e.status !== 'concluido' && e.id !== activeExp?.id)

  const handleCheckin = async () => {
    if (!activeExp || submitting) return
    setSubmitting(true)
    try {
      await checkinMotorista(activeExp.id, motoristaNome.trim(), veiculo.trim())
      toast.info('Check-in registrado!', `Chegada confirmada em ${activeExp.cliente}.`)
    } catch (e) {
      toast.error('Erro no check-in', e instanceof Error ? e.message : 'Tente novamente.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleConfirmBaixaDefinitiva = async () => {
    if (!activeExp || submitting || isDone) return
    setSubmitting(true)
    try {
      const res = await baixaMotorista(activeExp.id, {
        motorista: motoristaNome.trim() || undefined,
        veiculo: veiculo.trim() || undefined,
        recebedor: recebedor.trim() || undefined,
        peso_expedido_kg: pesoConfirmado,
      })
      setShowConfirmBaixa(false)
      if (res?.already_concluded) {
        toast.info('Entrega já concluída anteriormente', 'Nenhuma saída duplicada foi criada.')
      } else {
        toast.success(
          'Entrega concluída e sincronizada!',
          `${pesoConfirmado.toLocaleString('pt-BR')} kg registrados para ${activeExp.cliente}.`
        )
      }
    } catch (e) {
      toast.error('Erro ao concluir entrega', e instanceof Error ? e.message : 'Tente novamente.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen min-h-[100dvh] bg-[#050810] flex flex-col items-center justify-start sm:justify-center p-0 sm:p-4 relative">
      <div className="w-full sm:max-w-[440px] px-4 py-3 sm:px-0 sm:py-0 sm:mb-4 flex items-center justify-between bg-[#050810]">
        <Link
          to={backPath}
          className="text-xs font-bold px-3.5 py-2 rounded-lg no-underline transition-colors"
          style={{
            background: 'rgba(255,255,255,0.08)',
            color: '#F1F5F9',
            border: '1px solid rgba(255,255,255,0.12)',
          }}
        >
          ← Voltar ao Painel
        </Link>
        <span className="text-[11px] font-mono text-[#00C9C5] font-semibold">
          LAST-MILE • {effectiveDate || 'HOJE'}
        </span>
      </div>

      {/* Native full-bleed on phones (<640px), card frame on desktop */}
      <div className="w-full sm:max-w-[440px] flex-1 sm:flex-initial sm:min-h-[700px] bg-white rounded-t-3xl sm:rounded-[2.2rem] overflow-hidden shadow-2xl relative border-0 sm:border-[6px] sm:border-slate-800 flex flex-col">
        <div className="text-white p-5 sm:p-6 pt-6 sm:pt-8 rounded-b-3xl shadow-md" style={{ backgroundColor: '#009B98' }}>
          <div className="flex justify-between items-center mb-2">
            <h1 className="text-xl font-bold m-0">Elis Sync • Driver App</h1>
            <span className="text-[10px] font-mono bg-white/20 px-2.5 py-1 rounded-full font-bold">
              {effectiveDate || 'Hoje'}
            </span>
          </div>
          <p className="text-xs opacity-90">
            Integrado às cargas reais de <code className="font-mono">expedicao_diaria</code>
          </p>
        </div>

        <div className="p-4 sm:p-6 space-y-4 bg-slate-50 flex-1 flex flex-col">
          {loading ? (
            <div className="flex-1 flex flex-col items-center justify-center py-12 gap-3 text-slate-600">
              <div className="w-8 h-8 rounded-full border-4 border-[#009B98] border-t-transparent animate-spin" />
              <p className="text-xs font-semibold">Carregando cargas reais da data...</p>
            </div>
          ) : error ? (
            <div className="bg-red-50 border border-red-200 text-red-700 p-4 rounded-xl space-y-2 text-xs">
              <p className="font-bold">Erro ao carregar expedições</p>
              <p>{error}</p>
              <button
                type="button"
                onClick={refetch}
                className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-bold"
              >
                Tentar novamente
              </button>
            </div>
          ) : expedicoes.length === 0 ? (
            <div className="bg-white border border-slate-200 text-slate-600 p-6 rounded-xl text-center space-y-2">
              <p className="text-2xl">📭</p>
              <p className="text-sm font-bold text-slate-800">Nenhuma carga encontrada</p>
              <p className="text-xs">
                Não há expedições reais cadastradas para <strong>{effectiveDate || 'hoje'}</strong>.
              </p>
            </div>
          ) : (
            <>
              {/* Selector of real stops */}
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Selecionar Carga / Parada ({expedicoes.length})
                </label>
                <select
                  value={selectedExpId}
                  onChange={e => setSelectedExpId(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-semibold outline-none"
                >
                  {expedicoes.map(e => (
                    <option key={e.id} value={e.id}>
                      {e.status === 'concluido' ? '✓' : e.status === 'atrasado' ? '🔴' : '🚚'} {e.cliente} —{' '}
                      {e.horario_planejado?.slice(0, 5)} ({(e.peso_previsto_kg || 0).toLocaleString('pt-BR')} kg)
                    </option>
                  ))}
                </select>
              </div>

              {activeExp && (
                <>
                  <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 space-y-2">
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-[10px] font-bold text-slate-500 uppercase">
                        {activeExp.planta || 'CNN'} • Turno {activeExp.turno || '—'}
                      </span>
                      <span className="text-[11px] font-mono bg-amber-100 text-amber-800 px-2 py-0.5 rounded font-semibold">
                        Janela: {activeExp.horario_planejado?.slice(0, 5)}
                      </span>
                    </div>
                    <h2 className="text-lg font-bold text-slate-800 m-0">{activeExp.cliente}</h2>
                    <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                      <div className="bg-slate-50 p-2 rounded-lg">
                        <span className="text-[10px] text-slate-500 block">Previsto</span>
                        <strong className="font-mono text-slate-800">
                          {(activeExp.peso_previsto_kg || 0).toLocaleString('pt-BR')} kg
                        </strong>
                      </div>
                      <div className="bg-slate-50 p-2 rounded-lg">
                        <span className="text-[10px] text-slate-500 block">Expedido</span>
                        <strong className="font-mono text-slate-800">
                          {isDone ? `${(activeExp.peso_expedido_kg || 0).toLocaleString('pt-BR')} kg` : '—'}
                        </strong>
                      </div>
                    </div>
                  </div>

                  {!isDone && (
                    <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 space-y-2.5">
                      <p className="text-[10px] font-bold uppercase text-slate-500 m-0">
                        Dados da Entrega (Opcional / Conferência)
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={motoristaNome}
                          onChange={e => setMotoristaNome(e.target.value)}
                          placeholder="Motorista"
                          className="p-2 rounded-lg border border-slate-300 text-xs text-slate-800 outline-none"
                        />
                        <input
                          type="text"
                          value={veiculo}
                          onChange={e => setVeiculo(e.target.value)}
                          placeholder="Veículo (ex.: FROTA-01)"
                          className="p-2 rounded-lg border border-slate-300 text-xs text-slate-800 outline-none"
                        />
                      </div>
                      <input
                        type="text"
                        value={recebedor}
                        onChange={e => setRecebedor(e.target.value)}
                        placeholder="Nome de quem recebeu"
                        className="w-full p-2 rounded-lg border border-slate-300 text-xs text-slate-800 outline-none"
                      />
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">
                          Peso Efetivamente Entregue (kg)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={50000}
                          value={pesoConfirmado}
                          onChange={e => setPesoConfirmado(Math.max(0, Number(e.target.value)))}
                          className="w-full p-2 rounded-lg border border-teal-400 text-sm font-mono font-bold text-slate-900 outline-none"
                        />
                      </div>
                    </div>
                  )}

                  <div className="mt-auto pt-2 space-y-2.5">
                    {isDone ? (
                      <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-4 rounded-xl text-center shadow-sm space-y-1.5">
                        <p className="text-2xl m-0">✅</p>
                        <p className="font-bold text-sm m-0">Entrega Concluída e Sincronizada!</p>
                        <p className="text-xs m-0">
                          {activeExp.cliente} • {activeExp.horario_real?.slice(0, 5) || '—'} •{' '}
                          {(activeExp.peso_expedido_kg || 0).toLocaleString('pt-BR')} kg
                        </p>
                        {nextPending && (
                          <button
                            type="button"
                            onClick={() => setSelectedExpId(nextPending.id)}
                            className="mt-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold"
                          >
                            Ir para próxima parada: {nextPending.cliente} →
                          </button>
                        )}
                      </div>
                    ) : showConfirmBaixa ? (
                      <div className="bg-amber-50 border-2 border-amber-400 rounded-2xl p-4 space-y-3">
                        <p className="text-xs font-extrabold text-amber-900 m-0">
                          ⚠️ Confirmar conclusão definitiva da rota?
                        </p>
                        <p className="text-xs text-amber-800 leading-snug m-0">
                          Cliente: <strong>{activeExp.cliente}</strong><br />
                          Data: <strong>{activeExp.data?.slice(0, 10) || effectiveDate || 'Hoje'}</strong><br />
                          Peso expedido: <strong>{pesoConfirmado.toLocaleString('pt-BR')} kg</strong><br />
                          Recebedor: <strong>{recebedor.trim() || 'Não informado'}</strong>
                        </p>
                        <p className="text-[11px] text-amber-700 m-0">
                          Esta ação conclui a carga no banco e soma a saída em <strong>producao_diaria</strong> uma única vez.
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => setShowConfirmBaixa(false)}
                            className="py-2.5 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-bold"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={handleConfirmBaixaDefinitiva}
                            className="py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold disabled:opacity-50"
                          >
                            {submitting ? 'Confirmando...' : 'Confirmar Baixa'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        {!hasCheckin && (
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={handleCheckin}
                            className="w-full bg-[#002D72] text-white font-bold text-sm py-3.5 rounded-2xl shadow-lg active:scale-95 transition-all disabled:opacity-50"
                          >
                            {submitting ? 'Registrando...' : '📍 Confirmar Chegada na Doca'}
                          </button>
                        )}
                        {hasCheckin && (
                          <p className="text-center text-xs font-bold text-[#002D72] m-0">
                            📍 Check-in na doca registrado para esta carga
                          </p>
                        )}
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => setShowConfirmBaixa(true)}
                          className="w-full bg-[#009B98] text-white font-bold text-sm py-3.5 rounded-2xl shadow-lg active:scale-95 transition-all disabled:opacity-50"
                        >
                          ✅ Concluir Entrega (Exige Confirmação)
                        </button>
                      </>
                    )}
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
