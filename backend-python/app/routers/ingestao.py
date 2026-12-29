import io
import logging
import random
import unicodedata
from datetime import datetime, time as dt_time, timedelta

import openpyxl
from fastapi import APIRouter, Depends, UploadFile, File, HTTPException, Query

from app.core.metrics_engine import invalidate_operational_cache
from app.core.status_engine import calcular_status
from app.core.supabase_client import get_supabase
from app.core.timezone import now_brt, today_brt, today_iso
from app.routers.auth import require_operacional

logger = logging.getLogger(__name__)
router = APIRouter()

# Max upload size: 10MB
MAX_UPLOAD_BYTES = 10 * 1024 * 1024


def _normalize_slug(text: str) -> str:
    """Remove accents and lowercase string for safe ENUM matching."""
    nfkd = unicodedata.normalize("NFKD", str(text).strip().lower())
    return "".join(c for c in nfkd if not unicodedata.combining(c))


def _normalize_turno(raw: object) -> str:
    s = _normalize_slug(str(raw or "manha"))
    if "tarde" in s:
        return "tarde"
    if "noite" in s:
        return "noite"
    return "manha"


def _normalize_horario(raw: object) -> str | None:
    if raw is None:
        return None
    if isinstance(raw, (datetime, dt_time)):
        return raw.strftime("%H:%M")
    s = str(raw).strip()
    if len(s) >= 5 and ":" in s:
        parts = s.split(":")
        try:
            h, m = int(parts[0]), int(parts[1])
            if 0 <= h <= 23 and 0 <= m <= 59:
                return f"{h:02d}:{m:02d}"
        except ValueError:
            return None
    return None


