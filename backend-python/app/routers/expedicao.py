"""Sprint 01 – Expedição, Central Omnichannel & Ficha Estratégica de Clientes"""
import asyncio
import hashlib
import logging
import os
import re
import secrets
import threading
import urllib.parse
from datetime import date, timedelta
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request

from app.core.metrics_engine import (
    default_include_mock,
    enrich_expedicoes_with_d1,
    evaluate_expedicoes,
    fetch_all_rows,
    invalidate_operational_cache,
    is_mock_expedicao_row,
    normalize_planta,
    normalize_target_date,
)
from app.core.models import (
    ExpedicaoCreate,
    ExpedicaoConcluir,
    ExpedicaoUpdate,
    MotoristaBaixa,
    MotoristaCheckin,
    NotificacaoDisparo,
)
from app.core.status_engine import calcular_status
from app.core.supabase_client import get_supabase
from app.core.timezone import now_brt, now_hm, now_iso, today_brt, today_iso
from app.routers.auth import require_operacional

logger = logging.getLogger(__name__)
router = APIRouter()

_baixa_locks: dict[str, threading.Lock] = {}
_baixa_locks_guard = threading.Lock()


def _get_baixa_lock(exp_id: str) -> threading.Lock:
    with _baixa_locks_guard:
        if len(_baixa_locks) > 4096:
            _baixa_locks.clear()
        lock = _baixa_locks.get(exp_id)
        if lock is None:
            lock = threading.Lock()
            _baixa_locks[exp_id] = lock
        return lock


# ─── Omnichannel Webhook & Bridge Helper ───


async def disparar_canais_externos(
    mensagem: str,
    destinatario: str | None = None,
    media_url: str | None = None,
) -> list[str]:
    """Dispara alertas para canais externos configurados (Teams, CallMeBot ou Bridge opcional).

    Totalmente cloud-safe: nunca falha se nenhum webhook externo estiver configurado.
    """
    canais_entregues: list[str] = ["central_alertas_datalytics"]
    verify_ssl = os.getenv("DISABLE_SSL_VERIFY", "").lower() != "true"

    teams_url = os.getenv("TEAMS_WEBHOOK_URL", "").strip()
    wa_phone = (destinatario or os.getenv("WHATSAPP_PHONE", "")).strip()
    wa_phone_digits = re.sub(r"\D", "", wa_phone)
    wa_api = os.getenv("WHATSAPP_APIKEY", "").strip()
    local_bridge = os.getenv("WHATSAPP_LOCAL_BRIDGE_URL", "").strip()

    async with httpx.AsyncClient(verify=verify_ssl, timeout=4.0) as client:
        # 1. Microsoft Teams Incoming Webhook
        if teams_url and "sua-empresa" not in teams_url:
            try:
                resp = await client.post(teams_url, json={"text": mensagem})
                if resp.status_code < 400:
                    canais_entregues.append("microsoft_teams")
            except Exception as e:
                logger.warning("Teams webhook indisponível: %s", e)

        # 2. WhatsApp Cloud Webhook (CallMeBot)
        if wa_phone_digits and wa_api and "999999999" not in wa_phone_digits:
            try:
                phone_intl = wa_phone_digits if wa_phone_digits.startswith("55") else f"55{wa_phone_digits}"
                msg_encoded = urllib.parse.quote(mensagem)
                url = (
                    f"https://api.callmebot.com/whatsapp.php"
                    f"?phone={phone_intl}&text={msg_encoded}&apikey={wa_api}"
                )
                resp = await client.get(url)
                if resp.status_code < 400:
                    canais_entregues.append("whatsapp_webhook")
            except Exception as e:
                logger.warning("WhatsApp CallMeBot indisponível: %s", e)

        # 3. Ponte WhatsApp Local Opcional (somente se configurada explicitamente no .env)
        if local_bridge and wa_phone_digits:
            try:
                resp = await client.post(
                    local_bridge,
                    json={"number": wa_phone_digits, "message": mensagem, "mediaUrl": media_url},
                )
                if resp.status_code < 400:
                    canais_entregues.append("whatsapp_bridge")
            except Exception as e:
                logger.warning("WhatsApp local bridge indisponível: %s", e)

    return canais_entregues


def _build_whatsapp_deeplink(mensagem: str, destinatario: str | None = None) -> str:
    encoded = urllib.parse.quote(mensagem)
    digits = re.sub(r"\D", "", destinatario or "")
    if len(digits) in (10, 11):
        digits = f"55{digits}"
    if len(digits) >= 12:
        return f"https://wa.me/{digits}?text={encoded}"
    return f"https://api.whatsapp.com/send?text={encoded}"


