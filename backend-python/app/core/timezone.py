"""Timezone utilities standardized on America/Sao_Paulo (BRT)."""
from datetime import date, datetime
from zoneinfo import ZoneInfo

BRT = ZoneInfo("America/Sao_Paulo")


def now_brt() -> datetime:
    """Return timezone-aware current datetime in America/Sao_Paulo."""
    return datetime.now(BRT)


def today_brt() -> date:
    """Return current local date in America/Sao_Paulo."""
    return datetime.now(BRT).date()


def today_iso() -> str:
    """Return YYYY-MM-DD string in America/Sao_Paulo."""
    return today_brt().isoformat()


def now_hm() -> str:
    """Return HH:MM string in America/Sao_Paulo."""
    return now_brt().strftime("%H:%M")


def now_iso() -> str:
    """Return ISO-8601 timestamp in America/Sao_Paulo."""
    return now_brt().isoformat()
