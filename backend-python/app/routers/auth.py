"""Auth router — login / me / user management & RBAC dependencies"""
import os
import secrets
import hashlib
import hmac
import json
import base64
import time
import logging
from typing import Optional

from fastapi import APIRouter, HTTPException, Depends, Request
from pydantic import BaseModel, Field

from app.core.supabase_client import get_supabase

logger = logging.getLogger(__name__)
router = APIRouter()

_PBKDF2_ITERATIONS = 260_000


def _get_jwt_secret() -> str:
    """Resolve HMAC signing secret without exposing hardcoded secrets in source code.

    Uses JWT_SECRET env var when configured; otherwise deterministically derives
    a strong secret from the server-only Supabase key so tokens stay valid across
    stateless Vercel Serverless workers.
    """
    explicit = os.getenv("JWT_SECRET", "").strip()
    if explicit:
        return explicit

    seed_material = (
        os.getenv("SUPABASE_SERVICE_ROLE_KEY")
        or os.getenv("SUPABASE_ANON_KEY")
        or os.getenv("SUPABASE_URL")
        or "local-dev-ephemeral"
    )
    return hashlib.sha256(f"{seed_material}:dataelytics-jwt-v2".encode("utf-8")).hexdigest()


def hash_password(password: str) -> str:
    """Create salted PBKDF2-HMAC-SHA256 password hash."""
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt.encode("utf-8"),
        _PBKDF2_ITERATIONS,
    ).hex()
    return f"pbkdf2_sha256${_PBKDF2_ITERATIONS}${salt}${dk}"


def verify_password(password: str, stored_hash: str) -> tuple[bool, bool]:
    """Verify password against stored hash.

    Returns (is_valid, needs_upgrade). Supports both PBKDF2 salted hashes and
    legacy 64-char SHA-256 hashes already stored in existing databases.
    """
    if not stored_hash:
        return False, False

    if stored_hash.startswith("pbkdf2_sha256$"):
        try:
            _, iter_str, salt, expected_dk = stored_hash.split("$", 3)
            dk = hashlib.pbkdf2_hmac(
                "sha256",
                password.encode("utf-8"),
                salt.encode("utf-8"),
                int(iter_str),
            ).hex()
            return hmac.compare_digest(dk, expected_dk), False
        except Exception:
            return False, False

    # Legacy plain SHA-256 compatibility
    legacy_hash = hashlib.sha256(password.encode("utf-8")).hexdigest()
    if hmac.compare_digest(legacy_hash, stored_hash):
        return True, True
    return False, False


def _create_token(user_id: str, email: str, perfil: str) -> str:
    """Create an HMAC-SHA256 signed token."""
    secret = _get_jwt_secret()
    payload = {
        "sub": user_id,
        "email": email,
        "perfil": perfil,
        "iat": int(time.time()),
        "exp": int(time.time()) + 86400 * 7,  # 7 days
    }
    payload_b64 = base64.urlsafe_b64encode(json.dumps(payload).encode()).decode()
    signature = hmac.new(secret.encode(), payload_b64.encode(), hashlib.sha256).hexdigest()
    return f"{payload_b64}.{signature}"


def _verify_token(token: str) -> Optional[dict]:
    """Verify and decode a token. Returns payload or None."""
    try:
        parts = token.split(".")
        if len(parts) != 2:
            return None
        payload_b64, signature = parts
        secret = _get_jwt_secret()
        expected_sig = hmac.new(secret.encode(), payload_b64.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(signature, expected_sig):
            return None
        payload = json.loads(base64.urlsafe_b64decode(payload_b64))
        if payload.get("exp", 0) < time.time():
            return None
        return payload
    except Exception:
        return None


def get_current_user(request: Request) -> dict:
    """Dependency: extract and verify user from Authorization header."""
    auth_header = request.headers.get("Authorization", "")
    if not auth_header.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Autenticação necessária (Bearer token ausente)")
    token = auth_header[7:]
    payload = _verify_token(token)
    if not payload:
        raise HTTPException(status_code=401, detail="Sessão inválida ou expirada. Faça login novamente.")
    return payload


def require_operacional(user: dict = Depends(get_current_user)) -> dict:
    """Dependency: allow gestor or expedidor roles for operational mutations."""
    if user.get("perfil") not in ("gestor", "expedidor"):
        raise HTTPException(
            status_code=403,
            detail="Permissão negada: ação restrita a Gestores e Expedidores.",
        )
    return user


def require_gestor(user: dict = Depends(get_current_user)) -> dict:
    """Dependency: allow only gestor role."""
    if user.get("perfil") != "gestor":
        raise HTTPException(status_code=403, detail="Acesso restrito a gestores")
    return user


# ─── Models ───
class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=200)
    senha: str = Field(min_length=4, max_length=200)


class UserCreate(BaseModel):
    email: str = Field(min_length=3, max_length=200)
    senha: str = Field(min_length=4, max_length=200)
    nome: str = Field(min_length=1, max_length=200)
    perfil: str = Field(default="comum", pattern=r"^(gestor|expedidor|comum)$")


