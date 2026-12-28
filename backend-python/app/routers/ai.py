"""AI router – Gemini REST integration grounded strictly on canonical metrics_engine."""
import logging
import os
import re
from datetime import timedelta

import httpx
from fastapi import APIRouter, Query

from app.core.metrics_engine import (
    compute_operational_snapshot,
    default_include_mock,
    fetch_all_rows,
    is_mock_expedicao_row,
    normalize_planta,
    normalize_target_date,
)
from app.core.models import AIQuestion
from app.core.supabase_client import get_supabase
from app.routers.estoque import status_estoque

logger = logging.getLogger(__name__)
router = APIRouter()

DEFAULT_GEMINI_MODELS = [
    "gemini-3.8-flash",
    "gemini-3.5-flash-lite",
    "gemini-2.5-flash-lite",
]


async def _call_gemini_api(prompt: str) -> tuple[str | None, str | None]:
    """Call Google Gemini REST API directly via httpx with fast serverless-safe timeouts."""
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key or api_key == "your-gemini-api-key-here":
        return None, None

    env_model = os.getenv("GEMINI_MODEL", "").strip()
    models = (
        [env_model, *[m for m in DEFAULT_GEMINI_MODELS if m != env_model]]
        if env_model
        else DEFAULT_GEMINI_MODELS
    )

    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"maxOutputTokens": 600},
    }

    verify_ssl = os.getenv("DISABLE_SSL_VERIFY", "false").lower() != "true"
    timeout_cfg = httpx.Timeout(5.0, connect=2.0)

    async with httpx.AsyncClient(verify=verify_ssl, timeout=timeout_cfg) as client:
        for model_name in models:
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent?key={api_key}"
            try:
                resp = await client.post(url, json=payload)
                if resp.status_code == 200:
                    data = resp.json()
                    candidates = data.get("candidates", [])
                    if candidates:
                        parts = candidates[0].get("content", {}).get("parts", [])
                        texts = [p["text"] for p in parts if "text" in p]
                        if texts:
                            return "".join(texts).strip(), model_name
                elif resp.status_code in (400, 404):
                    logger.warning(
                        "Gemini model %s returned status %d: %s",
                        model_name,
                        resp.status_code,
                        resp.text[:180],
                    )
                    continue
                else:
                    logger.warning(
                        "Gemini model %s returned status %d; using deterministic fallback",
                        model_name,
                        resp.status_code,
                    )
                    break
            except (httpx.TimeoutException, httpx.TransportError) as e:
                logger.warning("Gemini request failed for model %s: %s", model_name, e)
                break

    return None, None