# ─── Endpoints ───


@router.get("/hoje")
async def get_expedicoes_hoje(
    target_date: str | None = None,
    planta: str | None = None,
    include_mock: bool | None = None,
):
    """Lista todas as expedições de um dia/planta com atualização automática de status."""
    sb = get_supabase()
    dt_ref, today = normalize_target_date(target_date)
    planta_norm = normalize_planta(planta)
    effective_include_mock = default_include_mock() if include_mock is None else include_mock
    dt_d1 = (dt_ref - timedelta(days=1)).isoformat()

    def _query_window():
        def _build_q():
            q = (
                sb.table("expedicao_diaria")
                .select("*")
                .in_("data", [dt_d1, today])
                .order("data", desc=True)
                .order("horario_planejado")
                .order("id")
            )
            if planta_norm:
                q = q.eq("planta", planta_norm)
            return q

        return fetch_all_rows(_build_q)

    all_rows = _query_window()
    raw_hoje = sorted(
        [r for r in all_rows if str(r.get("data") or "")[:10] == today],
        key=lambda r: str(r.get("horario_planejado") or ""),
    )

    if (
        not raw_hoje
        and os.getenv("ENABLE_DEMO_SEED", "true").lower() == "true"
        and today == today_iso()
        and planta_norm in (None, "CNN")
    ):
        try:
            from app.core.seed_data import ensure_recent_days_seeded
            ensure_recent_days_seeded(days_back=14)
            all_rows = _query_window()
            raw_hoje = sorted(
                [r for r in all_rows if str(r.get("data") or "")[:10] == today],
                key=lambda r: str(r.get("horario_planejado") or ""),
            )
        except Exception as e:
            logger.warning("Lazy seed de expedição falhou (não-fatal): %s", e)

    raw_d1 = [r for r in all_rows if str(r.get("data") or "")[:10] == dt_d1]

    expedicoes, stats, transitions, ignored_mock_rows = evaluate_expedicoes(
        raw_hoje, today, include_mock=effective_include_mock
    )
    real_d1 = raw_d1 if effective_include_mock else [r for r in raw_d1 if not is_mock_expedicao_row(r)]
    expedicoes = enrich_expedicoes_with_d1(expedicoes, real_d1)

    alert_logs_batch: list[dict] = []
    webhook_tasks: list = []

    for tr in transitions:
        exp = tr["exp"]
        old_status = tr["old_status"]
        novo_status = tr["new_status"]
        try:
            sb.table("expedicao_diaria").update(
                {"status": novo_status, "updated_at": now_iso()}
            ).eq("id", exp["id"]).execute()
        except Exception as e:
            logger.error("Failed to update status for %s: %s", exp.get("id"), e)

        if today == today_iso():
            if novo_status == "atrasado" and old_status != "atrasado":
                msg_atraso = (
                    f"🚨 {exp['cliente']} (previsto {str(exp['horario_planejado'])[:5]}) "
                    f"entrou em ATRASO na expedição!"
                )
                alert_logs_batch.append(
                    {
                        "expedicao_id": exp["id"],
                        "tipo": "atrasado",
                        "mensagem": msg_atraso,
                        "planta": exp.get("planta", "CNN"),
                    }
                )
                webhook_tasks.append(disparar_canais_externos(msg_atraso))
            elif novo_status == "proximo" and old_status not in ("proximo", "atrasado"):
                alert_logs_batch.append(
                    {
                        "expedicao_id": exp["id"],
                        "tipo": "proximo_limite",
                        "mensagem": f"⏰ {exp['cliente']} próximo da janela limite ({str(exp['horario_planejado'])[:5]})",
                        "planta": exp.get("planta", "CNN"),
                    }
                )

    if alert_logs_batch:
        try:
            sb.table("alertas_log").insert(alert_logs_batch).execute()
        except Exception as e:
            logger.warning("Failed to insert automatic transition alerts: %s", e)

    if webhook_tasks:
        await asyncio.gather(*webhook_tasks, return_exceptions=True)

    return {
        "success": True,
        "data": {
            "expedicoes": expedicoes,
            "stats": stats,
            "filtros": {"data": today, "planta": planta_norm or "TODAS"},
            "qualidade_dados": {
                "registros_mock_expedicao_ignorados": len(ignored_mock_rows),
            },
        },
    }


