"""Focused integration tests for canonical KPIs, mock isolation, idempotent driver delivery,
disabled auto-seeds, and 7-day trend honesty.
"""
from __future__ import annotations

import os
import sys
import tempfile
import unittest
from datetime import date, timedelta
from unittest.mock import patch

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from fastapi.testclient import TestClient  # noqa: E402

from app.core.local_db import LocalSupabaseClient  # noqa: E402
from app.core import supabase_client  # noqa: E402
from app.core.timezone import today_iso  # noqa: E402
from main import app  # noqa: E402


class TestOperationalConsistency(unittest.TestCase):
    def setUp(self):
        self._env_backup = {
            k: os.environ.get(k)
            for k in (
                "LOCAL_SQLITE_PATH",
                "ENABLE_DEMO_SEED",
                "ENABLE_USER_SEED",
                "INCLUDE_SIMULATED_DATA",
                "SUPABASE_URL",
                "SUPABASE_ANON_KEY",
                "SUPABASE_SERVICE_ROLE_KEY",
                "GEMINI_API_KEY",
                "CRON_SECRET",
            )
        }
        self.tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
        self.tmp_db.close()
        os.environ["LOCAL_SQLITE_PATH"] = self.tmp_db.name
        os.environ["ENABLE_DEMO_SEED"] = "false"
        os.environ["ENABLE_USER_SEED"] = "false"
        os.environ["INCLUDE_SIMULATED_DATA"] = "false"
        os.environ.pop("SUPABASE_URL", None)
        os.environ.pop("SUPABASE_ANON_KEY", None)
        os.environ.pop("SUPABASE_SERVICE_ROLE_KEY", None)
        os.environ.pop("GEMINI_API_KEY", None)
        os.environ.pop("CRON_SECRET", None)

        supabase_client.reset_supabase_client_for_tests()
        self.client_cm = TestClient(app)
        self.client = self.client_cm.__enter__()
        self.sb = supabase_client.get_supabase()
        self.assertIsInstance(self.sb, LocalSupabaseClient)

    def tearDown(self):
        self.client_cm.__exit__(None, None, None)
        supabase_client.reset_supabase_client_for_tests()
        for k, val in self._env_backup.items():
            if val is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = val
        try:
            os.unlink(self.tmp_db.name)
        except OSError:
            pass

    def test_startup_seeds_can_be_disabled_via_env(self):
        """Server startup with ENABLE_DEMO_SEED=false must NOT insert demo rows."""
        exps = self.sb.table("expedicao_diaria").select("id").execute().data or []
        prods = self.sb.table("producao_diaria").select("id").execute().data or []
        self.assertEqual(len(exps), 0)
        self.assertEqual(len(prods), 0)

        snap = self.client.get("/api/indicadores/resumo?target_date=2026-12-20").json()["data"]
        self.assertFalse(snap["resumo"]["eficiencia_disponivel"])
        self.assertIsNone(snap["resumo"]["eficiencia_pct"])
        self.assertEqual(len(snap["tendencia_7d"]), 7)
        for day in snap["tendencia_7d"]:
            self.assertFalse(day["has_data"])
            self.assertIsNone(day["eficiencia"])

    def test_mock_records_excluded_and_preserved(self):
        """Mock rows must NOT pollute real KPIs and must NOT be deleted from DB."""
        target = "2026-12-22"

        # Insert real production: 1000 entrada, 700 saida -> 70.0%
        self.sb.table("producao_diaria").insert([
            {"data": target, "cliente": "Geral Planta", "tipo": "entrada", "peso_kg": 1000, "turno": "manha", "planta": "CNN", "origem": "manual"},
            {"data": target, "cliente": "Hospital A", "tipo": "saida", "peso_kg": 700, "turno": "manha", "planta": "CNN", "origem": "api"},
            # Mock rows that would distort efficiency to 20% if mixed in!
            {"data": target, "cliente": "Mock Geral", "tipo": "entrada", "peso_kg": 2500, "turno": "manha", "planta": "CNN", "origem": "mock"},
        ]).execute()

        # Insert 1 real expedition and 1 mock expedition
        self.sb.table("expedicao_diaria").insert([
            {"data": target, "cliente": "Hospital Real", "horario_planejado": "10:00", "status": "no_prazo", "peso_previsto_kg": 300, "peso_expedido_kg": 0, "turno": "manha", "planta": "CNN", "observacoes": "Carga real"},
            {"data": target, "cliente": "Hospital Mock", "horario_planejado": "11:00", "status": "atrasado", "peso_previsto_kg": 900, "peso_expedido_kg": 0, "turno": "manha", "planta": "CNN", "observacoes": "[MOCK_DEMO] Gerado em teste"},
        ]).execute()

        snap = self.client.get(f"/api/indicadores/resumo?target_date={target}").json()["data"]
        self.assertTrue(snap["resumo"]["eficiencia_disponivel"])
        self.assertEqual(snap["resumo"]["eficiencia_pct"], 70.0)
        self.assertEqual(snap["resumo"]["entrada_total"], 1000.0)
        self.assertEqual(snap["resumo"]["saida_total"], 700.0)
        self.assertEqual(snap["expedicao_stats"]["total"], 1)
        self.assertEqual(snap["qualidade_dados"]["registros_mock_producao_ignorados"], 1)
        self.assertEqual(snap["qualidade_dados"]["registros_mock_expedicao_ignorados"], 1)

        # Ensure mock rows were NOT deleted
        all_prod = self.sb.table("producao_diaria").select("id, origem").eq("data", target).execute().data
        all_exp = self.sb.table("expedicao_diaria").select("id").eq("data", target).execute().data
        self.assertEqual(len(all_prod), 3)
        self.assertEqual(len(all_exp), 2)

        # AI must report the exact 70.0% and mention mock isolation
        ai_ins = self.client.get(f"/api/ai/insights?date={target}").json()["data"]
        self.assertEqual(ai_ins["eficiencia_pct"], 70.0)
        self.assertIn("70.0%", ai_ins["insights"])
        self.assertIn("mock", ai_ins["insights"].lower())

    def test_exact_consistency_across_endpoints_and_ai(self):
        """API canonical, producao, expedicao, AI insights, and AI chat must report exact same values."""
        target = "2026-12-21"
        self.sb.table("producao_diaria").insert([
            {"data": target, "cliente": "Geral", "tipo": "entrada", "peso_kg": 2000, "turno": "manha", "planta": "Ananindeua", "origem": "manual"},
            {"data": target, "cliente": "Clinica X", "tipo": "saida", "peso_kg": 1400, "turno": "manha", "planta": "Ananindeua", "origem": "api"},
            # Different plant should be excluded when filtering planta=Ananindeua
            {"data": target, "cliente": "Outra", "tipo": "entrada", "peso_kg": 8000, "turno": "manha", "planta": "Natal", "origem": "manual"},
        ]).execute()
        self.sb.table("expedicao_diaria").insert([
            {"data": target, "cliente": "Clinica X", "horario_planejado": "09:00", "horario_real": "08:55", "status": "concluido", "peso_previsto_kg": 1400, "peso_expedido_kg": 1400, "turno": "manha", "planta": "Ananindeua"},
            {"data": target, "cliente": "Hotel Y", "horario_planejado": "14:00", "status": "atrasado", "peso_previsto_kg": 600, "peso_expedido_kg": 0, "turno": "tarde", "planta": "Ananindeua"},
        ]).execute()

        ind = self.client.get(f"/api/indicadores/resumo?target_date={target}&planta=Ananindeua").json()["data"]
        prod = self.client.get(f"/api/producao/hoje?target_date={target}&planta=Ananindeua").json()["data"]
        exp = self.client.get(f"/api/expedicao/hoje?target_date={target}&planta=Ananindeua").json()["data"]
        ai_ins = self.client.get(f"/api/ai/insights?date={target}&planta=Ananindeua").json()["data"]
        ai_chat = self.client.post(
            "/api/ai/chat",
            json={"message": "Qual a eficiência da planta hoje?", "date": target, "planta": "Ananindeua"},
        ).json()["data"]

        # Exact efficiency = 1400 / 2000 = 70.0% everywhere
        self.assertEqual(ind["resumo"]["eficiencia_pct"], 70.0)
        self.assertEqual(prod["resumo"]["eficiencia_pct"], 70.0)
        self.assertEqual(ai_ins["eficiencia_pct"], 70.0)
        self.assertEqual(ai_chat["eficiencia_pct"], 70.0)
        self.assertEqual(ind["expedicao_stats"]["concluidos"], exp["stats"]["concluidos"])
        self.assertEqual(ind["expedicao_stats"]["total"], exp["stats"]["total"])
        self.assertIn("70.0%", ai_ins["insights"])
        self.assertIn("70.0%", ai_chat["answer"])
        self.assertIn(target, ai_chat["answer"])

        # A conflicting efficiency claim must be removed rather than merely prefixed with the canonical value.
        with patch("app.routers.ai._call_gemini_api", return_value=("A eficiência estimada parece ser 20% hoje.", "mock-gemini")):
            ai_guarded = self.client.post(
                "/api/ai/chat",
                json={"message": "Qual a eficiência da planta hoje?", "date": target, "planta": "Ananindeua"},
            ).json()["data"]
            self.assertIn("70.0%", ai_guarded["answer"])
            self.assertIn(target, ai_guarded["answer"])
            self.assertNotIn("20%", ai_guarded["answer"])

    def test_ai_chat_includes_recent_history_for_follow_up_questions(self):
        target = "2026-12-21"
        history = [
            {"role": "user", "content": "Quais expedições estão atrasadas?"},
            {"role": "assistant", "content": "Hotel Y está atrasado."},
        ]
        with patch("app.routers.ai._call_gemini_api", return_value=("Hotel Y está atrasado.", "mock-gemini")) as call:
            response = self.client.post(
                "/api/ai/chat",
                json={
                    "message": "E qual o horário planejado?",
                    "date": target,
                    "planta": "Ananindeua",
                    "conversation_history": history,
                },
            )

        self.assertEqual(response.status_code, 200)
        prompt = call.call_args.args[0]
        self.assertIn("Quais expedições estão atrasadas?", prompt)
        self.assertIn("Hotel Y está atrasado.", prompt)
        self.assertIn("PERGUNTA ATUAL: E qual o horário planejado?", prompt)

    def test_ai_chat_does_not_prepend_metrics_to_unrelated_answers(self):
        answer = "Sou o copiloto operacional e posso explicar as telas do sistema."
        with patch("app.routers.ai._call_gemini_api", return_value=(answer, "mock-gemini")):
            response = self.client.post(
                "/api/ai/chat",
                json={"message": "Qual é o seu papel?", "date": "2026-12-21"},
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["data"]["answer"], answer)

    def test_client_efficiency_uses_client_production_input_and_output(self):
        target = "2026-12-22"
        self.sb.table("producao_diaria").insert([
            {"data": target, "cliente": "Hospital A", "tipo": "entrada", "peso_kg": 1000, "turno": "manha", "planta": "CNN", "origem": "manual"},
            {"data": target, "cliente": "Hospital A", "tipo": "saida", "peso_kg": 950, "turno": "manha", "planta": "CNN", "origem": "api"},
        ]).execute()

        data = self.client.get(f"/api/indicadores/resumo?target_date={target}").json()["data"]
        client = next(row for row in data["por_cliente"] if row["cliente"] == "Hospital A")

        self.assertEqual(client["entrada_real"], 1000.0)
        self.assertEqual(client["saida_real"], 950.0)
        self.assertEqual(client["eficiencia"], 95.0)
        self.assertTrue(client["eficiencia_disponivel"])

    def test_ai_chat_uses_selected_language_and_visible_plant_name(self):
        target = today_iso()
        answer = f"Summary for {target}: plant efficiency is unavailable."

        with patch("app.routers.ai._call_gemini_api", return_value=(answer, "mock-gemini")) as call:
            response = self.client.post(
                "/api/ai/chat",
                json={
                    "message": "Give me an operational summary.",
                    "date": target,
                    "planta": "CNN",
                    "planta_nome": "Ananindeua",
                    "language": "en",
                },
            )

        self.assertEqual(response.status_code, 200)
        prompt = call.call_args.args[0]
        self.assertIn("Responda em English", prompt)
        self.assertIn("planta: Ananindeua", prompt)
        self.assertEqual(response.json()["data"]["answer"], answer)

        with patch("app.routers.ai._call_gemini_api", return_value=(None, None)):
            fallback = self.client.post(
                "/api/ai/chat",
                json={
                    "message": "Give me an operational summary.",
                    "date": target,
                    "planta": "CNN",
                    "planta_nome": "Ananindeua",
                    "language": "en",
                },
            )
        self.assertIn("Operational summary", fallback.json()["data"]["answer"])
        self.assertIn("Ananindeua", fallback.json()["data"]["answer"])

    def test_client_efficiency_is_unavailable_without_any_plant_input(self):
        target = "2026-12-22"
        self.sb.table("producao_diaria").insert([
            {"data": target, "cliente": "Hospital A", "tipo": "saida", "peso_kg": 950, "turno": "manha", "planta": "CNN", "origem": "api"},
        ]).execute()
        self.sb.table("expedicao_diaria").insert({
            "data": target,
            "cliente": "Hospital A",
            "horario_planejado": "12:00",
            "status": "concluido",
            "peso_previsto_kg": 950,
            "peso_expedido_kg": 950,
            "turno": "manha",
            "planta": "CNN",
        }).execute()

        data = self.client.get(f"/api/indicadores/resumo?target_date={target}").json()["data"]
        client = next(row for row in data["por_cliente"] if row["cliente"] == "Hospital A")

        self.assertFalse(client["eficiencia_disponivel"])
        self.assertIsNone(client["eficiencia"])

    def test_client_efficiency_allocates_aggregate_dirty_laundry_input_and_answers_system_questions(self):
        target = "2026-12-22"
        self.sb.table("producao_diaria").insert([
            {"data": target, "cliente": "Geral Planta", "tipo": "entrada", "peso_kg": 1000, "turno": "manha", "planta": "CNN", "origem": "manual"},
            {"data": target, "cliente": "Hospital São Lucas", "tipo": "saida", "peso_kg": 570, "turno": "manha", "planta": "CNN", "origem": "api"},
            {"data": target, "cliente": "Hospital Santa Maria", "tipo": "saida", "peso_kg": 380, "turno": "manha", "planta": "CNN", "origem": "api"},
        ]).execute()
        self.sb.table("expedicao_diaria").insert([
            {
                "data": target,
                "cliente": "Hospital São Lucas",
                "horario_planejado": "10:00",
                "horario_real": "09:50",
                "status": "concluido",
                "peso_previsto_kg": 600,
                "peso_expedido_kg": 570,
                "turno": "manha",
                "planta": "CNN",
            },
            {
                "data": target,
                "cliente": "Hospital Santa Maria",
                "horario_planejado": "11:00",
                "horario_real": "10:55",
                "status": "concluido",
                "peso_previsto_kg": 400,
                "peso_expedido_kg": 380,
                "turno": "manha",
                "planta": "CNN",
            },
            # Duplicate delay rows on the same client/day must be deduplicated in custo_oculto
            {
                "data": target,
                "cliente": "Hotel Plaza",
                "horario_planejado": "08:00",
                "status": "atrasado",
                "peso_previsto_kg": 300,
                "peso_expedido_kg": 0,
                "turno": "manha",
                "planta": "CNN",
            },
            {
                "data": target,
                "cliente": "Hotel Plaza",
                "horario_planejado": "08:00",
                "status": "atrasado",
                "peso_previsto_kg": 300,
                "peso_expedido_kg": 0,
                "turno": "manha",
                "planta": "CNN",
            },
        ]).execute()

        data = self.client.get(f"/api/indicadores/resumo?target_date={target}").json()["data"]
        c_lucas = next(row for row in data["por_cliente"] if row["cliente"] == "Hospital São Lucas")
        c_maria = next(row for row in data["por_cliente"] if row["cliente"] == "Hospital Santa Maria")

        self.assertTrue(c_lucas["eficiencia_disponivel"])
        self.assertTrue(c_maria["eficiencia_disponivel"])
        self.assertEqual(c_lucas["entrada_origem"], "rateio_recepcao_suja")
        self.assertAlmostEqual(
            sum(row["entrada_real"] for row in data["por_cliente"]),
            1000.0,
            places=1,
        )
        self.assertIsNotNone(c_lucas["eficiencia"])
        self.assertEqual(data["custo_oculto"]["atrasos_30d"], 1)
        self.assertLess(data["custo_oculto"]["total_mensal"], 100.0)

        # AI fast insights & comprehensive system knowledge answers
        fast_ins = self.client.get(f"/api/ai/insights?date={target}&fast=true").json()["data"]
        self.assertEqual(fast_ins["eficiencia_pct"], 95.0)
        self.assertIn("95.0%", fast_ins["insights"])

        coala_ans = self.client.post(
            "/api/ai/chat",
            json={"message": "O sistema usa o banco de dados do COALA?", "date": target},
        ).json()["data"]["answer"]
        self.assertIn("independente", coala_ans.lower())
        self.assertIn("coala", coala_ans.lower())

        cli_ans = self.client.post(
            "/api/ai/chat",
            json={"message": "Como está o Hospital São Lucas hoje?", "date": target},
        ).json()["data"]["answer"]
        self.assertIn("Hospital São Lucas", cli_ans)
        self.assertIn("Recebido Sujo", cli_ans)


    def test_end_of_shift_alert_requires_secret_and_sends_only_once(self):
        from unittest.mock import AsyncMock

        from app.routers import expedicao as expedicao_router

        target = today_iso()
        self.sb.table("expedicao_diaria").insert([
            {
                "data": target,
                "cliente": "Hospital A",
                "horario_planejado": "17:00",
                "status": "pendente",
                "peso_previsto_kg": 500,
                "peso_expedido_kg": 0,
                "turno": "tarde",
                "planta": "CNN",
            },
            {
                "data": target,
                "cliente": "Hospital B",
                "horario_planejado": "16:00",
                "horario_real": "15:50",
                "status": "concluido",
                "peso_previsto_kg": 300,
                "peso_expedido_kg": 300,
                "turno": "tarde",
                "planta": "CNN",
            },
        ]).execute()
        with patch.object(
            expedicao_router,
            "disparar_canais_externos",
            new=AsyncMock(return_value=["central_alertas_datalytics"]),
        ) as send:
            missing_secret = self.client.get("/api/expedicao/alerta-fim-turno")
            self.assertEqual(missing_secret.status_code, 503)

            os.environ["CRON_SECRET"] = "test-cron-secret"
            unauthorized = self.client.get(
                "/api/expedicao/alerta-fim-turno",
                headers={"Authorization": "Bearer wrong"},
            )
            self.assertEqual(unauthorized.status_code, 401)

            no_whatsapp = self.client.get(
                "/api/expedicao/alerta-fim-turno",
                headers={"Authorization": "Bearer test-cron-secret"},
            )
            self.assertEqual(no_whatsapp.status_code, 502)
            send.return_value = ["central_alertas_datalytics", "whatsapp_webhook"]

            first = self.client.get(
                "/api/expedicao/alerta-fim-turno",
                headers={"Authorization": "Bearer test-cron-secret"},
            )
            self.assertEqual(first.status_code, 200)
            self.assertEqual(first.json()["data"]["expedicoes_pendentes"], 1)
            self.assertTrue(first.json()["data"]["resultados"][0]["whatsapp_entregue"])

            second = self.client.get(
                "/api/expedicao/alerta-fim-turno",
                headers={"Authorization": "Bearer test-cron-secret"},
            )
            self.assertEqual(second.status_code, 200)
            self.assertTrue(second.json()["data"]["resultados"][0]["duplicado"])
            self.assertEqual(send.await_count, 2)

    def test_driver_checkin_and_idempotent_baixa(self):
        """Concluding via Driver App updates real expedition, inserts EXACTLY 1 saida row, and ignores retries."""
        target = "2026-12-23"
        self.sb.table("producao_diaria").insert([
            {"data": target, "cliente": "Geral", "tipo": "entrada", "peso_kg": 1000, "turno": "manha", "planta": "CNN", "origem": "manual"},
        ]).execute()
        created = self.sb.table("expedicao_diaria").insert({
            "data": target,
            "cliente": "Hospital Vida",
            "horario_planejado": "11:00",
            "status": "atrasado",
            "peso_previsto_kg": 800,
            "peso_expedido_kg": 0,
            "turno": "manha",
            "planta": "CNN",
        }).execute().data[0]
        exp_id = created["id"]

        # Before delivery: 0% (0 / 1000)
        before = self.client.get(f"/api/indicadores/resumo?target_date={target}").json()["data"]
        self.assertEqual(before["resumo"]["eficiencia_pct"], 0.0)
        self.assertEqual(before["expedicao_stats"]["concluidos"], 0)

        # Step 1: check-in
        ci = self.client.post(f"/api/expedicao/{exp_id}/checkin-motorista", json={"motorista": "Ana", "veiculo": "FROTA-02"})
        self.assertEqual(ci.status_code, 200)

        # Step 2: driver baixa (first call)
        b1 = self.client.post(
            f"/api/expedicao/{exp_id}/baixa-motorista",
            json={"motorista": "Ana", "veiculo": "FROTA-02", "recebedor": "João", "peso_expedido_kg": 800},
        ).json()
        self.assertTrue(b1["success"])
        self.assertFalse(b1["already_concluded"])

        # Step 3: retry driver baixa (second call — MUST NOT duplicate saida!)
        b2 = self.client.post(
            f"/api/expedicao/{exp_id}/baixa-motorista",
            json={"motorista": "Ana", "veiculo": "FROTA-02", "recebedor": "João", "peso_expedido_kg": 800},
        ).json()
        self.assertTrue(b2["success"])
        self.assertTrue(b2["already_concluded"])

        # Verify exactly 1 saida row in producao_diaria
        saidas = (
            self.sb.table("producao_diaria")
            .select("*")
            .eq("data", target)
            .eq("tipo", "saida")
            .execute()
            .data
        )
        self.assertEqual(len(saidas), 1)
        self.assertEqual(float(saidas[0]["peso_kg"]), 800.0)

        # After delivery: 80.0% across canonical API, producao, and AI
        after = self.client.get(f"/api/indicadores/resumo?target_date={target}").json()["data"]
        ai_after = self.client.get(f"/api/ai/insights?date={target}").json()["data"]
        self.assertEqual(after["resumo"]["eficiencia_pct"], 80.0)
        self.assertEqual(after["resumo"]["saida_total"], 800.0)
        self.assertEqual(after["expedicao_stats"]["concluidos"], 1)
        self.assertEqual(ai_after["eficiencia_pct"], 80.0)
        self.assertIn("80.0%", ai_after["insights"])

    def test_seven_day_trend_consecutive_and_honest(self):
        """Trend must return 7 consecutive days ending on target_date with nulls for missing days."""
        target = date(2026, 12, 27)
        d_minus_6 = (target - timedelta(days=6)).isoformat()
        d_minus_2 = (target - timedelta(days=2)).isoformat()

        self.sb.table("producao_diaria").insert([
            {"data": d_minus_6, "cliente": "G", "tipo": "entrada", "peso_kg": 1000, "turno": "manha", "planta": "CNN", "origem": "manual"},
            {"data": d_minus_6, "cliente": "C", "tipo": "saida", "peso_kg": 950, "turno": "manha", "planta": "CNN", "origem": "api"},
            {"data": d_minus_2, "cliente": "G", "tipo": "entrada", "peso_kg": 500, "turno": "manha", "planta": "CNN", "origem": "manual"},
            {"data": d_minus_2, "cliente": "C", "tipo": "saida", "peso_kg": 400, "turno": "manha", "planta": "CNN", "origem": "api"},
        ]).execute()

        snap = self.client.get(f"/api/indicadores/resumo?target_date={target.isoformat()}").json()["data"]
        trend = snap["tendencia_7d"]
        self.assertEqual(len(trend), 7)
        self.assertEqual([t["data"] for t in trend], [(target - timedelta(days=6 - i)).isoformat() for i in range(7)])

        self.assertTrue(trend[0]["has_data"])
        self.assertEqual(trend[0]["eficiencia"], 95.0)
        self.assertFalse(trend[1]["has_data"])
        self.assertIsNone(trend[1]["eficiencia"])
        self.assertTrue(trend[4]["has_data"])
        self.assertEqual(trend[4]["eficiencia"], 80.0)
        self.assertFalse(trend[6]["has_data"])
        self.assertIsNone(trend[6]["eficiencia"])

    def test_no_fake_rfid_or_oee_in_ai_answers(self):
        """AI must explicitly report RFID and OEE telemetry as unavailable instead of inventing values."""
        target = "2026-12-23"
        rfid_ans = self.client.post(
            "/api/ai/chat",
            json={"message": "Quantas peças estão na lavagem RFID agora?", "date": target},
        ).json()["data"]["answer"]
        oee_ans = self.client.post(
            "/api/ai/chat",
            json={"message": "Qual o OEE das calandras e máquinas?", "date": target},
        ).json()["data"]["answer"]
        self.assertIn("indispon", rfid_ans.lower())
        self.assertIn("indispon", oee_ans.lower())
        self.assertNotIn("92% oee", oee_ans.lower())
        self.assertNotIn("m-03", oee_ans.lower())