def _build_context(target_date: str | None = None, planta: str | None = None) -> dict:
    """Build operational AI context exclusively from the canonical metrics snapshot."""
    sb = get_supabase()
    dt_ref, today = normalize_target_date(target_date)
    planta_norm = normalize_planta(planta)
    yesterday = (dt_ref - timedelta(days=1)).isoformat()

    effective_include_mock = default_include_mock()
    snapshot = compute_operational_snapshot(
        target_date=today,
        planta=planta_norm,
        include_mock=effective_include_mock,
    )
    resumo = snapshot["resumo"]
    stats = snapshot["expedicao_stats"]
    expedicoes = snapshot["expedicoes"]
    custo_oculto = snapshot["custo_oculto"]
    qualidade = snapshot["qualidade_dados"]

    turnos_res = []
    for t_info in snapshot["por_turno"]:
        ent_t = float(t_info.get("entrada") or 0)
        sai_t = float(t_info.get("saida") or 0)
        if ent_t > 0:
            turnos_res.append(f"{t_info['turno']}: {round(sai_t / ent_t * 100.0, 1):.1f}%")
        else:
            turnos_res.append(f"{t_info['turno']}: sem entrada")

    pior_cliente = "N/A"
    pendentes_cli = [
        c for c in snapshot["por_cliente"] if c["peso_previsto"] > c["peso_expedido"]
    ]
    if pendentes_cli:
        pendentes_cli.sort(
            key=lambda x: (
                0 if x["status"] == "atrasado" else 1,
                x["eficiencia"] if x["eficiencia"] is not None else float("inf"),
            )
        )
        w = pendentes_cli[0]
        gap_cli = round(w["peso_previsto"] - w["peso_expedido"])
        efficiency_text = (
            f"eficiência {w['eficiencia']:.1f}%"
            if w["eficiencia"] is not None
            else "eficiência indisponível (sem entrada individual)"
        )
        pior_cliente = (
            f"{w['cliente']} ({efficiency_text}, {gap_cli} kg pendentes, "
            f"status: {w['status']})"
        )

    # Ranking de atrasos (30 dias até target_date, mesma planta)
    thirty_ago = (dt_ref - timedelta(days=29)).isoformat()

    def _build_rank_q():
        q = (
            sb.table("expedicao_diaria")
            .select("cliente, status, observacoes, data, planta")
            .eq("status", "atrasado")
            .gte("data", thirty_ago)
            .lte("data", today)
            .order("data", desc=True)
            .order("id")
        )
        if planta_norm:
            q = q.eq("planta", planta_norm)
        return q

    rank_raw = fetch_all_rows(_build_rank_q)
    rank_rows = rank_raw if effective_include_mock else [r for r in rank_raw if not is_mock_expedicao_row(r)]
    ranking: dict[str, int] = {}
    for r in rank_rows:
        ranking[r["cliente"]] = ranking.get(r["cliente"], 0) + 1
    ranking_sorted = sorted(ranking.items(), key=lambda x: x[1], reverse=True)[:5]

    # Estoque real (filtrado por planta se especificado)
    est_q = sb.table("estoque").select("produto, categoria, quantidade, unidade, estoque_minimo, planta")
    if planta_norm:
        est_q = est_q.eq("planta", planta_norm)
    estoque_rows = est_q.execute().data or []
    estoque_criticos = []
    estoque_baixos = []
    for item in estoque_rows:
        qtd = float(item.get("quantidade") or 0)
        minimo = float(item.get("estoque_minimo") or 0)
        st = status_estoque(qtd, minimo)
        desc = f"{item['produto']} ({qtd:g}/{minimo:g} {item['unidade']})"
        if st == "critico":
            estoque_criticos.append(desc)
        elif st == "baixo":
            estoque_baixos.append(desc)

    tend_7d = snapshot["tendencia_7d"]
    ontem_point = next((d for d in tend_7d if d["data"] == yesterday), None)
    eficiencia_ontem = ontem_point["eficiencia"] if (ontem_point and ontem_point.get("has_data")) else None

    return {
        "today": today,
        "yesterday": yesterday,
        "planta": planta_norm or "TODAS",
        "snapshot": snapshot,
        "resumo": resumo,
        "expedicoes": expedicoes,
        "stats": stats,
        "entrada": resumo["entrada_total"],
        "saida": resumo["saida_total"],
        "pendente": resumo["pendente"],
        "eficiencia_disponivel": resumo["eficiencia_disponivel"],
        "eficiencia_pct": resumo["eficiencia_pct"],
        "eficiencia": resumo["eficiencia"],
        "debito_d1_kg": resumo["debito_d1_kg"],
        "debito_d1_pcs": resumo["debito_d1_pcs"],
        "penalidade_d1_pct": resumo["penalidade_d1_pct"],
        "eficiencia_ajustada_d1_estimada": resumo["eficiencia_ajustada_d1_estimada"],
        "eficiencia_ontem": eficiencia_ontem,
        "custo_oculto": custo_oculto,
        "qualidade_dados": qualidade,
        "estoque_criticos": estoque_criticos,
        "estoque_baixos": estoque_baixos,
        "turnos": ", ".join(turnos_res) if turnos_res else "Sem apontamentos por turno",
        "pior_cliente": pior_cliente,
        "ranking": ranking_sorted,
    }


def _canonical_ef_label(ctx: dict, language: str = "pt") -> str:
    if ctx["eficiencia_disponivel"] and ctx["eficiencia_pct"] is not None:
        return f"{ctx['eficiencia_pct']:.1f}%"
    return {
        "pt": "indisponível",
        "en": "unavailable",
        "fr": "indisponible",
    }.get(language, "indisponível")


def _canonical_header_line(ctx: dict, language: str = "pt", plant_name: str | None = None) -> str:
    ef_label = _canonical_ef_label(ctx, language)
    s = ctx["stats"]
    plant = plant_name or ctx["planta"]
    if language == "en":
        return (
            f"📌 **Canonical metrics ({ctx['today']} • Plant: {plant}):** "
            f"Plant Efficiency **{ef_label}** | Input: {ctx['entrada']:.1f} kg | "
            f"Output: {ctx['saida']:.1f} kg | Completed loads: {s['concluidos']}/{s['total']}."
        )
    if language == "fr":
        return (
            f"📌 **Indicateurs canoniques ({ctx['today']} • Usine : {plant}) :** "
            f"Efficacité **{ef_label}** | Entrée : {ctx['entrada']:.1f} kg | "
            f"Sortie : {ctx['saida']:.1f} kg | Chargements terminés : {s['concluidos']}/{s['total']}."
        )
    return (
        f"📌 **Indicadores Canônicos ({ctx['today']} • Planta: {plant}):** "
        f"Eficiência da Planta **{ef_label}** | "
        f"Entrada: {ctx['entrada']:.1f} kg | Saída: {ctx['saida']:.1f} kg | "
        f"Cargas concluídas: {s['concluidos']}/{s['total']}."
    )


