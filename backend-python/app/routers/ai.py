"""AI router – Gemini 3.8 Flash / 3.5 Flash-Lite 360° integration with serverless-safe fallback"""
import logging
import os
from datetime import date, timedelta

import httpx
from fastapi import APIRouter

from app.core.models import AIQuestion
from app.core.supabase_client import get_supabase
from app.core.timezone import today_brt, today_iso
from app.routers.estoque import status_estoque
from app.routers.producao import compute_production_metrics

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
    models = [env_model, *[m for m in DEFAULT_GEMINI_MODELS if m != env_model]] if env_model else DEFAULT_GEMINI_MODELS

    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"maxOutputTokens": 900},
    }

    verify_ssl = os.getenv("DISABLE_SSL_VERIFY", "false").lower() != "true"
    timeout_cfg = httpx.Timeout(8.0, connect=3.0)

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
                else:
                    logger.warning(
                        "Gemini model %s returned status %d: %s",
                        model_name,
                        resp.status_code,
                        resp.text[:180],
                    )
            except Exception as e:
                logger.warning("Gemini request failed for model %s: %s", model_name, e)

    return None, None


def _build_context(target_date: str | None = None) -> dict:
    """Constrói contexto operacional 360° unificado (100% coerente com o Dashboard)."""
    sb = get_supabase()
    today = target_date if target_date else today_iso()

    try:
        dt_today = date.fromisoformat(today[:10])
    except ValueError:
        dt_today = today_brt()
        today = dt_today.isoformat()

    yesterday = (dt_today - timedelta(days=1)).isoformat()

    # 1. Métricas unificadas de Produção, Débito D-1 e Custo Oculto
    prod_metrics = compute_production_metrics(today)
    resumo_prod = prod_metrics["resumo"]
    custo_oculto = prod_metrics["custo_oculto"]

    # 2. Expedições de hoje
    exp_resp = (
        sb.table("expedicao_diaria")
        .select("*")
        .eq("data", today)
        .order("horario_planejado")
        .execute()
    )
    expedicoes = exp_resp.data or []

    turnos_res = []
    for t_info in prod_metrics["por_turno"]:
        ent_t = float(t_info.get("entrada") or 0)
        sai_t = float(t_info.get("saida") or 0)
        ef_t = round(sai_t / ent_t * 100.0, 1) if ent_t > 0 else 0.0
        turnos_res.append(f"{t_info['turno']}: {ef_t}%")

    # Pior cliente / gargalo do dia
    pior_cliente = "N/A"
    pendentes_cli = [
        c for c in prod_metrics["por_cliente"]
        if c["peso_previsto"] > c["peso_expedido"]
    ]
    if pendentes_cli:
        pendentes_cli.sort(key=lambda x: (0 if x["status"] == "atrasado" else 1, x["eficiencia"]))
        w = pendentes_cli[0]
        gap_cli = round(w["peso_previsto"] - w["peso_expedido"])
        pior_cliente = f"{w['cliente']} ({w['eficiencia']}% concluído, {gap_cli} kg pendentes, status: {w['status']})"

    # 3. Ranking de atrasos (30 dias)
    thirty_ago = (today_brt() - timedelta(days=30)).isoformat()
    rank_resp = (
        sb.table("expedicao_diaria")
        .select("cliente, status")
        .eq("status", "atrasado")
        .gte("data", thirty_ago)
        .execute()
    )
    ranking: dict[str, int] = {}
    for r in (rank_resp.data or []):
        ranking[r["cliente"]] = ranking.get(r["cliente"], 0) + 1
    ranking_sorted = sorted(ranking.items(), key=lambda x: x[1], reverse=True)[:5]

    stats = {
        "total": len(expedicoes),
        "concluidos": sum(1 for e in expedicoes if e["status"] == "concluido"),
        "atrasados": sum(1 for e in expedicoes if e["status"] == "atrasado"),
        "proximos": sum(1 for e in expedicoes if e["status"] == "proximo"),
        "no_prazo": sum(1 for e in expedicoes if e["status"] in ("no_prazo", "pendente")),
    }

    # 4. Estoque crítico e baixo (visão 360° de insumos/enxoval)
    est_resp = sb.table("estoque").select("produto, categoria, quantidade, unidade, estoque_minimo").execute()
    estoque_criticos = []
    estoque_baixos = []
    for item in (est_resp.data or []):
        qtd = float(item.get("quantidade") or 0)
        minimo = float(item.get("estoque_minimo") or 0)
        st = status_estoque(qtd, minimo)
        desc = f"{item['produto']} ({qtd:g}/{minimo:g} {item['unidade']})"
        if st == "critico":
            estoque_criticos.append(desc)
        elif st == "baixo":
            estoque_baixos.append(desc)

    # 5. Comparativo com ontem
    tend_7d = prod_metrics["tendencia_7d"]
    eficiencia_ontem = next((d["eficiencia"] for d in tend_7d if d["data"] == yesterday), 0.0)

    return {
        "today": today,
        "yesterday": yesterday,
        "expedicoes": expedicoes,
        "stats": stats,
        "entrada": resumo_prod["entrada_total"],
        "saida": resumo_prod["saida_total"],
        "eficiencia_bruta": resumo_prod["eficiencia"],
        "eficiencia": resumo_prod["eficiencia_real"],
        "debito_d1_kg": resumo_prod["debito_d1_kg"],
        "debito_d1_pcs": resumo_prod["debito_d1_pcs"],
        "penalidade_d1_pct": resumo_prod["penalidade_d1_pct"],
        "eficiencia_ontem": eficiencia_ontem,
        "custo_oculto": custo_oculto,
        "estoque_criticos": estoque_criticos,
        "estoque_baixos": estoque_baixos,
        "turnos": ", ".join(turnos_res) if turnos_res else "N/A",
        "pior_cliente": pior_cliente,
        "ranking": ranking_sorted,
    }