class TestFastAPIAutoSimulation(unittest.TestCase):
    def test_fastapi_auto_simulation_feeds_all_screens_and_ai_consistently(self):
        """With default env, FastAPI populates expedicao, producao, estoque, usuarios and all endpoints match."""
        env_backup = {
            k: os.environ.get(k)
            for k in (
                "LOCAL_SQLITE_PATH",
                "ENABLE_DEMO_SEED",
                "ENABLE_USER_SEED",
                "INCLUDE_SIMULATED_DATA",
                "VERCEL",
                "SUPABASE_URL",
                "SUPABASE_ANON_KEY",
                "SUPABASE_SERVICE_ROLE_KEY",
                "GEMINI_API_KEY",
            )
        }
        tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
        tmp_db.close()
        try:
            os.environ["LOCAL_SQLITE_PATH"] = tmp_db.name
            os.environ["VERCEL"] = "1"
            for key in ("ENABLE_DEMO_SEED", "ENABLE_USER_SEED", "INCLUDE_SIMULATED_DATA"):
                os.environ.pop(key, None)
            for key in ("SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "GEMINI_API_KEY"):
                os.environ.pop(key, None)

            supabase_client.reset_supabase_client_for_tests()
            with TestClient(app) as client:
                sb = supabase_client.get_supabase()
                self.assertGreater(len(sb.table("expedicao_diaria").select("id").execute().data or []), 0)
                self.assertGreater(len(sb.table("producao_diaria").select("id").execute().data or []), 0)
                self.assertGreater(len(sb.table("estoque").select("id").execute().data or []), 0)
                self.assertGreater(len(sb.table("usuarios").select("id").execute().data or []), 0)

                ind = client.get("/api/indicadores/resumo").json()["data"]
                prod = client.get("/api/producao/hoje").json()["data"]
                exp = client.get("/api/expedicao/hoje").json()["data"]
                ai_ins = client.get("/api/ai/insights").json()["data"]
                ai_chat = client.post(
                    "/api/ai/chat",
                    json={"message": "Qual a eficiência da planta hoje?"},
                ).json()["data"]

                self.assertTrue(ind["resumo"]["eficiencia_disponivel"])
                self.assertTrue(ind["qualidade_dados"]["dados_simulados_api"])
                self.assertGreater(len(exp["expedicoes"]), 0)
                self.assertEqual(len(ind["tendencia_7d"]), 7)
                self.assertTrue(all(d["has_data"] for d in ind["tendencia_7d"]))

                ef = ind["resumo"]["eficiencia_pct"]
                self.assertEqual(prod["resumo"]["eficiencia_pct"], ef)
                self.assertEqual(ai_ins["eficiencia_pct"], ef)
                self.assertIn(f"{ef:.1f}%", ai_ins["insights"])
                self.assertIn(f"{ef:.1f}%", ai_chat["answer"])
        finally:
            supabase_client.reset_supabase_client_for_tests()
            for k, val in env_backup.items():
                if val is None:
                    os.environ.pop(k, None)
                else:
                    os.environ[k] = val
            try:
                os.unlink(tmp_db.name)
            except OSError:
                pass

    def test_postgrest_1000_row_cap_does_not_truncate_active_day_or_duplicate_seed(self):
        """Even with PostgREST capping every response at 1,000 rows, pagination must return the active day and avoid duplicate seeds."""
        from app.core.local_db import _LocalTableQuery
        from app.core.seed_data import ensure_window_seeded

        env_backup = {
            k: os.environ.get(k)
            for k in (
                "LOCAL_SQLITE_PATH",
                "ENABLE_DEMO_SEED",
                "ENABLE_USER_SEED",
                "INCLUDE_SIMULATED_DATA",
                "SUPABASE_URL",
                "SUPABASE_ANON_KEY",
                "SUPABASE_SERVICE_ROLE_KEY",
                "GEMINI_API_KEY",
            )
        }
        tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
        tmp_db.close()
        orig_execute = _LocalTableQuery.execute

        def capped_execute(q_self):
            resp = orig_execute(q_self)
            if q_self._op == "select" and len(resp.data) > 1000:
                resp.data = resp.data[:1000]
            return resp

        try:
            os.environ["LOCAL_SQLITE_PATH"] = tmp_db.name
            os.environ["ENABLE_DEMO_SEED"] = "false"
            os.environ["ENABLE_USER_SEED"] = "false"
            os.environ["INCLUDE_SIMULATED_DATA"] = "true"
            for key in ("SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "GEMINI_API_KEY"):
                os.environ.pop(key, None)

            supabase_client.reset_supabase_client_for_tests()
            with TestClient(app) as client:
                sb = supabase_client.get_supabase()
                target = date(2026, 12, 25)

                # Fill 6 older days with 1,200 rows each table (past PostgREST's 1,000-row cap)
                prod_rows = []
                exp_rows = []
                for day_idx in range(1, 7):
                    d_str = (target - timedelta(days=day_idx)).isoformat()
                    for i in range(200):
                        prod_rows.append({"data": d_str, "cliente": f"C{i}", "tipo": "entrada", "peso_kg": 10, "turno": "manha", "planta": "CNN", "origem": "mock"})
                        exp_rows.append({"data": d_str, "cliente": f"C{i}", "horario_planejado": "08:00", "horario_real": None, "status": "atrasado", "peso_previsto_kg": 10, "peso_expedido_kg": 0, "turno": "manha", "planta": "CNN"})

                # Target day (2026-12-25) has exact 75.0% efficiency (1500 / 2000) and 1 expedition
                t_str = target.isoformat()
                prod_rows.extend([
                    {"data": t_str, "cliente": "Geral", "tipo": "entrada", "peso_kg": 2000, "turno": "manha", "planta": "CNN", "origem": "mock"},
                    {"data": t_str, "cliente": "Hosp", "tipo": "saida", "peso_kg": 1500, "turno": "manha", "planta": "CNN", "origem": "mock"},
                ])
                exp_rows.append({"data": t_str, "cliente": "Hosp", "horario_planejado": "09:00", "horario_real": "08:55", "status": "concluido", "peso_previsto_kg": 1500, "peso_expedido_kg": 1500, "turno": "manha", "planta": "CNN"})

                sb.table("producao_diaria").insert(prod_rows).execute()
                sb.table("expedicao_diaria").insert(exp_rows).execute()
                exp_count_before = len(exp_rows)

                with patch.object(_LocalTableQuery, "execute", capped_execute):
                    snap = client.get(f"/api/indicadores/resumo?target_date={t_str}").json()["data"]
                    hist = client.get(f"/api/producao/historico?target_date={t_str}").json()["data"]
                    ensure_window_seeded(target, days_back=6)

                exp_count_after = len(sb.table("expedicao_diaria").select("id").execute().data or [])

                self.assertTrue(snap["resumo"]["eficiencia_disponivel"])
                self.assertEqual(snap["resumo"]["entrada_total"], 2000.0)
                self.assertEqual(snap["resumo"]["saida_total"], 1500.0)
                self.assertEqual(snap["resumo"]["eficiencia_pct"], 75.0)
                self.assertEqual(snap["expedicao_stats"]["total"], 1)

                h_today = next(d for d in hist["diario"] if d["data"] == t_str)
                self.assertEqual(h_today["eficiencia"], 75.0)
                self.assertEqual(exp_count_after, exp_count_before)
        finally:
            supabase_client.reset_supabase_client_for_tests()
            for k, val in env_backup.items():
                if val is None:
                    os.environ.pop(k, None)
                else:
                    os.environ[k] = val
            try:
                os.unlink(tmp_db.name)
            except OSError:
                pass

    def test_rota_avulsa_notificar_broadcast_and_nps_resumo(self):
        """Verify Rota Avulsa plant CNN visibility, /notificar & /broadcast-atrasos date/plant filtering, and NPS /resumo ordering."""
        from app.routers.auth import _create_token

        env_backup = {
            k: os.environ.get(k)
            for k in (
                "LOCAL_SQLITE_PATH",
                "ENABLE_DEMO_SEED",
                "ENABLE_USER_SEED",
                "INCLUDE_SIMULATED_DATA",
                "SUPABASE_URL",
                "SUPABASE_ANON_KEY",
                "SUPABASE_SERVICE_ROLE_KEY",
                "GEMINI_API_KEY",
            )
        }
        tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
        tmp_db.close()
        try:
            os.environ["LOCAL_SQLITE_PATH"] = tmp_db.name
            os.environ["ENABLE_DEMO_SEED"] = "false"
            os.environ["ENABLE_USER_SEED"] = "false"
            os.environ["INCLUDE_SIMULATED_DATA"] = "true"
            for key in ("SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "GEMINI_API_KEY"):
                os.environ.pop(key, None)

            supabase_client.reset_supabase_client_for_tests()
            with TestClient(app) as client:
                sb = supabase_client.get_supabase()
                token = _create_token("u-gestor", "gestor@elis.com", "gestor")
                headers = {"Authorization": f"Bearer {token}"}
                target = "2026-12-26"

                # 1. Create Rota Avulsa in CNN and ensure it appears under planta=CNN
                create_resp = client.post(
                    f"/api/expedicao/?target_date={target}",
                    headers=headers,
                    json={
                        "cliente": "Hospital Avulso Teste",
                        "horario_planejado": "08:00",
                        "peso_previsto_kg": 520,
                        "turno": "manha",
                        "planta": "CNN",
                        "observacoes": "[ROTA_AVULSA] Emergência",
                    },
                )
                self.assertEqual(create_resp.status_code, 200)
                exp_list = client.get(f"/api/expedicao/hoje?target_date={target}&planta=CNN").json()["data"]["expedicoes"]
                self.assertTrue(any(e["cliente"] == "Hospital Avulso Teste" for e in exp_list))

                # Seed a delayed load in another plant (Natal) to ensure broadcast honors planta filter
                sb.table("expedicao_diaria").insert({
                    "data": target,
                    "cliente": "Hospital Natal",
                    "horario_planejado": "07:00",
                    "status": "atrasado",
                    "peso_previsto_kg": 300,
                    "peso_expedido_kg": 0,
                    "turno": "manha",
                    "planta": "Natal",
                }).execute()

                # 2. Omnichannel /notificar (IoT bottleneck alert flow)
                notif = client.post(
                    "/api/expedicao/notificar",
                    headers=headers,
                    json={
                        "titulo": "Alerta de Manutenção IoT — Lavadora Contínua (M-03)",
                        "cliente": "Lavadora Contínua (M-03)",
                        "mensagem": "Teste de protocolo auditado",
                        "tipo": "atrasado",
                    },
                )
                self.assertEqual(notif.status_code, 200)
                self.assertTrue(notif.json()["data"]["protocolo"].startswith("ELIS-"))

                # 3. /broadcast-atrasos must honor target_date + planta=CNN and exclude Natal
                bc = client.post(
                    f"/api/expedicao/broadcast-atrasos?target_date={target}&planta=CNN",
                    headers=headers,
                )
                self.assertEqual(bc.status_code, 200)
                bc_data = bc.json()
                self.assertTrue(bc_data["data"]["protocolo"].startswith("IA-"))
                self.assertIn("Hospital Avulso Teste", bc_data["data"]["mensagem"])
                self.assertNotIn("Hospital Natal", bc_data["data"]["mensagem"])

                # 4. /cliente/{nome} deduplicates repeated occurrences on same day/status
                sb.table("expedicao_diaria").insert([
                    {"data": target, "cliente": "Hospital Avulso Teste", "horario_planejado": "08:00", "status": "atrasado", "peso_previsto_kg": 520, "peso_expedido_kg": 0, "turno": "manha", "planta": "CNN"},
                    {"data": target, "cliente": "Hospital Avulso Teste", "horario_planejado": "08:00", "status": "atrasado", "peso_previsto_kg": 520, "peso_expedido_kg": 0, "turno": "manha", "planta": "CNN"},
                ]).execute()
                ficha = client.get(f"/api/expedicao/cliente/Hospital%20Avulso%20Teste?target_date={target}&planta=CNN").json()["data"]
                self.assertEqual(len(ficha["ocorrencias"]), 1)

                # 5. AI in simulation mode must match canonical efficiency and NOT claim mock excluded
                sb.table("producao_diaria").insert([
                    {"data": target, "cliente": "Geral", "tipo": "entrada", "peso_kg": 1000, "turno": "manha", "planta": "CNN", "origem": "mock"},
                    {"data": target, "cliente": "Hosp", "tipo": "saida", "peso_kg": 750, "turno": "manha", "planta": "CNN", "origem": "mock"},
                ]).execute()
                ind = client.get(f"/api/indicadores/resumo?target_date={target}&planta=CNN").json()["data"]
                ai_chat = client.post(
                    "/api/ai/chat",
                    json={"message": "Qual a eficiência da planta?", "date": target, "planta": "CNN"},
                ).json()["data"]
                self.assertEqual(ind["resumo"]["eficiencia_pct"], 75.0)
                self.assertEqual(ai_chat["eficiencia_pct"], 75.0)
                self.assertIn("75.0%", ai_chat["answer"])
                self.assertNotIn("sem `mock`", ai_chat["answer"].lower())
                self.assertNotIn("mock excluído", ai_chat["answer"].lower())

                # 6. NPS /resumo returns score and comments ordered newest first
                client.post("/api/nps/", json={"nota": 6, "comentario": "Primeiro", "pagina": "dashboard"})
                client.post("/api/nps/", json={"nota": 10, "comentario": "Excelente painel", "pagina": "home"})
                nps_res = client.get("/api/nps/resumo").json()["data"]
                self.assertEqual(nps_res["total"], 2)
                self.assertEqual(nps_res["promotores"], 1)
                self.assertEqual(nps_res["detratores"], 1)
                self.assertEqual(nps_res["nps_score"], 0)
        finally:
            supabase_client.reset_supabase_client_for_tests()
            for k, val in env_backup.items():
                if val is None:
                    os.environ.pop(k, None)
                else:
                    os.environ[k] = val
            try:
                os.unlink(tmp_db.name)
            except OSError:
                pass


if __name__ == "__main__":
    unittest.main()