@router.get("/historico")
async def get_historico(
    mes: int = None,
    ano: int = None,
    target_date: str | None = None,
    planta: str | None = None,
    include_mock: bool | None = None,
):
    """Histórico mensal de expedições."""
    sb = get_supabase()
    planta_norm = normalize_planta(planta)
    effective_include_mock = default_include_mock() if include_mock is None else include_mock

    if mes and ano:
        start = f"{ano}-{mes:02d}-01"
        end_month = mes + 1 if mes < 12 else 1
        end_year = ano if mes < 12 else ano + 1
        end = f"{end_year}-{end_month:02d}-01"
        def _build_hist_q():
            q = (
                sb.table("expedicao_diaria")
                .select("*")
                .gte("data", start)
                .lt("data", end)
                .order("data", desc=True)
                .order("horario_planejado")
                .order("id")
            )
            if planta_norm:
                q = q.eq("planta", planta_norm)
            return q
    else:
        dt_ref, today_str = normalize_target_date(target_date)
        thirty_ago = (dt_ref - timedelta(days=29)).isoformat()
        def _build_hist_q():
            q = (
                sb.table("expedicao_diaria")
                .select("*")
                .gte("data", thirty_ago)
                .lte("data", today_str)
                .order("data", desc=True)
                .order("horario_planejado")
                .order("id")
            )
            if planta_norm:
                q = q.eq("planta", planta_norm)
            return q

    rows = fetch_all_rows(_build_hist_q)
    if not effective_include_mock:
        rows = [r for r in rows if not is_mock_expedicao_row(r)]
    return {"success": True, "data": rows}


@router.get("/ranking")
async def get_ranking(
    target_date: str | None = None,
    planta: str | None = None,
    include_mock: bool | None = None,
):
    """Ranking de clientes por taxa de atraso (últimos 30 dias até target_date)."""
    sb = get_supabase()
    dt_ref, today_str = normalize_target_date(target_date)
    planta_norm = normalize_planta(planta)
    effective_include_mock = default_include_mock() if include_mock is None else include_mock
    thirty_ago = (dt_ref - timedelta(days=29)).isoformat()

    def _build_rank_q():
        q = (
            sb.table("expedicao_diaria")
            .select("cliente, status, peso_previsto_kg, peso_expedido_kg, observacoes, data, planta")
            .gte("data", thirty_ago)
            .lte("data", today_str)
            .order("data", desc=True)
            .order("id")
        )
        if planta_norm:
            q = q.eq("planta", planta_norm)
        return q

    raw_data = fetch_all_rows(_build_rank_q)
    data = raw_data if effective_include_mock else [r for r in raw_data if not is_mock_expedicao_row(r)]

    clients: dict = {}
    for row in data:
        c = row["cliente"]
        if c not in clients:
            clients[c] = {"cliente": c, "total": 0, "atrasados": 0, "concluidos": 0, "peso_total": 0}
        clients[c]["total"] += 1
        if row["status"] == "atrasado":
            clients[c]["atrasados"] += 1
        if row["status"] == "concluido":
            clients[c]["concluidos"] += 1
        clients[c]["peso_total"] += row.get("peso_previsto_kg", 0) or 0

    ranking = sorted(
        [
            {
                "taxa_atraso": round((v["atrasados"] / v["total"]) * 100, 1) if v["total"] > 0 else 0,
                **v,
            }
            for v in clients.values()
        ],
        key=lambda x: x["atrasados"],
        reverse=True,
    )
    return {"success": True, "data": ranking}


