"""
Seed permanente – gera dados realistas de forma 100% idempotente e rápida para Serverless.

- `seed_one_year()`: usa `count='exact'` com `limit(1)` para não cair no truncamento
  padrão de 1.000 linhas do PostgREST/Supabase (evitando duplicação e timeout 504).
- `ensure_recent_days_seeded()`: garante em <150ms que hoje e ontem (BRT) tenham
  dados realistas para a demonstração ao vivo em qualquer data.
"""
import logging
import random
from datetime import date, timedelta

from app.core.supabase_client import get_supabase
from app.core.timezone import today_brt, now_brt
from app.routers.auth import hash_password

logger = logging.getLogger(__name__)

# ─── Clientes fixos (perfil operacional real) ───
CLIENTES = [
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

NPS_COMENTARIOS = [
    ("happy", "Excelente! Muito mais fácil acompanhar a operação."),
    ("happy", "Muito bom, economizei tempo no monitoramento."),
    ("neutral", "Ótimo painel, mas queria mais filtros."),
    ("happy", "Perfeito! Os alertas ajudam muito."),
    ("neutral", "Bom, mas poderia ter mais informações."),
    ("happy", "A IA é incrível! Muito útil."),
    ("happy", "Melhor ferramenta que já usei na operação!"),
    ("sad", "Às vezes demora para atualizar os dados."),
    ("neutral", "Funcional, mas a interface poderia ser melhor."),
    ("happy", "Impressionante a precisão dos alertas!"),
    ("happy", "Facilitou muito o controle de expedição."),
    ("neutral", "Precisa de mais opções de exportação."),
    ("happy", "Parabéns ao time, produto excelente!"),
    ("sad", "Tive dificuldade no primeiro uso."),
    ("happy", "Reduziu nossos atrasos em 30%!"),
]

NPS_PAGINAS = ["dashboard", "expedicao", "producao", "dashboard", "expedicao"]

# ─── Estoque inicial (Sprint 03) ───
ESTOQUE_INICIAL = [
    ("Lençol Hospitalar 1.80x2.60 (Branco)", "produto_acabado", 1250, "un", 300, "Almox. A - Rack 1", "Têxtil Sul Ltda", 45.00),
    ("Toalha Banho Algodão 70x140", "produto_acabado", 860, "un", 500, "Almox. A - Rack 2", "Têxtil Sul Ltda", 28.50),
    ("Fronha Hospitalar 50x80", "produto_acabado", 340, "un", 400, "Almox. A - Rack 3", "Têxtil Sul Ltda", 12.00),
    ("Cobertor Soft 2.20x2.40", "produto_acabado", 95, "un", 150, "Almox. A - Rack 4", "Têxtil Sul Ltda", 89.90),
    ("Toalha de Rolo 300m (Bobina)", "produto_acabado", 45, "cx", 20, "Almox. B - Pallet 1", "Higiene Pro Brasil", 120.00),
    ("Sabonete Líquido Neutro 5L", "insumo", 78, "un", 40, "Almox. B - Rack 5", "Higiene Pro Brasil", 35.00),
    ("Detergente Neutro 5L", "quimico", 32, "un", 25, "Almox. C - Área Química", "Quimcal Ltda", 22.00),
    ("Álcool 70% 5L", "quimico", 15, "litro", 30, "Almox. C - Área Química", "Quimcal Ltda", 18.00),
    ("Tecido Cru Algodão (Rolo 100m)", "materia_prima", 22, "un", 10, "Almox. D - Rack 1", "Fibra Têxtil Nacional", 650.00),
    ("Elástico 3cm (Rolo)", "materia_prima", 18, "un", 15, "Almox. D - Rack 2", "Fibra Têxtil Nacional", 85.00),
    ("Zíper Inox 60cm", "materia_prima", 210, "un", 100, "Almox. D - Rack 3", "Fibra Têxtil Nacional", 4.50),
    ("Linha de Costura 1000m", "insumo", 58, "cx", 50, "Almox. D - Rack 4", "Fibra Têxtil Nacional", 38.00),
    ("Sacola Plástica Grande 50x70", "embalagem", 2400, "un", 1000, "Almox. E - Rack 1", "Embalagens BR", 0.35),
    ("Caixa de Papelão 60x40x40", "embalagem", 420, "un", 600, "Almox. E - Rack 2", "Embalagens BR", 3.80),
    ("Pallet Madeira PBR", "embalagem", 8, "un", 12, "Pátio Externo", "Embalagens BR", 45.00),
]


def seed_estoque():
    """Insere a carga inicial de estoque se a tabela estiver vazia (idempotente)."""
    sb = get_supabase()
    try:
        resp = sb.table("estoque").select("id").limit(1).execute()
        if resp.data:
            return
    except Exception as e:
        logger.error("Seed: erro ao verificar estoque existente: %s", e)
        return

    rows = [
        {
            "produto": produto,
            "categoria": categoria,
            "quantidade": quantidade,
            "unidade": unidade,
            "estoque_minimo": minimo,
            "localizacao": localizacao,
            "fornecedor": fornecedor,
            "valor_unitario": valor,
            "planta": "CNN",
        }
        for (produto, categoria, quantidade, unidade, minimo, localizacao, fornecedor, valor) in ESTOQUE_INICIAL
    ]

    try:
        sb.table("estoque").insert(rows).execute()
        logger.info("Seed: ✅ %d itens de estoque inseridos!", len(rows))
    except Exception as e:
        logger.error("Seed: erro ao inserir estoque: %s", e)


def _turno_from_minutes(minutes: int) -> str:
    hour = minutes // 60
    if 6 <= hour < 12:
        return "manha"
    if 12 <= hour < 18:
        return "tarde"
    return "noite"


def _is_weekend(d: date) -> bool:
    return d.weekday() >= 5


def _batch_insert(table: str, rows: list, chunk_size: int = 500):
    """Insert rows in chunks to avoid Supabase payload limits."""
    sb = get_supabase()
    for i in range(0, len(rows), chunk_size):
        chunk = rows[i : i + chunk_size]
        try:
            sb.table(table).insert(chunk).execute()
        except Exception as e:
            logger.error("Seed batch insert error (%s chunk %d): %s", table, i // chunk_size, e)


def _generate_day_payloads(current_date: date, today: date) -> tuple[list[dict], list[dict], list[dict]]:
    """Generate realistic expedition, production, and NPS records for a single date."""
    dt_str = current_date.isoformat()
    is_wknd = _is_weekend(current_date)
    num_expedicoes = random.randint(5, 8) if is_wknd else random.randint(9, 13)
    day_clients = random.sample(CLIENTES, min(num_expedicoes, len(CLIENTES)))

    now_minutes = now_brt().hour * 60 + now_brt().minute
    if current_date == today:
        # Spread times relative to current BRT clock so today ALWAYS has a rich mix
        # of concluido, atrasado, proximo (0-30min), and no_prazo (>30min)
        offsets = [-180, -135, -95, -60, -35, -18, 12, 24, 55, 95, 140, 185, 230]
        raw_mins = [max(360, min(1350, now_minutes + off)) for off in offsets[: len(day_clients)]]
        base_minutes = sorted(raw_mins)
    else:
        base_minutes = sorted(random.sample(range(360, 1200), len(day_clients)))

    expedicoes: list[dict] = []
    producoes: list[dict] = []
    nps_rows: list[dict] = []

    day_peso_previsto_total = 0
    day_peso_expedido_total = 0

    for idx, cliente in enumerate(day_clients):
        peso_prev = random.randint(950, 3800)
        h_plan_minutes = base_minutes[idx]
        h_plan = f"{h_plan_minutes // 60:02d}:{h_plan_minutes % 60:02d}"
        turno = _turno_from_minutes(h_plan_minutes)

        if current_date < today:
            roll = random.random()
            status = "concluido" if roll < 0.82 else "atrasado"
        else:
            diff = h_plan_minutes - now_minutes
            if diff < -30:
                status = "concluido" if idx % 3 != 1 else "atrasado"
            elif diff < 0:
                status = "atrasado"
            elif diff <= 30:
                status = "proximo"
            else:
                status = "no_prazo"

        if status == "concluido":
            delta_real = random.randint(-20, 10)
            h_real_minutes = max(0, min(1439, h_plan_minutes + delta_real))
            h_real = f"{h_real_minutes // 60:02d}:{h_real_minutes % 60:02d}"
            peso_exp = peso_prev
            day_peso_expedido_total += peso_exp
        else:
            h_real = None
            peso_exp = 0

        day_peso_previsto_total += peso_prev
        expedicoes.append(
            {
                "cliente": cliente,
                "horario_planejado": h_plan,
                "horario_real": h_real,
                "status": status,
                "data": dt_str,
                "peso_previsto_kg": peso_prev,
                "peso_expedido_kg": peso_exp,
                "turno": turno,
                "planta": "CNN",
                "observacoes": "[MOCK_DEMO] Dados sintéticos gerados pela API simuladora.",
            }
        )

    # Produção do dia coerente com as expedições + margem realista de D-1
    if current_date == today:
        # Garante eficiência em andamento realista (~89-93% antes de concluir pendentes)
        entrada_base = max(int(day_peso_expedido_total / 0.905), int(day_peso_previsto_total * 0.85))
    elif current_date == today - timedelta(days=1):
        # Ontem deixa ~560kg (~1.240 peças) de débito D-1 realista
        entrada_base = day_peso_expedido_total + random.randint(520, 680)
    else:
        entrada_base = max(day_peso_expedido_total, int(day_peso_previsto_total * random.uniform(0.95, 1.06)))

    entrada_restante = entrada_base
    peso_previsto_total = sum(exp["peso_previsto_kg"] for exp in expedicoes) or 1
    for idx, exp in enumerate(expedicoes):
        entrada_cliente = (
            entrada_restante
            if idx == len(expedicoes) - 1
            else int(round(entrada_base * exp["peso_previsto_kg"] / peso_previsto_total))
        )
        entrada_restante -= entrada_cliente
        producoes.append(
            {
                "cliente": exp["cliente"],
                "tipo": "entrada",
                "peso_kg": entrada_cliente,
                "turno": exp["turno"],
                "data": dt_str,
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
                    "data": dt_str,
                    "origem": "mock",
                    "planta": "CNN",
                }
            )

    if random.random() < 0.22:
        for _ in range(random.randint(1, 3)):
            _, comentario = random.choice(NPS_COMENTARIOS)
            nota_weights = [0.01, 0.01, 0.02, 0.02, 0.03, 0.05, 0.08, 0.14, 0.22, 0.22, 0.20]
            nota = random.choices(range(11), weights=nota_weights, k=1)[0]
            emoji = "sad" if nota <= 6 else ("neutral" if nota <= 8 else "happy")
            nps_rows.append(
                {
                    "nota": nota,
                    "emoji": emoji,
                    "comentario": comentario,
                    "pagina": random.choice(NPS_PAGINAS),
                    "turno": "manha" if random.random() < 0.65 else "tarde",
                    "created_at": f"{dt_str}T{random.randint(8, 17):02d}:{random.randint(0, 59):02d}:00-03:00",
                }
            )

    return expedicoes, producoes, nps_rows


def ensure_window_seeded(ref_date: date, days_back: int = 14):
    """Idempotent helper: fills missing simulated dates in the window via FastAPI."""
    sb = get_supabase()
    today = today_brt()
    start_date = ref_date - timedelta(days=days_back)

    missing_days: list[date] = []
    for offset in range(days_back + 1):
        d = start_date + timedelta(days=offset)
        d_str = d.isoformat()
        try:
            chk = (
                sb.table("expedicao_diaria")
                .select("id")
                .eq("data", d_str)
                .limit(1)
                .execute()
            )
            if not (chk.data or []):
                missing_days.append(d)
        except Exception as e:
            logger.error("Seed window: erro ao verificar data %s: %s", d_str, e)
            return

    if not missing_days:
        return

    all_exp: list[dict] = []
    all_prod: list[dict] = []
    all_nps: list[dict] = []

    for d in missing_days:
        exp, prod, nps = _generate_day_payloads(d, today)
        all_exp.extend(exp)
        all_prod.extend(prod)
        all_nps.extend(nps)

    if all_exp:
        _batch_insert("expedicao_diaria", all_exp)
    if all_prod:
        _batch_insert("producao_diaria", all_prod)
    if all_nps:
        _batch_insert("historico_nps", all_nps)

    logger.info("Seed window: %d dia(s) simulado(s) preenchido(s) pela API FastAPI.", len(missing_days))


def ensure_recent_days_seeded(days_back: int = 14):
    """Idempotent check: ensures recent dates (including today) have simulated data."""
    today = today_brt()
    ensure_window_seeded(today, days_back=days_back)


def seed_one_year():
    """
    Gera dados realistas de 1 ano para trás (365 dias) se a base estiver vazia.

    Usa `count='exact'` com `limit(1)` para não sofrer truncamento de 1.000 linhas
    do PostgREST e nunca duplicar dados em cold starts serverless.
    """
    sb = get_supabase()
    today = today_brt()
    one_year_ago = today - timedelta(days=365)

    try:
        count_resp = (
            sb.table("expedicao_diaria")
            .select("id", count="exact")
            .gte("data", one_year_ago.isoformat())
            .limit(1)
            .execute()
        )
        total_rows = count_resp.count or 0
        if total_rows >= 500:
            logger.info("Seed: base histórica já populada (%d registros) — verificando dias recentes.", total_rows)
            ensure_recent_days_seeded(days_back=7)
            return
    except Exception as e:
        logger.error("Seed: erro ao contar dados existentes: %s", e)
        return

    logger.info("Seed: base nova detectada (%d registros). Gerando histórico de 1 ano...", total_rows)

    all_expedicoes: list[dict] = []
    all_producoes: list[dict] = []
    all_nps: list[dict] = []

    for day_offset in range(366):
        current_date = one_year_ago + timedelta(days=day_offset)
        exp, prod, nps = _generate_day_payloads(current_date, today)
        all_expedicoes.extend(exp)
        all_producoes.extend(prod)
        all_nps.extend(nps)

    _batch_insert("expedicao_diaria", all_expedicoes)
    _batch_insert("producao_diaria", all_producoes)
    _batch_insert("historico_nps", all_nps)
    logger.info("Seed: ✅ Dados de 1 ano inseridos com sucesso!")


# ─────────────────────────────────────────────────────────
# Sprint 04 — Seed de Usuários (Auth + RBAC com PBKDF2)
# ─────────────────────────────────────────────────────────

USUARIOS_INICIAIS = [
    ("gestor@elis.com", "elis2026", "Administrador Elis", "gestor"),
    ("expedidor@elis.com", "elis2026", "Operador Expedição", "expedidor"),
    ("usuario@elis.com", "elis2026", "Usuário Padrão", "comum"),
]


def seed_usuarios():
    """Insere usuários padrão com hash PBKDF2 caso a tabela esteja vazia."""
    sb = get_supabase()

    try:
        resp = sb.table("usuarios").select("id").limit(1).execute()
        if resp.data:
            return
    except Exception:
        logger.warning("Seed: tabela 'usuarios' indisponível. Execute supabase/setup.sql.")
        return

    rows = [
        {
            "email": email,
            "senha_hash": hash_password(senha),
            "nome": nome,
            "perfil": perfil,
            "ativo": True,
        }
        for (email, senha, nome, perfil) in USUARIOS_INICIAIS
    ]

    try:
        sb.table("usuarios").insert(rows).execute()
        logger.info("Seed: ✅ %d usuários iniciais criados!", len(rows))
    except Exception as e:
        logger.error("Seed: erro ao inserir usuarios: %s", e)
