"""Sprint 02 – Produção & Métricas Executivas (D-1, Tendência 7d e Custo Oculto)"""
import logging
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException

from app.core.models import ProducaoCreate
from app.core.supabase_client import get_supabase
from app.core.timezone import today_brt, today_iso
from app.routers.auth import require_operacional

logger = logging.getLogger(__name__)
router = APIRouter()

DIAS_SEMANA_PT = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"]


def compute_production_metrics(target_date: str | None = None) -> dict:
    """Calcula resumo de produção, Débito D-1 real, tendência 7d e Custo Oculto 30d."""
    sb = get_supabase()
    today_str = target_date if target_date else today_iso()

    try:
        dt_ref = date.fromisoformat(today_str[:10])
    except ValueError:
        dt_ref = today_brt()
        today_str = dt_ref.isoformat()

    dt_d1 = (dt_ref - timedelta(days=1)).isoformat()
    dt_7d_start = (dt_ref - timedelta(days=6)).isoformat()
    dt_30d_start = (dt_ref - timedelta(days=29)).isoformat()

    # 1. Produção dos últimos 7 dias (inclui hoje e D-1 em uma única query)
    prod_7d_resp = (
        sb.table("producao_diaria")
        .select("*")
        .gte("data", dt_7d_start)
        .lte("data", today_str)
        .execute()
    )
    prod_7d_rows = prod_7d_resp.data or []

    registros_hoje = [r for r in prod_7d_rows if str(r.get("data"))[:10] == today_str]
    registros_d1 = [r for r in prod_7d_rows if str(r.get("data"))[:10] == dt_d1]

    entrada_total = float(sum(r["peso_kg"] for r in registros_hoje if r["tipo"] == "entrada"))
    saida_total = float(sum(r["peso_kg"] for r in registros_hoje if r["tipo"] == "saida"))
    eficiencia = (saida_total / entrada_total * 100.0) if entrada_total > 0 else 0.0
    pendente = max(0.0, entrada_total - saida_total)

    # 2. Expedições de hoje + D-1 (para breakdown por cliente e débito real de ontem)
    exp_2d_resp = (
        sb.table("expedicao_diaria")
        .select("*")
        .gte("data", dt_d1)
        .lte("data", today_str)
        .execute()
    )
    exp_2d_rows = exp_2d_resp.data or []
    expedicoes = [e for e in exp_2d_rows if str(e.get("data"))[:10] == today_str]
    expedicoes_d1 = [e for e in exp_2d_rows if str(e.get("data"))[:10] == dt_d1]

    # Cálculo real do Débito D-1 (saldo não processado/expedido ontem)
    ent_d1 = float(sum(r["peso_kg"] for r in registros_d1 if r["tipo"] == "entrada"))
    sai_d1 = float(sum(r["peso_kg"] for r in registros_d1 if r["tipo"] == "saida"))
    gap_prod_d1 = max(0.0, ent_d1 - sai_d1)
    atraso_exp_d1 = float(
        sum((e.get("peso_previsto_kg") or 0) for e in expedicoes_d1 if e.get("status") != "concluido")
    )
    debito_bruto_kg = max(gap_prod_d1, atraso_exp_d1 * 0.25)

    # Conforme as expedições de hoje avançam acima de 92%, o débito herdado vai sendo absorvido
    fator_absorcao = 1.0
    if eficiencia >= 96.0:
        fator_absorcao = 0.25
    elif eficiencia >= 94.0:
        fator_absorcao = 0.55

    debito_d1_kg = round(debito_bruto_kg * fator_absorcao, 1)
    debito_d1_pcs = int(round(debito_d1_kg / 0.45)) if debito_d1_kg > 0 else 0
    capacidade_ref = max(entrada_total, 14000.0)
    penalidade_d1_pct = round(min(7.5, (debito_d1_kg / capacidade_ref) * 100.0), 1) if debito_d1_kg > 0 else 0.0
    eficiencia_real = round(max(0.0, eficiencia - penalidade_d1_pct), 1) if entrada_total > 0 else 0.0

    # Mapa de atrasos/volumes de ontem por cliente para regra D-1 real por cliente
    d1_por_cliente: dict[str, float] = {}
    for e_ontem in expedicoes_d1:
        c_nome = e_ontem["cliente"]
        peso_ontem = float(e_ontem.get("peso_previsto_kg") or 0)
        if e_ontem.get("status") != "concluido":
            # Carga não entregue ontem acumula +14% de pressão D-1 para este cliente
            d1_por_cliente[c_nome] = d1_por_cliente.get(c_nome, 0.0) + peso_ontem * 1.14
        else:
            d1_por_cliente[c_nome] = d1_por_cliente.get(c_nome, 0.0) + peso_ontem

    # Breakdown por cliente hoje
    por_cliente = []
    for exp in expedicoes:
        c_nome = exp["cliente"]
        saidas_cliente = float(
            sum(
                r["peso_kg"]
                for r in registros_hoje
                if r["tipo"] == "saida" and r.get("cliente") == c_nome
            )
        )
        peso_prev = float(exp.get("peso_previsto_kg", 0) or 0)
        peso_exp = float(exp.get("peso_expedido_kg", 0) or 0) or saidas_cliente
        ef_cliente = (
            (peso_exp / peso_prev * 100.0)
            if peso_prev > 0
            else (100.0 if peso_exp > 0 else 0.0)
        )
        coletado_d1 = round(d1_por_cliente.get(c_nome, peso_prev), 1)
        indice_d1_pct = round((peso_prev / coletado_d1 * 100.0), 1) if coletado_d1 > 0 else 100.0

        por_cliente.append(
            {
                "cliente": c_nome,
                "peso_previsto": peso_prev,
                "peso_expedido": peso_exp,
                "coletado_d1_kg": coletado_d1,
                "indice_d1_pct": indice_d1_pct,
                "eficiencia": round(ef_cliente, 1),
                "status": exp["status"],
                "horario_planejado": exp["horario_planejado"],
                "horario_real": exp.get("horario_real"),
            }
        )

    # Breakdown por turno
    por_turno: dict[str, dict] = {}
    for r in registros_hoje:
        t = r.get("turno", "manha")
        if t not in por_turno:
            por_turno[t] = {"turno": t, "entrada": 0.0, "saida": 0.0}
        por_turno[t]["entrada" if r["tipo"] == "entrada" else "saida"] += float(r["peso_kg"])

    # 3. Série real dos últimos 7 dias para o gráfico do Dashboard
    by_7d: dict[str, dict[str, float]] = {}
    for i in range(7):
        d_obj = dt_ref - timedelta(days=6 - i)
        by_7d[d_obj.isoformat()] = {"entrada": 0.0, "saida": 0.0}

    for r in prod_7d_rows:
        d_key = str(r.get("data"))[:10]
        if d_key in by_7d:
            by_7d[d_key]["entrada" if r["tipo"] == "entrada" else "saida"] += float(r["peso_kg"])

    tendencia_7d = []
    for d_key, vals in sorted(by_7d.items()):
        d_obj = date.fromisoformat(d_key)
        ef_dia = round((vals["saida"] / vals["entrada"] * 100.0), 1) if vals["entrada"] > 0 else 0.0
        tendencia_7d.append(
            {
                "data": d_key,
                "name": DIAS_SEMANA_PT[d_obj.weekday()],
                "label": f"{DIAS_SEMANA_PT[d_obj.weekday()]} ({d_obj.strftime('%d/%m')})",
                "eficiencia": ef_dia,
                "entrada": round(vals["entrada"], 1),
                "saida": round(vals["saida"], 1),
            }
        )

    # 4. Custo Oculto Dinâmico (últimos 30 dias: rotas avulsas + expedições atrasadas)
    exp_30d_resp = (
        sb.table("expedicao_diaria")
        .select("status, observacoes, peso_previsto_kg")
        .gte("data", dt_30d_start)
        .lte("data", today_str)
        .execute()
    )
    exp_30d = exp_30d_resp.data or []
    atrasos_30d = sum(1 for e in exp_30d if e.get("status") == "atrasado")
    rotas_avulsas_30d = sum(
        1 for e in exp_30d if "[ROTA_AVULSA]" in str(e.get("observacoes") or "")
    )

    combustivel_extra = round(atrasos_30d * 68.0 + rotas_avulsas_30d * 195.0, 2)
    horas_extras = round(atrasos_30d * 42.0 + rotas_avulsas_30d * 90.4, 2)
    risco_glosa_sla = round(atrasos_30d * 55.0, 2)
    custo_total_mensal = round(combustivel_extra + horas_extras, 2)
    economia_mensal_1_planta = round(custo_total_mensal * 0.62 + risco_glosa_sla * 0.75, 2)

    custo_oculto = {
        "atrasos_30d": atrasos_30d,
        "rotas_avulsas_30d": rotas_avulsas_30d,
        "combustivel_extra": combustivel_extra,
        "horas_extras": horas_extras,
        "risco_glosa_sla": risco_glosa_sla,
        "total_mensal": custo_total_mensal,
        "economia_mensal_planta": economia_mensal_1_planta,
        "economia_anual_planta": round(economia_mensal_1_planta * 12, 2),
        "economia_anual_regional_5_plantas": round(economia_mensal_1_planta * 12 * 5, 2),
    }

    return {
        "resumo": {
            "entrada_total": round(entrada_total, 2),
            "saida_total": round(saida_total, 2),
            "pendente": round(pendente, 2),
            "eficiencia": round(eficiencia, 2),
            "debito_d1_kg": debito_d1_kg,
            "debito_d1_pcs": debito_d1_pcs,
            "penalidade_d1_pct": penalidade_d1_pct,
            "eficiencia_real": eficiencia_real,
            "status": (
                "ok"
                if eficiencia_real >= 94
                else "alerta"
                if entrada_total > 0
                else "sem_dados"
            ),
        },
        "por_cliente": por_cliente,
        "por_turno": list(por_turno.values()),
        "tendencia_7d": tendencia_7d,
        "custo_oculto": custo_oculto,
    }