class UserUpdate(BaseModel):
    nome: Optional[str] = None
    email: Optional[str] = None
    perfil: Optional[str] = Field(default=None, pattern=r"^(gestor|expedidor|comum)$")
    ativo: Optional[bool] = None
    senha: Optional[str] = None


# ─── Routes ───

@router.post("/login")
async def login(body: LoginRequest):
    """Authenticate user and return token (transparently upgrades legacy hashes)."""
    sb = get_supabase()
    email_clean = body.email.lower().strip()

    try:
        resp = (
            sb.table("usuarios")
            .select("*")
            .eq("email", email_clean)
            .eq("ativo", True)
            .limit(1)
            .execute()
        )
    except Exception as e:
        logger.error("Login query failed: %s", e)
        raise HTTPException(status_code=500, detail="Erro interno ao autenticar")

    users = resp.data or []
    if not users:
        raise HTTPException(status_code=401, detail="E-mail ou senha incorretos")

    user = users[0]
    is_valid, needs_upgrade = verify_password(body.senha, user.get("senha_hash", ""))
    if not is_valid:
        raise HTTPException(status_code=401, detail="E-mail ou senha incorretos")

    if needs_upgrade:
        try:
            sb.table("usuarios").update({"senha_hash": hash_password(body.senha)}).eq("id", user["id"]).execute()
        except Exception as e:
            logger.warning("Could not upgrade password hash for %s: %s", email_clean, e)

    token = _create_token(user["id"], user["email"], user["perfil"])

    return {
        "success": True,
        "token": token,
        "user": {
            "id": user["id"],
            "email": user["email"],
            "nome": user["nome"],
            "perfil": user["perfil"],
        },
    }