def _ensure_ai_consistency(
    text: str,
    ctx: dict,
    language: str = "pt",
    plant_name: str | None = None,
    question: str | None = None,
) -> str:
    """Keep external LLM output consistent with the canonical efficiency and period."""
    efficiency_terms = re.compile(r"efici[eê]ncia|efficiency|efficacit[eé]", re.IGNORECASE)
    if question is not None:
        question_terms = ("efici", "efficien", "efficac", "resumo", "summary", "synthèse", "synthese")
        if not efficiency_terms.search(text) and not any(term in question.casefold() for term in question_terms):
            return text

    percentages = re.compile(r"(?<![\w.])(\d+(?:[.,]\d+)?)\s*%")
    target_terms = ("meta", "target", "objectif")
    clean_paragraphs = []
    for paragraph in text.split("\n\n"):
        clean_sentences = []
        for sentence in re.split(r"(?<=[.!?])\s+", paragraph):
            if not efficiency_terms.search(sentence):
                clean_sentences.append(sentence)
                continue
            claims = [float(match.group(1).replace(",", ".")) for match in percentages.finditer(sentence)]
            if not claims:
                clean_sentences.append(sentence)
                continue
            if not ctx["eficiencia_disponivel"] or ctx["eficiencia_pct"] is None:
                continue
            has_target_reference = any(term in sentence.casefold() for term in target_terms)
            canonical_efficiency = float(ctx["eficiencia_pct"])
            if all(
                abs(claim - canonical_efficiency) < 0.05
                or (has_target_reference and abs(claim - 94.0) < 0.05)
                for claim in claims
            ):
                clean_sentences.append(sentence)
        if clean_sentences:
            clean_paragraphs.append(" ".join(clean_sentences))
    text = "\n\n".join(clean_paragraphs).strip()

    ef_label = _canonical_ef_label(ctx, language)
    has_date = ctx["today"] in text
    unavailable_terms = {
        "pt": ("indisponível", "sem apontamento", "sem dados"),
        "en": ("unavailable", "no input", "no data"),
        "fr": ("indisponible", "aucune donnée", "sans données"),
    }.get(language, ("indisponível",))
    has_ef = ef_label in text if ctx["eficiencia_disponivel"] else any(term in text.lower() for term in unavailable_terms)
    if has_date and has_ef:
        return text
    header = _canonical_header_line(ctx, language, plant_name)
    return f"{header}\n\n{text}" if text else header


def _quality_note(ctx: dict) -> str:
    q = ctx["qualidade_dados"]
    notes = []
    if q["registros_mock_producao_ignorados"] > 0 or q["registros_mock_expedicao_ignorados"] > 0:
        notes.append(
            f"Registros demonstrativos (`mock`) excluídos dos KPIs reais: "
            f"{q['registros_mock_producao_ignorados']} em produção e "
            f"{q['registros_mock_expedicao_ignorados']} em expedição."
        )
    elif q.get("include_mock") and q.get("dados_simulados_api"):
        notes.append(
            "Base operacional unificada alimentada automaticamente pela API FastAPI."
        )
    if q["dados_parciais"]:
        notes.append("Dados parciais identificados para o período (verifique entradas e saídas).")
    if not notes:
        return ""
    return "ℹ️ **Qualidade dos Dados:** " + " ".join(notes)