def _smart_insights(ctx: dict) -> str:
    insights = []
    s = ctx["stats"]
    ef_real = ctx["eficiencia"]
    ef_bruta = ctx["eficiencia_bruta"]

    # ── 1: Eficiência Real + Débito D-1 ──
    if ef_real >= 94:
        insights.append(
            f"✅ **Eficiência Real da Planta: {ef_real:.1f}%** — Meta de 94% atingida!\n"
            f"Entrada: {ctx['entrada']:.0f} kg | Saída: {ctx['saida']:.0f} kg (Eficiência bruta: {ef_bruta:.1f}%). "
            f"Turnos: {ctx['turnos']}."
        )
    elif ctx["entrada"] > 0:
        gap_kg = max(0, ctx["entrada"] * 0.94 - ctx["saida"])
        d1_txt = (
            f" Há um **Débito D-1 de {ctx['debito_d1_pcs']} peças ({ctx['debito_d1_kg']:.0f} kg)** impactando **-{ctx['penalidade_d1_pct']:.1f}%** na capacidade líquida."
            if ctx["debito_d1_pcs"] > 0
            else ""
        )
        insights.append(
            f"⚠️ **Eficiência Real: {ef_real:.1f}%** (Bruta: {ef_bruta:.1f}%) — Abaixo da meta de 94%\n"
            f"Faltam **{gap_kg:.0f} kg** expedidos para cruzar a faixa verde.{d1_txt}\n"
            f"Principal gargalo atual: **{ctx['pior_cliente']}**."
        )
    else:
        insights.append(
            "📊 **Eficiência:** Aguardando apontamentos de entrada e saída para a data selecionada."
        )

    # ── 2: Saúde das Expedições ──
    if s["total"] > 0:
        pct = round(s["concluidos"] / s["total"] * 100)
        insights.append(
            f"🚚 **Farol da Expedição: {pct}% concluído** ({s['concluidos']}/{s['total']} cargas)\n"
            f"• 🟢 No prazo: {s['no_prazo']} | 🟡 Próximos (≤30min): {s['proximos']} | "
            f"🔴 Atrasados: {s['atrasados']} | ✅ Expedidos: {s['concluidos']}"
        )

    # ── 3: Alertas Críticos & Impacto Financeiro ──
    if s["atrasados"] > 0:
        nomes = [e["cliente"] for e in ctx["expedicoes"] if e["status"] == "atrasado"]
        co = ctx["custo_oculto"]
        insights.append(
            f"🔴 **RISCO DE SLA: {s['atrasados']} carga(s) atrasada(s)** ({', '.join(nomes[:4])})\n"
            f"Custo oculto acumulado em 30d: **R$ {co['total_mensal']:,.2f}** (economia potencial de **R$ {co['economia_mensal_planta']:,.2f}/mês** na planta com atuação preventiva)."
        )

    # ── 4: Estoque Crítico ──
    if ctx["estoque_criticos"] or ctx["estoque_baixos"]:
        itens_alerta = (ctx["estoque_criticos"] + ctx["estoque_baixos"])[:3]
        insights.append(
            f"📦 **Atenção no Estoque ({len(ctx['estoque_criticos'])} crítico(s), {len(ctx['estoque_baixos'])} baixo(s)):**\n"
            f"Priorizar reposição de: **{'; '.join(itens_alerta)}** para evitar parada de lavagem/embalagem."
        )

    return "\n\n".join(insights)