@router.get("/cliente/{cliente_nome}")
async def get_ficha_cliente(
    cliente_nome: str,
    target_date: str | None = None,
    planta: str | None = None,
):
    """Retorna ficha estratégica de 30 dias do cliente selecionado."""
    sb = get_supabase()
    dt_ref, today_str = normalize_target_date(target_date)
    planta_norm = normalize_planta(planta)
    thirty_ago = (dt_ref - timedelta(days=29)).isoformat()

    def _build_ficha_q():
        q = (
            sb.table("expedicao_diaria")
            .select("*")
            .eq("cliente", cliente_nome)
            .gte("data", thirty_ago)
            .lte("data", today_str)
            .order("data", desc=True)
            .order("id")
        )
        if planta_norm:
            q = q.eq("planta", planta_norm)
        return q

    raw_rows = fetch_all_rows(_build_ficha_q)
    effective_include_mock = default_include_mock()
    rows = raw_rows if effective_include_mock else [r for r in raw_rows if not is_mock_expedicao_row(r)]

    nome_low = cliente_nome.lower()
    if any(k in nome_low for k in ("hospital", "maternidade", "clínica", "clinica", "upa", "rede d'or", "sírio", "cancer", "câncer")):
        segmento = "Saúde / Hospitalar Crítico"
        contatos = [
            ("Dra. Helena Vasconcelos", "Gestora de Hotelaria Hospitalar"),
            ("Dr. Ricardo Mendes", "Coord. Suprimentos & CME"),
            ("Enf. Patrícia Albuquerque", "Gerente de Operações Assistenciais"),
        ]
    elif any(k in nome_low for k in ("hotel", "resort", "ibis", "plaza")):
        segmento = "Hotelaria & Hospitalidade"
        contatos = [
            ("Camila Ferreira", "Governanta Executiva"),
            ("Eduardo Santoro", "Diretor de Operações Hoteleiras"),
        ]
    else:
        segmento = "Industrial & Corporativo"
        contatos = [
            ("Eng. Fernando Rocha", "Coordenador de Facilities & EPI"),
            ("Mariana Costa", "Gestora de Contratos Industriais"),
        ]

    hash_idx = int(hashlib.md5(cliente_nome.encode("utf-8")).hexdigest()[:6], 16)
    contato_nome, contato_cargo = contatos[hash_idx % len(contatos)]
    ramal_corporativo = f"Ramal {(hash_idx % 800) + 1100} • Central SLA Elis"

    total = len(rows)
    atrasos = sum(1 for r in rows if r.get("status") == "atrasado")
    concluidos = sum(1 for r in rows if r.get("status") == "concluido")
    peso_soma = sum(float(r.get("peso_previsto_kg") or 0) for r in rows)

    sla_pct = round(((total - atrasos) / total) * 100.0, 1) if total > 0 else 97.2
    media_kg = round(peso_soma / total) if total > 0 else 1650

    if sla_pct >= 94.0:
        risco = "Baixo"
    elif sla_pct >= 85.0:
        risco = "Moderado"
    else:
        risco = "Crítico"

    ocorrencias = []
    seen_occ: set[tuple[str, str]] = set()
    for r in rows:
        dt_fmt = "/".join(reversed(str(r.get("data", ""))[:10].split("-")))
        st = str(r.get("status") or "")
        occ_key = (dt_fmt, st)
        if occ_key in seen_occ:
            continue
        peso_r = int(float(r.get("peso_previsto_kg") or 0))
        h_plan = str(r.get("horario_planejado") or "")[:5]
        h_real = str(r.get("horario_real") or "")[:5]
        obs = r.get("observacoes")

        if st == "atrasado":
            ocorrencias.append(
                {
                    "descricao": f"Atraso de expedição ({peso_r} kg • janela prevista {h_plan})",
                    "data": dt_fmt,
                    "tipo": "danger",
                }
            )
            seen_occ.add(occ_key)
        elif obs and "[ROTA_AVULSA]" in str(obs):
            ocorrencias.append(
                {
                    "descricao": f"Rota avulsa emergencial despachada ({peso_r} kg)",
                    "data": dt_fmt,
                    "tipo": "warning",
                }
            )
            seen_occ.add(occ_key)
        elif st == "concluido" and len(ocorrencias) < 3:
            ocorrencias.append(
                {
                    "descricao": f"Expedição entregue dentro do SLA às {h_real or h_plan} ({peso_r} kg)",
                    "data": dt_fmt,
                    "tipo": "ok",
                }
            )
            seen_occ.add(occ_key)
        if len(ocorrencias) >= 3:
            break

    return {
        "success": True,
        "data": {
            "cliente": cliente_nome,
            "segmento": segmento,
            "risco": risco,
            "sla_mes_pct": sla_pct,
            "total_entregas_30d": total,
            "concluidos_30d": concluidos,
            "atrasos_30d": atrasos,
            "media_diaria_kg": media_kg,
            "contato_nome": contato_nome.strip(),
            "contato_cargo": contato_cargo,
            "contato_canal": ramal_corporativo,
            "ocorrencias": ocorrencias,
        },
    }


@router.get("/alertas")
async def get_alertas():
    """Alertas não lidos recentes (hoje em BRT)."""
    sb = get_supabase()
    start_day = f"{today_iso()}T00:00:00-03:00"
    resp = (
        sb.table("alertas_log")
        .select("*, expedicao_diaria(cliente, horario_planejado)")
        .gte("created_at", start_day)
        .eq("lido", False)
        .order("created_at", desc=True)
        .limit(25)
        .execute()
    )
    return {"success": True, "data": resp.data or []}


