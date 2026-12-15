import React, { useState } from 'react'
import { useEstoque, type EstoqueItem, type EstoqueMovimentacao } from '../hooks/useData'
import FilterBar, { FilterConfig } from '../components/FilterBar'
import { apiFetch } from '../lib/supabase'
import { exportToExcel } from '../lib/exportUtils'
import { useToast } from '../contexts/ToastContext'

const CATEGORIAS: Record<string, { label: string; icon: string }> = {
  materia_prima: { label: 'Matéria-Prima', icon: '🧵' },
  produto_acabado: { label: 'Produto Acabado', icon: '🛏️' },
  insumo: { label: 'Insumo', icon: '🧴' },
  embalagem: { label: 'Embalagem', icon: '📦' },
  quimico: { label: 'Químico', icon: '⚗️' },
}

const STATUS_CFG: Record<string, { label: string; color: string }> = {
  ok: { label: 'Saudável', color: 'var(--color-status-ok)' },
  baixo: { label: 'Baixo', color: 'var(--color-status-warning)' },
  critico: { label: 'Crítico', color: 'var(--color-status-danger)' },
}

const vazio = {
  produto: '',
  categoria: 'produto_acabado' as EstoqueItem['categoria'],
  quantidade: 0,
  unidade: 'un' as EstoqueItem['unidade'],
  estoque_minimo: 0,
  localizacao: '',
  fornecedor: '',
  valor_unitario: 0,
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '0.6rem 0.75rem',
  borderRadius: '0.5rem',
  fontSize: '0.8rem',
  background: 'var(--color-surface-2)',
  border: '1px solid var(--border-subtle)',
  color: 'var(--color-text-primary)',
  outline: 'none',
}

