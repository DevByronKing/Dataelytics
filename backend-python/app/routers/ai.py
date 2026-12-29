"""AI router – Ultra-fast Gemini REST + Deterministic System & Operational Knowledge Engine."""
import logging
import os
import re
import unicodedata
from datetime import timedelta

import httpx
from fastapi import APIRouter, Query

from app.core.metrics_engine import (
    compute_operational_snapshot,
    default_include_mock,
    normalize_planta,
    normalize_target_date,
)
from app.core.models import AIQuestion
from app.core.supabase_client import get_supabase
from app.routers.estoque import status_estoque

logger = logging.getLogger(__name__)
router = APIRouter()

# Fastest Gemini Flash-Lite model first for sub-second interactive responses
DEFAULT_GEMINI_MODELS = [
    "gemini-3.5-flash-lite",
    "gemini-3.8-flash",
    "gemini-2.5-flash-lite",
]

_UNAVAILABLE_MODELS: set[str] = set()


def _norm_text(value: str) -> str:
    nfkd = unicodedata.normalize("NFKD", str(value or "").strip().lower())
    return "".join(ch for ch in nfkd if not unicodedata.combining(ch))


async def _call_gemini_api(prompt: str) -> tuple[str | None, str | None]:
    """Call Google Gemini REST API directly via httpx with low-latency timeouts."""
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key or api_key == "your-gemini-api-key-here":
        return None, None

    env_model = os.getenv("GEMINI_MODEL", "").strip()
    candidate_models = (
        [env_model, *[m for m in DEFAULT_GEMINI_MODELS if m != env_model]]
        if env_model
        else list(DEFAULT_GEMINI_MODELS)
    )
    models = [m for m in candidate_models if m not in _UNAVAILABLE_MODELS] or candidate_models

    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "maxOutputTokens": 520,
            "temperature": 0.25,
        },
    }

    verify_ssl = os.getenv("DISABLE_SSL_VERIFY", "false").lower() != "true"
    timeout_cfg = httpx.Timeout(3.6, connect=1.5)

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
                elif resp.status_code == 404:
                    _UNAVAILABLE_MODELS.add(model_name)
                    logger.warning("Gemini model %s unavailable (404); caching skip.", model_name)
                    continue
                elif resp.status_code == 400:
                    logger.warning(
                        "Gemini model %s returned 400: %s",
                        model_name,
                        resp.text[:160],
                    )
                    continue
                else:
                    logger.warning(
                        "Gemini model %s returned status %d; using deterministic engine",
                        model_name,
                        resp.status_code,
                    )
                    break
            except (httpx.TimeoutException, httpx.TransportError) as e:
                logger.warning("Gemini request timed out/failed for %s: %s", model_name, e)
                break

    return None, None


