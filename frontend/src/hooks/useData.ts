import { useEffect, useState, useCallback, useRef } from 'react'
import { apiFetch, triggerGlobalRefresh } from '../lib/supabase'
import { buildOperationalQuery, createRequestGuard } from '../lib/requestGuard'

/* ─── Types ─── */
export interface Expedicao {
  id: string
  cliente: string
  horario_planejado: string
  horario_real: string | null
  status: 'pendente' | 'no_prazo' | 'proximo' | 'atrasado' | 'concluido'
  data: string
  peso_previsto_kg: number
  peso_expedido_kg: number
  observacoes: string | null
  planta: string
  turno: string
  coletado_d1_kg?: number
  indice_d1_pct?: number
  quebra_regra_d1?: boolean
}

export interface ExpedicaoStats {
  total: number
  concluidos: number
  atrasados: number
  proximos: number
  no_prazo: number
  pendentes: number
  concluidos_no_prazo?: number
  violacoes_sla?: number
  peso_previsto_total: number
  peso_expedido_total: number
  andamento_pct?: number | null
  sla_dia_pct?: number | null
  otd_entregas_pct?: number | null
}

export interface ProducaoResumo {
  entrada_total: number
  saida_total: number
  pendente: number
  eficiencia: number
  eficiencia_pct: number | null
  eficiencia_disponivel: boolean
  debito_d1_kg: number
  debito_d1_pcs: number
  penalidade_d1_pct: number
  eficiencia_ajustada_d1_estimada?: number | null
  eficiencia_real: number
  status: 'ok' | 'alerta' | 'sem_dados'
}

export interface ProducaoCliente {
  id?: string
  cliente: string
  peso_previsto: number
  peso_expedido: number
  entrada_real: number
  entrada_origem?: 'direta' | 'rateio_recepcao_suja' | 'indisponivel'
  saida_real: number
  coletado_d1_kg?: number
  indice_d1_pct?: number
  eficiencia: number | null
  eficiencia_disponivel: boolean
  status: string
  horario_planejado: string | null
  horario_real: string | null
}

export interface Tendencia7dItem {
  data: string
  name: string
  shortDate?: string
  label: string
  eficiencia: number | null
  entrada: number
  saida: number
  has_data: boolean
}

export interface CustoOcultoResumo {
  natureza?: string
  atrasos_30d: number
  rotas_avulsas_30d: number
  combustivel_extra: number
  horas_extras: number
  risco_glosa_sla: number
  total_mensal: number
  economia_mensal_planta: number
  economia_anual_planta: number
  economia_anual_regional_5_plantas: number
  economia_anual_regional_15_plantas?: number
}

export interface QualidadeDados {
  data_referencia: string
  planta_filtro: string
  include_mock: boolean
  modo_demonstracao?: boolean
  dados_simulados_api?: boolean
  registros_simulados_producao?: number
  registros_simulados_expedicao?: number
  tem_dados_producao: boolean
  tem_entrada_producao: boolean
  tem_saida_producao: boolean
  tem_expedicoes: boolean
  dados_parciais: boolean
  registros_mock_producao_ignorados: number
  registros_mock_expedicao_ignorados: number
  peso_entrada_mock_ignorado_kg: number
  peso_saida_mock_ignorado_kg: number
  rfid_fonte_configurada: boolean
  frota_telemetria_configurada: boolean
  oee_fonte_configurada?: boolean
  debito_d1_tipo?: string
  avisos: string[]
}

const EMPTY_EXP_STATS: ExpedicaoStats = {
  total: 0,
  concluidos: 0,
  atrasados: 0,
  proximos: 0,
  no_prazo: 0,
  pendentes: 0,
  concluidos_no_prazo: 0,
  violacoes_sla: 0,
  peso_previsto_total: 0,
  peso_expedido_total: 0,
  andamento_pct: null,
  sla_dia_pct: null,
  otd_entregas_pct: null,
}

type ExpedicaoCacheEntry = { expedicoes: Expedicao[]; stats: ExpedicaoStats; updatedAt: number }
const expedicaoCache = new Map<string, ExpedicaoCacheEntry>()

function saveCache<T>(cache: Map<string, T>, key: string, value: T) {
  if (!cache.has(key) && cache.size >= 24) {
    const oldest = cache.keys().next()
    if (!oldest.done) cache.delete(oldest.value)
  }
  cache.set(key, value)
}

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError'
}