export default function Estoque() {
  const { itens, resumo, loading, criar, atualizar, movimentar, deletar } = useEstoque()
  const [modal, setModal] = useState<'novo' | 'editar' | null>(null)
  const [categoriaFiltro, setCategoriaFiltro] = useState<string>('todas')
  const [statusFiltro, setStatusFiltro] = useState<string>('todos')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [movItem, setMovItem] = useState<EstoqueItem | null>(null)
  const [histItem, setHistItem] = useState<EstoqueItem | null>(null)
  const [historicoMov, setHistoricoMov] = useState<EstoqueMovimentacao[]>([])
  const [loadingHist, setLoadingHist] = useState(false)
  const [form, setForm] = useState(vazio)
  const [mov, setMov] = useState({
    tipo: 'entrada' as 'entrada' | 'saida' | 'ajuste',
    quantidade: 0,
    observacao: '',
  })
  const [saving, setSaving] = useState(false)
  const toast = useToast()

  const abrirNovo = () => {
    setForm(vazio)
    setEditingId(null)
    setModal('novo')
  }

  const abrirEditar = (item: EstoqueItem) => {
    setForm({
      produto: item.produto,
      categoria: item.categoria,
      quantidade: item.quantidade,
      unidade: item.unidade,
      estoque_minimo: item.estoque_minimo,
      localizacao: item.localizacao || '',
      fornecedor: item.fornecedor || '',
      valor_unitario: item.valor_unitario,
    })
    setEditingId(item.id)
    setModal('editar')
  }

  const abrirHistorico = async (item: EstoqueItem) => {
    setHistItem(item)
    setLoadingHist(true)
    try {
      const res = await apiFetch<{ data: EstoqueMovimentacao[] }>(`/estoque/${item.id}/movimentacoes`)
      setHistoricoMov(res.data || [])
    } catch {
      setHistoricoMov([])
    } finally {
      setLoadingHist(false)
    }
  }

  const salvar = async () => {
    if (!form.produto.trim()) return
    setSaving(true)
    try {
      if (modal === 'editar' && editingId) {
        await atualizar(editingId, form)
        toast.success('Item atualizado', `${form.produto} salvo com sucesso.`)
      } else {
        await criar(form)
        toast.success('Item cadastrado', `${form.produto} adicionado ao inventário.`)
      }
      setModal(null)
    } catch (e) {
      toast.error('Erro ao salvar item', e instanceof Error ? e.message : 'Tente novamente.')
    } finally {
      setSaving(false)
    }
  }

  const handleExcluir = async (item: EstoqueItem) => {
    const ok = await toast.confirm({
      title: 'Excluir Item de Estoque',
      message: `Tem certeza que deseja remover "${item.produto}" e todo o histórico de movimentações associado?`,
      confirmLabel: 'Excluir Item',
      danger: true,
    })
    if (!ok) return
    try {
      await deletar(item.id)
      toast.success('Item removido', `${item.produto} foi excluído do estoque.`)
    } catch (e) {
      toast.error('Falha ao excluir', e instanceof Error ? e.message : 'Verifique sua permissão.')
    }
  }

  const filterConfigs: FilterConfig[] = [
    {
      key: 'status',
      label: 'Status',
      value: statusFiltro,
      onChange: setStatusFiltro,
      options: [
        { value: 'todos', label: 'Todos' },
        { value: 'ok', label: 'Saudável' },
        { value: 'baixo', label: 'Baixo' },
        { value: 'critico', label: 'Crítico' },
      ],
    },
    {
      key: 'categoria',
      label: 'Categoria',
      value: categoriaFiltro,
      onChange: setCategoriaFiltro,
      options: [
        { value: 'todas', label: 'Todas as Categorias' },
        ...Object.entries(CATEGORIAS).map(([k, v]) => ({
          value: k,
          label: `${v.icon} ${v.label}`,
        })),
      ],
    },
  ]

  const filteredItens = itens.filter(i => {
    if (categoriaFiltro !== 'todas' && i.categoria !== categoriaFiltro) return false
    if (statusFiltro !== 'todos' && i.status !== statusFiltro) return false
    return true
  })

  return (
    <div className="space-y-5 sm:space-y-6" style={{ animation: 'var(--animate-in)' }} id="estoque-view">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold m-0" style={{ color: 'var(--color-text-primary)' }}>
            Gestão de Estoque & Insumos
          </h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
            Controle de enxoval, químicos de lavagem e embalagens com trilha de auditoria
          </p>
        </div>

        <div className="w-full sm:w-auto flex items-center gap-2">
          <button
            onClick={() => {
              exportToExcel(
                filteredItens.map(i => ({
                  Produto: i.produto,
                  Categoria: CATEGORIAS[i.categoria]?.label || i.categoria,
                  Status: STATUS_CFG[i.status]?.label || i.status,
                  Quantidade: i.quantidade,
                  Unidade: i.unidade,
                  Estoque_Minimo: i.estoque_minimo,
                  Localizacao: i.localizacao || '',
                  Fornecedor: i.fornecedor || '',
                  Valor_Total_BRL: +(i.quantidade * i.valor_unitario).toFixed(2),
                })),
                'inventario_estoque_elis.xlsx',
                'Estoque'
              )
              toast.info('Inventário exportado', 'Arquivo inventario_estoque_elis.xlsx baixado.')
            }}
            className="flex-1 sm:flex-initial justify-center px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap"
            style={{
              background: 'var(--color-surface-2)',
              color: 'var(--color-text-secondary)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            📊 Exportar .xlsx
          </button>

          <button
            onClick={abrirNovo}
            className="flex-1 sm:flex-initial justify-center px-4 py-2 rounded-lg text-xs font-bold text-white transition-transform hover:scale-105 whitespace-nowrap"
            style={{ background: 'var(--color-elis-teal)', boxShadow: '0 4px 10px rgba(0,155,152,0.3)' }}
          >
            + Novo Item
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
        <EstoqueKPI icon="📦" label="Itens Cadastrados" value={String(resumo.total_itens)} sub={`${resumo.saudaveis} saudáveis`} />
        <EstoqueKPI
          icon="💰"
          label="Valor em Estoque"
          value={`R$ ${resumo.valor_total.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
          sub="capital alocado na planta"
        />
        <EstoqueKPI
          icon="🟡"
          label="Abaixo do Mínimo"
          value={String(resumo.baixos)}
          sub="programar reposição"
          accent="var(--color-status-warning)"
        />
        <EstoqueKPI
          icon="🔴"
          label="Nível Crítico"
          value={String(resumo.criticos)}
          sub="ação imediata (risco parada)"
          accent="var(--color-status-danger)"
        />
      </div>

      {/* Inventory: Mobile Operational Cards (<md) + Desktop Table (>=md) */}
      <div className="card-glass overflow-hidden">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-3.5 sm:p-4 border-b border-white/5 gap-3">
          <h3 className="text-sm font-semibold m-0" style={{ color: 'var(--color-text-secondary)' }}>
            📋 Inventário Ativo da Planta CNN
          </h3>
          <FilterBar filters={filterConfigs} />
        </div>

        {/* MOBILE CARD VIEW (< 768px) */}
        <div className="md:hidden divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
          {loading ? (
            <div className="text-center py-8 text-xs" style={{ color: 'var(--color-text-muted)' }}>
              Carregando inventário...
            </div>
          ) : filteredItens.length === 0 ? (
            <div className="text-center py-8 text-xs px-4" style={{ color: 'var(--color-text-muted)' }}>
              Nenhum item encontrado para os filtros aplicados.
            </div>
          ) : (
            filteredItens.map(item => {
              const cfg = STATUS_CFG[item.status] || STATUS_CFG.ok
              const pct = item.estoque_minimo > 0 ? Math.min(100, (item.quantidade / item.estoque_minimo) * 100) : 100
              return (
                <div key={item.id} className="p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-sm leading-snug" style={{ color: 'var(--color-text-primary)' }}>
                        {item.produto}
                      </p>
                      <p className="text-[11px] mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
                        {CATEGORIAS[item.categoria]?.icon} {CATEGORIAS[item.categoria]?.label || item.categoria}
                        {item.localizacao ? ` • ${item.localizacao}` : ''}
                      </p>
                    </div>
                    <span
                      className="px-2 py-1 rounded text-[10px] font-bold uppercase tracking-wider shrink-0"
                      style={{ background: `${cfg.color}22`, color: cfg.color }}
                    >
                      {cfg.label}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl text-center" style={{ background: 'var(--color-surface-2)' }}>
                    <div>
                      <span className="text-[10px] uppercase block" style={{ color: 'var(--color-text-muted)' }}>Saldo</span>
                      <strong className="font-mono text-xs">
                        {Number(item.quantidade).toLocaleString('pt-BR')} {item.unidade}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase block" style={{ color: 'var(--color-text-muted)' }}>Mínimo</span>
                      <strong className="font-mono text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                        {Number(item.estoque_minimo).toLocaleString('pt-BR')}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase block" style={{ color: 'var(--color-text-muted)' }}>Valor Total</span>
                      <strong className="font-mono text-xs">
                        R$ {(item.quantidade * item.valor_unitario).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}
                      </strong>
                    </div>
                  </div>

                  <div className="progress-track" style={{ height: '10px' }}>
                    <div
                      className="progress-fill"
                      style={{
                        width: `${pct}%`,
                        height: '100%',
                        fontSize: '8px',
                        borderRadius: '5px',
                        background:
                          pct <= 50
                            ? 'var(--color-status-danger)'
                            : pct < 100
                            ? 'var(--color-status-warning)'
                            : 'var(--color-status-ok)',
                      }}
                    />
                  </div>

                  <div className="flex items-center gap-1.5 pt-0.5">
                    <button
                      onClick={() => {
                        setMovItem(item)
                        setMov({ tipo: 'entrada', quantidade: 0, observacao: '' })
                      }}
                      className="flex-1 py-2 rounded-lg text-xs font-bold"
                      style={{
                        background: 'var(--color-surface-3)',
                        border: '1px solid var(--border-subtle)',
                        color: 'var(--color-elis-teal)',
                      }}
                    >
                      ⟲ Movimentar
                    </button>
                    <button
                      onClick={() => abrirHistorico(item)}
                      className="px-3 py-2 rounded-lg text-xs font-bold"
                      style={{
                        background: 'var(--color-surface-3)',
                        border: '1px solid var(--border-subtle)',
                        color: 'var(--color-text-secondary)',
                      }}
                      title="Auditoria"
                    >
                      📜
                    </button>
                    <button
                      onClick={() => abrirEditar(item)}
                      className="px-3 py-2 rounded-lg text-xs font-bold"
                      style={{
                        background: 'var(--color-surface-3)',
                        border: '1px solid var(--border-subtle)',
                        color: 'var(--color-text-secondary)',
                      }}
                      title="Editar"
                    >
                      ✏️
                    </button>
                    <button
                      onClick={() => handleExcluir(item)}
                      className="px-3 py-2 rounded-lg text-xs font-bold"
                      style={{
                        background: 'var(--color-surface-3)',
                        border: '1px solid var(--border-subtle)',
                        color: 'var(--color-status-danger)',
                      }}
                      title="Excluir"
                    >
                      🗑️
                    </button>
                  </div>
                </div>
              )
            })
          )}
        </div>

        {/* DESKTOP TABLE VIEW (>= 768px) */}
        <div className="hidden md:block overflow-auto" style={{ maxHeight: '55vh' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Status</th>
                <th>Produto</th>
                <th>Categoria</th>
                <th>Saldo</th>
                <th>Mínimo</th>
                <th>Cobertura</th>
                <th>Localização</th>
                <th>Valor (R$)</th>
                <th className="text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={9} className="text-center py-8 text-[var(--color-text-muted)]">
                    Carregando inventário...
                  </td>
                </tr>
              ) : filteredItens.length === 0 ? (
                <tr>
                  <td colSpan={9} className="text-center py-8 text-[var(--color-text-muted)]">
                    Nenhum item encontrado para os filtros aplicados.
                  </td>
                </tr>
              ) : (
                filteredItens.map(item => {
                  const cfg = STATUS_CFG[item.status] || STATUS_CFG.ok
                  const pct =
                    item.estoque_minimo > 0 ? Math.min(100, (item.quantidade / item.estoque_minimo) * 100) : 100
                  return (
                    <tr key={item.id}>
                      <td>
                        <span
                          className="px-2 py-1 rounded text-[10px] font-bold uppercase tracking-wider"
                          style={{ background: `${cfg.color}22`, color: cfg.color }}
                        >
                          {cfg.label}
                        </span>
                      </td>
                      <td className="font-medium">{item.produto}</td>
                      <td className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                        {CATEGORIAS[item.categoria]?.icon} {CATEGORIAS[item.categoria]?.label || item.categoria}
                      </td>
                      <td className="font-mono">
                        {Number(item.quantidade).toLocaleString('pt-BR')} {item.unidade}
                      </td>
                      <td className="font-mono" style={{ color: 'var(--color-text-muted)' }}>
                        {Number(item.estoque_minimo).toLocaleString('pt-BR')}
                      </td>
                      <td style={{ minWidth: '110px' }}>
                        <div className="progress-track" style={{ height: '14px' }}>
                          <div
                            className="progress-fill"
                            style={{
                              width: `${pct}%`,
                              height: '100%',
                              fontSize: '8px',
                              borderRadius: '7px',
                              background:
                                pct <= 50
                                  ? 'var(--color-status-danger)'
                                  : pct < 100
                                  ? 'var(--color-status-warning)'
                                  : 'var(--color-status-ok)',
                            }}
                          />
                        </div>
                      </td>
                      <td className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                        {item.localizacao || '—'}
                      </td>
                      <td className="font-mono">
                        {(item.quantidade * item.valor_unitario).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                      </td>
                      <td>
                        <div className="flex gap-1 justify-end">
                          <button
                            onClick={() => {
                              setMovItem(item)
                              setMov({ tipo: 'entrada', quantidade: 0, observacao: '' })
                            }}
                            className="px-2 py-1 rounded text-[10px] font-bold whitespace-nowrap"
                            style={{
                              background: 'var(--color-surface-3)',
                              border: '1px solid var(--border-subtle)',
                              color: 'var(--color-elis-teal)',
                            }}
                            title="Registrar entrada, saída ou ajuste"
                          >
                            ⟲ Mov.
                          </button>
                          <button
                            onClick={() => abrirHistorico(item)}
                            className="px-2 py-1 rounded text-[10px] font-bold"
                            style={{
                              background: 'var(--color-surface-3)',
                              border: '1px solid var(--border-subtle)',
                              color: 'var(--color-text-secondary)',
                            }}
                            title="Ver histórico auditável de movimentações"
                          >
                            📜
                          </button>
                          <button
                            onClick={() => abrirEditar(item)}
                            className="px-2 py-1 rounded text-[10px] font-bold"
                            style={{
                              background: 'var(--color-surface-3)',
                              border: '1px solid var(--border-subtle)',
                              color: 'var(--color-text-secondary)',
                            }}
                            title="Editar item"
                          >
                            ✏️
                          </button>
                          <button
                            onClick={() => handleExcluir(item)}
                            className="px-2 py-1 rounded text-[10px] font-bold"
                            style={{
                              background: 'var(--color-surface-3)',
                              border: '1px solid var(--border-subtle)',
                              color: 'var(--color-status-danger)',
                            }}
                            title="Excluir item"
                          >
                            🗑️
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal: Novo/Editar item */}
      {modal && (
        <ModalOverlay onClose={() => setModal(null)} title={modal === 'novo' ? '➕ Novo Item de Estoque' : '✏️ Editar Item'}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Produto *" className="sm:col-span-2">
              <input
                style={inputStyle}
                value={form.produto}
                onChange={e => setForm({ ...form, produto: e.target.value })}
                placeholder="Ex: Lençol Hospitalar 1.80x2.60"
              />
            </Field>
            <Field label="Categoria">
              <select
                style={inputStyle}
                value={form.categoria}
                onChange={e => setForm({ ...form, categoria: e.target.value as EstoqueItem['categoria'] })}
              >
                {Object.entries(CATEGORIAS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.icon} {v.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Unidade">
              <select
                style={inputStyle}
                value={form.unidade}
                onChange={e => setForm({ ...form, unidade: e.target.value as EstoqueItem['unidade'] })}
              >
                {['kg', 'un', 'pallet', 'cx', 'litro'].map(u => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Quantidade atual">
              <input
                type="number"
                min={0}
                style={inputStyle}
                value={form.quantidade}
                onChange={e => setForm({ ...form, quantidade: Number(e.target.value) })}
              />
            </Field>
            <Field label="Estoque mínimo (alerta)">
              <input
                type="number"
                min={0}
                style={inputStyle}
                value={form.estoque_minimo}
                onChange={e => setForm({ ...form, estoque_minimo: Number(e.target.value) })}
              />
            </Field>
            <Field label="Valor unitário (R$)">
              <input
                type="number"
                min={0}
                step="0.01"
                style={inputStyle}
                value={form.valor_unitario}
                onChange={e => setForm({ ...form, valor_unitario: Number(e.target.value) })}
              />
            </Field>
            <Field label="Localização">
              <input
                style={inputStyle}
                value={form.localizacao}
                onChange={e => setForm({ ...form, localizacao: e.target.value })}
                placeholder="Almox. A - Rack 1"
              />
            </Field>
            <Field label="Fornecedor" className="sm:col-span-2">
              <input
                style={inputStyle}
                value={form.fornecedor}
                onChange={e => setForm({ ...form, fornecedor: e.target.value })}
              />
            </Field>
          </div>
          <div className="flex justify-end gap-2 mt-5">
            <button
              className="px-4 py-2 rounded-lg text-xs font-semibold"
              style={{ background: 'var(--color-surface-3)', color: 'var(--color-text-secondary)' }}
              onClick={() => setModal(null)}
            >
              Cancelar
            </button>
            <button
              className="px-5 py-2 rounded-lg text-xs font-bold text-white transition-all hover:opacity-90 disabled:opacity-50"
              style={{ background: 'var(--color-elis-teal)' }}
              disabled={saving || !form.produto.trim()}
              onClick={salvar}
            >
              {saving ? 'Salvando...' : 'Salvar Item'}
            </button>
          </div>
        </ModalOverlay>
      )}

      {/* Modal: Movimentação */}
      {movItem && (
        <ModalOverlay onClose={() => setMovItem(null)} title={`⟲ Movimentar: ${movItem.produto}`}>
          <div className="space-y-3.5">
            <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
              Saldo atual: <strong style={{ color: 'var(--color-text-primary)' }}>{movItem.quantidade} {movItem.unidade}</strong>
            </p>
            <div className="grid grid-cols-3 gap-2">
              {(['entrada', 'saida', 'ajuste'] as const).map(t => (
                <button
                  key={t}
                  onClick={() =>
                    setMov({
                      ...mov,
                      tipo: t,
                      quantidade: t === 'ajuste' ? movItem.quantidade : 0,
                    })
                  }
                  className="px-3 py-2 rounded-lg text-xs font-bold transition-colors"
                  style={{
                    background: mov.tipo === t ? 'var(--color-elis-teal)' : 'var(--color-surface-3)',
                    color: mov.tipo === t ? 'white' : 'var(--color-text-secondary)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  {t === 'entrada' ? '📥 Entrada (+)' : t === 'saida' ? '📤 Saída (-)' : '⚙️ Ajuste (=)'}
                </button>
              ))}
            </div>
            <Field label={mov.tipo === 'ajuste' ? `Novo Saldo Auditado (${movItem.unidade}) *` : `Quantidade (${movItem.unidade}) *`}>
              <input
                type="number"
                min={mov.tipo === 'ajuste' ? 0 : 1}
                style={inputStyle}
                value={mov.tipo === 'ajuste' ? mov.quantidade : mov.quantidade || ''}
                onChange={e => setMov({ ...mov, quantidade: Number(e.target.value) })}
              />
            </Field>
            <Field label="Observação / Motivo">
              <input
                style={inputStyle}
                value={mov.observacao}
                onChange={e => setMov({ ...mov, observacao: e.target.value })}
                placeholder="Ex: Recebimento NF / Baixa turno / Contagem cíclica"
              />
            </Field>
          </div>
          <div className="flex justify-end gap-2 mt-5">
            <button
              className="px-4 py-2 rounded-lg text-xs font-semibold"
              style={{ background: 'var(--color-surface-3)', color: 'var(--color-text-secondary)' }}
              onClick={() => setMovItem(null)}
            >
              Cancelar
            </button>
            <button
              className="px-5 py-2 rounded-lg text-xs font-bold text-white transition-all hover:opacity-90 disabled:opacity-50"
              style={{ background: 'var(--color-elis-teal)' }}
              disabled={saving || (mov.tipo !== 'ajuste' && mov.quantidade <= 0) || mov.quantidade < 0}
              onClick={async () => {
                setSaving(true)
                try {
                  await movimentar(movItem.id, mov.tipo, mov.quantidade, mov.observacao || undefined)
                  toast.success(
                    'Movimentação registrada!',
                    `${movItem.produto} atualizado na trilha de auditoria.`
                  )
                  setMovItem(null)
                } catch (e) {
                  toast.error('Erro na movimentação', e instanceof Error ? e.message : 'Tente novamente.')
                } finally {
                  setSaving(false)
                }
              }}
            >
              {saving ? 'Confirmando...' : 'Confirmar Movimentação'}
            </button>
          </div>
        </ModalOverlay>
      )}

      {/* Modal: Trilha de Auditoria de Movimentações */}
      {histItem && (
        <ModalOverlay onClose={() => setHistItem(null)} title={`📜 Auditoria: ${histItem.produto}`}>
          {loadingHist ? (
            <div className="py-8 text-center text-xs" style={{ color: 'var(--color-text-muted)' }}>
              Carregando histórico de movimentações...
            </div>
          ) : historicoMov.length === 0 ? (
            <div className="py-8 text-center text-xs" style={{ color: 'var(--color-text-muted)' }}>
              Nenhuma movimentação registrada para este item.
            </div>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {historicoMov.map(m => (
                <div
                  key={m.id}
                  className="p-3 rounded-lg text-xs flex items-center justify-between gap-3"
                  style={{ background: 'var(--color-surface-2)', border: '1px solid var(--border-subtle)' }}
                >
                  <div>
                    <span
                      className="font-bold uppercase text-[10px] px-2 py-0.5 rounded mr-2"
                      style={{
                        background:
                          m.tipo === 'entrada'
                            ? 'rgba(16,185,129,0.15)'
                            : m.tipo === 'saida'
                            ? 'rgba(239,68,68,0.15)'
                            : 'rgba(59,130,246,0.15)',
                        color:
                          m.tipo === 'entrada'
                            ? 'var(--color-status-ok)'
                            : m.tipo === 'saida'
                            ? 'var(--color-status-danger)'
                            : 'var(--color-status-info)',
                      }}
                    >
                      {m.tipo}
                    </span>
                    <strong className="font-mono">{m.quantidade} {histItem.unidade}</strong>
                    {m.observacao && (
                      <p className="text-[11px] mt-1" style={{ color: 'var(--color-text-secondary)' }}>
                        {m.observacao}
                      </p>
                    )}
                  </div>
                  <div className="text-right text-[10px] font-mono shrink-0" style={{ color: 'var(--color-text-muted)' }}>
                    <div>{new Date(m.created_at).toLocaleDateString('pt-BR')}</div>
                    <div>{m.usuario || 'sistema'}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </ModalOverlay>
      )}
    </div>
  )
}

function EstoqueKPI({ icon, label, value, sub, accent }: { icon: string; label: string; value: string; sub: string; accent?: string }) {
  return (
    <div className="card-glass p-3.5 sm:p-4 rounded-xl min-w-0">
      <div className="flex items-center gap-1.5 sm:gap-2 mb-1.5 sm:mb-2">
        <span className="text-base sm:text-lg shrink-0">{icon}</span>
        <span className="text-[11px] sm:text-xs font-medium truncate" style={{ color: 'var(--color-text-muted)' }}>
          {label}
        </span>
      </div>
      <p className="font-mono text-base sm:text-xl font-bold break-words leading-tight" style={{ color: accent || 'var(--color-text-primary)' }}>
        {value}
      </p>
      <p className="text-[11px] sm:text-xs mt-1 leading-snug" style={{ color: 'var(--color-text-muted)' }}>
        {sub}
      </p>
    </div>
  )
}

function Field({ label, children, className = '' }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="block text-[10px] font-bold mb-1 uppercase tracking-wider" style={{ color: 'var(--color-text-muted)' }}>
        {label}
      </span>
      {children}
    </label>
  )
}

function ModalOverlay({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="kpi-modal-overlay" onClick={onClose}>
      <div className="kpi-modal-container" style={{ maxWidth: '520px' }} onClick={e => e.stopPropagation()}>
        <div className="kpi-modal-header">
          <h3>{title}</h3>
          <button className="modal-close-btn" onClick={onClose} aria-label="Fechar">
            ✕
          </button>
        </div>
        <div className="kpi-modal-body">{children}</div>
      </div>
    </div>
  )
}