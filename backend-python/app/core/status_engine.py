"""
Business logic: calculates expedition status based on planned time in BRT (America/Sao_Paulo)
"""
import logging
from typing import Literal

from app.core.timezone import now_brt, today_iso

logger = logging.getLogger(__name__)

StatusType = Literal["pendente", "no_prazo", "proximo", "atrasado", "concluido"]


def calcular_status(
    horario_planejado_str: str,
    horario_real: str | None,
    status_atual: str,
    data_expedicao: str | None = None,
) -> StatusType:
    """
    Calculate the current expedition status based on planned time vs now (BRT).
    - concluido: already finished
    - past date & unfinished: atrasado
    - future date & unfinished: no_prazo
    - today:
      - no_prazo:  > 30min until deadline
      - proximo:   0-30min until deadline (inclusive of exact time)
      - atrasado:  past deadline, not finished
    """
    if status_atual == "concluido" or horario_real:
        return "concluido"

    hoje_str = today_iso()
    if data_expedicao:
        data_limpa = str(data_expedicao)[:10]
        if data_limpa < hoje_str:
            return "atrasado"
        if data_limpa > hoje_str:
            return "no_prazo"

    try:
        now = now_brt()
        parts = str(horario_planejado_str).strip().split(":")
        h, m = int(parts[0]), int(parts[1])
        planned = now.replace(hour=h, minute=m, second=0, microsecond=0)
        diff_minutes = (planned - now).total_seconds() / 60

        if diff_minutes > 30:
            return "no_prazo"
        elif diff_minutes >= 0:
            return "proximo"
        else:
            return "atrasado"
    except (ValueError, TypeError, IndexError) as e:
        logger.warning("Error calculating status for '%s': %s", horario_planejado_str, e)
        return status_atual  # type: ignore[return-value]


def get_emoji_status(status: str) -> str:
    """Return emoji representation for a given status."""
    return {
        "no_prazo": "🟢",
        "proximo": "🟡",
        "atrasado": "🔴",
        "concluido": "✅",
        "pendente": "⏳",
    }.get(status, "❓")
