import asyncio
import os
import unittest
from uuid import UUID, uuid4
from unittest.mock import DEFAULT, patch

from fastapi import FastAPI

import main
from app.core.models import ExpedicaoConcluir
from app.routers import expedicao, producao


class QueryResult:
    def __init__(self, data):
        self.data = data


class FakeQuery:
    def __init__(self, db, table_name):
        self.db = db
        self.table_name = table_name
        self.columns = "*"
        self.filters = []
        self.operation = "select"
        self.payload = None
        self.limit_count = None
        self.range_start = 0

    def select(self, columns="*"):
        self.columns = columns
        self.operation = "select"
        return self

    def insert(self, payload):
        self.operation = "insert"
        self.payload = payload
        return self

    def update(self, payload):
        self.operation = "update"
        self.payload = payload
        return self

    def eq(self, column, value):
        self.filters.append(lambda row: row.get(column) == value)
        return self

    def neq(self, column, value):
        self.filters.append(lambda row: row.get(column) != value)
        return self

    def gte(self, column, value):
        self.filters.append(lambda row: row.get(column) is not None and row[column] >= value)
        return self

    def lte(self, column, value):
        self.filters.append(lambda row: row.get(column) is not None and row[column] <= value)
        return self

    def in_(self, column, values):
        self.filters.append(lambda row: row.get(column) in values)
        return self

    def order(self, _column, desc=False):
        return self

    def limit(self, count):
        self.limit_count = count
        return self

    def range(self, start, end):
        self.range_start = start
        self.limit_count = end - start + 1
        return self

    def execute(self):
        rows = self.db.tables.setdefault(self.table_name, [])
        if self.operation == "insert":
            additions = self.payload if isinstance(self.payload, list) else [self.payload]
            for row in additions:
                rows.append({**row, "id": str(uuid4())})
            return QueryResult(additions)

        matches = [row for row in rows if all(check(row) for check in self.filters)]
        if self.operation == "update":
            for row in matches:
                row.update(self.payload)
        if self.limit_count is not None:
            matches = matches[self.range_start : self.range_start + self.limit_count]
        if self.columns == "*":
            return QueryResult(matches)
        columns = [column.strip() for column in self.columns.split(",")]
        return QueryResult([{column: row.get(column) for column in columns} for row in matches])


class FakeSupabase:
    def __init__(self, tables):
        self.tables = tables

    def table(self, name):
        return FakeQuery(self, name)


class RouteProductionSyncTests(unittest.TestCase):
    def test_completion_registers_production_output_once_after_retry(self):
        route_id = str(uuid4())
        db = FakeSupabase(
            {
                "expedicao_diaria": [
                    {
                        "id": route_id,
                        "cliente": "Hospital de teste",
                        "data": "2025-01-10",
                        "horario_planejado": "09:00",
                        "horario_real": None,
                        "status": "pendente",
                        "peso_previsto_kg": 100,
                        "peso_expedido_kg": 0,
                        "planta": "CNN",
                        "turno": "manha",
                    }
                ],
                "producao_diaria": [],
                "alertas_log": [],
            }
        )

        with patch.object(expedicao, "get_supabase", return_value=db):
            asyncio.run(expedicao.concluir_expedicao(UUID(route_id), ExpedicaoConcluir(peso_expedido_kg=72)))
            asyncio.run(expedicao.concluir_expedicao(UUID(route_id), ExpedicaoConcluir(peso_expedido_kg=72)))

        production_outputs = [
            row for row in db.tables["producao_diaria"]
            if row.get("tipo") == "saida" and row.get("cliente") == "Hospital de teste"
        ]
        self.assertEqual(len(production_outputs), 1)
        self.assertEqual(production_outputs[0]["peso_kg"], 72)

    def test_unfinished_expedition_on_past_date_becomes_overdue(self):
        route_id = str(uuid4())
        db = FakeSupabase(
            {
                "expedicao_diaria": [
                    {
                        "id": route_id,
                        "cliente": "Hospital de teste",
                        "data": "2025-01-10",
                        "horario_planejado": "09:00",
                        "horario_real": None,
                        "status": "pendente",
                        "peso_previsto_kg": 100,
                        "peso_expedido_kg": 0,
                    }
                ]
            }
        )

        with patch.object(expedicao, "get_supabase", return_value=db):
            asyncio.run(expedicao.get_expedicoes_hoje("2025-01-10"))

        self.assertEqual(db.tables["expedicao_diaria"][0]["status"], "atrasado")

    def test_history_returns_thirty_calendar_days_including_empty_days(self):
        db = FakeSupabase(
            {
                "producao_diaria": [
                    {"data": "2025-01-10", "tipo": "entrada", "peso_kg": 100},
                    {"data": "2025-01-10", "tipo": "saida", "peso_kg": 94},
                ]
            }
        )

        with patch.object(producao, "get_supabase", return_value=db):
            points = asyncio.run(producao.get_historico("2025-01-10"))["data"]["diario"]

        self.assertEqual(len(points), 30)
        self.assertEqual(points[0]["data"], "2024-12-12")
        self.assertEqual(points[-1]["data"], "2025-01-10")
        self.assertIsNone(points[0]["eficiencia"])
        self.assertEqual(points[-1]["eficiencia"], 94)


class DemoSeedStartupTests(unittest.IsolatedAsyncioTestCase):
    async def test_demo_seeds_are_disabled_unless_explicitly_enabled(self):
        demo_seed_functions = ("seed_one_year", "seed_estoque")
        with patch.dict(os.environ, {"ENABLE_DEMO_SEED": "false", "ENABLE_USER_SEED": "false"}), \
                patch.object(main, "init_supabase"), \
                patch.multiple(main, **{name: DEFAULT for name in (*demo_seed_functions, "seed_usuarios")}) as seeds:
            async with main.lifespan(FastAPI()):
                pass

        for name in demo_seed_functions:
            seeds[name].assert_not_called()
        seeds["seed_usuarios"].assert_not_called()

        with patch.dict(os.environ, {"ENABLE_DEMO_SEED": "true", "ENABLE_USER_SEED": "true"}), \
                patch.object(main, "init_supabase"), \
                patch.multiple(main, **{name: DEFAULT for name in (*demo_seed_functions, "seed_usuarios")}) as seeds:
            async with main.lifespan(FastAPI()):
                pass

        for seed in seeds.values():
            seed.assert_called_once_with()


if __name__ == "__main__":
    unittest.main()