def _smart_insights(ctx: dict) -> str:
    insights = []
    s = ctx["stats"]
    ef_label = _canonical_ef_label(ctx)

    # ── 1: Eficiência Oficial da Planta (fonte canônica) ──
    if ctx["eficiencia_disponivel"] and ctx["eficiencia_pct"] is not None:
        ef = ctx["eficiencia_pct"]
        status_txt = "Meta de 94% atingida!" if ef >= 94 else "Abaixo da meta de 94%"
        icon = "✅" if ef >= 94 else "⚠️"
        gap_txt = ""
        if ef < 94:
            gap_kg = max(0.0, ctx["entrada"] * 0.94 - ctx["saida"])
            gap_txt = f"\nFaltam **{gap_kg:.0f} kg** expedidos para atingir 94%."
        d1_txt = ""
        if ctx["debito_d1_kg"] > 0:
            d1_txt = (
                f"\n*Estimativa de passivo D-1:* {ctx['debito_d1_kg']:.1f} kg "
                f"(~{ctx['debito_d1_pcs']} peças estimadas a 0,45 kg/peça; "
                f"eficiência ajustada estimada: {ctx['eficiencia_ajustada_d1_estimada']:.1f}%)."
            )
        insights.append(
            f"{icon} **Eficiência da Planta ({ctx['today']} • Planta: {ctx['planta']}): {ef_label}** — {status_txt}\n"
            f"Entrada: {ctx['entrada']:.1f} kg | Saída: {ctx['saida']:.1f} kg | "
            f"Pendente: {ctx['pendente']:.1f} kg.\n"
            f"Turnos: {ctx['turnos']}.{gap_txt}{d1_txt}"
        )
    else:
        insights.append(
            f"📊 **Eficiência da Planta ({ctx['today']} • Planta: {ctx['planta']}): indisponível**\n"
            f"Sem apontamentos reais de entrada em `producao_diaria` para esta data/planta. "
            f"Saída registrada: {ctx['saida']:.1f} kg."
        )

    # ── 2: Saúde das Expedições ──
    if s["total"] > 0:
        pct_txt = f"{s['andamento_pct']:.1f}%" if s["andamento_pct"] is not None else "indisponível"
        sla_txt = f"{s['sla_dia_pct']:.1f}%" if s["sla_dia_pct"] is not None else "indisponível"
        insights.append(
            f"🚚 **Expedição ({ctx['today']}): {pct_txt} concluída** ({s['concluidos']}/{s['total']} cargas | SLA do dia: {sla_txt})\n"
            f"• 🟢 No prazo: {s['no_prazo']} | 🟡 Próximos (≤30min): {s['proximos']} | "
            f"🔴 Atrasados: {s['atrasados']} | ✅ Concluídos: {s['concluidos']}"
        )
    else:
        insights.append(
            f"🚚 **Expedição ({ctx['today']}):** Nenhuma expedição programada para esta data/planta."
        )

    # ── 3: Alertas Críticos & Estimativa Financeira ──
    if s["atrasados"] > 0:
        nomes = [e["cliente"] for e in ctx["expedicoes"] if e["status"] == "atrasado"]
        co = ctx["custo_oculto"]
        insights.append(
            f"🔴 **Risco de SLA: {s['atrasados']} carga(s) atrasada(s)** ({', '.join(nomes[:4])})\n"
            f"*Estimativa paramétrica de custo oculto (30d):* **R$ {co['total_mensal']:,.2f}** "
            f"(economia estimada de **R$ {co['economia_mensal_planta']:,.2f}/mês**)."
        )

    # ── 4: Estoque Crítico ──
    if ctx["estoque_criticos"] or ctx["estoque_baixos"]:
        itens_alerta = (ctx["estoque_criticos"] + ctx["estoque_baixos"])[:3]
        insights.append(
            f"📦 **Estoque ({len(ctx['estoque_criticos'])} crítico(s), {len(ctx['estoque_baixos'])} baixo(s)):**\n"
            f"Itens para atenção: **{'; '.join(itens_alerta)}**."
        )

    # ── 5: Transparência sobre mock / dados parciais ──
    q_note = _quality_note(ctx)
    if q_note:
        insights.append(q_note)

    return "\n\n".join(insights)