@router.get("/hoje")
async def get_producao_hoje(target_date: str = None):
    """Resumo completo de produção + Débito D-1 + Tendência 7d + Custo Oculto."""
    data = compute_production_metrics(target_date)
    return {"success": True, "data": data}


@router.get("/historico")
async def get_historico():
    """Histórico de produção para gráficos (últimos 30 dias em BRT)."""
    sb = get_supabase()
    today = today_brt()
    thirty_ago = (today - timedelta(days=30)).isoformat()

    resp = (
        sb.table("producao_diaria")
        .select("data, tipo, peso_kg")
        .gte("data", thirty_ago)
        .execute()
    )
    registros = resp.data or []

    by_date: dict = {}
    for r in registros:
        d = r["data"]
        if d not in by_date:
            by_date[d] = {"data": d, "entrada": 0, "saida": 0}
        by_date[d]["entrada" if r["tipo"] == "entrada" else "saida"] += r["peso_kg"]

    diario = sorted(
        [
            {
                "eficiencia": round(v["saida"] / v["entrada"] * 100, 2) if v["entrada"] > 0 else 0,
                **v,
            }
            for v in by_date.values()
        ],
        key=lambda x: x["data"],
    )

    today_str = today.isoformat()
    yesterday_str = (today - timedelta(days=1)).isoformat()
    comparativo = [d for d in diario if d["data"] in [today_str, yesterday_str]]

    return {"success": True, "data": {"diario": diario, "comparativo": comparativo}}


@router.post("/entrada")
async def registrar_entrada(body: ProducaoCreate, user: dict = Depends(require_operacional)):
    """Registrar peso de entrada na planta."""
    sb = get_supabase()
    if body.tipo != "entrada":
        raise HTTPException(400, "Use o endpoint /saida para registrar saídas")

    payload = {**body.model_dump(), "data": today_iso()}
    resp = sb.table("producao_diaria").insert(payload).execute()

    if not resp.data:
        raise HTTPException(500, "Erro ao registrar entrada")

    return {"success": True, "data": resp.data[0]}


@router.post("/saida")
async def registrar_saida(body: ProducaoCreate, user: dict = Depends(require_operacional)):
    """Registrar peso de saída por cliente."""
    sb = get_supabase()
    if body.tipo != "saida":
        raise HTTPException(400, "Use o endpoint /entrada para registrar entradas")

    payload = {**body.model_dump(), "data": today_iso()}
    resp = sb.table("producao_diaria").insert(payload).execute()

    if not resp.data:
        raise HTTPException(500, "Erro ao registrar saída")

    return {"success": True, "data": resp.data[0]}