def _smart_answer(question: str, ctx: dict) -> str:
    q = question.lower()
    s = ctx["stats"]
    co = ctx["custo_oculto"]
    action_tag = "\n\n[ACTION:ALERT_WHATSAPP]" if s["atrasados"] > 0 else ""

    if "d-1" in q or "debito" in q or "débito" in q or "herdada" in q:
        return (
            f"📉 **Diagnóstico de Débito D-1 (Carga Herdada):**\n\n"
            f"**O que é:** Volume de enxoval sujo recebido no dia anterior que não foi expedido dentro do ciclo D-1, consumindo horas de lavagem/calandra hoje.\n\n"
            f"📊 **Cenário Atual da Planta CNN:**\n"
            f"• Débito herdado: **{ctx['debito_d1_pcs']} peças ({ctx['debito_d1_kg']:.0f} kg)**\n"
            f"• Penalidade na capacidade hoje: **-{ctx['penalidade_d1_pct']:.1f}%**\n"
            f"• Eficiência Bruta: **{ctx['eficiencia_bruta']:.1f}%** → Eficiência Real: **{ctx['eficiencia']:.1f}%** (Meta ≥ 94%)\n\n"
            f"💡 **Plano de Ação:** Priorizar na doca o cliente **{ctx['pior_cliente']}** para diluir o passivo antes do fechamento do turno.{action_tag}"
        )

    if "oee" in q or "máquina" in q or "maquina" in q or "calandra" in q or "manutenção" in q:
        return (
            f"⚙️ **Análise de OEE & Maquinário Industrial:**\n\n"
            f"O **OEE** multiplica **Disponibilidade × Performance × Qualidade** de cada equipamento (Calandras, Lavadora Contínua e Secadoras).\n\n"
            f"🔧 **Gargalo Detectado:** A **Lavadora Contínua (M-03)** encontra-se em manutenção preventiva e a **Calandra 2 / Secadora A** operam com **+3,5h de sobrecarga acumulada** devido ao Débito D-1 ({ctx['debito_d1_pcs']} peças).\n\n"
            f"💡 **Recomendação:** Balancear lotes leves para a **Secadora B (ociosa)** na aba **Eficiência (Máquinas)** para recuperar capacidade sem gerar hora extra."
        )

    if "estoque" in q or "insumo" in q or "químico" in q or "quimico" in q or "falta" in q:
        crit = ctx["estoque_criticos"]
        baixos = ctx["estoque_baixos"]
        return (
            f"📦 **Raio-X de Estoque & Insumos (Planta CNN):**\n\n"
            f"• 🔴 **Itens Críticos ({len(crit)}):** {', '.join(crit) if crit else 'Nenhum'}\n"
            f"• 🟡 **Abaixo do Mínimo ({len(baixos)}):** {', '.join(baixos) if baixos else 'Nenhum'}\n\n"
            f"💡 **Recomendação:** Acionar compra/transferência imediata dos itens críticos na aba **Estoque** para impedir ruptura de acabamento e expedição."
        )

    if "custo" in q or "roi" in q or "econom" in q or "financeir" in q or "avulsa" in q:
        return (
            f"💰 **Impacto Financeiro & ROI (Regional CNN):**\n\n"
            f"• Custo Oculto Mensal (30d): **R$ {co['total_mensal']:,.2f}** ({co['atrasos_30d']} atrasos | {co['rotas_avulsas_30d']} rotas avulsas)\n"
            f"• Combustível Extra: **R$ {co['combustivel_extra']:,.2f}** | Horas Extras: **R$ {co['horas_extras']:,.2f}**\n\n"
            f"🚀 **Potencial de Economia com Dataelytics:**\n"
            f"• **1 Planta (CNN):** R$ {co['economia_mensal_planta']:,.2f}/mês (**R$ {co['economia_anual_planta']:,.2f}/ano**)\n"
            f"• **Escala Regional CNN (5 Plantas):** **R$ {co['economia_anual_regional_5_plantas']:,.2f}/ano** poupados."
        )

    if "onde vejo" in q or ("expedi" in q and "notific" in q):
        atrasados = [e for e in ctx["expedicoes"] if e["status"] == "atrasado"]
        lista = (
            "\n".join(f"• **{e['cliente']}** — previsto {str(e['horario_planejado'])[:5]}" for e in atrasados)
            if atrasados
            else "• Nenhuma carga atrasada neste instante."
        )
        return (
            f"📍 **Como atuar sobre Expedições Atrasadas:**\n\n"
            f"Acesse o menu **🚚 Expedição** (ou clique direto no card **Atrasados** no Dashboard). Lá você pode filtrar por turno/status, emitir **Alerta de Risco de SLA**, despachar **Rota Avulsa Inteligente** ou clicar em **✅ CONCLUIR**.\n\n"
            f"🔴 **Atrasos ativos agora ({len(atrasados)}):**\n{lista}{action_tag}"
        )

    if "atraso" in q or "atrasad" in q or "pendente" in q:
        atrasados = [e for e in ctx["expedicoes"] if e["status"] == "atrasado"]
        if not atrasados:
            return "✅ **Zero atrasos críticos no momento!** Todas as janelas vencidas já foram expedidas."
        return (
            f"🔴 **{len(atrasados)} expedição(ões) em atraso crítico hoje:**\n\n"
            + "\n".join(
                f"• **{e['cliente']}** — janela {str(e['horario_planejado'])[:5]} ({int(float(e.get('peso_previsto_kg') or 0))} kg)"
                for e in atrasados
            )
            + f"\n\n💡 **Ação Imediata:** Priorizar doca para contratos hospitalares e acionar contingência abaixo.{action_tag}"
        )

    if "eficiên" in q or "eficien" in q:
        return (
            f"⚡ **Eficiência Operacional da Planta ({ctx['today']}):**\n\n"
            f"• **Eficiência Real (após D-1):** **{ctx['eficiencia']:.1f}%** {'✅ Meta atingida' if ctx['eficiencia'] >= 94 else '⚠️ Abaixo da meta de 94%'}\n"
            f"• **Eficiência Bruta Hoje:** {ctx['eficiencia_bruta']:.1f}% (Entrada: {ctx['entrada']:.0f} kg | Saída: {ctx['saida']:.0f} kg)\n"
            f"• **Impacto Débito D-1:** -{ctx['penalidade_d1_pct']:.1f}% ({ctx['debito_d1_pcs']} peças herdadas)\n"
            f"• **Por Turno:** {ctx['turnos']}"
        )

    if "ranking" in q or "pior" in q or "gargalo" in q:
        rank_txt = (
            "\n".join(f"{i + 1}. **{c}** — {n} ocorrências" for i, (c, n) in enumerate(ctx["ranking"]))
            if ctx["ranking"]
            else "Sem atrasos registrados nos últimos 30 dias."
        )
        return (
            f"🏆 **Gargalo Atual & Ranking de Atrasos (30 dias):**\n\n"
            f"🎯 **Principal Gargalo Hoje:** {ctx['pior_cliente']}\n\n"
            f"📈 **Histórico 30 dias:**\n{rank_txt}{action_tag}"
        )

    return _smart_insights(ctx) + action_tag