@router.get("/alerta-fim-turno")
async def alerta_fim_turno(request: Request):
    """Vercel Cron: audit and send one daily alert for unfinished expeditions at 18:00 BRT."""
    cron_secret = os.getenv("CRON_SECRET", "").strip()
    if not cron_secret:
        raise HTTPException(503, "CRON_SECRET não configurado")
    if not secrets.compare_digest(
        request.headers.get("authorization", ""),
        f"Bearer {cron_secret}",
    ):
        raise HTTPException(401, "Não autorizado")

    sb = get_supabase()
    today = today_iso()
    start_of_day = f"{today}T00:00:00-03:00"
    rows = fetch_all_rows(
        lambda: (
            sb.table("expedicao_diaria")
            .select("*")
            .eq("data", today)
            .order("planta")
            .order("horario_planejado")
            .order("id")
        )
    )
    if not default_include_mock():
        rows = [row for row in rows if not is_mock_expedicao_row(row)]

    unfinished = [
        row for row in rows
        if row.get("status") != "concluido" and not row.get("horario_real")
    ]
    by_plant: dict[str, list[dict]] = {}
    for row in unfinished:
        plant = str(row.get("planta") or "CNN")
        by_plant.setdefault(plant, []).append(row)

    results = []
    for plant, plant_rows in sorted(by_plant.items()):
        marker = f"[FIM_TURNO:{today}:{plant}]"
        previous_alerts = fetch_all_rows(
            lambda: (
                sb.table("alertas_log")
                .select("mensagem")
                .eq("tipo", "nao_expedido")
                .eq("planta", plant)
                .gte("created_at", start_of_day)
                .order("created_at", desc=True)
            )
        )
        if any(marker in str(alert.get("mensagem") or "") for alert in previous_alerts):
            results.append({"planta": plant, "pendentes": len(plant_rows), "duplicado": True})
            continue

        message_lines = [
            f"• {row.get('cliente', 'Cliente')} — previsto {str(row.get('horario_planejado') or '')[:5]} "
            f"({int(float(row.get('peso_previsto_kg') or 0))} kg)"
            for row in plant_rows[:25]
        ]
        remaining = max(0, len(plant_rows) - len(message_lines))
        if remaining:
            message_lines.append(f"• E mais {remaining} expedição(ões) pendente(s).")
        message = (
            f"⏰ ALERTA DE FIM DE TURNO — {plant} — {today} 18:00 BRT\n"
            f"{len(plant_rows)} expedição(ões) ainda não concluída(s):\n"
            + "\n".join(message_lines)
        )

        channels = await disparar_canais_externos(message)
        whatsapp_delivered = "whatsapp_webhook" in channels or "whatsapp_bridge" in channels
        if not whatsapp_delivered:
            raise HTTPException(
                502,
                f"Não foi possível entregar o alerta de fim de turno por WhatsApp para {plant}; verifique WHATSAPP_PHONE e WHATSAPP_APIKEY.",
            )

        audit = sb.table("alertas_log").insert(
            {
                "tipo": "nao_expedido",
                "mensagem": f"{marker} {message}",
                "planta": plant,
            }
        ).execute()
        if not audit.data:
            raise HTTPException(500, f"Não foi possível registrar o alerta de fim de turno para {plant}")

        results.append(
            {
                "planta": plant,
                "pendentes": len(plant_rows),
                "duplicado": False,
                "whatsapp_entregue": whatsapp_delivered,
                "canais": channels,
            }
        )

    return {
        "success": True,
        "data": {
            "data": today,
            "horario": "18:00 BRT",
            "plantas_notificadas": sum(1 for result in results if not result["duplicado"]),
            "expedicoes_pendentes": len(unfinished),
            "resultados": results,
        },
    }


@router.put("/alertas/ler-todos")
async def marcar_todos_alertas_lidos():
    """Marca todos os alertas não lidos como lidos."""
    sb = get_supabase()
    sb.table("alertas_log").update({"lido": True}).eq("lido", False).execute()
    return {"success": True}


@router.put("/alertas/{id}/lido")
async def marcar_alerta_lido(id: UUID):
    """Marcar alerta individual como lido."""
    sb = get_supabase()
    sb.table("alertas_log").update({"lido": True}).eq("id", str(id)).execute()
    return {"success": True}


@router.post("/notificar")
async def notificar_omnichannel(
    body: NotificacaoDisparo,
    user: dict = Depends(require_operacional),
):
    """Central Omnichannel Cloud-Safe: registra auditoria, aciona webhooks e gera comprovante."""
    sb = get_supabase()
    ts_brt = now_brt()
    protocolo = f"ELIS-{ts_brt.strftime('%Y%m%d')}-{secrets.token_hex(2).upper()}"

    log_payload: dict = {
        "tipo": body.tipo,
        "mensagem": f"📲 [{protocolo}] {body.titulo} — {body.cliente or 'Planta CNN'}",
        "planta": "CNN",
    }
    if body.expedicao_id:
        log_payload["expedicao_id"] = body.expedicao_id

    try:
        sb.table("alertas_log").insert(log_payload).execute()
    except Exception as e:
        logger.warning("Falha ao gravar alerta_log em /notificar: %s", e)

    canais = await disparar_canais_externos(
        body.mensagem,
        destinatario=body.destinatario,
        media_url=body.media_url,
    )
    deeplink = _build_whatsapp_deeplink(body.mensagem, body.destinatario)

    return {
        "success": True,
        "data": {
            "protocolo": protocolo,
            "timestamp": ts_brt.strftime("%d/%m/%Y %H:%M:%S"),
            "operador": user.get("email", "gestor@elis.com"),
            "titulo": body.titulo,
            "cliente": body.cliente,
            "mensagem": body.mensagem,
            "media_url": body.media_url,
            "canais_acionados": canais,
            "whatsapp_deeplink": deeplink,
        },
    }


