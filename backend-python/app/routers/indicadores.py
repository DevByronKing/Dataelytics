"""Canonical indicators router — single API contract for Dashboard, pages, and AI."""
from fastapi import APIRouter

from app.core.metrics_engine import compute_operational_snapshot

router = APIRouter()


@router.get("/resumo")
async def get_indicadores_resumo(
    target_date: str | None = None,
    planta: str | None = None,
    include_mock: bool | None = None,
):
    """Retorna o snapshot operacional canônico para (target_date, planta)."""
    snapshot = compute_operational_snapshot(
        target_date=target_date,
        planta=planta,
        include_mock=include_mock,
    )
    return {"success": True, "data": snapshot}