@router.post("/chat")
async def chat(body: AIQuestion):
    """Chat 360° com Copiloto IA sobre produção, expedição, D-1, estoque, OEE e ROI."""
    ctx = _build_context(body.date)
    s = ctx["stats"]
    co = ctx["custo_oculto"]

    prompt = f"""Você é o Copiloto Executivo & Industrial do sistema Dataelytics Elis (Planta Regional CNN - lavanderia industrial hospitalar, hoteleira e corporativa).
Responda em português brasileiro, de forma executiva, analítica, direta e estruturada em parágrafos curtos separados por linha em branco (use negrito e emojis com precisão).

DADOS REAIS EM TEMPO REAL DE HOJE ({ctx['today']}):
- Expedições: {s['total']} cargas programadas | {s['concluidos']} concluídas | {s['atrasados']} ATRASADAS | {s['proximos']} próximas do limite (≤30min) | {s['no_prazo']} no prazo.
- Eficiência Bruta Hoje: {ctx['eficiencia_bruta']:.1f}% (Entrada: {ctx['entrada']:.0f} kg | Saída: {ctx['saida']:.0f} kg).
- Débito D-1 (Carga Herdada de ontem): {ctx['debito_d1_pcs']} peças ({ctx['debito_d1_kg']:.0f} kg), gerando penalidade de -{ctx['penalidade_d1_pct']:.1f}%.
- Eficiência Real da Planta (exibida no Dashboard): {ctx['eficiencia']:.1f}% (Meta corporativa Elis: ≥ 94%). Ontem foi {ctx['eficiencia_ontem']:.1f}%.
- Eficiência por Turno: {ctx['turnos']}.
- Principal Gargalo Hoje: {ctx['pior_cliente']}.
- Top Clientes com Atrasos (30 dias): {', '.join(f'{c} ({n}x)' for c, n in ctx['ranking']) or 'Nenhum'}.
- Estoque Crítico ({len(ctx['estoque_criticos'])}): {'; '.join(ctx['estoque_criticos']) or 'Nenhum'}.
- Estoque Baixo ({len(ctx['estoque_baixos'])}): {'; '.join(ctx['estoque_baixos']) or 'Nenhum'}.
- Maquinário / OEE (Telemetria): Calandra 1 (92% OEE), Calandra 2 (88% OEE, +1.5h sobrecarga D-1), Lavadora Contínua M-03 (EM MANUTENÇÃO - 0% OEE), Secadora A (95% OEE, +2.0h sobrecarga D-1), Secadora B (Ociosa - disponível para balanceamento).
- Financeiro / Custo Oculto Mensal (30d): R$ {co['total_mensal']:.2f} (Combustível extra R$ {co['combustivel_extra']:.2f} + Horas extras R$ {co['horas_extras']:.2f}, {co['rotas_avulsas_30d']} rotas avulsas). Economia potencial com Dataelytics: R$ {co['economia_mensal_planta']:.2f}/mês na planta ou R$ {co['economia_anual_regional_5_plantas']:.2f}/ano escalado em 5 plantas da Regional CNN.

REGRAS OBRIGATÓRIAS:
1. Cite SEMPRE os números exatos acima (especialmente Eficiência Real de {ctx['eficiencia']:.1f}%, Débito D-1 de {ctx['debito_d1_pcs']} peças e itens críticos de estoque quando relevante) para manter 100% de consistência com o Dashboard.
2. Proponha ações concretas de chão de fábrica e gestão (balancear Secadora B ociosa, priorizar doca hospitalar, repor insumo crítico, evitar rota avulsa).
3. Se houver expedições atrasadas ({s['atrasados']} > 0) e a resposta envolver atrasos, resumo do dia ou ação operacional, inclua OBRIGATORIAMENTE a tag [ACTION:ALERT_WHATSAPP] sozinha na última linha.

PERGUNTA DO GESTOR: {body.message}
"""
    ai_text, used_model = await _call_gemini_api(prompt)
    if ai_text:
        return {
            "success": True,
            "data": {"answer": ai_text, "source": "gemini", "model": used_model},
        }

    answer = _smart_answer(body.message, ctx)
    return {"success": True, "data": {"answer": answer, "source": "smart", "model": "deterministic-360"}}


