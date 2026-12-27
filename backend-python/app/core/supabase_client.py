"""Supabase client singleton — deterministic .env loading, thread-safe, SSL-aware"""
import os
import logging
import threading
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from supabase import create_client, Client

from app.core.local_db import LocalSupabaseClient

logger = logging.getLogger(__name__)

_supabase: Client | LocalSupabaseClient | Any = None
_lock = threading.Lock()
_env_loaded = False


def load_backend_env() -> dict[str, bool]:
    """Load backend-python/.env and repo-root .env deterministically without overriding process env.

    Logs ONLY boolean file presence — never prints secret values or keys.
    """
    global _env_loaded
    backend_dir = Path(__file__).resolve().parents[2]  # backend-python/
    repo_root = backend_dir.parent
    backend_env = backend_dir / ".env"
    root_env = repo_root / ".env"

    if not _env_loaded:
        if backend_env.is_file():
            load_dotenv(dotenv_path=backend_env, override=False)
        if root_env.is_file():
            load_dotenv(dotenv_path=root_env, override=False)
        _env_loaded = True
        logger.info(
            "Env loader: backend-python/.env=%s, root/.env=%s",
            backend_env.is_file(),
            root_env.is_file(),
        )

    return {
        "backend_env_exists": backend_env.is_file(),
        "root_env_exists": root_env.is_file(),
    }


def _has_configured_supabase_creds() -> bool:
    url = (os.getenv("SUPABASE_URL") or "").strip()
    key = (
        os.getenv("SUPABASE_SERVICE_ROLE_KEY")
        or os.getenv("SUPABASE_ANON_KEY")
        or ""
    ).strip()
    if not url or not key:
        return False
    if "seu-projeto.supabase.co" in url or "your-project.supabase.co" in url:
        return False
    return True


def init_supabase() -> Client | LocalSupabaseClient:
    """Initialize the Supabase client (thread-safe singleton).

    Prefers SUPABASE_SERVICE_ROLE_KEY on the trusted FastAPI backend (allowing
    strict RLS against public/anon clients) and falls back to SUPABASE_ANON_KEY.
    If neither is configured locally, falls back to LocalSupabaseClient (SQLite)
    stored outside the git workspace.
    """
    global _supabase

    load_backend_env()

    with _lock:
        if _supabase is not None:
            return _supabase

        if not _has_configured_supabase_creds():
            logger.warning(
                "DB mode: local_sqlite (SUPABASE_URL/KEY não configurados)."
            )
            _supabase = LocalSupabaseClient()
            return _supabase

        url = (os.getenv("SUPABASE_URL") or "").strip()
        key = (
            os.getenv("SUPABASE_SERVICE_ROLE_KEY")
            or os.getenv("SUPABASE_ANON_KEY")
            or ""
        ).strip()

        # Conditional SSL bypass — ONLY when explicitly requested
        if os.getenv("DISABLE_SSL_VERIFY", "").lower() == "true":
            import warnings
            import httpx

            warnings.warn(
                "⚠️ SSL verification disabled — NÃO USE EM PRODUÇÃO!",
                stacklevel=2,
            )

            _original_init = httpx.Client.__init__
            def _patched_init(self, *args, **kwargs):
                kwargs["verify"] = False
                _original_init(self, *args, **kwargs)
            httpx.Client.__init__ = _patched_init

            _original_async_init = httpx.AsyncClient.__init__
            def _patched_async_init(self, *args, **kwargs):
                kwargs["verify"] = False
                _original_async_init(self, *args, **kwargs)
            httpx.AsyncClient.__init__ = _patched_async_init

            logger.warning("SSL verification disabled for all HTTP clients")

        _supabase = create_client(url, key)
        logger.info("DB mode: supabase (configured=true)")
        return _supabase


def get_supabase() -> Client:
    """Get or lazily initialize the Supabase client."""
    if _supabase is None:
        return init_supabase()
    return _supabase


def is_using_local_db() -> bool:
    """Return True when running against LocalSupabaseClient (SQLite) rather than Supabase."""
    return isinstance(get_supabase(), LocalSupabaseClient)


def reset_supabase_client_for_tests() -> None:
    """Reset singleton strictly for automated tests."""
    global _supabase
    with _lock:
        _supabase = None