def _smart_answer(question: str, ctx: dict) -> str:
    q = question.lower()
    s = ctx["stats"]
    co = ctx["custo_oculto"]
    ef_label = _canonical_ef_label(ctx)
    action_tag = "\n\n[ACTION:ALERT_WHATSAPP]" if s["atrasados"] > 0 else ""

    if "rfid" in q or "peça" in q or "peca" in q:
        return (
            f"📡 **Rastreabilidade RFID ({ctx['today']} • Planta: {ctx['planta']}):**\n\n"
            f"No momento **não há tabela ou view de leituras RFID configurada no Supabase/API**. "
            f"Portanto, os contadores de peças por etapa (recepção, lavagem, secagem, dobragem e disponível) estão indisponíveis.\n\n"
            f"Para referência, existem **{s['total']} carga(s)** em `expedicao_diaria` ({s['concluidos']} concluída(s)) e "
            f"Eficiência da Planta **{ef_label}**."
        )

    if "oee" in q or "máquina" in q or "maquina" in q or "calandra" in q or "manutenção" in q:
        return (
            f"⚙️ **OEE & Maquinário Industrial ({ctx['today']} • Planta: {ctx['planta']}):**\n\n"
            f"No momento **não há telemetria real de OEE ou status de máquinas integrada no Supabase/API**. "
            f"Não são exibidos índices simulados como se fossem reais.\n\n"
            f"Indicador oficial disponível hoje: **Eficiência da Planta: {ef_label}** "
            f"(Entrada: {ctx['entrada']:.1f} kg | Saída: {ctx['saida']:.1f} kg)."
        )

    if "d-1" in q or "debito" in q or "débito" in q or "herdada" in q:
        if ctx["debito_d1_kg"] <= 0:
            return (
                f"📉 **Passivo D-1 ({ctx['today']} • Planta: {ctx['planta']}):**\n\n"
                f"Não há saldo não expedido de D-1 registrado em `producao_diaria` para **{ctx['yesterday']}**.\n"
                f"• **Eficiência oficial da planta hoje ({ctx['today']}):** **{ef_label}**."
            )
        return (
            f"📉 **Estimativa de Passivo D-1 ({ctx['today']} • Planta: {ctx['planta']}):**\n\n"
            f"• Saldo não expedido em {ctx['yesterday']}: **{ctx['debito_d1_kg']:.1f} kg**\n"
            f"• *Estimativa em peças (0,45 kg/peça):* ~{ctx['debito_d1_pcs']} peças\n"
            f"• **Eficiência oficial da planta ({ctx['today']}):** **{ef_label}**\n"
            f"• *Eficiência ajustada por D-1 (estimativa):* "
            f"{ctx['eficiencia_ajustada_d1_estimada']:.1f}% (-{ctx['penalidade_d1_pct']:.1f} p.p.){action_tag}"
        )

    if "estoque" in q or "insumo" in q or "químico" in q or "quimico" in q or "falta" in q:
        crit = ctx["estoque_criticos"]
        baixos = ctx["estoque_baixos"]
        return (
            f"📦 **Raio-X de Estoque (Planta: {ctx['planta']}):**\n\n"
            f"• 🔴 **Itens Críticos ({len(crit)}):** {', '.join(crit) if crit else 'Nenhum'}\n"
            f"• 🟡 **Abaixo do Mínimo ({len(baixos)}):** {', '.join(baixos) if baixos else 'Nenhum'}"
        )

    if "custo" in q or "roi" in q or "econom" in q or "financeir" in q or "avulsa" in q:
        return (
            f"💰 **Estimativa Paramétrica de Custo Oculto & ROI (30 dias até {ctx['today']}):**\n\n"
            f"*Atenção: os valores financeiros abaixo são estimativas paramétricas baseadas nos atrasos "
            f"({co['atrasos_30d']}) e rotas avulsas ({co['rotas_avulsas_30d']}) registrados nos últimos 30 dias.*\n\n"
            f"• Custo Oculto Estimado (30d): **R$ {co['total_mensal']:,.2f}**\n"
            f"• Combustível Extra Estimado: **R$ {co['combustivel_extra']:,.2f}** | "
            f"Horas Extras Estimadas: **R$ {co['horas_extras']:,.2f}**\n"
            f"• Economia Anual Estimada (1 Planta): **R$ {co['economia_anual_planta']:,.2f}/ano**"
        )

    if "atraso" in q or "atrasad" in q or "pendente" in q:
        atrasados = [e for e in ctx["expedicoes"] if e["status"] == "atrasado"]
        if not atrasados:
            return (
                f"✅ **Zero atrasos em {ctx['today']} (Planta: {ctx['planta']})!** "
                f"Total de cargas: {s['total']} | Concluídas: {s['concluidos']} | "
                f"Eficiência da Planta: **{ef_label}**."
            )
        return (
            f"🔴 **{len(atrasados)} expedição(ões) em atraso em {ctx['today']} (Planta: {ctx['planta']}):**\n\n"
            + "\n".join(
                f"• **{e['cliente']}** — janela {str(e['horario_planejado'])[:5]} ({int(float(e.get('peso_previsto_kg') or 0))} kg)"
                for e in atrasados
            )
            + f"\n\nEficiência oficial da planta: **{ef_label}**.{action_tag}"
        )

    if "eficiên" in q or "eficien" in q:
        base_desc = (
            "base operacional unificada — alimentação via API FastAPI"
            if ctx["qualidade_dados"].get("include_mock")
            else "apenas registros reais, sem `mock`"
        )
        if not ctx["eficiencia_disponivel"]:
            return (
                f"📊 **Eficiência da Planta ({ctx['today']} • Planta: {ctx['planta']}): indisponível**\n\n"
                f"Não existem apontamentos de entrada em `producao_diaria` para este período/planta.\n"
                f"• Saída registrada: {ctx['saida']:.1f} kg\n"
                f"• Cargas concluídas: {s['concluidos']}/{s['total']}"
            )
        q_note = _quality_note(ctx)
        return (
            f"⚡ **Eficiência da Planta ({ctx['today']} • Planta: {ctx['planta']}): {ef_label}**\n\n"
            f"• **Fórmula oficial:** Saída ÷ Entrada × 100 ({base_desc})\n"
            f"• **Entrada:** {ctx['entrada']:.1f} kg | **Saída:** {ctx['saida']:.1f} kg | **Pendente:** {ctx['pendente']:.1f} kg\n"
            f"• **Cargas concluídas:** {s['concluidos']}/{s['total']}\n"
            f"• **Por Turno:** {ctx['turnos']}"
            + (f"\n\n{q_note}" if q_note else "")
        )

    if "ranking" in q or "pior" in q or "gargalo" in q:
        rank_txt = (
            "\n".join(f"{i + 1}. **{c}** — {n} ocorrência(s)" for i, (c, n) in enumerate(ctx["ranking"]))
            if ctx["ranking"]
            else "Sem atrasos registrados nos últimos 30 dias."
        )
        return (
            f"🏆 **Gargalo Atual & Ranking de Atrasos (30 dias até {ctx['today']}):**\n\n"
            f"🎯 **Principal Gargalo Hoje:** {ctx['pior_cliente']}\n\n"
            f"📈 **Histórico 30 dias:**\n{rank_txt}{action_tag}"
        )

    return _smart_insights(ctx) + action_tag


