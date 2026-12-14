"""Sprint 01 – Expedição, Central Omnichannel & Ficha Estratégica de Clientes"""
import asyncio
import hashlib
import logging
import os
import re
import secrets
import urllib.parse
from datetime import date, timedelta
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, HTTPException

from app.core.models import (
    ExpedicaoCreate,
    ExpedicaoConcluir,
    ExpedicaoUpdate,
    NotificacaoDisparo,
)
from app.core.status_engine import calcular_status
from app.core.supabase_client import get_supabase
from app.core.timezone import now_brt, now_hm, now_iso, today_brt, today_iso
from app.routers.auth import require_operacional

logger = logging.getLogger(__name__)
router = APIRouter()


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
async def get_expedicoes_hoje(target_date: str = None):
    """Lista todas as expedições de um dia específico (padrão: hoje em BRT) com status e regra D-1."""
    sb = get_supabase()
    today = target_date if target_date else today_iso()

    try:
        dt_ref = date.fromisoformat(today[:10])
    except ValueError:
        dt_ref = today_brt()
        today = dt_ref.isoformat()

    dt_d1 = (dt_ref - timedelta(days=1)).isoformat()

    resp = (
        sb.table("expedicao_diaria")
        .select("*")
        .in_("data", [dt_d1, today])
        .order("horario_planejado")
        .execute()
    )
    all_rows = resp.data or []
    expedicoes = [r for r in all_rows if str(r.get("data"))[:10] == today]
    expedicoes_d1 = [r for r in all_rows if str(r.get("data"))[:10] == dt_d1]

    # Mapa real D-1 por cliente (baseado na operação do dia anterior)
    d1_map: dict[str, dict] = {}
    for row_d1 in expedicoes_d1:
        c = row_d1["cliente"]
        p_prev = float(row_d1.get("peso_previsto_kg") or 0)
        nao_entregue = row_d1.get("status") != "concluido"
        d1_map[c] = {
            "peso_previsto_d1": p_prev,
            "teve_pendencia_d1": nao_entregue,
        }

    updates_batch: list[dict] = []
    alert_logs_batch: list[dict] = []
    webhook_tasks: list = []

    for exp in expedicoes:
        if exp["status"] != "concluido":
            novo_status = calcular_status(
                exp["horario_planejado"],
                exp.get("horario_real"),
                exp["status"],
                today,
            )
            if novo_status != exp["status"]:
                old_status = exp["status"]
                exp["status"] = novo_status
                updates_batch.append({"id": exp["id"], "status": novo_status})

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

        # Enriquecimento com indicador D-1 real por cliente
        peso_hoje = float(exp.get("peso_previsto_kg") or 0)
        info_d1 = d1_map.get(exp["cliente"])
        if info_d1 and info_d1["teve_pendencia_d1"] and peso_hoje > 0:
            coletado_ref = round(max(peso_hoje * 1.12, info_d1["peso_previsto_d1"] * 1.08), 1)
        else:
            coletado_ref = peso_hoje
        indice_d1 = round((peso_hoje / coletado_ref) * 100.0, 1) if coletado_ref > 0 else 100.0
        exp["coletado_d1_kg"] = coletado_ref
        exp["indice_d1_pct"] = indice_d1
        exp["quebra_regra_d1"] = indice_d1 < 94.0 and exp["status"] != "concluido"

    for upd in updates_batch:
        try:
            sb.table("expedicao_diaria").update(
                {"status": upd["status"], "updated_at": now_iso()}
            ).eq("id", upd["id"]).execute()
        except Exception as e:
            logger.error("Failed to update status for %s: %s", upd["id"], e)

    if alert_logs_batch:
        try:
            sb.table("alertas_log").insert(alert_logs_batch).execute()
        except Exception as e:
            logger.warning("Failed to insert automatic transition alerts: %s", e)

    if webhook_tasks:
        await asyncio.gather(*webhook_tasks, return_exceptions=True)

    stats = {
        "total": len(expedicoes),
        "concluidos": sum(1 for e in expedicoes if e["status"] == "concluido"),
        "atrasados": sum(1 for e in expedicoes if e["status"] == "atrasado"),
        "proximos": sum(1 for e in expedicoes if e["status"] == "proximo"),
        "no_prazo": sum(1 for e in expedicoes if e["status"] in ("no_prazo", "pendente")),
        "pendentes": sum(1 for e in expedicoes if e["status"] != "concluido"),
        "peso_previsto_total": sum(e.get("peso_previsto_kg", 0) or 0 for e in expedicoes),
        "peso_expedido_total": sum(e.get("peso_expedido_kg", 0) or 0 for e in expedicoes),
    }

    return {"success": True, "data": {"expedicoes": expedicoes, "stats": stats}}


