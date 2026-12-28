"""
Local SQLite-backed PostgREST/Supabase-compatible adapter.

Used automatically when SUPABASE_URL / SUPABASE_ANON_KEY are not configured,
enabling 100% functional localhost operation and offline executive demos
with the exact same seed data, PBKDF2 authentication, and API endpoints.
"""
from __future__ import annotations

import copy
import json
import logging
import os
import sqlite3
import tempfile
import threading
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

logger = logging.getLogger(__name__)

_DEFAULT_DB_PATH = (
    os.getenv("LOCAL_SQLITE_PATH", "").strip()
    or os.path.join(tempfile.gettempdir(), "local_datalytics.db")
)


@dataclass
class _QueryResponse:
    data: list[dict[str, Any]]
    count: int | None = None


class LocalSupabaseClient:
    """Thread-safe local JSON-over-SQLite store matching supabase-py table builder API."""

    def __init__(self, db_path: str | None = None):
        self._db_path = db_path or (
            os.getenv("LOCAL_SQLITE_PATH", "").strip()
            or os.path.join(tempfile.gettempdir(), "local_datalytics.db")
        )
        self._lock = threading.RLock()
        self._conn = sqlite3.connect(self._db_path, check_same_thread=False)
        with self._lock:
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS kv_records (
                    table_name TEXT NOT NULL,
                    record_id  TEXT NOT NULL,
                    payload    TEXT NOT NULL,
                    PRIMARY KEY (table_name, record_id)
                )
                """
            )
            self._conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_kv_table ON kv_records(table_name)"
            )
            self._conn.commit()
        logger.info("Local SQLite database active at %s", self._db_path)

    def table(self, name: str) -> "_LocalTableQuery":
        return _LocalTableQuery(self, name)

    def _load_table(self, table_name: str) -> list[dict[str, Any]]:
        with self._lock:
            cur = self._conn.execute(
                "SELECT payload FROM kv_records WHERE table_name = ?", (table_name,)
            )
            return [json.loads(r[0]) for r in cur.fetchall()]

    def _insert_rows(self, table_name: str, rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
        now_iso = datetime.now(timezone.utc).isoformat()
        inserted: list[dict[str, Any]] = []
        params: list[tuple[str, str, str]] = []

        for raw in rows:
            rec = copy.deepcopy(raw)
            rec.setdefault("id", str(uuid.uuid4()))
            rec.setdefault("created_at", now_iso)
            rec.setdefault("updated_at", now_iso)
            if table_name == "alertas_log":
                rec.setdefault("lido", False)
            elif table_name == "usuarios":
                rec.setdefault("ativo", True)
            elif table_name in ("expedicao_diaria", "producao_diaria", "estoque"):
                rec.setdefault("planta", "CNN")
            inserted.append(rec)
            params.append((table_name, str(rec["id"]), json.dumps(rec, ensure_ascii=False)))

        with self._lock:
            self._conn.executemany(
                "INSERT OR REPLACE INTO kv_records (table_name, record_id, payload) VALUES (?, ?, ?)",
                params,
            )
            self._conn.commit()
        return inserted

    def _update_rows(
        self, table_name: str, matched: list[dict[str, Any]], updates: dict[str, Any]
    ) -> list[dict[str, Any]]:
        updated: list[dict[str, Any]] = []
        params: list[tuple[str, str, str]] = []
        for rec in matched:
            new_rec = {**rec, **updates}
            updated.append(new_rec)
            params.append((json.dumps(new_rec, ensure_ascii=False), table_name, str(new_rec["id"])))
        with self._lock:
            self._conn.executemany(
                "UPDATE kv_records SET payload = ? WHERE table_name = ? AND record_id = ?",
                params,
            )
            self._conn.commit()
        return updated

    def _delete_rows(self, table_name: str, matched: list[dict[str, Any]]) -> list[dict[str, Any]]:
        params = [(table_name, str(rec["id"])) for rec in matched]
        with self._lock:
            self._conn.executemany(
                "DELETE FROM kv_records WHERE table_name = ? AND record_id = ?",
                params,
            )
            self._conn.commit()
        return matched


class _LocalTableQuery:
    def __init__(self, client: LocalSupabaseClient, table_name: str):
        self._client = client
        self._table = table_name
        self._op: str = "select"
        self._select_cols: str = "*"
        self._count_mode: str | None = None
        self._payload: Any = None
        self._filters: list[tuple[str, str, Any]] = []
        self._orders: list[tuple[str, bool]] = []
        self._limit_n: int | None = None
        self._range_start: int | None = None
        self._range_end: int | None = None

    def select(self, cols: str = "*", count: str | None = None) -> "_LocalTableQuery":
        self._op = "select"
        self._select_cols = cols
        self._count_mode = count
        return self

    def insert(self, payload: dict[str, Any] | list[dict[str, Any]]) -> "_LocalTableQuery":
        self._op = "insert"
        self._payload = payload
        return self

    def update(self, payload: dict[str, Any]) -> "_LocalTableQuery":
        self._op = "update"
        self._payload = payload
        return self

    def delete(self) -> "_LocalTableQuery":
        self._op = "delete"
        return self

    def eq(self, col: str, val: Any) -> "_LocalTableQuery":
        self._filters.append(("eq", col, val))
        return self

    def neq(self, col: str, val: Any) -> "_LocalTableQuery":
        self._filters.append(("neq", col, val))
        return self

    def in_(self, col: str, vals: list[Any] | tuple[Any, ...] | set[Any]) -> "_LocalTableQuery":
        self._filters.append(("in", col, set(vals)))
        return self

    def gt(self, col: str, val: Any) -> "_LocalTableQuery":
        self._filters.append(("gt", col, val))
        return self

    def gte(self, col: str, val: Any) -> "_LocalTableQuery":
        self._filters.append(("gte", col, val))
        return self

    def lt(self, col: str, val: Any) -> "_LocalTableQuery":
        self._filters.append(("lt", col, val))
        return self

    def lte(self, col: str, val: Any) -> "_LocalTableQuery":
        self._filters.append(("lte", col, val))
        return self

    def order(self, col: str, desc: bool = False) -> "_LocalTableQuery":
        self._orders.append((col, desc))
        return self

    def limit(self, n: int) -> "_LocalTableQuery":
        self._limit_n = n
        return self

    def range(self, start: int, end: int) -> "_LocalTableQuery":
        self._range_start = max(0, int(start))
        self._range_end = max(self._range_start, int(end))
        return self

    def _matches(self, row: dict[str, Any]) -> bool:
        for op, col, val in self._filters:
            rv = row.get(col)
            if op == "eq" and rv != val:
                return False
            if op == "neq" and rv == val:
                return False
            if op == "in" and rv not in val:
                return False
            if op in ("gt", "gte", "lt", "lte"):
                if rv is None:
                    return False
                if op == "gt" and not (rv > val):
                    return False
                if op == "gte" and not (rv >= val):
                    return False
                if op == "lt" and not (rv < val):
                    return False
                if op == "lte" and not (rv <= val):
                    return False
        return True

    def execute(self) -> _QueryResponse:
        if self._op == "insert":
            rows = self._payload if isinstance(self._payload, list) else [self._payload]
            if not rows:
                return _QueryResponse(data=[])
            return _QueryResponse(data=self._client._insert_rows(self._table, rows))

        all_rows = self._client._load_table(self._table)
        matched = [r for r in all_rows if self._matches(r)]

        if self._op == "update":
            return _QueryResponse(
                data=self._client._update_rows(self._table, matched, self._payload or {})
            )

        if self._op == "delete":
            return _QueryResponse(data=self._client._delete_rows(self._table, matched))

        total_count = len(matched) if self._count_mode == "exact" else None

        for col, desc in reversed(self._orders):
            matched.sort(key=lambda r, c=col: (r.get(c) is None, r.get(c) or ""), reverse=desc)

        if self._range_start is not None and self._range_end is not None:
            matched = matched[self._range_start : self._range_end + 1]
        elif self._limit_n is not None:
            matched = matched[: self._limit_n]

        if "expedicao_diaria(" in self._select_cols and matched:
            exp_map = {str(e["id"]): e for e in self._client._load_table("expedicao_diaria")}
            enriched = []
            for row in matched:
                exp = exp_map.get(str(row.get("expedicao_id", "")))
                enriched.append(
                    {
                        **row,
                        "expedicao_diaria": (
                            {
                                "cliente": exp.get("cliente"),
                                "horario_planejado": exp.get("horario_planejado"),
                            }
                            if exp
                            else None
                        ),
                    }
                )
            matched = enriched

        return _QueryResponse(data=matched, count=total_count)