@router.post("/broadcast-atrasos")
async def broadcast_atrasos(
    target_date: str | None = None,
    planta: str | None = None,
    user: dict = Depends(require_operacional),
):
    """Dispara contingência omnichannel para os atrasos da data/planta selecionada (Ação do Copiloto IA)."""
    sb = get_supabase()
    _, today = normalize_target_date(target_date)
    planta_norm = normalize_planta(planta)
    effective_include_mock = default_include_mock()
    ts_brt = now_brt()
    protocolo = f"IA-{ts_brt.strftime('%Y%m%d')}-{secrets.token_hex(2).upper()}"

    def _build_delay_q():
        q = (
            sb.table("expedicao_diaria")
            .select("*")
            .eq("data", today)
            .order("horario_planejado")
            .order("id")
        )
        if planta_norm:
            q = q.eq("planta", planta_norm)
        return q

    raw_rows = fetch_all_rows(_build_delay_q)
    evaluated_rows, _, _, _ = evaluate_expedicoes(
        raw_rows, today, include_mock=effective_include_mock
    )
    atrasados = [e for e in evaluated_rows if e.get("status") == "atrasado"]

    seen_clients: set[str] = set()
    linhas_clientes: list[str] = []
    for e in atrasados:
        cli_key = f"{e['cliente']}::{str(e.get('horario_planejado') or '')[:5]}"
        if cli_key in seen_clients:
            continue
        seen_clients.add(cli_key)
        linhas_clientes.append(
            f"• *{e['cliente']}* — previsto {str(e['horario_planejado'])[:5]} ({int(float(e.get('peso_previsto_kg') or 0))} kg)"
        )
        if len(linhas_clientes) >= 15:
            break

    extra_count = max(0, len(atrasados) - len(linhas_clientes))
    extra_note = f"\n• _...e mais {extra_count} ocorrência(s) listadas na Central._" if extra_count > 0 else ""

    planta_label = planta_norm or "Consolidado CNN"
    resumo_msg = (
        f"🤖 *CONTINGÊNCIA COPILOTO IA — DATAELYTICS ELIS*\n"
        f"Protocolo: `{protocolo}` • Planta {planta_label} • Ref.: {today} ({ts_brt.strftime('%H:%M')} BRT)\n\n"
        + (
            f"🚨 *{len(atrasados)} expedição(ões) em atraso crítico:*\n" + "\n".join(linhas_clientes) + extra_note
            if atrasados
            else "✅ Varredura concluída: nenhuma expedição atrasada para o filtro selecionado."
        )
        + "\n\n_Priorizar carregamento na doca e notificar supervisão logística._"
    )

    canais = await disparar_canais_externos(resumo_msg)
    if "motor_agêntico_ia" not in canais:
        canais.append("motor_agêntico_ia")

    if atrasados:
        logs_batch = [
            {
                "expedicao_id": exp["id"],
                "tipo": "atrasado",
                "mensagem": f"🤖 [{protocolo}] Copiloto IA acionou contingência para {exp['cliente']}",
                "planta": exp.get("planta", planta_norm or "CNN"),
            }
            for exp in atrasados[:25]
        ]
        try:
            sb.table("alertas_log").insert(logs_batch).execute()
        except Exception as e:
            logger.error("Failed to batch-log AI alerts: %s", e)

    return {
        "success": True,
        "disparados": len(atrasados),
        "data": {
            "protocolo": protocolo,
            "timestamp": ts_brt.strftime("%d/%m/%Y %H:%M:%S"),
            "operador": user.get("email", "copiloto-ia@elis.com"),
            "titulo": f"Contingência IA ({len(atrasados)} carga(s) priorizada(s))",
            "cliente": ", ".join(dict.fromkeys(e["cliente"] for e in atrasados[:4])) or f"Operação Geral ({planta_label})",
            "mensagem": resumo_msg,
            "media_url": None,
            "canais_acionados": canais,
            "whatsapp_deeplink": _build_whatsapp_deeplink(resumo_msg),
        },
    }