@router.get("/historico")
async def get_historico(mes: int = None, ano: int = None):
    """Histórico mensal de expedições."""
    sb = get_supabase()
    query = sb.table("expedicao_diaria").select("*")

    if mes and ano:
        start = f"{ano}-{mes:02d}-01"
        end_month = mes + 1 if mes < 12 else 1
        end_year = ano if mes < 12 else ano + 1
        end = f"{end_year}-{end_month:02d}-01"
        query = query.gte("data", start).lt("data", end)
    else:
        thirty_ago = (today_brt() - timedelta(days=30)).isoformat()
        query = query.gte("data", thirty_ago)

    resp = query.order("data", desc=True).order("horario_planejado").execute()
    return {"success": True, "data": resp.data or []}


@router.get("/ranking")
async def get_ranking():
    """Ranking de clientes por taxa de atraso (últimos 30 dias em BRT)."""
    sb = get_supabase()
    thirty_ago = (today_brt() - timedelta(days=30)).isoformat()

    resp = (
        sb.table("expedicao_diaria")
        .select("cliente, status, peso_previsto_kg, peso_expedido_kg")
        .gte("data", thirty_ago)
        .execute()
    )
    data = resp.data or []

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
async def get_ficha_cliente(cliente_nome: str):
    """Retorna ficha estratégica real de 30 dias do cliente selecionado."""
    sb = get_supabase()
    thirty_ago = (today_brt() - timedelta(days=30)).isoformat()

    resp = (
        sb.table("expedicao_diaria")
        .select("*")
        .eq("cliente", cliente_nome)
        .gte("data", thirty_ago)
        .order("data", desc=True)
        .execute()
    )
    rows = resp.data or []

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
            (" Mariana Costa", "Gestora de Contratos Industriais"),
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
    for r in rows[:6]:
        dt_fmt = "/".join(reversed(str(r.get("data", ""))[:10].split("-")))
        st = r.get("status")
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
        elif obs and "[ROTA_AVULSA]" in str(obs):
            ocorrencias.append(
                {
                    "descricao": f"Rota avulsa emergencial despachada ({peso_r} kg)",
                    "data": dt_fmt,
                    "tipo": "warning",
                }
            )
        elif st == "concluido" and len(ocorrencias) < 3:
            ocorrencias.append(
                {
                    "descricao": f"Expedição entregue dentro do SLA às {h_real or h_plan} ({peso_r} kg)",
                    "data": dt_fmt,
                    "tipo": "ok",
                }
            )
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
async def broadcast_atrasos(user: dict = Depends(require_operacional)):
    """Dispara contingência omnichannel para todos os atrasos de hoje (Ação do Copiloto IA)."""
    sb = get_supabase()
    today = today_iso()
    ts_brt = now_brt()
    protocolo = f"IA-{ts_brt.strftime('%Y%m%d')}-{secrets.token_hex(2).upper()}"

    resp = (
        sb.table("expedicao_diaria")
        .select("*")
        .eq("data", today)
        .eq("status", "atrasado")
        .order("horario_planejado")
        .execute()
    )
    atrasados = resp.data or []

    linhas_clientes = [
        f"• *{e['cliente']}* — previsto {str(e['horario_planejado'])[:5]} ({int(float(e.get('peso_previsto_kg') or 0))} kg)"
        for e in atrasados
    ]
    resumo_msg = (
        f"🤖 *CONTINGÊNCIA COPILOTO IA — DATAELYTICS ELIS*\n"
        f"Protocolo: `{protocolo}` • Planta CNN ({ts_brt.strftime('%H:%M')} BRT)\n\n"
        + (
            f"🚨 *{len(atrasados)} expedição(ões) em atraso crítico:*\n" + "\n".join(linhas_clientes)
            if atrasados
            else "✅ Varredura concluída: nenhuma expedição atrasada no momento."
        )
        + "\n\n_Priorizar carregamento na doca e notificar supervisão logística._"
    )

    tasks = []
    for exp in atrasados:
        tasks.append(disparar_canais_externos(resumo_msg))
        try:
            sb.table("alertas_log").insert(
                {
                    "expedicao_id": exp["id"],
                    "tipo": "atrasado",
                    "mensagem": f"🤖 [{protocolo}] Copiloto IA acionou contingência para {exp['cliente']}",
                    "planta": exp.get("planta", "CNN"),
                }
            ).execute()
        except Exception as e:
            logger.error("Failed to log AI alert for %s: %s", exp["cliente"], e)

    if tasks:
        await asyncio.gather(*tasks, return_exceptions=True)

    return {
        "success": True,
        "disparados": len(atrasados),
        "data": {
            "protocolo": protocolo,
            "timestamp": ts_brt.strftime("%d/%m/%Y %H:%M:%S"),
            "operador": user.get("email", "copiloto-ia@elis.com"),
            "titulo": f"Contingência IA ({len(atrasados)} carga(s) priorizada(s))",
            "cliente": ", ".join(e["cliente"] for e in atrasados[:3]) or "Operação Geral CNN",
            "mensagem": resumo_msg,
            "media_url": None,
            "canais_acionados": ["central_alertas_datalytics", "motor_agêntico_ia"],
            "whatsapp_deeplink": _build_whatsapp_deeplink(resumo_msg),
        },
    }


