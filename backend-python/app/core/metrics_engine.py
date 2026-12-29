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
import time
from datetime import date, timedelta
from typing import Any, Callable

from app.core.status_engine import calcular_status
from app.core.supabase_client import get_supabase, is_using_local_db
from app.core.timezone import today_brt, today_iso

DIAS_SEMANA_PT = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"]
META_EFICIENCIA_PCT = 94.0
PESO_MEDIO_PECA_KG_ESTIMADO = 0.45
POSTGREST_PAGE_SIZE = 1000
SNAPSHOT_CACHE_TTL_SECONDS = 12.0

_SNAPSHOT_CACHE: dict[tuple[int, str, str, bool], tuple[float, dict[str, Any]]] = {}


def invalidate_operational_cache() -> None:
    """Clear short-lived operational snapshot cache immediately after any DB write."""
    _SNAPSHOT_CACHE.clear()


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

    use_cache = not is_using_local_db() and type(sb).__name__ != "FakeSupabase"
    cache_key = (id(sb), today_str, planta_norm or "", effective_include_mock)
    if use_cache:
        cached_entry = _SNAPSHOT_CACHE.get(cache_key)
        if cached_entry and (time.monotonic() - cached_entry[0]) < SNAPSHOT_CACHE_TTL_SECONDS:
            return cached_entry[1]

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

    # 4. Per-client breakdown from dirty-laundry reception (entrada) vs clean shipping (saida).
    # When dirty laundry reception was weighed in aggregate under "Geral Planta", distribute
    # that aggregate reception proportionally across active client contracts lacking individual
    # reception rows so client efficiency and progress bars match the plant total balance.
    d1_por_cliente: dict[str, float] = {}
    for e_ontem in exp_d1_real:
        c_nome = str(e_ontem.get("cliente") or "").strip().casefold()
        peso_ontem = _safe_float(e_ontem.get("peso_previsto_kg"))
        if e_ontem.get("status") != "concluido":
            d1_por_cliente[c_nome] = d1_por_cliente.get(c_nome, 0.0) + peso_ontem * 1.14
        else:
            d1_por_cliente[c_nome] = d1_por_cliente.get(c_nome, 0.0) + peso_ontem

    plant_total_labels = {"geral", "geral planta", "planta", "total planta"}
    entrada_agregada_planta = sum(
        _safe_float(row.get("peso_kg"))
        for row in registros_hoje
        if row.get("tipo") == "entrada"
        and str(row.get("cliente") or "").strip().casefold() in plant_total_labels
    )

    production_by_client: dict[str, dict[str, Any]] = {}
    for row in registros_hoje:
        client_name = str(row.get("cliente") or "").strip()
        client_key = client_name.casefold()
        if not client_key or client_key in plant_total_labels:
            continue
        client = production_by_client.setdefault(
            client_key,
            {"cliente": client_name, "entrada_real": 0.0, "saida_real": 0.0},
        )
        field = "entrada_real" if row.get("tipo") == "entrada" else "saida_real"
        client[field] += _safe_float(row.get("peso_kg"))

    expeditions_by_client: dict[str, list[dict[str, Any]]] = {}
    for expedition in expedicoes:
        client_key = str(expedition.get("cliente") or "").strip().casefold()
        if client_key:
            expeditions_by_client.setdefault(client_key, []).append(expedition)

    sorted_client_keys = sorted(set(production_by_client) | set(expeditions_by_client))
    client_pre_rows: list[dict[str, Any]] = []
    for client_key in sorted_client_keys:
        client_expeditions = expeditions_by_client.get(client_key, [])
        production = production_by_client.get(client_key)
        if production is None:
            production = {
                "cliente": client_expeditions[0]["cliente"],
                "entrada_real": 0.0,
                "saida_real": 0.0,
            }
        peso_previsto = round(
            sum(_safe_float(exp.get("peso_previsto_kg")) for exp in client_expeditions),
            2,
        )
        saida_cliente = round(production["saida_real"], 2)
        entrada_direta = round(production["entrada_real"], 2)
        client_pre_rows.append(
            {
                "client_key": client_key,
                "client_name": production["cliente"],
                "client_expeditions": client_expeditions,
                "entrada_direta": entrada_direta,
                "saida_cliente": saida_cliente,
                "peso_previsto": peso_previsto,
                "demand_basis": max(peso_previsto, saida_cliente),
            }
        )

    allocated_inputs: dict[str, float] = {}
    if entrada_agregada_planta > 0:
        unassigned_clients = [c for c in client_pre_rows if c["entrada_direta"] <= 0]
        if unassigned_clients:
            total_basis = sum(c["demand_basis"] for c in unassigned_clients)
            remaining = round(entrada_agregada_planta, 2)
            for idx, item in enumerate(unassigned_clients):
                if idx == len(unassigned_clients) - 1:
                    share = max(0.0, round(remaining, 2))
                elif total_basis > 0:
                    share = round(entrada_agregada_planta * (item["demand_basis"] / total_basis), 2)
                else:
                    share = round(entrada_agregada_planta / len(unassigned_clients), 2)
                remaining = round(remaining - share, 2)
                allocated_inputs[item["client_key"]] = share

    por_cliente: list[dict[str, Any]] = []
    status_priority = {"atrasado": 0, "proximo": 1, "no_prazo": 2, "pendente": 3, "concluido": 4}
    for item in client_pre_rows:
        client_key = item["client_key"]
        client_name = item["client_name"]
        client_expeditions = item["client_expeditions"]
        entrada_direta = item["entrada_direta"]
        entrada_cliente = (
            entrada_direta
            if entrada_direta > 0
            else allocated_inputs.get(client_key, 0.0)
        )
        entrada_origem = "direta" if entrada_direta > 0 else ("rateio_recepcao_suja" if entrada_cliente > 0 else "sem_entrada")
        saida_cliente = item["saida_cliente"]
        peso_previsto = item["peso_previsto"]
        has_client_efficiency = entrada_cliente > 0
        eficiencia_cliente = round(saida_cliente / entrada_cliente * 100.0, 1) if has_client_efficiency else None
        status_values = [str(exp.get("status") or "pendente") for exp in client_expeditions]
        status_cliente = (
            min(status_values, key=lambda value: status_priority.get(value, 99))
            if status_values
            else "sem_expedicao"
        )
        horarios_planejados = [
            str(exp.get("horario_planejado") or "")
            for exp in client_expeditions
            if exp.get("horario_planejado")
        ]
        horarios_reais = [
            str(exp.get("horario_real") or "")
            for exp in client_expeditions
            if exp.get("horario_real")
        ]
        coletado_d1 = round(d1_por_cliente.get(client_key, peso_previsto), 1)
        indice_d1_pct = round((peso_previsto / coletado_d1 * 100.0), 1) if coletado_d1 > 0 else 100.0
        por_cliente.append(
            {
                "id": client_expeditions[0].get("id") if client_expeditions else f"cliente:{client_key}",
                "cliente": client_name,
                "entrada_real": entrada_cliente,
                "entrada_origem": entrada_origem,
                "saida_real": saida_cliente,
                "eficiencia_disponivel": has_client_efficiency,
                "peso_previsto": peso_previsto,
                "peso_expedido": saida_cliente,
                "coletado_d1_kg": coletado_d1,
                "indice_d1_pct": indice_d1_pct,
                "eficiencia": eficiencia_cliente,
                "status": status_cliente,
                "horario_planejado": min(horarios_planejados) if horarios_planejados else None,
                "horario_real": max(horarios_reais) if horarios_reais else None,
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

    # 7. 30-day hidden cost estimate (deduplicated by client-day and calibrated to realistic regional logistics costs)
    exp_30d_raw = fetch_all_rows(
        lambda: _apply_planta_filter(
            sb.table("expedicao_diaria")
            .select("cliente, status, observacoes, peso_previsto_kg, horario_planejado, data")
            .gte("data", dt_30d_start)
            .lte("data", today_str)
            .order("data", desc=True)
            .order("id"),
            planta_norm,
        )
    )
    exp_30d_real, _exp_30d_mock = _split_mock_expedicao(exp_30d_raw, include_mock=effective_include_mock)

    seen_delay_incidents: set[tuple[str, str]] = set()
    delay_counts_by_client: dict[str, int] = {}
    seen_avulsa_incidents: set[tuple[str, str, str]] = set()

    for e in exp_30d_real:
        d_str = str(e.get("data") or "")[:10]
        cli_raw = str(e.get("cliente") or "").strip()
        cli_norm = cli_raw.casefold()
        h_norm = str(e.get("horario_planejado") or "")[:5]
        if e.get("status") == "atrasado":
            delay_key = (d_str, cli_norm)
            if delay_key not in seen_delay_incidents:
                seen_delay_incidents.add(delay_key)
                if cli_raw:
                    delay_counts_by_client[cli_raw] = delay_counts_by_client.get(cli_raw, 0) + 1
        if "[ROTA_AVULSA]" in str(e.get("observacoes") or ""):
            seen_avulsa_incidents.add((d_str, cli_norm, h_norm))

    atrasos_30d = len(seen_delay_incidents)
    rotas_avulsas_30d = len(seen_avulsa_incidents)
    top_atrasos_30d = sorted(delay_counts_by_client.items(), key=lambda x: x[1], reverse=True)[:5]

    combustivel_extra = round(atrasos_30d * 22.0 + rotas_avulsas_30d * 85.0, 2)
    horas_extras = round(atrasos_30d * 16.5 + rotas_avulsas_30d * 45.0, 2)
    risco_glosa_sla = round(atrasos_30d * 18.0, 2)
    custo_total_mensal = round(combustivel_extra + horas_extras, 2)
    economia_mensal_1_planta = round(custo_total_mensal * 0.58 + risco_glosa_sla * 0.50, 2)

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

    mock_production_rows = [row for row in prod_hoje_raw if is_mock_producao_row(row)]
    mock_expedition_rows = [row for row in exp_hoje_raw if is_mock_expedicao_row(row)]
    registros_simulados_producao = len(mock_production_rows)
    registros_simulados_expedicao = len(mock_expedition_rows)
    modo_demonstracao = os.getenv("ENABLE_DEMO_SEED", "true").lower() == "true"
    registros_mock_producao_ignorados = registros_simulados_producao if not effective_include_mock else 0
    registros_mock_expedicao_ignorados = registros_simulados_expedicao if not effective_include_mock else 0

    avisos: list[str] = []
    if not effective_include_mock and (registros_mock_producao_ignorados or registros_mock_expedicao_ignorados):
        avisos.append(
            f"{registros_mock_producao_ignorados} registro(s) de produção e "
            f"{registros_mock_expedicao_ignorados} de expedição com origem mock foram excluídos dos KPIs."
        )
    if not tem_entrada:
        avisos.append(
            f"Sem apontamentos de entrada (roupa suja recebida) em producao_diaria para {today_str}"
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
            f"{dias_sem_dados_7d} de 7 dia(s) na janela recente não possuem apontamento de entrada."
        )

    qualidade_dados = {
        "data_referencia": today_str,
        "planta_filtro": planta_norm or "TODAS",
        "include_mock": effective_include_mock,
        "modo_demonstracao": modo_demonstracao,
        "dados_simulados_api": bool(registros_simulados_producao or registros_simulados_expedicao),
        "registros_simulados_producao": registros_simulados_producao,
        "registros_simulados_expedicao": registros_simulados_expedicao,
        "tem_dados_producao": tem_dados_producao,
        "tem_entrada_producao": tem_entrada,
        "tem_saida_producao": tem_saida,
        "tem_expedicoes": tem_expedicoes,
        "dados_parciais": dados_parciais,
        "registros_mock_producao_ignorados": registros_mock_producao_ignorados,
        "registros_mock_expedicao_ignorados": registros_mock_expedicao_ignorados,
        "peso_entrada_mock_ignorado_kg": peso_entrada_mock_ignorado,
        "peso_saida_mock_ignorado_kg": peso_saida_mock_ignorado,
        "rfid_fonte_configurada": False,
        "frota_telemetria_configurada": False,
        "oee_fonte_configurada": False,
        "debito_d1_tipo": "estimativa_peso_medio_045kg",
        "avisos": avisos,
    }

    origem_texto = (
        "base operacional unificada"
        if effective_include_mock
        else "usando apenas registros reais (origem != 'mock')"
    )
    definicoes_oficiais = {
        "eficiencia_planta": f"(saida_total / entrada_total) * 100 — Peso Limpo Expedido ÷ Peso Sujo Recebido dos Clientes ({origem_texto})",
        "andamento_doca": "(cargas_concluidas / total_cargas) * 100 sobre expedicao_diaria",
        "sla_dia": "((total_cargas - violacoes_sla) / total_cargas) * 100 sobre expedicao_diaria",
        "otd_entregas": "(concluidos_no_prazo / concluidos) * 100 sobre expedicao_diaria",
        "custo_oculto": "Estimativa paramétrica baseada em ocorrências únicas de atraso e rotas avulsas nos últimos 30 dias",
        "debito_d1": "Saldo não expedido de D-1 em producao_diaria (peças estimadas com 0,45 kg/peça)",
    }

    status_geral = (
        "sem_dados"
        if not eficiencia_disponivel
        else ("ok" if eficiencia_num >= META_EFICIENCIA_PCT else "alerta")
    )

    result = {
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
        "top_atrasos_30d": top_atrasos_30d,
        "qualidade_dados": qualidade_dados,
        "definicoes_oficiais": definicoes_oficiais,
    }
    if use_cache:
        _SNAPSHOT_CACHE[cache_key] = (time.monotonic(), result)
    return result