@router.post("/excel")
async def importar_excel(
    file: UploadFile = File(...),
    target_date: str | None = Query(default=None, description="Data alvo YYYY-MM-DD (padrão: hoje BRT)"),
    planta: str = Query(default="CNN", max_length=50, description="Planta de destino"),
    user: dict = Depends(require_operacional),
):
    """
    Importa dados de uma planilha Excel (.xlsx) para expedicao_diaria.
    Colunas esperadas: cliente, horario_planejado, peso_previsto_kg, turno
    """
    if not file.filename or not file.filename.lower().endswith((".xlsx", ".xls")):
        raise HTTPException(400, "Arquivo deve ser .xlsx ou .xls")

    try:
        content = await file.read()

        if len(content) > MAX_UPLOAD_BYTES:
            raise HTTPException(400, f"Arquivo excede o limite de {MAX_UPLOAD_BYTES // (1024*1024)}MB")

        wb = openpyxl.load_workbook(io.BytesIO(content), data_only=True)
        sheet = wb.active
        rows = list(sheet.iter_rows(values_only=True))
        if not rows or len(rows) < 2:
            raise HTTPException(400, "Planilha vazia ou sem linhas de dados")

        raw_headers = [_normalize_slug(h).replace(" ", "_") if h is not None else "" for h in rows[0]]
        header_map = {h: idx for idx, h in enumerate(raw_headers) if h}

        required = {"cliente", "horario_planejado"}
        if not required.issubset(set(header_map.keys())):
            raise HTTPException(
                400,
                f"Colunas obrigatórias: cliente, horario_planejado. Encontradas: {list(header_map.keys())}",
            )

        sb = get_supabase()
        dt_ref_str = target_date[:10] if target_date else today_iso()
        try:
            datetime.strptime(dt_ref_str, "%Y-%m-%d")
        except ValueError:
            dt_ref_str = today_iso()
        planta_clean = (planta or "CNN").strip() or "CNN"

        payloads = []
        for row in rows[1:]:
            if not row or not any(v is not None and str(v).strip() for v in row):
                continue

            cliente_val = row[header_map["cliente"]] if header_map["cliente"] < len(row) else None
            horario_val = row[header_map["horario_planejado"]] if header_map["horario_planejado"] < len(row) else None

            horario_str = _normalize_horario(horario_val)
            if not cliente_val or not str(cliente_val).strip() or not horario_str:
                continue

            peso_val = 0.0
            if "peso_previsto_kg" in header_map and header_map["peso_previsto_kg"] < len(row):
                try:
                    peso_val = max(0.0, float(row[header_map["peso_previsto_kg"]] or 0))
                except (ValueError, TypeError):
                    peso_val = 0.0

            turno_raw = (
                row[header_map["turno"]]
                if "turno" in header_map and header_map["turno"] < len(row)
                else None
            )
            turno_val = _normalize_turno(turno_raw) if turno_raw else (
                "manha" if int(horario_str[:2]) < 12 else ("tarde" if int(horario_str[:2]) < 18 else "noite")
            )

            status_calc = calcular_status(horario_str, None, "pendente", dt_ref_str)

            payloads.append(
                {
                    "cliente": str(cliente_val).strip(),
                    "horario_planejado": horario_str,
                    "peso_previsto_kg": peso_val,
                    "turno": turno_val,
                    "data": dt_ref_str,
                    "status": status_calc,
                    "planta": planta_clean,
                    "observacoes": f"Importado via Excel ({file.filename})",
                }
            )

        if not payloads:
            raise HTTPException(400, "Nenhuma linha válida encontrada na planilha (verifique horários HH:MM).")

        sb.table("expedicao_diaria").insert(payloads).execute()

        try:
            sb.table("alertas_log").insert(
                {
                    "tipo": "concluido",
                    "mensagem": f"📥 Planilha '{file.filename}' importada ({len(payloads)} expedições adicionadas)",
                    "planta": planta_clean,
                }
            ).execute()
        except Exception:
            pass

        invalidate_operational_cache()
        return {
            "success": True,
            "message": f"{len(payloads)} expedições importadas com sucesso de {file.filename}",
            "data": {"total_importados": len(payloads), "arquivo": file.filename, "data": dt_ref_str, "planta": planta_clean},
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Erro ao processar Excel: %s", e)
        raise HTTPException(500, f"Erro ao processar Excel: {str(e)}")


@router.post("/excel-producao")
async def importar_excel_producao(
    file: UploadFile = File(...),
    target_date: str | None = Query(default=None, description="Data alvo YYYY-MM-DD (padrão: hoje BRT)"),
    planta: str = Query(default="CNN", max_length=50, description="Planta de destino"),
    user: dict = Depends(require_operacional),
):
    """
    Importa dados de produção de uma planilha Excel.
    Colunas: cliente, tipo (entrada/saida), peso_kg, turno
    """
    if not file.filename or not file.filename.lower().endswith((".xlsx", ".xls")):
        raise HTTPException(400, "Arquivo deve ser .xlsx ou .xls")

    try:
        content = await file.read()

        if len(content) > MAX_UPLOAD_BYTES:
            raise HTTPException(400, f"Arquivo excede o limite de {MAX_UPLOAD_BYTES // (1024*1024)}MB")

        wb = openpyxl.load_workbook(io.BytesIO(content), data_only=True)
        sheet = wb.active
        rows = list(sheet.iter_rows(values_only=True))
        if not rows or len(rows) < 2:
            raise HTTPException(400, "Planilha vazia ou sem linhas de dados")

        raw_headers = [_normalize_slug(h).replace(" ", "_") if h is not None else "" for h in rows[0]]
        header_map = {h: idx for idx, h in enumerate(raw_headers) if h}

        required = {"tipo", "peso_kg"}
        if not required.issubset(set(header_map.keys())):
            raise HTTPException(400, f"Colunas obrigatórias: tipo, peso_kg. Encontradas: {list(header_map.keys())}")

        sb = get_supabase()
        dt_ref_str = target_date[:10] if target_date else today_iso()
        try:
            datetime.strptime(dt_ref_str, "%Y-%m-%d")
        except ValueError:
            dt_ref_str = today_iso()
        planta_clean = (planta or "CNN").strip() or "CNN"

        payloads = []
        for row in rows[1:]:
            if not row or not any(v is not None and str(v).strip() for v in row):
                continue

            tipo_raw = row[header_map["tipo"]] if header_map["tipo"] < len(row) else None
            peso_val = row[header_map["peso_kg"]] if header_map["peso_kg"] < len(row) else None

            if tipo_raw is None or peso_val is None:
                continue

            tipo_slug = _normalize_slug(str(tipo_raw))
            tipo_clean = "saida" if "sai" in tipo_slug else ("entrada" if "ent" in tipo_slug else "")
            if not tipo_clean:
                continue

            try:
                peso_float = float(peso_val)
                if peso_float <= 0:
                    continue
            except (ValueError, TypeError):
                continue

            cliente_val = "Geral Planta"
            if "cliente" in header_map and header_map["cliente"] < len(row) and row[header_map["cliente"]]:
                cliente_val = str(row[header_map["cliente"]]).strip()

            turno_raw = (
                row[header_map["turno"]]
                if "turno" in header_map and header_map["turno"] < len(row)
                else "manha"
            )

            payloads.append(
                {
                    "cliente": cliente_val,
                    "tipo": tipo_clean,
                    "peso_kg": peso_float,
                    "turno": _normalize_turno(turno_raw),
                    "data": dt_ref_str,
                    "origem": "excel",
                    "planta": planta_clean,
                }
            )

        if not payloads:
            raise HTTPException(400, "Nenhum registro válido encontrado (tipo deve ser entrada ou saida).")

        sb.table("producao_diaria").insert(payloads).execute()
        invalidate_operational_cache()

        return {
            "success": True,
            "message": f"{len(payloads)} registros de produção importados com sucesso",
            "data": {"total_importados": len(payloads), "arquivo": file.filename, "data": dt_ref_str, "planta": planta_clean},
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Erro ao processar Excel de produção: %s", e)
        raise HTTPException(500, f"Erro ao processar Excel: {str(e)}")


@router.post("/mock-coala")
async def mock_coala_data(
    force_batch: bool = Query(default=False, description="Sincroniza lote incremental mesmo se já houver dados hoje"),
    user: dict = Depends(require_operacional),
):
    """
    Simula sincronização desacoplada com o barramento/lote COALA (sem acesso direto ao banco legado).
    """
    sb = get_supabase()
    today = today_iso()
    now = now_brt()

    check = sb.table("expedicao_diaria").select("id, cliente").eq("data", today).execute()
    existing_rows = check.data or []
    if existing_rows and not force_batch:
        return {
            "success": True,
            "message": "Base do dia já sincronizada. Use sincronização incremental para puxar novo lote COALA.",
            "data": {"inseridos": 0},
        }

    all_clients = [
        "Hospital São Lucas",
        "Hospital das Clínicas",
        "Rede de Hotéis Plaza",
        "Indústria Automotiva XYZ",
        "Hospital Santa Maria",
        "Resort Internacional Sul",
        "Indústria Farmacêutica Vida",
        "Maternidade Central",
        "Hotel Executivo Faria Lima",
        "Metalúrgica Nacional",
        "Hospital de Câncer Esperança",
        "Rede D'Or São Luiz",
        "Indústria Química Apex",
        "Hotel Ibis Paulista",
        "Hospital Sírio Libanês",
    ]

    batch_size = 3 if (existing_rows and force_batch) else 12
    pool = [c for c in all_clients if c not in {r["cliente"] for r in existing_rows}] or all_clients
    selected_clients = random.sample(pool, min(batch_size, len(pool)))

    expedicoes = []
    producoes = []
    peso_batch_total = 0

    for idx, cliente in enumerate(selected_clients):
        peso_prev = random.randint(1200, 3200)
        peso_batch_total += peso_prev

        if force_batch:
            # Incremental sync: realistic upcoming / imminent loads
            offset_min = [18, 45, 90, 125][idx % 4]
            dt_plan = now + timedelta(minutes=offset_min)
            h_plan = dt_plan.strftime("%H:%M")
            h_real = None
            peso_exp = 0
            status_val = calcular_status(h_plan, None, "pendente", today)
        else:
            status_choice = random.choice(["concluido", "no_prazo", "proximo", "atrasado"])
            if status_choice == "concluido":
                h_plan = (now - timedelta(minutes=random.randint(60, 240))).strftime("%H:%M")
                h_real = (now - timedelta(minutes=random.randint(50, 230))).strftime("%H:%M")
                peso_exp = peso_prev
                status_val = "concluido"
            elif status_choice == "atrasado":
                h_plan = (now - timedelta(minutes=random.randint(25, 110))).strftime("%H:%M")
                h_real = None
                peso_exp = 0
                status_val = "atrasado"
            elif status_choice == "proximo":
                h_plan = (now + timedelta(minutes=random.randint(8, 25))).strftime("%H:%M")
                h_real = None
                peso_exp = 0
                status_val = "proximo"
            else:
                h_plan = (now + timedelta(minutes=random.randint(45, 180))).strftime("%H:%M")
                h_real = None
                peso_exp = 0
                status_val = "no_prazo"

        turno_val = "manha" if int(h_plan[:2]) < 12 else ("tarde" if int(h_plan[:2]) < 18 else "noite")
        expedicoes.append(
            {
                "cliente": cliente,
                "horario_planejado": h_plan,
                "horario_real": h_real,
                "status": status_val,
                "data": today,
                "peso_previsto_kg": peso_prev,
                "peso_expedido_kg": peso_exp,
                "turno": turno_val,
                "planta": "CNN",
                "observacoes": "[MOCK_DEMO] Simulação demonstrativa de conector COALA (não operacional)",
            }
        )

    if expedicoes:
        sb.table("expedicao_diaria").insert(expedicoes).execute()

    entrada_lote = int(peso_batch_total * 0.96)
    producoes.append(
        {
            "cliente": "Geral Planta",
            "tipo": "entrada",
            "peso_kg": entrada_lote,
            "turno": "manha" if now.hour < 12 else "tarde",
            "data": today,
            "origem": "mock",
            "planta": "CNN",
        }
    )

    for exp in expedicoes:
        if exp["status"] == "concluido" and exp["peso_expedido_kg"] > 0:
            producoes.append(
                {
                    "cliente": exp["cliente"],
                    "tipo": "saida",
                    "peso_kg": exp["peso_expedido_kg"],
                    "turno": exp["turno"],
                    "data": today,
                    "origem": "mock",
                    "planta": "CNN",
                }
            )

    if producoes:
        sb.table("producao_diaria").insert(producoes).execute()

    try:
        sb.table("alertas_log").insert(
            {
                "tipo": "concluido",
                "mensagem": f"🧪 [MOCK_DEMO] Simulação COALA: {len(expedicoes)} cargas demonstrativas ({entrada_lote} kg, isoladas dos KPIs reais)",
                "planta": "CNN",
            }
        ).execute()
    except Exception:
        pass

    invalidate_operational_cache()
    return {
        "success": True,
        "message": f"Lote demonstrativo gravado com origem='mock': {len(expedicoes)} expedições (isolado dos KPIs reais).",
        "data": {"inseridos": len(expedicoes), "peso_entrada_kg": entrada_lote, "origem": "mock"},
    }


@router.post("/mock-historico")
async def mock_historico_data(user: dict = Depends(require_operacional)):
    """Grava histórico demonstrativo (origem='mock') dos últimos 30 dias, isolado dos KPIs reais."""
    sb = get_supabase()
    today = today_brt()
    thirty_ago = (today - timedelta(days=30)).isoformat()

    existing_prod = (
        sb.table("producao_diaria")
        .select("data")
        .gte("data", thirty_ago)
        .limit(1000)
        .execute()
    )
    existing_dates = {r["data"] for r in (existing_prod.data or [])}

    expedicoes = []
    producoes = []
    clients = [
        "Hospital São Lucas",
        "Hospital das Clínicas",
        "Rede de Hotéis Plaza",
        "Indústria Automotiva XYZ",
        "Hospital Santa Maria",
    ]

    for i in range(1, 31):
        dt = (today - timedelta(days=i)).isoformat()
        if dt in existing_dates:
            continue

        entrada = random.randint(22000, 28000)
        eficiencia = random.uniform(0.88, 0.98)
        saida = int(entrada * eficiencia)

        producoes.append(
            {
                "cliente": "Geral Planta",
                "tipo": "entrada",
                "peso_kg": entrada,
                "turno": "manha",
                "data": dt,
                "origem": "mock",
                "planta": "CNN",
            }
        )
        producoes.append(
            {
                "cliente": "Geral Planta",
                "tipo": "saida",
                "peso_kg": saida,
                "turno": "manha",
                "data": dt,
                "origem": "mock",
                "planta": "CNN",
            }
        )

        for _ in range(random.randint(5, 10)):
            status_choice = "concluido" if random.random() > 0.15 else "atrasado"
            peso_p = random.randint(1500, 3800)
            expedicoes.append(
                {
                    "cliente": random.choice(clients),
                    "horario_planejado": "12:00",
                    "horario_real": "11:50" if status_choice == "concluido" else None,
                    "status": status_choice,
                    "data": dt,
                    "peso_previsto_kg": peso_p,
                    "peso_expedido_kg": peso_p if status_choice == "concluido" else 0,
                    "turno": "manha",
                    "planta": "CNN",
                    "observacoes": "[MOCK_DEMO] Histórico demonstrativo (não operacional)",
                }
            )

    if producoes:
        sb.table("producao_diaria").insert(producoes).execute()
    if expedicoes:
        sb.table("expedicao_diaria").insert(expedicoes).execute()

    invalidate_operational_cache()
    return {
        "success": True,
        "message": "Histórico demonstrativo gravado com origem='mock' (isolado dos KPIs reais).",
        "data": {"origem": "mock", "producoes": len(producoes), "expedicoes": len(expedicoes)},
    }