@router.post("/")
async def criar_expedicao(
    body: ExpedicaoCreate,
    target_date: str | None = None,
    user: dict = Depends(require_operacional),
):
    """Cadastrar nova expedição ou Rota Avulsa Inteligente na data selecionada."""
    sb = get_supabase()
    dt_target = today_iso()
    if target_date:
        try:
            dt_target = date.fromisoformat(target_date[:10]).isoformat()
        except ValueError:
            dt_target = today_iso()

    status = calcular_status(body.horario_planejado, None, "pendente", dt_target)
    payload = {**body.model_dump(), "data": dt_target, "status": status}
    resp = sb.table("expedicao_diaria").insert(payload).execute()

    if not resp.data:
        raise HTTPException(500, "Erro ao criar expedição")

    created = resp.data[0]
    if "[ROTA_AVULSA]" in str(body.observacoes or ""):
        try:
            sb.table("alertas_log").insert(
                {
                    "expedicao_id": created["id"],
                    "tipo": "proximo_limite",
                    "mensagem": f"🚛 Rota Avulsa despachada para {created['cliente']} ({int(float(created.get('peso_previsto_kg') or 0))} kg às {body.horario_planejado})",
                    "planta": created.get("planta", "CNN"),
                }
            ).execute()
        except Exception as e:
            logger.warning("Falha ao logar rota avulsa: %s", e)

    invalidate_operational_cache()
    return {"success": True, "data": created}


def _executar_baixa_expedicao(
    exp_id: str,
    peso_expedido_kg: float | None = None,
    horario_real: str | None = None,
    origem_label: str = "Doca Expedição",
    extra_obs: str | None = None,
) -> tuple[dict, bool]:
    """Núcleo unificado e idempotente de conclusão de rota (Expedição, RFID e App Motorista QR).

    Returns:
        (expedicao_dict, already_concluded)
    """
    lock = _get_baixa_lock(exp_id)
    with lock:
        sb = get_supabase()
        existing_resp = sb.table("expedicao_diaria").select("*").eq("id", exp_id).limit(1).execute()
        if not existing_resp.data:
            raise HTTPException(404, "Expedição não encontrada")

        atual = existing_resp.data[0]
        if atual.get("status") == "concluido":
            return atual, True

        now_str = now_hm()
        peso_prev = float(atual.get("peso_previsto_kg") or 0)
        peso_final = float(peso_expedido_kg) if (peso_expedido_kg is not None) else peso_prev
        h_real_final = horario_real if horario_real else now_str
        planta_exp = atual.get("planta") or "CNN"

        updates: dict = {
            "status": "concluido",
            "horario_real": h_real_final,
            "peso_expedido_kg": peso_final,
            "updated_at": now_iso(),
        }
        if extra_obs:
            obs_atual = str(atual.get("observacoes") or "").strip()
            updates["observacoes"] = f"{obs_atual} | {extra_obs}".strip(" |")[:500]

        # Atualização condicional atômica: evita duplicação sob chamadas concorrentes
        resp = (
            sb.table("expedicao_diaria")
            .update(updates)
            .eq("id", exp_id)
            .neq("status", "concluido")
            .execute()
        )
        if not resp.data:
            refetch = sb.table("expedicao_diaria").select("*").eq("id", exp_id).limit(1).execute()
            if not refetch.data:
                raise HTTPException(404, "Expedição não encontrada")
            return refetch.data[0], True

        exp = resp.data[0]

        # Fechamento de ciclo: registra exatamente 1 saída vinculada em producao_diaria
        if peso_final > 0:
            try:
                sb.table("producao_diaria").insert(
                    {
                        "cliente": exp["cliente"],
                        "tipo": "saida",
                        "peso_kg": peso_final,
                        "turno": exp.get("turno") or "manha",
                        "data": str(exp.get("data") or today_iso())[:10],
                        "origem": "api",
                        "planta": planta_exp,
                    }
                ).execute()
            except Exception as e:
                logger.error("Falha ao sincronizar saída na produção: %s", e)

        try:
            sb.table("alertas_log").insert(
                {
                    "expedicao_id": exp_id,
                    "tipo": "concluido",
                    "mensagem": f"✅ [{origem_label}] {exp['cliente']} concluído às {h_real_final} ({int(peso_final)} kg)",
                    "planta": planta_exp,
                }
            ).execute()
        except Exception as e:
            logger.error("Failed to log completion alert: %s", e)

        invalidate_operational_cache()
        return exp, False