def _build_context(target_date: str | None = None, planta: str | None = None) -> dict:
    """Build operational AI context exclusively from the cached canonical metrics snapshot."""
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
    por_cliente = snapshot["por_cliente"]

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
        c for c in por_cliente if c["peso_previsto"] > c["peso_expedido"]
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
            else "eficiência indisponível"
        )
        pior_cliente = (
            f"{w['cliente']} ({efficiency_text}, {gap_cli} kg pendentes, "
            f"status: {w['status']})"
        )

    # Reuse deduplicated 30-day delay ranking already computed in canonical snapshot
    ranking_sorted = list(snapshot.get("top_atrasos_30d") or [])

    # Estoque filtrado por planta
    est_q = sb.table("estoque").select("produto, categoria, quantidade, unidade, estoque_minimo, planta")
    if planta_norm:
        est_q = est_q.eq("planta", planta_norm)
    estoque_rows = est_q.execute().data or []
    estoque_criticos = []
    estoque_baixos = []
    estoque_ok = []
    for item in estoque_rows:
        qtd = float(item.get("quantidade") or 0)
        minimo = float(item.get("estoque_minimo") or 0)
        st = status_estoque(qtd, minimo)
        desc = f"{item['produto']} ({qtd:g}/{minimo:g} {item['unidade']})"
        if st == "critico":
            estoque_criticos.append(desc)
        elif st == "baixo":
            estoque_baixos.append(desc)
        else:
            estoque_ok.append(desc)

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
        "por_cliente": por_cliente,
        "tendencia_7d": tend_7d,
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
        "estoque_ok": estoque_ok,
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
            f"Plant Efficiency **{ef_label}** | Dirty Input: {ctx['entrada']:.1f} kg | "
            f"Clean Output: {ctx['saida']:.1f} kg | Completed loads: {s['concluidos']}/{s['total']}."
        )
    if language == "fr":
        return (
            f"📌 **Indicateurs canoniques ({ctx['today']} • Usine : {plant}) :** "
            f"Efficacité **{ef_label}** | Entrée linge sale : {ctx['entrada']:.1f} kg | "
            f"Sortie linge propre : {ctx['saida']:.1f} kg | Chargements terminés : {s['concluidos']}/{s['total']}."
        )
    return (
        f"📌 **Indicadores Canônicos ({ctx['today']} • Planta: {plant}):** "
        f"Eficiência da Planta **{ef_label}** | "
        f"Recebido Sujo: {ctx['entrada']:.1f} kg | Expedido Limpo: {ctx['saida']:.1f} kg | "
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
    if q["dados_parciais"]:
        notes.append("Dados parciais identificados para o período (verifique entradas e saídas).")
    if not notes:
        return ""
    return "ℹ️ **Auditoria de Dados:** " + " ".join(notes)


def _smart_insights(ctx: dict, language: str = "pt", plant_name: str | None = None) -> str:
    if language in ("en", "fr"):
        return _localized_fallback_summary(ctx, language, plant_name)

    insights = []
    s = ctx["stats"]
    ef_label = _canonical_ef_label(ctx)
    plant_label = plant_name or ctx["planta"]

    # ── 1: Eficiência Oficial da Planta (fonte canônica) ──
    if ctx["eficiencia_disponivel"] and ctx["eficiencia_pct"] is not None:
        ef = ctx["eficiencia_pct"]
        status_txt = "Meta de 94% atingida!" if ef >= 94 else "Abaixo da meta de 94%"
        icon = "✅" if ef >= 94 else "⚠️"
        gap_txt = ""
        if ef < 94:
            gap_kg = max(0.0, ctx["entrada"] * 0.94 - ctx["saida"])
            gap_txt = f"\nFaltam **{gap_kg:.0f} kg** limpos expedidos para atingir o farol verde (94%)."
        d1_txt = ""
        if ctx["debito_d1_kg"] > 0:
            d1_txt = (
                f"\n*Passivo D-1:* {ctx['debito_d1_kg']:.1f} kg "
                f"(~{ctx['debito_d1_pcs']} peças a 0,45 kg/peça; "
                f"eficiência ajustada: {ctx['eficiencia_ajustada_d1_estimada']:.1f}%)."
            )
        insights.append(
            f"{icon} **Eficiência da Planta ({ctx['today']} • Planta: {plant_label}): {ef_label}** — {status_txt}\n"
            f"Recebido Sujo dos Clientes: **{ctx['entrada']:.1f} kg** | Expedido Limpo: **{ctx['saida']:.1f} kg** | "
            f"Saldo em Processo: **{ctx['pendente']:.1f} kg**.\n"
            f"Turnos: {ctx['turnos']}.{gap_txt}{d1_txt}"
        )
    else:
        insights.append(
            f"📊 **Eficiência da Planta ({ctx['today']} • Planta: {plant_label}): indisponível**\n"
            f"Sem apontamentos de roupa suja recebida em `producao_diaria` para esta data/planta. "
            f"Saída limpa registrada: {ctx['saida']:.1f} kg."
        )

    # ── 2: Saúde das Expedições ──
    if s["total"] > 0:
        pct_txt = f"{s['andamento_pct']:.1f}%" if s["andamento_pct"] is not None else "indisponível"
        sla_txt = f"{s['sla_dia_pct']:.1f}%" if s["sla_dia_pct"] is not None else "indisponível"
        insights.append(
            f"🚚 **Farol da Expedição ({ctx['today']}): {pct_txt} concluído** ({s['concluidos']}/{s['total']} cargas | SLA do dia: {sla_txt})\n"
            f"• 🟢 No prazo: {s['no_prazo']} | 🟡 Próximos (≤30min): {s['proximos']} | "
            f"🔴 Atrasados: {s['atrasados']} | ✅ Concluídos: {s['concluidos']}"
        )
    else:
        insights.append(
            f"🚚 **Farol da Expedição ({ctx['today']}):** Nenhuma expedição programada para esta data/planta."
        )

    # ── 3: Alertas Críticos & Estimativa Financeira ──
    if s["atrasados"] > 0:
        nomes = list(dict.fromkeys(e["cliente"] for e in ctx["expedicoes"] if e["status"] == "atrasado"))
        co = ctx["custo_oculto"]
        insights.append(
            f"🔴 **Atenção SLA: {s['atrasados']} carga(s) atrasada(s)** ({', '.join(nomes[:4])})\n"
            f"*Custo oculto estimado (30d):* **R$ {co['total_mensal']:,.2f}** "
            f"(potencial de economia: **R$ {co['economia_mensal_planta']:,.2f}/mês**)."
        )

    # ── 4: Estoque Crítico ──
    if ctx["estoque_criticos"] or ctx["estoque_baixos"]:
        itens_alerta = (ctx["estoque_criticos"] + ctx["estoque_baixos"])[:3]
        insights.append(
            f"📦 **Insumos ({len(ctx['estoque_criticos'])} crítico(s), {len(ctx['estoque_baixos'])} abaixo do mínimo):**\n"
            f"Priorizar reposição: **{'; '.join(itens_alerta)}**."
        )

    # ── 5: Auditoria de dados parciais / isolamento mock quando aplicável ──
    q_note = _quality_note(ctx)
    if q_note:
        insights.append(q_note)

    return "\n\n".join(insights)


def _match_client_in_question(q_norm: str, ctx: dict) -> dict | None:
    """Detect if the user is asking about a specific client present in today's plant data."""
    best_match = None
    best_score = 0
    stop_tokens = {"hospital", "hotel", "rede", "industria", "clinica", "central", "nacional", "paulista", "sul"}
    for cli in ctx["por_cliente"]:
        c_name = str(cli.get("cliente") or "")
        c_norm = _norm_text(c_name)
        if not c_norm:
            continue
        if c_norm in q_norm:
            return cli
        tokens = [tok for tok in re.split(r"\W+", c_norm) if len(tok) >= 4 and tok not in stop_tokens]
        matched = sum(1 for tok in tokens if tok in q_norm)
        if matched > best_score and matched >= 1:
            best_score = matched
            best_match = cli
    return best_match


def _smart_answer(question: str, ctx: dict, plant_name: str | None = None) -> str:
    """Comprehensive deterministic Knowledge & Operational Engine covering every system domain."""
    q = question.lower().strip()
    q_norm = _norm_text(question)
    s = ctx["stats"]
    co = ctx["custo_oculto"]
    ef_label = _canonical_ef_label(ctx)
    plant_label = plant_name or ctx["planta"]
    action_tag = "\n\n[ACTION:ALERT_WHATSAPP]" if s["atrasados"] > 0 else ""

    # 1. RFID / Peças (must report honestly that Supabase table/view is not configured)
    if "rfid" in q or "peça" in q or "peca" in q or "tag" in q_norm:
        return (
            f"📡 **Rastreabilidade RFID ({ctx['today']} • Planta: {plant_label}):**\n\n"
            f"No momento **não há tabela ou view de leituras RFID configurada no Supabase/API**. "
            f"Por governança de dados, os contadores de peças por etapa (recepção suja, lavagem, secagem, calandra/dobragem e expedição) permanecem marcados como **indisponíveis** até integração do portal físico, sem inventar leituras.\n\n"
            f"Na operação real vinculada hoje, temos **{s['total']} carga(s)** em `expedicao_diaria` (**{s['concluidos']} concluída(s)**) e "
            f"Eficiência da Planta **{ef_label}**."
        )

    # 2. OEE / Máquinas / Calandras (must report honestly unavailable, zero invented numbers)
    if any(k in q_norm for k in ("oee", "maquina", "calandra", "manutencao", "lavadora", "secadora", "scada", "clp")):
        return (
            f"⚙️ **OEE & Maquinário Industrial ({ctx['today']} • Planta: {plant_label}):**\n\n"
            f"No momento **não há telemetria real de OEE ou sensores SCADA/CLP de máquinas integrados no Supabase/API** (previsto para a Fase 2 de IoT Industrial). "
            f"Por transparência executiva, índices de maquinário estão **indisponíveis** e não são misturados aos KPIs oficiais.\n\n"
            f"Indicador produtivo oficial disponível hoje: **Eficiência da Planta: {ef_label}** "
            f"(Recebido Sujo: {ctx['entrada']:.1f} kg | Expedido Limpo: {ctx['saida']:.1f} kg)."
        )

    # 3. Specific Client Lookup (e.g. "Como está o Hospital das Clínicas?")
    matched_cli = _match_client_in_question(q_norm, ctx)
    if matched_cli and not any(k in q_norm for k in ("ranking", "todos os clientes", "lista de clientes", "melhores")):
        c_name = matched_cli["cliente"]
        c_exps = [e for e in ctx["expedicoes"] if e.get("cliente") == c_name]
        janelas = ", ".join(
            f"{str(e.get('horario_planejado') or '')[:5]}"
            + (f" (saída real {str(e.get('horario_real'))[:5]})" if e.get("horario_real") else "")
            for e in c_exps
        ) or "sem janela hoje"
        ef_cli = f"{matched_cli['eficiencia']:.1f}%" if matched_cli.get("eficiencia") is not None else "indisponível"
        st_map = {
            "concluido": "✅ Concluído",
            "no_prazo": "🟢 No Prazo",
            "proximo": "🟡 Próximo do Limite (≤30 min)",
            "atrasado": "🔴 Atrasado",
            "pendente": "🟢 Programado",
        }
        st_label = st_map.get(str(matched_cli.get("status")), str(matched_cli.get("status")))
        origem_ent = (
            "recepção suja rateada proporcionalmente"
            if matched_cli.get("entrada_origem") == "rateio_recepcao_suja"
            else "pesagem individual de entrada suja"
        )
        cli_action = "\n\n[ACTION:ALERT_WHATSAPP]" if matched_cli.get("status") == "atrasado" else ""
        return (
            f"🏥 **Raio-X do Cliente — {c_name} ({ctx['today']} • Planta: {plant_label}):**\n\n"
            f"• **Status na Expedição:** {st_label} | Janela(s): **{janelas}**\n"
            f"• **Peso Recebido Sujo:** **{matched_cli['entrada_real']:.1f} kg** ({origem_ent})\n"
            f"• **Peso Limpo Expedido:** **{matched_cli['saida_real']:.1f} kg** (Programado: {matched_cli['peso_previsto']:.1f} kg)\n"
            f"• **Eficiência do Cliente:** **{ef_cli}** (Meta Elis: ≥ 94%){cli_action}"
        )

    # 4. COALA Independence & Technical Architecture
    if any(k in q_norm for k in ("coala", "arquitetura", "banco de dados", "supabase", "tecnologia", "stack", "desclassifica", "integracao")):
        return (
            f"🏛️ **Arquitetura & Independência Total do COALA — Dataelytics Elis:**\n\n"
            f"• **100% Independente do Banco COALA:** O sistema **não realiza nenhuma consulta direta nem conexão ao banco legado COALA**, cumprindo integralmente a regra obrigatória do Hackathon CNN TEAM.\n"
            f"• **Stack Cloud-Native:** Backend em **Python 3.12 (FastAPI)** com **Motor Canônico Único (`metrics_engine.py`)**, persistência própria em **Supabase PostgreSQL**, e Frontend em **React 19 + TypeScript + Tailwind** com deploy serverless.\n"
            f"• **Ingestão Desacoplada:** Alimentado por API REST própria, apontamentos operacionais em tempo real, baixa mobile via QR Code e importação/exportação estruturada `.xlsx`."
        )

    # 5. Regional CNN Scalability & Plants
    if any(k in q_norm for k in ("regional", "plantas", "unidades", "escalab", "escalavel", "ananindeua", "multi-planta", "multiplanta")):
        return (
            f"🌎 **Escalabilidade Regional CNN — 15 Plantas Prontas:**\n\n"
            f"O Dataelytics já opera com **arquitetura multi-planta nativa** (`filtro por planta + visão consolidada`), pronto para rollout imediato a partir da planta piloto **Ananindeua (PA)** para todas as **15 unidades da Regional CNN** (Belém, Fortaleza I/II, Maracanaú, Recife/Jaboatão, Paulista, Salvador, Lauro de Freitas, Camaçari, Natal, João Pessoa, Maceió, São Luís e Manaus).\n\n"
            f"• **Filtro ativo agora:** Planta **{plant_label}** em **{ctx['today']}** | Eficiência: **{ef_label}** | Cargas: **{s['concluidos']}/{s['total']}**."
        )

    # 6. Hackathon Rules / Sprints / How the System Works
    if any(k in q_norm for k in ("sprint", "regra", "hackathon", "como funciona", "modulos", "abas", "sobre o sistema", "o que e o sistema", "funcionalidade")):
        return (
            f"🚀 **Como o Dataelytics Atende 100% do Desafio CNN TEAM ({ctx['today']}):**\n\n"
            f"• **Sprint 01 — Farol da Expedição:** Monitora clientes do dia, horários planejados, status padronizado (🟢 No prazo, 🟡 ≤30 min do limite, 🔴 Atrasado), alertas multicanal auditados e **Histórico Mensal** com filtro por mês e dia.\n"
            f"• **Sprint 02 — Eficiência da Produção:** Compara **Peso Recebido Sujo dos Clientes** vs. **Peso Limpo Expedido** (`Saída ÷ Entrada × 100`, farol 🟢 ≥ 94% / 🔴 < 94%) por planta, turno e cliente com barras de progresso.\n"
            f"• **Diferenciais Executivos:** Baixa mobile por **QR Code** (App Motorista idempotente), **Modo TV (`/tv`)**, **Estúdio Omnichannel de Notificação à Gestão**, **Rota Avulsa**, **Controle de Insumos** e **Copiloto IA** conectado à mesma fonte canônica (**{ef_label}** hoje)."
        )

    # 7. QR Code / App Motorista / Mobile Delivery
    if any(k in q_norm for k in ("qr", "qrcode", "motorista", "celular", "mobile", "baixa", "comprovante", "checkin")):
        return (
            f"📱 **Fechamento de Ponta a Ponta — QR Code & App Motorista:**\n\n"
            f"1. **QR Code Único por Carga:** Nas abas *Expedição* e *Logística & Frota*, cada carga gera um QR Code instantâneo vinculado ao ID real no Supabase.\n"
            f"2. **Check-in & Confirmação Explícita:** O motorista abre no celular sem instalar app, registra chegada na doca e confirma a entrega com nome do recebedor e peso conferido.\n"
            f"3. **Sincronia Atômica e Idempotente:** A baixa conclui a rota em `expedicao_diaria`, grava **uma única saída** em `producao_diaria` (sem risco de duplicar peso se o 4G oscilar) e atualiza Eficiência (**{ef_label}**) e SLA (**{s['concluidos']}/{s['total']}**) em toda a planta."
        )

    # 8. Notifications / Alerting Management / WhatsApp / Teams
    if any(k in q_norm for k in ("notifica", "whatsapp", "teams", "email", "e-mail", "alerta", "avisar", "gestao", "diretoria", "fim de turno")):
        return (
            f"📣 **Central Executiva de Alertas & Notificação à Gestão:**\n\n"
            f"• **Gatilhos Automáticos (Sprint 01):** Alertas visuais e sonoros para cargas próximas do limite (🟡 ≤30 min), atrasadas (🔴) e auditoria automática de **Fim de Turno às 18:00 BRT**.\n"
            f"• **Estúdio Omnichannel Auditado:** Permite escalonar ocorrências para **Diretoria Regional CNN, Gerência de Planta, Supervisão de Expedição ou Contratos SLA** via **WhatsApp Business** (com gráfico anexo), **Microsoft Teams** e **E-mail Executivo**, gerando protocolo oficial `ELIS-YYYYMMDD-XXXX` em `alertas_log`.\n"
            f"• **Status agora ({ctx['today']}):** **{s['atrasados']} atraso(s)** e **{s['proximos']} carga(s) próxima(s) do limite**.{action_tag}"
        )

    # 9. Soiled Laundry Received (Peso Recebido Sujo) vs Clean Shipped
    if any(k in q_norm for k in ("sujo", "suja", "recebido", "entrada", "triagem", "coletado", "saida", "limpa", "limpo", "peso")):
        return (
            f"⚖️ **Balanço de Massa da Planta ({ctx['today']} • Planta: {plant_label}):**\n\n"
            f"• **📥 Peso Recebido (Roupa Suja dos Clientes):** **{ctx['entrada']:.1f} kg** pesados na recepção/triagem suja.\n"
            f"• **📤 Peso Expedido (Roupa Limpa Entregue):** **{ctx['saida']:.1f} kg** higienizados e expedidos na doca.\n"
            f"• **⏳ Saldo em Processamento na Planta:** **{ctx['pendente']:.1f} kg**.\n"
            f"• **⚡ Eficiência Oficial (`Limpo ÷ Sujo × 100`):** **{ef_label}** (Meta: **≥ 94%**)."
        )

    # 10. Passivo D-1
    if any(k in q_norm for k in ("d-1", "d1", "debito", "herdada", "passivo")):
        if ctx["debito_d1_kg"] <= 0:
            return (
                f"📉 **Passivo D-1 ({ctx['today']} • Planta: {plant_label}):**\n\n"
                f"Não há saldo pendente de D-1 registrado em `producao_diaria` para **{ctx['yesterday']}**.\n"
                f"• **Eficiência oficial da planta hoje ({ctx['today']}):** **{ef_label}**."
            )
        return (
            f"📉 **Estimativa de Passivo D-1 ({ctx['today']} • Planta: {plant_label}):**\n\n"
            f"• Saldo não expedido em {ctx['yesterday']}: **{ctx['debito_d1_kg']:.1f} kg** (~{ctx['debito_d1_pcs']} peças a 0,45 kg/peça)\n"
            f"• **Eficiência oficial da planta ({ctx['today']}):** **{ef_label}**\n"
            f"• *Eficiência ajustada por D-1 (estimativa):* **{ctx['eficiencia_ajustada_d1_estimada']:.1f}%** (-{ctx['penalidade_d1_pct']:.1f} p.p.){action_tag}"
        )

    # 11. Inventory / Stock
    if any(k in q_norm for k in ("estoque", "insumo", "quimico", "falta", "detergente", "embalagem", "alvejante")):
        crit = ctx["estoque_criticos"]
        baixos = ctx["estoque_baixos"]
        ok_count = len(ctx["estoque_ok"])
        return (
            f"📦 **Raio-X de Insumos Químicos & Operacionais (Planta: {plant_label}):**\n\n"
            f"• 🔴 **Itens Críticos ({len(crit)}):** {', '.join(crit) if crit else 'Nenhum'}\n"
            f"• 🟡 **Abaixo do Mínimo ({len(baixos)}):** {', '.join(baixos) if baixos else 'Nenhum'}\n"
            f"• 🟢 **Abastecimento Normal:** {ok_count} insumo(s) dentro da faixa segura."
        )

    # 12. Hidden Cost & ROI
    if any(k in q_norm for k in ("custo", "roi", "econom", "financeir", "avulsa", "dinheiro", "gasto", "glosa")):
        return (
            f"💰 **Custo Oculto Operacional & Potencial de Economia (30 dias até {ctx['today']}):**\n\n"
            f"*Estimativa paramétrica auditável calculada sobre {co['atrasos_30d']} ocorrência(s) única(s) de atraso e {co['rotas_avulsas_30d']} rota(s) avulsa(s) nos últimos 30 dias:*\n\n"
            f"• **Custo Oculto Mensal (Planta):** **R$ {co['total_mensal']:,.2f}/mês**\n"
            f"  └ Frete/Combustível Extra: **R$ {co['combustivel_extra']:,.2f}** | Horas Extras Doca: **R$ {co['horas_extras']:,.2f}**\n"
            f"• **Economia Estimada com Dataelytics (1 Planta):** **R$ {co['economia_mensal_planta']:,.2f}/mês** (**R$ {co['economia_anual_planta']:,.2f}/ano**)\n"
            f"• **Projeção Escalada Regional CNN (15 Plantas):** **R$ {co['economia_anual_regional_15_plantas']:,.2f}/ano**"
        )

    # 13. Shifts (Turnos)
    if any(k in q_norm for k in ("turno", "manha", "tarde", "noite")):
        linhas_turno = []
        for t_info in ctx["snapshot"]["por_turno"]:
            ent_t = float(t_info.get("entrada") or 0)
            sai_t = float(t_info.get("saida") or 0)
            ef_t = f"{round(sai_t / ent_t * 100.0, 1):.1f}%" if ent_t > 0 else "sem entrada"
            linhas_turno.append(f"• **{str(t_info['turno']).capitalize()}:** Recebido Sujo {ent_t:.1f} kg → Expedido Limpo {sai_t:.1f} kg (**{ef_t}**)")
        return (
            f"🕒 **Desempenho por Turno ({ctx['today']} • Planta: {plant_label}):**\n\n"
            + ("\n".join(linhas_turno) if linhas_turno else "Sem apontamentos por turno na data selecionada.")
            + f"\n\n• **Consolidado do Dia:** Eficiência Oficial **{ef_label}**."
        )

    # 14. 7-Day Trend / Yesterday Comparison / History
    if any(k in q_norm for k in ("7 dias", "sete dias", "tendencia", "ontem", "semana", "historico", "evolucao", "mes")):
        pts = [
            f"• **{d['data']} ({d['dia']}):** {d['eficiencia']:.1f}% ({d['saida']:.0f}/{d['entrada']:.0f} kg)"
            if d.get("has_data") and d.get("eficiencia") is not None
            else f"• **{d['data']} ({d['dia']}):** sem apontamento de entrada"
            for d in ctx["tendencia_7d"]
        ]
        ontem_str = f"{ctx['eficiencia_ontem']:.1f}%" if ctx["eficiencia_ontem"] is not None else "sem apontamento"
        return (
            f"📈 **Tendência dos Últimos 7 Dias Corridos (até {ctx['today']} • Planta: {plant_label}):**\n\n"
            + "\n".join(pts)
            + f"\n\n• **Comparativo Direto:** Ontem ({ctx['yesterday']}): **{ontem_str}** → Hoje ({ctx['today']}): **{ef_label}**."
        )

    # 15. Near-Limit (Próximos 30 min)
    if any(k in q_norm for k in ("proximo", "limite", "30 min", "amarelo", "iminente")):
        proximos = [e for e in ctx["expedicoes"] if e["status"] == "proximo"]
        if not proximos:
            return (
                f"🟢 **Nenhuma carga na faixa crítica de 30 minutos em {ctx['today']} ({plant_label}).**\n"
                f"Resumo atual: {s['concluidos']}/{s['total']} concluídas | {s['no_prazo']} no prazo | {s['atrasados']} atrasada(s)."
            )
        return (
            f"🟡 **{len(proximos)} expedição(ões) próxima(s) do horário limite (≤30 min) em {ctx['today']}:**\n\n"
            + "\n".join(
                f"• **{e['cliente']}** — saída prevista **{str(e['horario_planejado'])[:5]}** ({int(float(e.get('peso_previsto_kg') or 0))} kg)"
                for e in proximos
            )
            + "\n\n_Recomendação: priorizar conferência final e liberação imediata na doca._"
        )

    # 16. Completed Loads / SLA / OTD
    if any(k in q_norm for k in ("concluid", "entregue", "sla", "otd", "no prazo", "quantas cargas")):
        sla_txt = f"{s['sla_dia_pct']:.1f}%" if s["sla_dia_pct"] is not None else "indisponível"
        otd_txt = f"{s['otd_entregas_pct']:.1f}%" if s["otd_entregas_pct"] is not None else "indisponível"
        and_txt = f"{s['andamento_pct']:.1f}%" if s["andamento_pct"] is not None else "indisponível"
        return (
            f"🚚 **Indicadores de SLA & Expedição ({ctx['today']} • Planta: {plant_label}):**\n\n"
            f"• **Cargas Concluídas:** **{s['concluidos']} de {s['total']}** ({and_txt} do plano diário)\n"
            f"• **SLA Global do Dia:** **{sla_txt}** | **OTD (Entregas no Prazo):** **{otd_txt}**\n"
            f"• **Distribuição do Farol:** ✅ {s['concluidos']} concluídas | 🟢 {s['no_prazo']} no prazo | 🟡 {s['proximos']} próximas | 🔴 {s['atrasados']} atrasadas\n"
            f"• **Volume Expedido na Doca:** **{s['peso_expedido_total']:.1f} kg** de **{s['peso_previsto_total']:.1f} kg** previstos."
        )

    # 17. Overdue / Pending Shipments
    if any(k in q_norm for k in ("atraso", "atrasad", "pendente", "vermelho", "critico")):
        atrasados = [e for e in ctx["expedicoes"] if e["status"] == "atrasado"]
        if not atrasados:
            return (
                f"✅ **Zero atrasos em {ctx['today']} (Planta: {plant_label})!** "
                f"Total de cargas: {s['total']} | Concluídas: {s['concluidos']} | "
                f"Eficiência da Planta: **{ef_label}**."
            )
        return (
            f"🔴 **{len(atrasados)} expedição(ões) em atraso em {ctx['today']} (Planta: {plant_label}):**\n\n"
            + "\n".join(
                f"• **{e['cliente']}** — janela {str(e['horario_planejado'])[:5]} ({int(float(e.get('peso_previsto_kg') or 0))} kg)"
                for e in atrasados[:12]
            )
            + f"\n\nEficiência oficial da planta: **{ef_label}**.{action_tag}"
        )

    # 18. Plant Efficiency & Formula
    if any(k in q_norm for k in ("eficien", "meta", "94%", "produtividade", "formula", "calculo")):
        base_desc = (
            "base operacional unificada"
            if ctx["qualidade_dados"].get("include_mock")
            else "apenas registros reais, sem `mock`"
        )
        if not ctx["eficiencia_disponivel"]:
            return (
                f"📊 **Eficiência da Planta ({ctx['today']} • Planta: {plant_label}): indisponível**\n\n"
                f"Não existem apontamentos de entrada suja em `producao_diaria` para este período/planta.\n"
                f"• Saída limpa registrada: {ctx['saida']:.1f} kg\n"
                f"• Cargas concluídas: {s['concluidos']}/{s['total']}"
            )
        q_note = _quality_note(ctx)
        return (
            f"⚡ **Eficiência da Planta ({ctx['today']} • Planta: {plant_label}): {ef_label}**\n\n"
            f"• **Fórmula Oficial (Sprint 02):** Peso Limpo Expedido ÷ Peso Sujo Recebido dos Clientes × 100 ({base_desc})\n"
            f"• **Recebido Sujo (Entrada):** {ctx['entrada']:.1f} kg | **Expedido Limpo (Saída):** {ctx['saida']:.1f} kg | **Em Processo:** {ctx['pendente']:.1f} kg\n"
            f"• **Farol Elis:** {'🟢 Acima da meta (≥ 94%)' if (ctx['eficiencia_pct'] or 0) >= 94 else '🔴 Abaixo da meta (< 94%)'} | **Cargas concluídas:** {s['concluidos']}/{s['total']}\n"
            f"• **Por Turno:** {ctx['turnos']}"
            + (f"\n\n{q_note}" if q_note else "")
        )

    # 19. Ranking / Bottleneck / Clients overview
    if any(k in q_norm for k in ("ranking", "pior", "gargalo", "clientes", "melhor")):
        rank_txt = (
            "\n".join(f"{i + 1}. **{c}** — {n} dia(s) com atraso no mês" for i, (c, n) in enumerate(ctx["ranking"]))
            if ctx["ranking"]
            else "Sem atrasos registrados nos últimos 30 dias."
        )
        top_ef = [c for c in ctx["por_cliente"] if c.get("eficiencia") is not None]
        top_ef.sort(key=lambda x: x["eficiencia"], reverse=True)
        melhores_txt = (
            ", ".join(f"**{c['cliente']}** ({c['eficiencia']:.1f}%)" for c in top_ef[:3])
            if top_ef
            else "sem ranking individual no período"
        )
        return (
            f"🏆 **Análise de Clientes & Ranking 30 Dias (até {ctx['today']} • Planta: {plant_label}):**\n\n"
            f"• 🎯 **Principal Gargalo Hoje:** {ctx['pior_cliente']}\n"
            f"• 🌟 **Destaques de Eficiência Hoje:** {melhores_txt}\n\n"
            f"📈 **Recorrência de Atrasos (Últimos 30 dias):**\n{rank_txt}{action_tag}"
        )

    # 20. TV Mode / Responsiveness / Profiles / Auto-refresh
    if any(k in q_norm for k in ("tv", "televisao", "responsiv", "atualiza", "1 min", "minuto", "usuario", "perfil", "login", "acesso", "idioma")):
        return (
            f"🖥️ **Experiência Multi-Tela, Atualização & Governança:**\n\n"
            f"• **Atualização em Tempo Real:** Sincronização automática de todos os indicadores a cada **1 minuto (60s)** + atualização instantânea após cada baixa na doca ou App Motorista.\n"
            f"• **Multi-Dispositivo:** Layout responsivo calibrado para **Smartphones** (App Motorista & gestão mobile), **Notebooks Executivos** e **Modo TV (`/tv`)** Full HD/4K para chão de fábrica.\n"
            f"• **Governança & Idiomas:** Controle de acesso por perfil (**Gestor, Operador e Visualização**) com autenticação JWT e interface trilíngue (**PT / EN / FR**)."
        )

    # 21. Help / Capabilities
    if any(k in q_norm for k in ("ajuda", "o que voce faz", "perguntar", "capaz", "comandos", "papel")):
        return (
            f"🤖 **Copiloto Operacional Dataelytics Elis — Pronto para Responder Tudo:**\n\n"
            f"Você pode me perguntar qualquer informação operacional ou técnica do sistema, incluindo:\n"
            f"• **Indicadores em tempo real ({ctx['today']}):** Eficiência da Planta (**{ef_label}**), peso sujo recebido, peso limpo expedido, turnos e tendência de 7 dias;\n"
            f"• **Cliente específico:** basta citar o nome do hospital, hotel ou indústria;\n"
            f"• **Expedição & SLA:** atrasos, cargas próximas do limite (≤30 min), QR Code, App Motorista e notificações à gestão;\n"
            f"• **Arquitetura & Regras:** independência total do banco COALA, escalabilidade nas 15 plantas da Regional CNN, insumos e custos ocultos."
        )

    return _smart_insights(ctx, "pt", plant_name) + action_tag


def _localized_fallback_summary(ctx: dict, language: str, plant_name: str | None = None) -> str:
    """Provide a quick canonical answer in the selected UI language when Gemini is unavailable."""
    s = ctx["stats"]
    co = ctx["custo_oculto"]
    plant = plant_name or ctx["planta"]
    efficiency = _canonical_ef_label(ctx, language)
    delayed = s["atrasados"]
    pending = max(0, s["total"] - s["concluidos"])
    marker = "\n\n[ACTION:ALERT_WHATSAPP]" if delayed > 0 else ""

    if language == "en":
        priority = f"Prioritize {delayed} overdue shipment(s)." if delayed else (
            f"Monitor {pending} open shipment(s)." if pending else "All scheduled shipments are complete."
        )
        return (
            f"📌 **Operational summary ({ctx['today']} • {plant})**\n\n"
            f"⚡ **Plant efficiency:** {efficiency} (target: ≥94%). "
            f"Soiled Input: {ctx['entrada']:.1f} kg | Clean Output: {ctx['saida']:.1f} kg | In Process: {ctx['pendente']:.1f} kg.\n\n"
            f"🚚 **Shipments:** {s['concluidos']}/{s['total']} completed | {delayed} overdue | {s['proximos']} near the limit.\n\n"
            f"📦 **Inventory:** critical: {', '.join(ctx['estoque_criticos']) or 'none'}; below minimum: {', '.join(ctx['estoque_baixos']) or 'none'}.\n\n"
            f"💰 **Estimated 30-day hidden cost:** R$ {co['total_mensal']:.2f}. "
            f"Previous-day balance: {ctx['debito_d1_kg']:.1f} kg.\n\n"
            f"➡️ **Recommended action:** {priority}{marker}"
        )

    priority = f"Priorisez {delayed} expédition(s) en retard." if delayed else (
        f"Suivez les {pending} expédition(s) restantes." if pending else "Toutes les expéditions prévues sont terminées."
    )
    return (
        f"📌 **Synthèse opérationnelle ({ctx['today']} • {plant})**\n\n"
        f"⚡ **Efficacité de l’usine :** {efficiency} (objectif : ≥94 %). "
        f"Entrée linge sale : {ctx['entrada']:.1f} kg | Sortie linge propre : {ctx['saida']:.1f} kg | En cours : {ctx['pendente']:.1f} kg.\n\n"
        f"🚚 **Expéditions :** {s['concluidos']}/{s['total']} terminées | {delayed} en retard | {s['proximos']} proches de la limite.\n\n"
        f"📦 **Stock :** critiques : {', '.join(ctx['estoque_criticos']) or 'aucun'} ; sous le minimum : {', '.join(ctx['estoque_baixos']) or 'aucun'}.\n\n"
        f"💰 **Coût caché estimé sur 30 jours :** R$ {co['total_mensal']:.2f}. "
        f"Solde de la veille : {ctx['debito_d1_kg']:.1f} kg.\n\n"
        f"➡️ **Action recommandée :** {priority}{marker}"
    )


@router.post("/chat")
async def chat(body: AIQuestion):
    """Chat operacional & arquitetural 360° grounded strictly on canonical backend snapshot."""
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
    mock_line = (
        f"- Registros demonstrativos (mock) ignorados: {q['registros_mock_producao_ignorados']} produção, {q['registros_mock_expedicao_ignorados']} expedição.\n"
        if not q.get("include_mock") and (q["registros_mock_producao_ignorados"] or q["registros_mock_expedicao_ignorados"])
        else ""
    )

    clientes_partes = []
    for c in ctx["por_cliente"][:18]:
        ef_c = f"{c['eficiencia']:.1f}%" if c["eficiencia"] is not None else "N/A"
        clientes_partes.append(
            f"{c['cliente']}: status={c['status']}, sujo={c['entrada_real']:.0f}kg, limpo={c['saida_real']:.0f}kg, efic={ef_c}"
        )
    clientes_resumo = "; ".join(clientes_partes) or "Sem clientes no filtro atual"

    history_text = "\n".join(
        f"{'Usuário' if item.role == 'user' else 'Assistente'}: {item.content}"
        for item in body.conversation_history
    )
    history_section = (
        f"\nHISTÓRICO RECENTE DA CONVERSA (use apenas para continuidade; os dados canônicos atuais acima prevalecem):\n{history_text}\n"
        if history_text
        else ""
    )

    prompt = f"""Você é o Copiloto Executivo e Operacional do sistema Dataelytics Elis (Regional CNN).
Responda em {response_language}, com segurança, clareza executiva e parágrafos curtos separados por linha em branco.

CONHECIMENTO DO SISTEMA DATAELYTICS ELIS:
- Arquitetura 100% independente do banco de dados do COALA (zero consultas ou conexão ao banco legado, cumprindo a regra obrigatória do Hackathon CNN TEAM). Stack: FastAPI (Python) + Motor Canônico Único + Supabase PostgreSQL + React/TypeScript, atualização automática a cada 1 minuto (60s).
- Escalável para todas as 15 plantas da Regional CNN (piloto Ananindeua-PA, Belém, Fortaleza I/II, Maracanaú, Recife, Paulista, Salvador, Lauro de Freitas, Camaçari, Natal, João Pessoa, Maceió, São Luís e Manaus).
- Sprint 01 (Farol da Expedição): status 🟢 No prazo (>30min), 🟡 Próximo do limite (≤30min), 🔴 Atrasado, ✅ Concluído; alertas visuais/sonoros, Estúdio Omnichannel de Notificação à Gestão (WhatsApp Business, Microsoft Teams, E-mail Executivo com protocolo auditado ELIS-YYYYMMDD e alerta de fim de turno às 18h BRT) e Histórico Mensal filtrável por mês e dia.
- Sprint 02 (Eficiência da Produção): Fórmula oficial = Peso Limpo Expedido ÷ Peso Recebido Sujo dos Clientes × 100 (Farol 🟢 ≥ 94% | 🔴 < 94%). Peso Recebido (Entrada) é sempre o peso de roupa suja recebida dos clientes na triagem.
- Fechamento Mobile: QR Code único por carga + App Motorista com check-in de doca e baixa confirmada idempotente (atualiza expedição e grava saída única na produção sem duplicar). Possui também Modo TV (/tv), Rota Avulsa, Estoque de Insumos e RBAC (Gestor/Operador/Visualização).

DADOS CANÔNICOS OFICIAIS (período: {ctx['today']} | planta: {body.planta_nome or ctx['planta']}):
- Eficiência da Planta: {ef_label} (Meta: ≥ 94%). Ontem ({ctx['yesterday']}): {ontem_txt}.
- Peso Recebido Sujo (Entrada): {ctx['entrada']:.1f} kg | Peso Limpo Expedido (Saída): {ctx['saida']:.1f} kg | Em Processo (Pendente): {ctx['pendente']:.1f} kg.
- Expedições: {s['total']} cargas | {s['concluidos']} concluídas | {s['atrasados']} atrasadas | {s['proximos']} próximas (≤30min) | {s['no_prazo']} no prazo | SLA do dia: {s['sla_dia_pct']}%.
- Turnos: {ctx['turnos']}.
- Principal gargalo hoje: {ctx['pior_cliente']}.
- Clientes do dia: {clientes_resumo}.
- Top atrasos (30 dias): {', '.join(f'{c} ({n}x)' for c, n in ctx['ranking']) or 'Nenhum'}.
- Estoque crítico ({len(ctx['estoque_criticos'])}): {'; '.join(ctx['estoque_criticos']) or 'Nenhum'}. Abaixo do mínimo ({len(ctx['estoque_baixos'])}): {'; '.join(ctx['estoque_baixos']) or 'Nenhum'}.
- Custo Oculto (30d, estimativa paramétrica): R$ {co['total_mensal']:.2f}/mês ({co['atrasos_30d']} atrasos únicos, {co['rotas_avulsas_30d']} rotas avulsas; economia estimada R$ {co['economia_mensal_planta']:.2f}/mês na planta).
{mock_line}- Telemetria RFID / OEE de máquinas / GPS de frota: INDISPONÍVEL no banco atual (previsto Fase 2). Se perguntado sobre RFID ou OEE/máquinas, informe explicitamente que está indisponível e NUNCA invente contagens de peças, OEE ou km.

REGRAS OBRIGATÓRIAS:
1. Ao citar eficiência ou desempenho do dia, use exatamente a data {ctx['today']} e a Eficiência da Planta: {ef_label}. Nunca recalcule números diferentes.
2. Responda qualquer pergunta sobre funcionalidades, regras do Hackathon, independência do COALA, clientes específicos ou indicadores usando os fatos acima.
3. Se houver expedições atrasadas ({s['atrasados']} > 0) e a pergunta envolver atrasos, riscos ou resumo operacional, inclua [ACTION:ALERT_WHATSAPP] na última linha.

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
        _smart_answer(body.message, ctx, body.planta_nome)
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
async def get_insights(
    date: str | None = None,
    planta: str | None = None,
    planta_nome: str | None = None,
    language: str = Query(default="pt"),
    fast: bool = Query(default=False, description="Retorna diagnóstico canônico instantâneo (<100ms)"),
):
    """Insights automáticos do dia a partir da fonte canônica."""
    ctx = _build_context(target_date=date, planta=planta)
    s = ctx["stats"]
    q = ctx["qualidade_dados"]
    action_tag = "\n\n[ACTION:ALERT_WHATSAPP]" if s["atrasados"] > 0 else ""
    insights_text = _smart_insights(ctx, language, planta_nome) + (action_tag if fast else "")

    used_model = None
    if not fast:
        co = ctx["custo_oculto"]
        ef_label = _canonical_ef_label(ctx, language)
        prompt = f"""Atue como Analista Executivo de Operações da Elis (planta: {planta_nome or ctx['planta']}, data: {ctx['today']}).
Gere 3 blocos curtos separados por linha em branco (sem introdução), usando emojis e **negrito**:
1. ⚡ **Eficiência da Planta** (valor oficial exato: {ef_label} | Recebido Sujo: {ctx['entrada']:.1f} kg | Expedido Limpo: {ctx['saida']:.1f} kg).
2. 🚚 **SLA & Insumos** ({s['concluidos']}/{s['total']} concluídas, {s['atrasados']} atrasos; estoque crítico: {', '.join(ctx['estoque_criticos'][:2]) or 'nenhum'}).
3. 💰 **Ação Recomendada** (custo oculto estimado 30d: R$ {co['total_mensal']:.2f}/mês; ação prioritária na doca).
Nunca invente OEE, RFID ou números diferentes."""
        ai_text, used_model = await _call_gemini_api(prompt)
        if ai_text:
            insights_text = _ensure_ai_consistency(ai_text, ctx, language, planta_nome)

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
        message="Gere um relatório executivo completo do dia com Eficiência da Planta, peso sujo recebido vs limpo expedido, expedições críticas, alertas de estoque e estimativa de custo oculto.",
        date=date,
        planta=planta,
    )
    return await chat(body)