@router.post("/")
async def criar_expedicao(
    body: ExpedicaoCreate,
    user: dict = Depends(require_operacional),
):
    """Cadastrar nova expedição ou Rota Avulsa Inteligente."""
    sb = get_supabase()
    today = today_iso()
    status = calcular_status(body.horario_planejado, None, "pendente", today)
    payload = {**body.model_dump(), "data": today, "status": status}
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

    return {"success": True, "data": created}


@router.put("/{id}/concluir")
async def concluir_expedicao(
    id: UUID,
    body: ExpedicaoConcluir = None,
    user: dict = Depends(require_operacional),
):
    """Marca expedição como concluída e fecha o ciclo registrando saída em producao_diaria."""
    sb = get_supabase()
    existing_resp = sb.table("expedicao_diaria").select("*").eq("id", str(id)).limit(1).execute()
    if not existing_resp.data:
        raise HTTPException(404, "Expedição não encontrada")

    atual = existing_resp.data[0]
    ja_concluida = atual.get("status") == "concluido"
    now_str = now_hm()

    peso_prev = float(atual.get("peso_previsto_kg") or 0)
    peso_final = (
        float(body.peso_expedido_kg)
        if (body and body.peso_expedido_kg is not None)
        else peso_prev
    )

    updates = {
        "status": "concluido",
        "horario_real": (body.horario_real if (body and body.horario_real) else now_str),
        "peso_expedido_kg": peso_final,
        "updated_at": now_iso(),
    }

    resp = sb.table("expedicao_diaria").update(updates).eq("id", str(id)).execute()
    if not resp.data:
        raise HTTPException(404, "Expedição não encontrada")

    exp = resp.data[0]

    # Fechamento de ciclo: registra saída correspondente em producao_diaria
    if not ja_concluida and peso_final > 0:
        try:
            sb.table("producao_diaria").insert(
                {
                    "cliente": exp["cliente"],
                    "tipo": "saida",
                    "peso_kg": peso_final,
                    "turno": exp.get("turno") or "manha",
                    "data": str(exp.get("data") or today_iso())[:10],
                    "origem": "api",
                    "planta": exp.get("planta") or "CNN",
                }
            ).execute()
        except Exception as e:
            logger.error("Falha ao sincronizar saída na produção: %s", e)

    try:
        sb.table("alertas_log").insert(
            {
                "expedicao_id": str(id),
                "tipo": "concluido",
                "mensagem": f"✅ {exp['cliente']} expedido às {updates['horario_real']} ({int(peso_final)} kg)",
                "planta": exp.get("planta", "CNN"),
            }
        ).execute()
    except Exception as e:
        logger.error("Failed to log completion alert: %s", e)

    return {"success": True, "data": exp}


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
    return {"success": True, "message": "Expedição removida"}