@router.put("/{id}/concluir")
async def concluir_expedicao(
    id: UUID,
    body: ExpedicaoConcluir = None,
    user: dict = Depends(require_operacional),
):
    """Marca expedição como concluída (idempotente) e registra saída única em producao_diaria."""
    exp, already_concluded = _executar_baixa_expedicao(
        exp_id=str(id),
        peso_expedido_kg=(body.peso_expedido_kg if body else None),
        horario_real=(body.horario_real if body else None),
        origem_label="Expedição",
    )
    return {"success": True, "already_concluded": already_concluded, "data": exp}


@router.post("/{id}/checkin-motorista")
async def checkin_motorista(id: UUID, body: MotoristaCheckin = None):
    """Registra check-in em tempo real do motorista na doca do cliente (via App Motorista / QR Code)."""
    sb = get_supabase()
    existing_resp = sb.table("expedicao_diaria").select("*").eq("id", str(id)).limit(1).execute()
    if not existing_resp.data:
        raise HTTPException(404, "Expedição não encontrada")

    atual = existing_resp.data[0]
    hm = now_hm()
    motorista = (body.motorista if body and body.motorista and body.motorista.strip() else "Motorista Mobile").strip()
    veiculo = (body.veiculo if body and body.veiculo and body.veiculo.strip() else "Veículo não informado").strip()

    obs_atual = str(atual.get("observacoes") or "").strip()
    tag_checkin = f"[CHECKIN_DOCA {hm} • {veiculo}]"
    if "[CHECKIN_DOCA" not in obs_atual:
        nova_obs = f"{obs_atual} | {tag_checkin}".strip(" |")[:500]
        sb.table("expedicao_diaria").update(
            {"observacoes": nova_obs, "updated_at": now_iso()}
        ).eq("id", str(id)).execute()
        invalidate_operational_cache()

    try:
        sb.table("alertas_log").insert(
            {
                "expedicao_id": str(id),
                "tipo": "proximo_limite",
                "mensagem": f"📍 [App Motorista] {motorista} ({veiculo}) chegou na doca de {atual['cliente']} às {hm}",
                "planta": atual.get("planta", "CNN"),
            }
        ).execute()
    except Exception as e:
        logger.warning("Falha ao logar checkin do motorista: %s", e)

    return {
        "success": True,
        "data": {
            "id": str(id),
            "cliente": atual["cliente"],
            "horario_checkin": hm,
            "motorista": motorista,
            "veiculo": veiculo,
        },
    }


@router.post("/{id}/baixa-motorista")
async def baixa_motorista(id: UUID, body: MotoristaBaixa = None):
    """Conclui a entrega real no banco via App Motorista (idempotente), atualizando toda a planta."""
    motorista = (body.motorista if body and body.motorista and body.motorista.strip() else "Motorista Mobile").strip()
    veiculo = (body.veiculo if body and body.veiculo and body.veiculo.strip() else "Veículo não informado").strip()
    recebedor = (body.recebedor if body and body.recebedor and body.recebedor.strip() else "Não informado").strip()

    exp, already_concluded = _executar_baixa_expedicao(
        exp_id=str(id),
        peso_expedido_kg=(body.peso_expedido_kg if body else None),
        horario_real=None,
        origem_label=f"App Motorista • {veiculo}",
        extra_obs=f"[BAIXA_MOBILE {veiculo} • {motorista} • Rec: {recebedor}]",
    )
    return {"success": True, "already_concluded": already_concluded, "data": exp}


@router.put("/{id}")
async def atualizar_expedicao(
    id: UUID,
    body: ExpedicaoUpdate,
    user: dict = Depends(require_operacional),
):
    """Atualizar dados de uma expedição."""
    sb = get_supabase()
    updates = {k: v for k, v in body.model_dump().items() if v is not None}

    if not updates:
        raise HTTPException(400, "Nenhum campo para atualizar")

    updates["updated_at"] = now_iso()
    resp = sb.table("expedicao_diaria").update(updates).eq("id", str(id)).execute()

    if not resp.data:
        raise HTTPException(404, "Expedição não encontrada")

    invalidate_operational_cache()
    return {"success": True, "data": resp.data[0]}


@router.delete("/{id}")
async def deletar_expedicao(
    id: UUID,
    user: dict = Depends(require_operacional),
):
    """Deletar expedição."""
    sb = get_supabase()

    check = sb.table("expedicao_diaria").select("id").eq("id", str(id)).execute()
    if not check.data:
        raise HTTPException(404, "Expedição não encontrada")

    sb.table("expedicao_diaria").delete().eq("id", str(id)).execute()
    invalidate_operational_cache()
    return {"success": True, "message": "Expedição removida"}