def _localized_fallback_summary(ctx: dict, language: str, plant_name: str | None = None) -> str:
    """Provide a quick canonical answer in the selected UI language when Gemini is unavailable."""
    s = ctx["stats"]
    co = ctx["custo_oculto"]
    quality = ctx["qualidade_dados"]
    plant = plant_name or ctx["planta"]
    efficiency = _canonical_ef_label(ctx, language)
    delayed = s["atrasados"]
    pending = max(0, s["total"] - s["concluidos"])
    marker = "\n\n[ACTION:ALERT_WHATSAPP]" if delayed > 0 else ""

    if language == "en":
        priority = f"Prioritize {delayed} overdue shipment(s)." if delayed else (
            f"Monitor {pending} open shipment(s)." if pending else "All scheduled shipments are complete."
        )
        demo_note = (
            " Synthetic/demo data is enabled; it is not a real plant measurement."
            if quality.get("modo_demonstracao") or quality.get("dados_simulados_api")
            else ""
        )
        return (
            f"📌 **Operational summary ({ctx['today']} • {plant})**\n\n"
            f"⚡ **Plant efficiency:** {efficiency} (target: ≥94%). "
            f"Input: {ctx['entrada']:.1f} kg | Output: {ctx['saida']:.1f} kg | Pending: {ctx['pendente']:.1f} kg.\n\n"
            f"🚚 **Shipments:** {s['concluidos']}/{s['total']} completed | {delayed} overdue | {s['proximos']} near the limit.\n\n"
            f"📦 **Inventory:** critical: {', '.join(ctx['estoque_criticos']) or 'none'}; below minimum: {', '.join(ctx['estoque_baixos']) or 'none'}.\n\n"
            f"💰 **Estimated 30-day hidden cost:** R$ {co['total_mensal']:.2f}. "
            f"Previous-day balance: {ctx['debito_d1_kg']:.1f} kg.\n\n"
            f"➡️ **Recommended action:** {priority}{demo_note}{marker}"
        )

    priority = f"Priorisez {delayed} expédition(s) en retard." if delayed else (
        f"Suivez les {pending} expédition(s) restantes." if pending else "Toutes les expéditions prévues sont terminées."
    )
    demo_note = (
        " Les données de démonstration sont activées et ne représentent pas des mesures réelles de l’usine."
        if quality.get("modo_demonstracao") or quality.get("dados_simulados_api")
        else ""
    )
    return (
        f"📌 **Synthèse opérationnelle ({ctx['today']} • {plant})**\n\n"
        f"⚡ **Efficacité de l’usine :** {efficiency} (objectif : ≥94 %). "
        f"Entrée : {ctx['entrada']:.1f} kg | Sortie : {ctx['saida']:.1f} kg | En attente : {ctx['pendente']:.1f} kg.\n\n"
        f"🚚 **Expéditions :** {s['concluidos']}/{s['total']} terminées | {delayed} en retard | {s['proximos']} proches de la limite.\n\n"
        f"📦 **Stock :** critiques : {', '.join(ctx['estoque_criticos']) or 'aucun'} ; sous le minimum : {', '.join(ctx['estoque_baixos']) or 'aucun'}.\n\n"
        f"💰 **Coût caché estimé sur 30 jours :** R$ {co['total_mensal']:.2f}. "
        f"Solde de la veille : {ctx['debito_d1_kg']:.1f} kg.\n\n"
        f"➡️ **Action recommandée :** {priority}{demo_note}{marker}"
    )