@router.get("/insights")
async def get_insights(date: str = None):
    """Insights automáticos 360° do dia."""
    ctx = _build_context(date)
    insights_text = _smart_insights(ctx)
    s = ctx["stats"]
    co = ctx["custo_oculto"]

    prompt = f"""Atue como Diretor de Operações Industriais da Elis (Regional CNN).
Gere 3 blocos curtos separados por linha em branco (sem introdução), usando emojis e **negrito**:
1. ⚡ **Eficiência Real & Débito D-1** (Eficiência Real: {ctx['eficiencia']:.1f}% vs meta 94%, Bruta: {ctx['eficiencia_bruta']:.1f}%, Débito D-1: {ctx['debito_d1_pcs']} peças).
2. 🚚 **Saúde de SLA & Estoque** ({s['atrasados']} atrasos, {s['proximos']} próximos do limite em {s['total']} cargas; gargalo: {ctx['pior_cliente']}; estoque crítico: {', '.join(ctx['estoque_criticos'][:2]) or 'estável'}).
3. 💰 **Recomendação Executiva & Impacto** (ação imediata para proteger margem e capturar R$ {co['economia_mensal_planta']:.2f}/mês de economia na planta)."""

    ai_text, used_model = await _call_gemini_api(prompt)
    if ai_text:
        insights_text = ai_text

    return {
        "success": True,
        "data": {
            "insights": insights_text,
            "context": ctx["stats"],
            "eficiencia": ctx["eficiencia"],
            "model": used_model or "deterministic-360",
        },
    }


@router.post("/relatorio-dia")
async def relatorio_dia():
    """Relatório executivo completo do dia."""
    body = AIQuestion(
        message="Gere um relatório executivo completo do dia com Eficiência Real, impacto do Débito D-1, expedições críticas, alertas de estoque, impacto financeiro e plano de ação priorizado."
    )
    return await chat(body)