@router.get("/me")
async def me(user: dict = Depends(get_current_user)):
    """Return current user info from token."""
    sb = get_supabase()
    try:
        resp = sb.table("usuarios").select("id, email, nome, perfil, ativo").eq("id", user["sub"]).execute()
        users = resp.data or []
        if not users or not users[0].get("ativo"):
            raise HTTPException(status_code=401, detail="Usuário não encontrado ou inativo")
        u = users[0]
        return {
            "success": True,
            "user": {
                "id": u["id"],
                "email": u["email"],
                "nome": u["nome"],
                "perfil": u["perfil"],
            },
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Error fetching user: %s", e)
        raise HTTPException(status_code=500, detail="Erro ao buscar usuário")


@router.get("/usuarios")
async def listar_usuarios(user: dict = Depends(require_gestor)):
    """List all users (gestor only)."""
    sb = get_supabase()
    resp = sb.table("usuarios").select("id, email, nome, perfil, ativo, created_at").order("nome").execute()
    return {"success": True, "data": resp.data or []}


@router.post("/usuarios")
async def criar_usuario(body: UserCreate, user: dict = Depends(require_gestor)):
    """Create a new user (gestor only)."""
    sb = get_supabase()

    existing = sb.table("usuarios").select("id").eq("email", body.email.lower().strip()).execute()
    if existing.data:
        raise HTTPException(status_code=409, detail="E-mail já cadastrado")

    row = {
        "email": body.email.lower().strip(),
        "senha_hash": hash_password(body.senha),
        "nome": body.nome.strip(),
        "perfil": body.perfil,
        "ativo": True,
    }
    sb.table("usuarios").insert(row).execute()
    return {"success": True, "message": f"Usuário {body.nome} criado com perfil {body.perfil}"}


@router.put("/usuarios/{user_id}")
async def editar_usuario(user_id: str, body: UserUpdate, user: dict = Depends(require_gestor)):
    """Edit a user (gestor only)."""
    sb = get_supabase()

    existing = sb.table("usuarios").select("id").eq("id", user_id).execute()
    if not existing.data:
        raise HTTPException(status_code=404, detail="Usuário não encontrado")

    updates = {}
    if body.nome is not None:
        updates["nome"] = body.nome.strip()
    if body.email is not None:
        updates["email"] = body.email.lower().strip()
    if body.perfil is not None:
        updates["perfil"] = body.perfil
    if body.ativo is not None:
        updates["ativo"] = body.ativo
    if body.senha:
        updates["senha_hash"] = hash_password(body.senha)

    if not updates:
        return {"success": True, "message": "Nenhuma alteração enviada"}

    try:
        sb.table("usuarios").update(updates).eq("id", user_id).execute()
        return {"success": True, "message": "Usuário atualizado com sucesso"}
    except Exception as e:
        logger.error("Error updating user: %s", e)
        raise HTTPException(status_code=500, detail="Erro ao atualizar usuário")


@router.delete("/usuarios/{user_id}")
async def apagar_usuario(user_id: str, user: dict = Depends(require_gestor)):
    """Delete a user (gestor only)."""
    sb = get_supabase()

    if user_id == user.get("sub"):
        raise HTTPException(status_code=400, detail="Você não pode remover sua própria conta ativa.")

    existing = sb.table("usuarios").select("id").eq("id", user_id).execute()
    if not existing.data:
        raise HTTPException(status_code=404, detail="Usuário não encontrado")

    try:
        sb.table("usuarios").delete().eq("id", user_id).execute()
        return {"success": True, "message": "Usuário removido com sucesso"}
    except Exception as e:
        logger.error("Error deleting user: %s", e)
        raise HTTPException(status_code=500, detail="Erro ao remover usuário")


# ─── Access Requests (Solicitações) ───

class SolicitacaoCreate(BaseModel):
    nome: str = Field(min_length=1, max_length=200)
    email: str = Field(min_length=3, max_length=200)
    senha: str = Field(min_length=4, max_length=200)
    justificativa: str = Field(default="", max_length=500)


class RespostaSolicitacao(BaseModel):
    mensagem_resposta: Optional[str] = ""


@router.post("/solicitar-acesso")
async def solicitar_acesso(body: SolicitacaoCreate):
    """Public endpoint — anyone can request access."""
    sb = get_supabase()
    email_clean = body.email.lower().strip()

    existing_user = sb.table("usuarios").select("id").eq("email", email_clean).execute()
    if existing_user.data:
        raise HTTPException(status_code=409, detail="Este e-mail já possui uma conta ativa.")

    existing_req = (
        sb.table("solicitacoes_acesso")
        .select("id")
        .eq("email", email_clean)
        .eq("status", "pendente")
        .execute()
    )
    if existing_req.data:
        raise HTTPException(status_code=409, detail="Já existe uma solicitação pendente para este e-mail.")

    row = {
        "nome": body.nome.strip(),
        "email": email_clean,
        "senha_hash": hash_password(body.senha),
        "justificativa": body.justificativa.strip(),
        "status": "pendente",
    }
    sb.table("solicitacoes_acesso").insert(row).execute()
    return {"success": True, "message": "Solicitação enviada! Aguarde a aprovação do gestor."}


@router.get("/solicitacoes")
async def listar_solicitacoes(user: dict = Depends(require_gestor)):
    """List all access requests (gestor only)."""
    sb = get_supabase()
    resp = (
        sb.table("solicitacoes_acesso")
        .select("*")
        .order("created_at", desc=True)
        .execute()
    )
    return {"success": True, "data": resp.data or []}


@router.get("/solicitacoes/status")
async def consultar_status_solicitacao(email: str):
    """Public endpoint to check request status."""
    sb = get_supabase()
    resp = (
        sb.table("solicitacoes_acesso")
        .select("status, mensagem_resposta, created_at")
        .eq("email", email.lower().strip())
        .order("created_at", desc=True)
        .limit(1)
        .execute()
    )
    if not resp.data:
        raise HTTPException(status_code=404, detail="Nenhuma solicitação encontrada para este e-mail.")
    return {"success": True, "data": resp.data[0]}


@router.post("/solicitacoes/{sol_id}/aprovar")
async def aprovar_solicitacao(sol_id: str, body: RespostaSolicitacao, user: dict = Depends(require_gestor)):
    """Approve an access request — creates a user with 'comum' profile."""
    sb = get_supabase()

    resp = sb.table("solicitacoes_acesso").select("*").eq("id", sol_id).execute()
    if not resp.data:
        raise HTTPException(status_code=404, detail="Solicitação não encontrada")
    sol = resp.data[0]

    if sol["status"] != "pendente":
        raise HTTPException(status_code=400, detail="Solicitação já processada")

    new_user = {
        "email": sol["email"],
        "senha_hash": sol["senha_hash"],
        "nome": sol["nome"],
        "perfil": "comum",
        "ativo": True,
    }
    try:
        sb.table("usuarios").insert(new_user).execute()
    except Exception as e:
        logger.error("Error creating user from request: %s", e)
        raise HTTPException(status_code=500, detail="Erro ao criar usuário")

    sb.table("solicitacoes_acesso").update({
        "status": "aprovada",
        "mensagem_resposta": body.mensagem_resposta.strip() if body.mensagem_resposta else None
    }).eq("id", sol_id).execute()
    return {"success": True, "message": f"Usuário {sol['nome']} aprovado e criado!"}


@router.post("/solicitacoes/{sol_id}/rejeitar")
async def rejeitar_solicitacao(sol_id: str, body: RespostaSolicitacao, user: dict = Depends(require_gestor)):
    """Reject an access request."""
    sb = get_supabase()

    resp = sb.table("solicitacoes_acesso").select("id, status").eq("id", sol_id).execute()
    if not resp.data:
        raise HTTPException(status_code=404, detail="Solicitação não encontrada")
    if resp.data[0]["status"] != "pendente":
        raise HTTPException(status_code=400, detail="Solicitação já processada")

    sb.table("solicitacoes_acesso").update({
        "status": "rejeitada",
        "mensagem_resposta": body.mensagem_resposta.strip() if body.mensagem_resposta else None
    }).eq("id", sol_id).execute()
    return {"success": True, "message": "Solicitação rejeitada."}