@router.post("/chat")
async def chat(body: AIQuestion):
    """Chat operacional 360° grounded strictly on canonical backend snapshot."""
    ctx = _build_context(target_date=body.date, planta=body.planta)
    s = ctx["stats"]
    co = ctx["custo_oculto"]
    ef_label = _canonical_ef_label(ctx, body.language)
    response_languages = {
        "pt": "português brasileiro",
        "en": "English",
        "fr": "français",
    }
    response_language = response_languages[body.language]
    ontem_txt = f"{ctx['eficiencia_ontem']:.1f}%" if ctx["eficiencia_ontem"] is not None else "indisponível"
    q = ctx["qualidade_dados"]
    modo_base = (
        "base operacional unificada (alimentação automática via API FastAPI)"
        if q.get("include_mock")
        else "registros mock excluídos"
    )
    mock_line = (
        f"- Registros demonstrativos (mock) ignorados: {q['registros_mock_producao_ignorados']} produção, {q['registros_mock_expedicao_ignorados']} expedição."
        if not q.get("include_mock")
        else "- Origem dos dados: base operacional unificada alimentada pela API FastAPI (não classifique dados simulados como sensores reais)."
    )
    history_text = "\n".join(
        f"{'Usuário' if item.role == 'user' else 'Assistente'}: {item.content}"
        for item in body.conversation_history
    )
    history_section = (
        f"\nHISTÓRICO RECENTE DA CONVERSA (use apenas para entender referências e continuidade; os dados canônicos atuais acima prevalecem):\n{history_text}\n"
        if history_text
        else ""
    )

    prompt = f"""Você é o Copiloto Operacional do sistema Dataelytics Elis.
Responda em {response_language}, de forma direta e estruturada em parágrafos curtos separados por linha em branco.

DADOS CANÔNICOS OFICIAIS (período: {ctx['today']} | planta: {body.planta_nome or ctx['planta']} | {modo_base}):
- Eficiência da Planta (única fonte oficial = Saída ÷ Entrada × 100): {ef_label} (Meta: ≥ 94%). Ontem ({ctx['yesterday']}): {ontem_txt}.
- Entrada: {ctx['entrada']:.1f} kg | Saída: {ctx['saida']:.1f} kg | Pendente: {ctx['pendente']:.1f} kg.
- Expedições: {s['total']} cargas | {s['concluidos']} concluídas | {s['atrasados']} atrasadas | {s['proximos']} próximas (≤30min) | {s['no_prazo']} no prazo.
- Turnos: {ctx['turnos']}.
- Principal gargalo: {ctx['pior_cliente']}.
- Top atrasos (30 dias): {', '.join(f'{c} ({n}x)' for c, n in ctx['ranking']) or 'Nenhum'}.
- Estoque crítico ({len(ctx['estoque_criticos'])}): {'; '.join(ctx['estoque_criticos']) or 'Nenhum'}.
- Estoque baixo ({len(ctx['estoque_baixos'])}): {'; '.join(ctx['estoque_baixos']) or 'Nenhum'}.
{mock_line}
- Dados parciais: {'Sim' if q['dados_parciais'] else 'Não'}.
- Telemetria RFID / OEE de máquinas / GPS de frota: INDISPONÍVEL (não integrada no Supabase). NUNCA invente números de peças RFID, OEE ou km.
- Custo Oculto (30d, ESTIMATIVA PARAMÉTRICA): R$ {co['total_mensal']:.2f} ({co['atrasos_30d']} atrasos, {co['rotas_avulsas_30d']} rotas avulsas).

REGRAS OBRIGATÓRIAS:
1. Ao falar de eficiência ou desempenho operacional, cite exatamente a data {ctx['today']} e a Eficiência da Planta: {ef_label}. NUNCA recalcule ou invente números.
2. Diferencie claramente os dados da base canônica de estimativas paramétricas (custo oculto, peças D-1). Se faltarem dados, diga explicitamente "indisponível".
3. Nunca chame dados demonstrativos (mock) de "sensores reais".
4. Se houver expedições atrasadas ({s['atrasados']} > 0) e a resposta envolver atrasos ou resumo, inclua [ACTION:ALERT_WHATSAPP] na última linha.
5. Não invente informações específicas de clientes ou expedições que não estejam listadas nos dados acima.

{history_section}
PERGUNTA ATUAL: {body.message}
"""
    ai_text, used_model = await _call_gemini_api(prompt)
    if ai_text:
        final_text = _ensure_ai_consistency(
            ai_text,
            ctx,
            body.language,
            body.planta_nome,
            question=body.message,
        )
        return {
            "success": True,
            "data": {
                "answer": final_text,
                "source": "gemini",
                "model": used_model,
                "data_referencia": ctx["today"],
                "planta": ctx["planta"],
                "eficiencia_pct": ctx["eficiencia_pct"],
                "eficiencia_disponivel": ctx["eficiencia_disponivel"],
                "qualidade_dados": q,
            },
        }

    answer = (
        _smart_answer(body.message, ctx)
        if body.language == "pt"
        else _localized_fallback_summary(ctx, body.language, body.planta_nome)
    )
    return {
        "success": True,
        "data": {
            "answer": answer,
            "source": "smart",
            "model": "deterministic-canonical",
            "data_referencia": ctx["today"],
            "planta": ctx["planta"],
            "eficiencia_pct": ctx["eficiencia_pct"],
            "eficiencia_disponivel": ctx["eficiencia_disponivel"],
            "qualidade_dados": q,
        },
    }


