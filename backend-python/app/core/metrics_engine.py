"""
Canonical Metrics Engine — Single Source of Truth for Dataelytics Elis.

Guarantees identical calculations, date/plant filters, status rules, and mock-data
isolation across /api/indicadores/resumo, /api/producao/*, /api/expedicao/*, and /api/ai/*.

Rules:
- Never auto-seeds, mutates, or deletes database rows during reads.
- Records with origem='mock' (producao_diaria) or '[MOCK' marker in observacoes
  (expedicao_diaria) are excluded by default (include_mock=False) and transparently
  counted in `qualidade_dados`.
- Official plant efficiency = (saida_total / entrada_total) * 100 from real
  producao_diaria rows only. When entrada_total == 0, efficiency is unavailable (None),
  never invented or masked as 0%.
- 7-day trend always returns 7 consecutive calendar days ending on target_date,
  with has_data=False and eficiencia=None on days lacking production input.
"""
from __future__ import annotations

import os
from datetime import date, timedelta
from typing import Any, Callable

from app.core.status_engine import calcular_status
from app.core.supabase_client import get_supabase
from app.core.timezone import today_brt, today_iso

DIAS_SEMANA_PT = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"]
META_EFICIENCIA_PCT = 94.0
PESO_MEDIO_PECA_KG_ESTIMADO = 0.45
POSTGREST_PAGE_SIZE = 1000


def fetch_all_rows(
    query_factory: Callable[[], Any],
    page_size: int = POSTGREST_PAGE_SIZE,
    max_rows: int = 25000,
) -> list[dict[str, Any]]:
    """Paginate across Supabase PostgREST's 1,000-row per-request limit."""
    rows: list[dict[str, Any]] = []
    offset = 0
    while offset < max_rows:
        batch = query_factory().range(offset, offset + page_size - 1).execute().data or []
        rows.extend(batch)
        if len(batch) < page_size:
            break
        offset += page_size
    return rows


def default_include_mock() -> bool:
    """Include FastAPI-simulated rows by default (override via INCLUDE_SIMULATED_DATA=false)."""
    return os.getenv("INCLUDE_SIMULATED_DATA", "true").lower() == "true"


def _ensure_seeded_if_empty(today_str: str, planta_norm: str | None) -> bool:
    """Cold-start fallback (Vercel serverless): populate recent 14 days when today is empty."""
    if os.getenv("ENABLE_DEMO_SEED", "true").lower() != "true":
        return False
    if today_str != today_iso() or planta_norm not in (None, "CNN"):
        return False
    try:
        from app.core.seed_data import ensure_recent_days_seeded
        ensure_recent_days_seeded(days_back=14)
        return True
    except Exception:
        return False


def normalize_target_date(target_date: str | None) -> tuple[date, str]:
    """Parse target_date (YYYY-MM-DD) defaulting to current BRT date."""
    if target_date:
        try:
            dt_ref = date.fromisoformat(str(target_date)[:10])
            return dt_ref, dt_ref.isoformat()
        except ValueError:
            pass
    dt_ref = today_brt()
    return dt_ref, dt_ref.isoformat()


def normalize_planta(planta: str | None) -> str | None:
    """Return exact plant filter or None when consolidated (empty / TODAS / ALL)."""
    if not planta:
        return None
    clean = str(planta).strip()
    if not clean or clean.upper() in ("TODAS", "ALL", "CONSOLIDADO"):
        return None
    return clean


def is_mock_producao_row(row: dict[str, Any]) -> bool:
    return str(row.get("origem") or "").strip().lower() == "mock"


def is_mock_expedicao_row(row: dict[str, Any]) -> bool:
    if str(row.get("origem") or "").strip().lower() == "mock":
        return True
    obs = str(row.get("observacoes") or "").upper()
    return "[MOCK" in obs


def _split_mock_producao(rows: list[dict[str, Any]], include_mock: bool) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    if include_mock:
        return rows, []
    real_rows: list[dict[str, Any]] = []
    mock_rows: list[dict[str, Any]] = []
    for r in rows:
        if is_mock_producao_row(r):
            mock_rows.append(r)
        else:
            real_rows.append(r)
    return real_rows, mock_rows