export const AUTO_REFRESH_INTERVAL_MS = 60_000

/* ─── Expedição Hook ─── */
export function useExpedicao(date?: string, planta?: string) {
  const targetKey = `${date || '__hoje__'}::${planta || '__todas__'}`
  const cached = expedicaoCache.get(targetKey)
  const [expedicoesRaw, setExpedicoesRaw] = useState<Expedicao[]>(() => cached?.expedicoes ?? [])
  const [statsRaw, setStatsRaw] = useState<ExpedicaoStats>(() => cached?.stats ?? EMPTY_EXP_STATS)
  const [updatedAtRaw, setUpdatedAtRaw] = useState<number | null>(() => cached?.updatedAt ?? null)
  const [loadedKey, setLoadedKey] = useState<string | null>(() => cached ? targetKey : null)
  const [refreshing, setRefreshing] = useState(false)
  const [errorRaw, setErrorRaw] = useState<string | null>(null)
  const guardRef = useRef(createRequestGuard())

  const fetchData = useCallback(async () => {
    const token = guardRef.current.next()
    setRefreshing(true)
    try {
      const qs = buildOperationalQuery({ targetDate: date, planta })
      const res = await apiFetch<{ data: { expedicoes: Expedicao[]; stats: ExpedicaoStats } }>(
        `/expedicao/hoje${qs}`,
        { signal: token.signal }
      )
      if (!token.isLatest()) return
      const next = {
        expedicoes: res.data.expedicoes || [],
        stats: res.data.stats || EMPTY_EXP_STATS,
        updatedAt: Date.now(),
      }
      saveCache(expedicaoCache, targetKey, next)
      setExpedicoesRaw(next.expedicoes)
      setStatsRaw(next.stats)
      setUpdatedAtRaw(next.updatedAt)
      setErrorRaw(null)
      setLoadedKey(targetKey)
    } catch (e) {
      if (isAbortError(e) || !token.isLatest()) return
      const fallback = expedicaoCache.get(targetKey)
      setExpedicoesRaw(fallback?.expedicoes ?? [])
      setStatsRaw(fallback?.stats ?? EMPTY_EXP_STATS)
      setUpdatedAtRaw(fallback?.updatedAt ?? null)
      setErrorRaw(e instanceof Error ? e.message : String(e))
      setLoadedKey(targetKey)
    } finally {
      if (token.isLatest()) {
        setRefreshing(false)
      }
    }
  }, [date, planta, targetKey])

  useEffect(() => {
    const guard = guardRef.current
    fetchData()
    const interval = setInterval(() => {
      if (!document.hidden) fetchData()
    }, AUTO_REFRESH_INTERVAL_MS)
    const onVisibilityChange = () => {
      if (!document.hidden) fetchData()
    }
    window.addEventListener('data-refresh', fetchData)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      guard.abort()
      clearInterval(interval)
      window.removeEventListener('data-refresh', fetchData)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [fetchData])

  // Synchronous date/plant-transition guard: never show stale data from another filter
  const cachedCurrent = loadedKey === targetKey ? undefined : expedicaoCache.get(targetKey)
  const loading = loadedKey !== targetKey && !cachedCurrent
  const expedicoes = loadedKey === targetKey ? expedicoesRaw : cachedCurrent?.expedicoes ?? []
  const stats = loadedKey === targetKey ? statsRaw : cachedCurrent?.stats ?? EMPTY_EXP_STATS
  const updatedAt =
    loadedKey === targetKey ? updatedAtRaw : cachedCurrent?.updatedAt ?? null
  const error = loadedKey === targetKey ? errorRaw : null

  const concluir = async (id: string, peso?: number) => {
    const res = await apiFetch<{ success: boolean; already_concluded?: boolean; data: Expedicao }>(
      `/expedicao/${id}/concluir`,
      {
        method: 'PUT',
        body: JSON.stringify({ peso_expedido_kg: peso }),
      }
    )
    triggerGlobalRefresh()
    return res
  }

  const checkinMotorista = async (id: string, motorista?: string, veiculo?: string) => {
    const res = await apiFetch(`/expedicao/${id}/checkin-motorista`, {
      method: 'POST',
      body: JSON.stringify({ motorista: motorista || undefined, veiculo: veiculo || undefined }),
    })
    triggerGlobalRefresh()
    window.dispatchEvent(new CustomEvent('alerts-updated'))
    return res
  }

  const baixaMotorista = async (
    id: string,
    payload?: { motorista?: string; veiculo?: string; recebedor?: string; peso_expedido_kg?: number }
  ) => {
    const res = await apiFetch<{ success: boolean; already_concluded?: boolean; data: Expedicao }>(
      `/expedicao/${id}/baixa-motorista`,
      {
        method: 'POST',
        body: JSON.stringify(payload || {}),
      }
    )
    triggerGlobalRefresh()
    window.dispatchEvent(new CustomEvent('alerts-updated'))
    return res
  }

  const criarExpedicao = async (payload: {
    cliente: string
    horario_planejado: string
    peso_previsto_kg: number
    turno?: 'manha' | 'tarde' | 'noite'
    observacoes?: string
    planta?: string
  }) => {
    const qs = date ? `?target_date=${encodeURIComponent(date)}` : ''
    const res = await apiFetch(`/expedicao/${qs}`, {
      method: 'POST',
      body: JSON.stringify(payload),
    })
    triggerGlobalRefresh()
    window.dispatchEvent(new CustomEvent('alerts-updated'))
    return res
  }

  return {
    expedicoes,
    stats,
    loading,
    refreshing: !loading && refreshing,
    updatedAt,
    error,
    refetch: fetchData,
    concluir,
    checkinMotorista,
    baixaMotorista,
    criarExpedicao,
  }
}

const DEFAULT_CUSTO_OCULTO: CustoOcultoResumo = {
  natureza: 'estimativa_parametrica',
  atrasos_30d: 0,
  rotas_avulsas_30d: 0,
  combustivel_extra: 0,
  horas_extras: 0,
  risco_glosa_sla: 0,
  total_mensal: 0,
  economia_mensal_planta: 0,
  economia_anual_planta: 0,
  economia_anual_regional_5_plantas: 0,
  economia_anual_regional_15_plantas: 0,
}

const EMPTY_PROD_RESUMO: ProducaoResumo = {
  entrada_total: 0,
  saida_total: 0,
  pendente: 0,
  eficiencia: 0,
  eficiencia_pct: null,
  eficiencia_disponivel: false,
  debito_d1_kg: 0,
  debito_d1_pcs: 0,
  penalidade_d1_pct: 0,
  eficiencia_ajustada_d1_estimada: null,
  eficiencia_real: 0,
  status: 'sem_dados',
}

type ProducaoCacheEntry = {
  resumo: ProducaoResumo
  porCliente: ProducaoCliente[]
  tendencia7d: Tendencia7dItem[]
  custoOculto: CustoOcultoResumo
  qualidadeDados: QualidadeDados | null
  updatedAt: number
}
const producaoCache = new Map<string, ProducaoCacheEntry>()

/* ─── Produção / Indicadores Canônicos Hook ─── */
export function useProducao(date?: string, planta?: string) {
  const targetKey = `${date || '__hoje__'}::${planta || '__todas__'}`
  const cached = producaoCache.get(targetKey)
  const [resumoRaw, setResumoRaw] = useState<ProducaoResumo>(() => cached?.resumo ?? EMPTY_PROD_RESUMO)
  const [porClienteRaw, setPorClienteRaw] = useState<ProducaoCliente[]>(() => cached?.porCliente ?? [])
  const [tendencia7dRaw, setTendencia7dRaw] = useState<Tendencia7dItem[]>(() => cached?.tendencia7d ?? [])
  const [custoOcultoRaw, setCustoOcultoRaw] = useState<CustoOcultoResumo>(() => cached?.custoOculto ?? DEFAULT_CUSTO_OCULTO)
  const [qualidadeRaw, setQualidadeRaw] = useState<QualidadeDados | null>(() => cached?.qualidadeDados ?? null)
  const [updatedAtRaw, setUpdatedAtRaw] = useState<number | null>(() => cached?.updatedAt ?? null)
  const [loadedKey, setLoadedKey] = useState<string | null>(() => cached ? targetKey : null)
  const [refreshing, setRefreshing] = useState(false)
  const [errorRaw, setErrorRaw] = useState<string | null>(null)
  const guardRef = useRef(createRequestGuard())

  const fetchData = useCallback(async () => {
    const token = guardRef.current.next()
    setRefreshing(true)
    try {
      const qs = buildOperationalQuery({ targetDate: date, planta })
      const res = await apiFetch<{
        data: {
          resumo: ProducaoResumo
          por_cliente: ProducaoCliente[]
          tendencia_7d?: Tendencia7dItem[]
          custo_oculto?: CustoOcultoResumo
          qualidade_dados?: QualidadeDados
        }
      }>(`/indicadores/resumo${qs}`, { signal: token.signal })
      if (!token.isLatest()) return
      const next: ProducaoCacheEntry = {
        resumo: res.data.resumo || EMPTY_PROD_RESUMO,
        porCliente: res.data.por_cliente || [],
        tendencia7d: res.data.tendencia_7d || [],
        custoOculto: res.data.custo_oculto || DEFAULT_CUSTO_OCULTO,
        qualidadeDados: res.data.qualidade_dados || null,
        updatedAt: Date.now(),
      }
      saveCache(producaoCache, targetKey, next)
      setResumoRaw(next.resumo)
      setPorClienteRaw(next.porCliente)
      setTendencia7dRaw(next.tendencia7d)
      setCustoOcultoRaw(next.custoOculto)
      setQualidadeRaw(next.qualidadeDados)
      setUpdatedAtRaw(next.updatedAt)
      setErrorRaw(null)
      setLoadedKey(targetKey)
    } catch (e) {
      if (isAbortError(e) || !token.isLatest()) return
      const fallback = producaoCache.get(targetKey)
      setResumoRaw(fallback?.resumo ?? EMPTY_PROD_RESUMO)
      setPorClienteRaw(fallback?.porCliente ?? [])
      setTendencia7dRaw(fallback?.tendencia7d ?? [])
      setCustoOcultoRaw(fallback?.custoOculto ?? DEFAULT_CUSTO_OCULTO)
      setQualidadeRaw(fallback?.qualidadeDados ?? null)
      setUpdatedAtRaw(fallback?.updatedAt ?? null)
      setErrorRaw(e instanceof Error ? e.message : String(e))
      setLoadedKey(targetKey)
    } finally {
      if (token.isLatest()) {
        setRefreshing(false)
      }
    }
  }, [date, planta, targetKey])

  useEffect(() => {
    const guard = guardRef.current
    fetchData()
    const interval = setInterval(() => {
      if (!document.hidden) fetchData()
    }, AUTO_REFRESH_INTERVAL_MS)
    const onVisibilityChange = () => {
      if (!document.hidden) fetchData()
    }
    window.addEventListener('data-refresh', fetchData)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      guard.abort()
      clearInterval(interval)
      window.removeEventListener('data-refresh', fetchData)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [fetchData])

  const cachedCurrent = loadedKey === targetKey ? undefined : producaoCache.get(targetKey)
  const loading = loadedKey !== targetKey && !cachedCurrent
  const resumo = loadedKey === targetKey ? resumoRaw : cachedCurrent?.resumo ?? EMPTY_PROD_RESUMO
  const porCliente = loadedKey === targetKey ? porClienteRaw : cachedCurrent?.porCliente ?? []
  const tendencia7d = loadedKey === targetKey ? tendencia7dRaw : cachedCurrent?.tendencia7d ?? []
  const custoOculto = loadedKey === targetKey ? custoOcultoRaw : cachedCurrent?.custoOculto ?? DEFAULT_CUSTO_OCULTO
  const qualidadeDados =
    loadedKey === targetKey ? qualidadeRaw : cachedCurrent?.qualidadeDados ?? null
  const updatedAt =
    loadedKey === targetKey ? updatedAtRaw : cachedCurrent?.updatedAt ?? null
  const error = loadedKey === targetKey ? errorRaw : null

  return {
    resumo,
    porCliente,
    tendencia7d,
    custoOculto,
    qualidadeDados,
    updatedAt,
    loading,
    refreshing: !loading && refreshing,
    error,
    refetch: fetchData,
  }
}

export interface Alerta {
  id: string
  expedicao_id: string | null
  tipo: string
  mensagem: string
  lido: boolean
  created_at: string
  expedicao_diaria?: {
    cliente: string
    horario_planejado: string
  } | null
}

/* ─── Alertas Hook ─── */
export function useAlertas() {
  const [alertas, setAlertas] = useState<Alerta[]>([])

  const fetchData = useCallback(async () => {
    try {
      const res = await apiFetch<{ data: Alerta[] }>('/expedicao/alertas')
      setAlertas(res.data)
    } catch (e) {
      console.error('Alertas fetch error:', e)
    }
  }, [])

  useEffect(() => {
    const refreshVisible = () => {
      if (!document.hidden) fetchData()
    }
    refreshVisible()
    const interval = setInterval(refreshVisible, AUTO_REFRESH_INTERVAL_MS)
    window.addEventListener('alerts-updated', refreshVisible)
    window.addEventListener('data-refresh', refreshVisible)
    document.addEventListener('visibilitychange', refreshVisible)
    return () => {
      clearInterval(interval)
      window.removeEventListener('alerts-updated', refreshVisible)
      window.removeEventListener('data-refresh', refreshVisible)
      document.removeEventListener('visibilitychange', refreshVisible)
    }
  }, [fetchData])

  const marcarLido = async (id: string) => {
    await apiFetch(`/expedicao/alertas/${id}/lido`, { method: 'PUT' })
    setAlertas(prev => prev.filter(a => a.id !== id))
  }

  const marcarTodosLidos = async () => {
    await apiFetch('/expedicao/alertas/ler-todos', { method: 'PUT' })
    setAlertas([])
  }

  return { alertas, refetch: fetchData, marcarLido, marcarTodosLidos }
}

export interface EstoqueItem {
  id: string
  produto: string
  categoria: 'materia_prima' | 'produto_acabado' | 'insumo' | 'embalagem' | 'quimico'
  quantidade: number
  unidade: 'kg' | 'un' | 'pallet' | 'cx' | 'litro'
  estoque_minimo: number
  localizacao: string | null
  fornecedor: string | null
  valor_unitario: number
  planta: string
  status: 'ok' | 'baixo' | 'critico'
  updated_at: string
}

export interface EstoqueResumo {
  total_itens: number
  baixos: number
  criticos: number
  saudaveis: number
  valor_total: number
}

export interface EstoqueMovimentacao {
  id: string
  estoque_id: string
  tipo: 'entrada' | 'saida' | 'ajuste'
  quantidade: number
  observacao: string | null
  usuario: string | null
  created_at: string
}

/* ─── Estoque Hook ─── */
export function useEstoque() {
  const [itens, setItens] = useState<EstoqueItem[]>([])
  const [resumo, setResumo] = useState<EstoqueResumo>({
    total_itens: 0, baixos: 0, criticos: 0, saudaveis: 0, valor_total: 0,
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async () => {
    try {
      const [itensRes, resumoRes] = await Promise.all([
        apiFetch<{ data: EstoqueItem[] }>('/estoque/'),
        apiFetch<{ data: EstoqueResumo }>('/estoque/resumo'),
      ])
      setItens(itensRes.data)
      setResumo(resumoRes.data)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const refreshVisible = () => {
      if (!document.hidden) fetchData()
    }
    refreshVisible()
    const interval = setInterval(refreshVisible, AUTO_REFRESH_INTERVAL_MS)
    window.addEventListener('data-refresh', refreshVisible)
    document.addEventListener('visibilitychange', refreshVisible)
    return () => {
      clearInterval(interval)
      window.removeEventListener('data-refresh', refreshVisible)
      document.removeEventListener('visibilitychange', refreshVisible)
    }
  }, [fetchData])

  const criar = async (item: Omit<EstoqueItem, 'id' | 'status' | 'updated_at' | 'planta'>) => {
    await apiFetch('/estoque/', { method: 'POST', body: JSON.stringify(item) })
    triggerGlobalRefresh()
  }

  const atualizar = async (id: string, item: Partial<EstoqueItem>) => {
    await apiFetch(`/estoque/${id}`, { method: 'PUT', body: JSON.stringify(item) })
    triggerGlobalRefresh()
  }

  const movimentar = async (id: string, tipo: 'entrada' | 'saida' | 'ajuste', quantidade: number, observacao?: string) => {
    await apiFetch(`/estoque/${id}/movimentacao`, {
      method: 'POST',
      body: JSON.stringify({ tipo, quantidade, observacao }),
    })
    triggerGlobalRefresh()
  }

  const deletar = async (id: string) => {
    await apiFetch(`/estoque/${id}`, { method: 'DELETE' })
    triggerGlobalRefresh()
  }

  return { itens, resumo, loading, error, refetch: fetchData, criar, atualizar, movimentar, deletar }
}