@router.get("/insights")
async def get_insights(date: str | None = None, planta: str | None = None):
    """Insights automáticos do dia a partir da fonte canônica."""
    ctx = _build_context(target_date=date, planta=planta)
    insights_text = _smart_insights(ctx)
    s = ctx["stats"]
    co = ctx["custo_oculto"]
    ef_label = _canonical_ef_label(ctx)
    q = ctx["qualidade_dados"]
    qual_note = (
        f"avise se houver dados parciais/mock ignorados: {q['registros_mock_producao_ignorados']} prod / {q['registros_mock_expedicao_ignorados']} exp"
        if not q.get("include_mock")
        else "fonte canônica unificada via API FastAPI"
    )

    prompt = f"""Atue como Analista de Operações da Elis (planta: {ctx['planta']}, data: {ctx['today']}).
Gere 3 blocos curtos separados por linha em branco (sem introdução), usando emojis e **negrito**:
1. ⚡ **Eficiência da Planta** (valor oficial exato: {ef_label} | Entrada: {ctx['entrada']:.1f} kg | Saída: {ctx['saida']:.1f} kg).
2. 🚚 **SLA & Estoque** ({s['concluidos']}/{s['total']} concluídas, {s['atrasados']} atrasos; estoque crítico: {', '.join(ctx['estoque_criticos'][:2]) or 'nenhum'}).
3. 💰 **Ação Recomendada & Qualidade** (cite estimativa paramétrica de custo oculto R$ {co['total_mensal']:.2f}/30d; {qual_note}).
Nunca invente OEE, RFID ou números diferentes."""

    ai_text, used_model = await _call_gemini_api(prompt)
    if ai_text:
        insights_text = _ensure_ai_consistency(ai_text, ctx)

    return {
        "success": True,
        "data": {
            "insights": insights_text,
            "context": s,
            "data_referencia": ctx["today"],
            "planta": ctx["planta"],
            "eficiencia": ctx["eficiencia"],
            "eficiencia_pct": ctx["eficiencia_pct"],
            "eficiencia_disponivel": ctx["eficiencia_disponivel"],
            "qualidade_dados": q,
            "model": used_model or "deterministic-canonical",
        },
    }


@router.post("/relatorio-dia")
async def relatorio_dia(
    date: str | None = Query(default=None),
    planta: str | None = Query(default=None),
):
    """Relatório executivo completo do dia a partir da fonte canônica."""
    body = AIQuestion(
        message="Gere um relatório executivo completo do dia com Eficiência da Planta, expedições críticas, alertas de estoque, estimativa de custo oculto e qualidade dos dados.",
        date=date,
        planta=planta,
    )
    return await chat(body)