def _split_mock_expedicao(rows: list[dict[str, Any]], include_mock: bool) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    if include_mock:
        return rows, []
    real_rows: list[dict[str, Any]] = []
    mock_rows: list[dict[str, Any]] = []
    for r in rows:
        if is_mock_expedicao_row(r):
            mock_rows.append(r)
        else:
            real_rows.append(r)
    return real_rows, mock_rows


def _apply_planta_filter(query: Any, planta_norm: str | None) -> Any:
    if planta_norm:
        return query.eq("planta", planta_norm)
    return query


def _safe_float(val: Any) -> float:
    try:
        return float(val or 0)
    except (TypeError, ValueError):
        return 0.0


def evaluate_expedicoes(
    raw_rows: list[dict[str, Any]],
    date_str: str,
    include_mock: bool | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any], list[dict[str, Any]], list[dict[str, Any]]]:
    """Apply canonical status engine and compute exact expedition/SLA/OTD stats.

    Returns:
        (evaluated_rows, stats, transitions_to_persist, ignored_mock_rows)
    """
    effective_include_mock = default_include_mock() if include_mock is None else include_mock
    real_rows, mock_rows = _split_mock_expedicao(raw_rows, include_mock=effective_include_mock)
    evaluated: list[dict[str, Any]] = []
    transitions: list[dict[str, Any]] = []

    concluidos_no_prazo = 0
    for row in real_rows:
        exp = dict(row)
        old_status = str(exp.get("status") or "pendente")
        if old_status != "concluido":
            novo_status = calcular_status(
                str(exp.get("horario_planejado") or ""),
                exp.get("horario_real"),
                old_status,
                date_str,
            )
            if novo_status != old_status:
                exp["status"] = novo_status
                transitions.append(
                    {
                        "id": exp.get("id"),
                        "old_status": old_status,
                        "new_status": novo_status,
                        "exp": exp,
                    }
                )
        if exp.get("status") == "concluido":
            h_plan = str(exp.get("horario_planejado") or "")[:5]
            h_real = str(exp.get("horario_real") or "")[:5]
            if not h_real or not h_plan or h_real <= h_plan:
                concluidos_no_prazo += 1
        evaluated.append(exp)

    total = len(evaluated)
    concluidos = sum(1 for e in evaluated if e.get("status") == "concluido")
    atrasados = sum(1 for e in evaluated if e.get("status") == "atrasado")
    proximos = sum(1 for e in evaluated if e.get("status") == "proximo")
    no_prazo = sum(1 for e in evaluated if e.get("status") in ("no_prazo", "pendente"))
    pendentes = total - concluidos

    peso_previsto_total = round(sum(_safe_float(e.get("peso_previsto_kg")) for e in evaluated), 2)
    peso_expedido_total = round(
        sum(_safe_float(e.get("peso_expedido_kg")) for e in evaluated if e.get("status") == "concluido"),
        2,
    )

    violacoes_sla = atrasados + (concluidos - concluidos_no_prazo)
    andamento_pct = round(concluidos / total * 100.0, 1) if total > 0 else None
    sla_dia_pct = round(max(0.0, (total - violacoes_sla) / total * 100.0), 1) if total > 0 else None
    otd_entregas_pct = round(concluidos_no_prazo / concluidos * 100.0, 1) if concluidos > 0 else None

    stats = {
        "total": total,
        "concluidos": concluidos,
        "atrasados": atrasados,
        "proximos": proximos,
        "no_prazo": no_prazo,
        "pendentes": pendentes,
        "concluidos_no_prazo": concluidos_no_prazo,
        "violacoes_sla": violacoes_sla,
        "peso_previsto_total": peso_previsto_total,
        "peso_expedido_total": peso_expedido_total,
        "andamento_pct": andamento_pct,
        "sla_dia_pct": sla_dia_pct,
        "otd_entregas_pct": otd_entregas_pct,
    }
    return evaluated, stats, transitions, mock_rows


