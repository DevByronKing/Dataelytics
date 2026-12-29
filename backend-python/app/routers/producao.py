"""Sprint 02 – Produção & Métricas Executivas (conectado ao metrics_engine canônico)"""
import logging
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query

from app.core.metrics_engine import (
    compute_operational_snapshot,
    default_include_mock,
    fetch_all_rows,
    is_mock_producao_row,
    normalize_planta,
    normalize_target_date,
)
from app.core.models import ProducaoCreate
from app.core.supabase_client import get_supabase
from app.core.timezone import today_iso
from app.routers.auth import require_operacional

logger = logging.getLogger(__name__)
router = APIRouter()


def compute_production_metrics(
    target_date: str | None = None,
    planta: str | None = None,
    include_mock: bool | None = None,
) -> dict:
    """Wrapper canônico para manter compatibilidade com todos os consumidores."""
    snap = compute_operational_snapshot(
        target_date=target_date,
        planta=planta,
        include_mock=include_mock,
    )
    return {
        "filtros": snap["filtros"],
        "resumo": snap["resumo"],
        "por_cliente": snap["por_cliente"],
        "por_turno": snap["por_turno"],
        "tendencia_7d": snap["tendencia_7d"],
        "custo_oculto": snap["custo_oculto"],
        "qualidade_dados": snap["qualidade_dados"],
        "definicoes_oficiais": snap["definicoes_oficiais"],
    }


@router.get("/hoje")
async def get_producao_hoje(
    target_date: str | None = None,
    planta: str | None = None,
    include_mock: bool | None = None,
):
    """Resumo completo de produção a partir do motor canônico."""
    data = compute_production_metrics(
        target_date=target_date,
        planta=planta,
        include_mock=include_mock,
    )
    return {"success": True, "data": data}


@router.get("/historico")
async def get_historico(
    target_date: str | None = None,
    planta: str | None = None,
    include_mock: bool | None = None,
):
    """Histórico de 30 dias corridos até target_date (BRT)."""
    sb = get_supabase()
    dt_ref, today_str = normalize_target_date(target_date)
    planta_norm = normalize_planta(planta)
    effective_include_mock = default_include_mock() if include_mock is None else include_mock
    window_30d = [(dt_ref - timedelta(days=29 - i)).isoformat() for i in range(30)]
    thirty_ago = window_30d[0]

    def _build_q():
        q = (
            sb.table("producao_diaria")
            .select("data, tipo, peso_kg, origem, planta")
            .gte("data", thirty_ago)
            .lte("data", today_str)
            .order("data", desc=True)
            .order("id")
        )
        if planta_norm:
            q = q.eq("planta", planta_norm)
        return q

    prod_rows = fetch_all_rows(_build_q)

    real_rows = (
        prod_rows
        if effective_include_mock
        else [r for r in prod_rows if not is_mock_producao_row(r)]
    )
    mock_ignored = len(prod_rows) - len(real_rows)

    by_day: dict[str, dict[str, float]] = {
        d: {"entrada": 0.0, "saida": 0.0} for d in window_30d
    }
    for r in real_rows:
        dk = str(r.get("data") or "")[:10]
        if dk in by_day:
            peso = float(r.get("peso_kg") or 0)
            if r.get("tipo") == "entrada":
                by_day[dk]["entrada"] += peso
            elif r.get("tipo") == "saida":
                by_day[dk]["saida"] += peso

    diario = []
    for dk in window_30d:
        ent = round(by_day[dk]["entrada"], 1)
        sai = round(by_day[dk]["saida"], 1)
        has_data = ent > 0
        diario.append(
            {
                "data": dk,
                "entrada": ent,
                "saida": sai,
                "has_data": has_data,
                "eficiencia": round(sai / ent * 100.0, 1) if has_data else None,
            }
        )

    yesterday_str = (dt_ref - timedelta(days=1)).isoformat()
    comparativo = [d for d in diario if d["data"] in [today_str, yesterday_str]]

    return {
        "success": True,
        "data": {
            "diario": diario,
            "comparativo": comparativo,
            "filtros": {"data": today_str, "planta": planta_norm or "TODAS"},
            "registros_mock_ignorados": mock_ignored,
        },
    }


def _resolve_write_date(target_date: str | None) -> str:
    if not target_date:
        return today_iso()
    try:
        return date.fromisoformat(str(target_date)[:10]).isoformat()
    except ValueError:
        return today_iso()


from app.core.metrics_engine import invalidate_operational_cache


@router.post("/entrada")
async def registrar_entrada(
    body: ProducaoCreate,
    target_date: str | None = Query(default=None),
    user: dict = Depends(require_operacional),
):
    """Registrar peso de entrada (roupa suja recebida dos clientes) na planta."""
    sb = get_supabase()
    if body.tipo != "entrada":
        raise HTTPException(400, "Use o endpoint /saida para registrar saídas")

    payload = {**body.model_dump(), "data": _resolve_write_date(target_date)}
    resp = sb.table("producao_diaria").insert(payload).execute()

    if not resp.data:
        raise HTTPException(500, "Erro ao registrar entrada")

    invalidate_operational_cache()
    return {"success": True, "data": resp.data[0]}


@router.post("/saida")
async def registrar_saida(
    body: ProducaoCreate,
    target_date: str | None = Query(default=None),
    user: dict = Depends(require_operacional),
):
    """Registrar peso de saída (roupa limpa expedida) por cliente."""
    sb = get_supabase()
    if body.tipo != "saida":
        raise HTTPException(400, "Use o endpoint /entrada para registrar entradas")

    payload = {**body.model_dump(), "data": _resolve_write_date(target_date)}
    resp = sb.table("producao_diaria").insert(payload).execute()

    if not resp.data:
        raise HTTPException(500, "Erro ao registrar saída")

    invalidate_operational_cache()
    return {"success": True, "data": resp.data[0]}

