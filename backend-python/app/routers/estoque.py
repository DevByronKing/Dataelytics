"""Sprint 03 – Estoque routes"""
import logging
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException

from app.core.models import EstoqueCreate, EstoqueUpdate, EstoqueMovimentacao
from app.core.supabase_client import get_supabase
from app.core.timezone import now_iso
from app.routers.auth import require_operacional

logger = logging.getLogger(__name__)
router = APIRouter()


def status_estoque(quantidade: float, estoque_minimo: float) -> str:
    """Semáforo de estoque: ok / baixo / critico."""
    if quantidade <= 0 or (estoque_minimo > 0 and quantidade <= estoque_minimo * 0.5):
        return "critico"
    if estoque_minimo > 0 and quantidade <= estoque_minimo:
        return "baixo"
    return "ok"


@router.get("/")
async def listar_estoque():
    """Lista todos os itens de estoque com status calculado (semáforo)."""
    sb = get_supabase()
    resp = sb.table("estoque").select("*").order("produto").execute()
    itens = resp.data or []

    for item in itens:
        item["status"] = status_estoque(
            float(item.get("quantidade", 0) or 0),
            float(item.get("estoque_minimo", 0) or 0),
        )

    return {"success": True, "data": itens}


@router.get("/resumo")
async def resumo_estoque():
    """KPIs gerais do estoque."""
    sb = get_supabase()
    resp = sb.table("estoque").select("*").execute()
    itens = resp.data or []

    total_itens = len(itens)
    baixos = 0
    criticos = 0
    valor_total = 0.0

    for item in itens:
        qtd = float(item.get("quantidade", 0) or 0)
        minimo = float(item.get("estoque_minimo", 0) or 0)
        valor_total += qtd * float(item.get("valor_unitario", 0) or 0)

        st = status_estoque(qtd, minimo)
        if st == "critico":
            criticos += 1
        elif st == "baixo":
            baixos += 1

    return {
        "success": True,
        "data": {
            "total_itens": total_itens,
            "baixos": baixos,
            "criticos": criticos,
            "saudaveis": total_itens - baixos - criticos,
            "valor_total": round(valor_total, 2),
        },
    }


@router.get("/{id}/movimentacoes")
async def listar_movimentacoes(id: UUID):
    """Histórico de movimentações de um item."""
    sb = get_supabase()
    resp = (
        sb.table("estoque_movimentacoes")
        .select("*")
        .eq("estoque_id", str(id))
        .order("created_at", desc=True)
        .limit(50)
        .execute()
    )
    return {"success": True, "data": resp.data or []}


@router.post("/")
async def criar_item(body: EstoqueCreate, user: dict = Depends(require_operacional)):
    """Cadastrar novo item de estoque."""
    sb = get_supabase()
    payload = {**body.model_dump()}
    resp = sb.table("estoque").insert(payload).execute()

    if not resp.data:
        raise HTTPException(500, "Erro ao criar item de estoque")

    item = resp.data[0]
    try:
        sb.table("estoque_movimentacoes").insert(
            {
                "estoque_id": item["id"],
                "tipo": "ajuste",
                "quantidade": item["quantidade"],
                "observacao": "Cadastro inicial do item",
                "usuario": user.get("email", "sistema"),
            }
        ).execute()
    except Exception as e:
        logger.error("Falha ao registrar movimentação inicial: %s", e)

    item["status"] = status_estoque(
        float(item.get("quantidade", 0) or 0),
        float(item.get("estoque_minimo", 0) or 0),
    )
    return {"success": True, "data": item}


@router.put("/{id}")
async def atualizar_item(id: UUID, body: EstoqueUpdate, user: dict = Depends(require_operacional)):
    """Atualizar dados de um item de estoque."""
    sb = get_supabase()
    updates = {k: v for k, v in body.model_dump().items() if v is not None}

    if not updates:
        raise HTTPException(400, "Nenhum campo para atualizar")

    updates["updated_at"] = now_iso()
    resp = sb.table("estoque").update(updates).eq("id", str(id)).execute()

    if not resp.data:
        raise HTTPException(404, "Item de estoque não encontrado")

    return {"success": True, "data": resp.data[0]}


@router.post("/{id}/movimentacao")
async def movimentar_item(id: UUID, body: EstoqueMovimentacao, user: dict = Depends(require_operacional)):
    """Registrar entrada/saída/ajuste de inventário e atualizar saldo."""
    sb = get_supabase()

    check = sb.table("estoque").select("*").eq("id", str(id)).execute()
    if not check.data:
        raise HTTPException(404, "Item de estoque não encontrado")

    if body.tipo in ("entrada", "saida") and body.quantidade <= 0:
        raise HTTPException(400, "Quantidade deve ser maior que zero para entradas e saídas")

    item = check.data[0]
    qtd_atual = float(item.get("quantidade", 0) or 0)

    if body.tipo == "entrada":
        nova_qtd = qtd_atual + body.quantidade
    elif body.tipo == "saida":
        nova_qtd = max(0.0, qtd_atual - body.quantidade)
    else:
        # Ajuste de inventário define o saldo auditado exato
        nova_qtd = max(0.0, body.quantidade)

    updates = {"quantidade": nova_qtd, "updated_at": now_iso()}
    resp = sb.table("estoque").update(updates).eq("id", str(id)).execute()

    try:
        obs_padrao = (
            f"Ajuste de saldo ({qtd_atual:g} → {nova_qtd:g})"
            if body.tipo == "ajuste" and not body.observacao
            else body.observacao
        )
        sb.table("estoque_movimentacoes").insert(
            {
                "estoque_id": str(id),
                "tipo": body.tipo,
                "quantidade": body.quantidade,
                "observacao": obs_padrao,
                "usuario": body.usuario or user.get("email", "operador"),
            }
        ).execute()
    except Exception as e:
        logger.error("Falha ao registrar movimentação: %s", e)

    return {"success": True, "data": resp.data[0]}


@router.delete("/{id}")
async def deletar_item(id: UUID, user: dict = Depends(require_operacional)):
    """Deletar item de estoque (movimentações são removidas em cascata)."""
    sb = get_supabase()

    check = sb.table("estoque").select("id").eq("id", str(id)).execute()
    if not check.data:
        raise HTTPException(404, "Item de estoque não encontrado")

    sb.table("estoque").delete().eq("id", str(id)).execute()
    return {"success": True, "message": "Item removido"}