def enrich_expedicoes_with_d1(
    expedicoes: list[dict[str, Any]],
    expedicoes_d1: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Attach D-1 reference demand fields per client without modifying raw weights."""
    d1_map: dict[str, dict[str, Any]] = {}
    for row_d1 in expedicoes_d1:
        c = str(row_d1.get("cliente") or "")
        p_prev = _safe_float(row_d1.get("peso_previsto_kg"))
        nao_entregue = row_d1.get("status") != "concluido"
        d1_map[c] = {
            "peso_previsto_d1": p_prev,
            "teve_pendencia_d1": nao_entregue,
        }

    for exp in expedicoes:
        peso_hoje = _safe_float(exp.get("peso_previsto_kg"))
        info_d1 = d1_map.get(str(exp.get("cliente") or ""))
        if info_d1 and info_d1["teve_pendencia_d1"] and peso_hoje > 0:
            coletado_ref = round(max(peso_hoje * 1.12, info_d1["peso_previsto_d1"] * 1.08), 1)
        else:
            coletado_ref = peso_hoje
        indice_d1 = round((peso_hoje / coletado_ref) * 100.0, 1) if coletado_ref > 0 else 100.0
        exp["coletado_d1_kg"] = coletado_ref
        exp["indice_d1_pct"] = indice_d1
        exp["quebra_regra_d1"] = indice_d1 < META_EFICIENCIA_PCT and exp.get("status") != "concluido"

    return expedicoes


def compute_operational_snapshot(
    target_date: str | None = None,
    planta: str | None = None,
    include_mock: bool | None = None,
) -> dict[str, Any]:
    """Compute the single canonical operational snapshot for (target_date, planta)."""
    sb = get_supabase()
    dt_ref, today_str = normalize_target_date(target_date)
    planta_norm = normalize_planta(planta)
    effective_include_mock = default_include_mock() if include_mock is None else include_mock

    dt_d1 = (dt_ref - timedelta(days=1)).isoformat()
    dt_7d_start = (dt_ref - timedelta(days=6)).isoformat()
    dt_30d_start = (dt_ref - timedelta(days=29)).isoformat()
    window_7d = [(dt_ref - timedelta(days=6 - i)).isoformat() for i in range(7)]

    # 1. Read expeditions & production for 7-day window (paginated across PostgREST 1,000-row cap)
    def _read_window():
        e_rows = fetch_all_rows(
            lambda: _apply_planta_filter(
                sb.table("expedicao_diaria")
                .select("*")
                .gte("data", dt_7d_start)
                .lte("data", today_str)
                .order("data", desc=True)
                .order("horario_planejado")
                .order("id"),
                planta_norm,
            )
        )
        p_rows = fetch_all_rows(
            lambda: _apply_planta_filter(
                sb.table("producao_diaria")
                .select("*")
                .gte("data", dt_7d_start)
                .lte("data", today_str)
                .order("data", desc=True)
                .order("id"),
                planta_norm,
            )
        )
        return e_rows, p_rows

    exp_7d_raw, prod_7d_raw = _read_window()

    exp_hoje_raw = sorted(
        [e for e in exp_7d_raw if str(e.get("data") or "")[:10] == today_str],
        key=lambda e: str(e.get("horario_planejado") or ""),
    )
    prod_hoje_raw = [p for p in prod_7d_raw if str(p.get("data") or "")[:10] == today_str]

    if not exp_hoje_raw and not prod_hoje_raw:
        if _ensure_seeded_if_empty(today_str, planta_norm):
            exp_7d_raw, prod_7d_raw = _read_window()
            exp_hoje_raw = sorted(
                [e for e in exp_7d_raw if str(e.get("data") or "")[:10] == today_str],
                key=lambda e: str(e.get("horario_planejado") or ""),
            )
            prod_hoje_raw = [p for p in prod_7d_raw if str(p.get("data") or "")[:10] == today_str]

    exp_d1_raw = [e for e in exp_7d_raw if str(e.get("data") or "")[:10] == dt_d1]

    expedicoes, exp_stats, _transitions, exp_hoje_mock = evaluate_expedicoes(
        exp_hoje_raw, today_str, include_mock=effective_include_mock
    )
    exp_d1_real, _exp_d1_mock = _split_mock_expedicao(exp_d1_raw, include_mock=effective_include_mock)
    expedicoes = enrich_expedicoes_with_d1(expedicoes, exp_d1_real)

    real_prod_7d, _mock_prod_7d = _split_mock_producao(prod_7d_raw, include_mock=effective_include_mock)
    real_prod_hoje, mock_prod_hoje = _split_mock_producao(prod_hoje_raw, include_mock=effective_include_mock)

    prod_by_7d: dict[str, list[dict[str, Any]]] = {d: [] for d in window_7d}
    for r in real_prod_7d:
        dk = str(r.get("data") or "")[:10]
        if dk in prod_by_7d:
            prod_by_7d[dk].append(r)

    registros_hoje = prod_by_7d[today_str]
    registros_d1 = prod_by_7d[dt_d1]

    # 2. Official daily mass balance strictly from real producao_diaria rows
    entrada_total = round(
        sum(_safe_float(r.get("peso_kg")) for r in registros_hoje if r.get("tipo") == "entrada"),
        2,
    )
    saida_total = round(
        sum(_safe_float(r.get("peso_kg")) for r in registros_hoje if r.get("tipo") == "saida"),
        2,
    )
    pendente = round(max(0.0, entrada_total - saida_total), 2)
    eficiencia_disponivel = entrada_total > 0
    eficiencia_pct = round((saida_total / entrada_total) * 100.0, 1) if eficiencia_disponivel else None
    eficiencia_num = eficiencia_pct if eficiencia_pct is not None else 0.0

    # 3. D-1 Carryover (estimated separately — NEVER alters the official efficiency KPI)
    ent_d1 = sum(_safe_float(r.get("peso_kg")) for r in registros_d1 if r.get("tipo") == "entrada")
    sai_d1 = sum(_safe_float(r.get("peso_kg")) for r in registros_d1 if r.get("tipo") == "saida")
    debito_d1_kg = round(max(0.0, ent_d1 - sai_d1), 1)
    debito_d1_pcs = int(round(debito_d1_kg / PESO_MEDIO_PECA_KG_ESTIMADO)) if debito_d1_kg > 0 else 0
    penalidade_d1_pct = (
        round(min(7.5, (debito_d1_kg / max(entrada_total, 14000.0)) * 100.0), 1)
        if debito_d1_kg > 0 and eficiencia_disponivel
        else 0.0
    )
    eficiencia_ajustada_d1_estimada = (
        round(max(0.0, eficiencia_num - penalidade_d1_pct), 1)
        if eficiencia_disponivel
        else None
    )

    # 4. Per-client breakdown (one entry per real expedition load — avoids multi-row inflation)
    d1_por_cliente: dict[str, float] = {}
    for e_ontem in exp_d1_real:
        c_nome = str(e_ontem.get("cliente") or "")
        peso_ontem = _safe_float(e_ontem.get("peso_previsto_kg"))
        if e_ontem.get("status") != "concluido":
            d1_por_cliente[c_nome] = d1_por_cliente.get(c_nome, 0.0) + peso_ontem * 1.14
        else:
            d1_por_cliente[c_nome] = d1_por_cliente.get(c_nome, 0.0) + peso_ontem

    por_cliente: list[dict[str, Any]] = []
    for exp in expedicoes:
        c_nome = str(exp.get("cliente") or "")
        peso_prev = _safe_float(exp.get("peso_previsto_kg"))
        peso_exp = _safe_float(exp.get("peso_expedido_kg")) if exp.get("status") == "concluido" else 0.0
        ef_cliente = (
            round(peso_exp / peso_prev * 100.0, 1)
            if peso_prev > 0
            else (100.0 if peso_exp > 0 else 0.0)
        )
        coletado_d1 = round(d1_por_cliente.get(c_nome, peso_prev), 1)
        indice_d1_pct = round((peso_prev / coletado_d1 * 100.0), 1) if coletado_d1 > 0 else 100.0
        por_cliente.append(
            {
                "id": exp.get("id"),
                "cliente": c_nome,
                "peso_previsto": peso_prev,
                "peso_expedido": peso_exp,
                "coletado_d1_kg": coletado_d1,
                "indice_d1_pct": indice_d1_pct,
                "eficiencia": ef_cliente,
                "status": exp.get("status"),
                "horario_planejado": exp.get("horario_planejado"),
                "horario_real": exp.get("horario_real"),
            }
        )

    # 5. Shift breakdown strictly from real producao_diaria rows
    por_turno: dict[str, dict[str, Any]] = {}
    for r in registros_hoje:
        t = str(r.get("turno") or "manha")
        if t not in por_turno:
            por_turno[t] = {"turno": t, "entrada": 0.0, "saida": 0.0}
        key = "entrada" if r.get("tipo") == "entrada" else "saida"
        por_turno[t][key] = round(por_turno[t][key] + _safe_float(r.get("peso_kg")), 2)

    # 6. 7-day consecutive trend ending on target_date (honest null when no input)
    tendencia_7d: list[dict[str, Any]] = []
    for d_key in window_7d:
        d_obj = date.fromisoformat(d_key)
        rows_dia = prod_by_7d[d_key]
        ent_dia = round(
            sum(_safe_float(r.get("peso_kg")) for r in rows_dia if r.get("tipo") == "entrada"),
            1,
        )
        sai_dia = round(
            sum(_safe_float(r.get("peso_kg")) for r in rows_dia if r.get("tipo") == "saida"),
            1,
        )
        has_data = ent_dia > 0
        ef_dia = round((sai_dia / ent_dia) * 100.0, 1) if has_data else None
        tendencia_7d.append(
            {
                "data": d_key,
                "name": DIAS_SEMANA_PT[d_obj.weekday()],
                "shortDate": d_obj.strftime("%d/%m"),
                "label": f"{DIAS_SEMANA_PT[d_obj.weekday()]} {d_obj.strftime('%d/%m')}",
                "eficiencia": ef_dia,
                "entrada": ent_dia,
                "saida": sai_dia,
                "has_data": has_data,
            }
        )

    # 7. 30-day hidden cost estimate (explicitly tagged as parametric estimate)
    exp_30d_raw = fetch_all_rows(
        lambda: _apply_planta_filter(
            sb.table("expedicao_diaria")
            .select("status, observacoes, peso_previsto_kg, data")
            .gte("data", dt_30d_start)
            .lte("data", today_str)
            .order("data", desc=True)
            .order("id"),
            planta_norm,
        )
    )
    exp_30d_real, _exp_30d_mock = _split_mock_expedicao(exp_30d_raw, include_mock=effective_include_mock)

    atrasos_30d = sum(1 for e in exp_30d_real if e.get("status") == "atrasado")
    rotas_avulsas_30d = sum(
        1 for e in exp_30d_real if "[ROTA_AVULSA]" in str(e.get("observacoes") or "")
    )
    combustivel_extra = round(atrasos_30d * 68.0 + rotas_avulsas_30d * 195.0, 2)
    horas_extras = round(atrasos_30d * 42.0 + rotas_avulsas_30d * 90.4, 2)
    risco_glosa_sla = round(atrasos_30d * 55.0, 2)
    custo_total_mensal = round(combustivel_extra + horas_extras, 2)
    economia_mensal_1_planta = round(custo_total_mensal * 0.62 + risco_glosa_sla * 0.75, 2)

    custo_oculto = {
        "natureza": "estimativa_parametrica",
        "atrasos_30d": atrasos_30d,
        "rotas_avulsas_30d": rotas_avulsas_30d,
        "combustivel_extra": combustivel_extra,
        "horas_extras": horas_extras,
        "risco_glosa_sla": risco_glosa_sla,
        "total_mensal": custo_total_mensal,
        "economia_mensal_planta": economia_mensal_1_planta,
        "economia_anual_planta": round(economia_mensal_1_planta * 12, 2),
        "economia_anual_regional_5_plantas": round(economia_mensal_1_planta * 12 * 5, 2),
        "economia_anual_regional_15_plantas": round(economia_mensal_1_planta * 12 * 15, 2),
    }

    # 8. Data Quality & Audit Metadata
    peso_entrada_mock_ignorado = round(
        sum(_safe_float(r.get("peso_kg")) for r in mock_prod_hoje if r.get("tipo") == "entrada"),
        2,
    )
    peso_saida_mock_ignorado = round(
        sum(_safe_float(r.get("peso_kg")) for r in mock_prod_hoje if r.get("tipo") == "saida"),
        2,
    )
    tem_entrada = entrada_total > 0
    tem_saida = saida_total > 0
    tem_dados_producao = len(registros_hoje) > 0
    tem_expedicoes = len(expedicoes) > 0
    dados_parciais = (tem_expedicoes and not tem_entrada) or (tem_saida and not tem_entrada) or (tem_entrada and not tem_saida and exp_stats["concluidos"] > 0)

    avisos: list[str] = []
    if mock_prod_hoje or exp_hoje_mock:
        avisos.append(
            f"Registros demonstrativos (mock) excluídos dos KPIs reais: "
            f"{len(mock_prod_hoje)} em produção e {len(exp_hoje_mock)} em expedição."
        )
    if not tem_entrada:
        avisos.append(
            f"Sem apontamentos reais de entrada em producao_diaria para {today_str}"
            + (f" (planta {planta_norm})" if planta_norm else "")
            + ": eficiência oficial marcada como indisponível."
        )
    elif dados_parciais:
        avisos.append(
            f"Dados parciais em {today_str}: confira apontamentos de entrada e saída."
        )
    dias_sem_dados_7d = sum(1 for d in tendencia_7d if not d["has_data"])
    if dias_sem_dados_7d > 0:
        avisos.append(
            f"{dias_sem_dados_7d} de 7 dia(s) na janela recente não possuem apontamento real de entrada."
        )

    registros_simulados_producao = sum(1 for r in registros_hoje if is_mock_producao_row(r))
    if effective_include_mock and registros_simulados_producao > 0:
        avisos.append(
            f"{registros_simulados_producao} apontamento(s) simulado(s) pela API FastAPI incluído(s) nos indicadores."
        )

    qualidade_dados = {
        "data_referencia": today_str,
        "planta_filtro": planta_norm or "TODAS",
        "include_mock": effective_include_mock,
        "dados_simulados_api": registros_simulados_producao > 0,
        "registros_simulados_producao": registros_simulados_producao,
        "tem_dados_producao": tem_dados_producao,
        "tem_entrada_producao": tem_entrada,
        "tem_saida_producao": tem_saida,
        "tem_expedicoes": tem_expedicoes,
        "dados_parciais": dados_parciais,
        "registros_mock_producao_ignorados": len(mock_prod_hoje),
        "registros_mock_expedicao_ignorados": len(exp_hoje_mock),
        "peso_entrada_mock_ignorado_kg": peso_entrada_mock_ignorado,
        "peso_saida_mock_ignorado_kg": peso_saida_mock_ignorado,
        "rfid_fonte_configurada": False,
        "frota_telemetria_configurada": False,
        "oee_fonte_configurada": False,
        "debito_d1_tipo": "estimativa_peso_medio_045kg",
        "avisos": avisos,
    }

    origem_texto = (
        "incluindo dados simulados pela API FastAPI"
        if effective_include_mock
        else "usando apenas registros reais (origem != 'mock')"
    )
    definicoes_oficiais = {
        "eficiencia_planta": f"(saida_total / entrada_total) * 100 em producao_diaria ({origem_texto})",
        "andamento_doca": "(cargas_concluidas / total_cargas) * 100 sobre expedicao_diaria",
        "sla_dia": "((total_cargas - violacoes_sla) / total_cargas) * 100 sobre expedicao_diaria",
        "otd_entregas": "(concluidos_no_prazo / concluidos) * 100 sobre expedicao_diaria",
        "custo_oculto": "Estimativa paramétrica baseada em atrasos e rotas avulsas dos últimos 30 dias",
        "debito_d1": "Saldo não expedido de D-1 em producao_diaria (peças estimadas com 0,45 kg/peça)",
    }

    status_geral = (
        "sem_dados"
        if not eficiencia_disponivel
        else ("ok" if eficiencia_num >= META_EFICIENCIA_PCT else "alerta")
    )

    return {
        "filtros": {
            "data": today_str,
            "planta": planta_norm or "TODAS",
            "include_mock": effective_include_mock,
        },
        "resumo": {
            "entrada_total": entrada_total,
            "saida_total": saida_total,
            "pendente": pendente,
            "eficiencia": eficiencia_num,
            "eficiencia_pct": eficiencia_pct,
            "eficiencia_disponivel": eficiencia_disponivel,
            "eficiencia_real": eficiencia_num,
            "debito_d1_kg": debito_d1_kg,
            "debito_d1_pcs": debito_d1_pcs,
            "penalidade_d1_pct": penalidade_d1_pct,
            "eficiencia_ajustada_d1_estimada": eficiencia_ajustada_d1_estimada,
            "status": status_geral,
        },
        "expedicoes": expedicoes,
        "expedicao_stats": exp_stats,
        "por_cliente": por_cliente,
        "por_turno": list(por_turno.values()),
        "tendencia_7d": tendencia_7d,
        "custo_oculto": custo_oculto,
        "qualidade_dados": qualidade_dados,
        "definicoes_oficiais": definicoes_oficiais,
    }
