# 🚀 Dataelytics Elis — CNN Smart Plant

Plataforma Inteligente de Gestão de Produção, Expedição, Estoque, Rastreabilidade e ROI Operacional com IA Agêntica e Modo TV Autônomo — projetada para operação desacoplada do ERP/COALA e escalável para todas as plantas da Regional CNN.

---

## 🏗️ Arquitetura do Repositório
- **`frontend/`** — Aplicação SPA em React 19 + TypeScript + Vite + TailwindCSS + Recharts.
- **`backend-python/`** — **Backend Principal (Produção)**: API FastAPI (Python 3.12) conectada ao Supabase PostgreSQL e Google Gemini (`gemini-3.8-flash` / `gemini-3.5-flash-lite`) via REST `httpx` leve.
- **`api/index.py`** — Entrypoint Serverless para deploy Full-Stack na Vercel.
- **`supabase/setup.sql`** — Schema completo PostgreSQL (tabelas operacionais, autenticação/RBAC, views, índices e RLS).
- **`backend/`** — *(Opcional / Laboratório Local)* Ponte auxiliar Node.js para testes locais de automação WhatsApp Web via Puppeteer. **Não é necessária em produção** (o backend Python já conta com Central Omnichannel *cloud-safe*).

---

## 💻 Como Rodar Localmente

### 1. Backend Principal (FastAPI)
```bash
cd backend-python
pip install -r requirements.txt
uvicorn main:app --reload --port 3001
```

### 2. Frontend (React + Vite)
```bash
cd frontend
npm install
npm run dev
```

Acesse `http://localhost:5173`. O proxy do Vite redireciona `/api` automaticamente para `http://localhost:3001`.

---

## 🚀 Deploy Full-Stack no Vercel
Consulte o guia completo em [DEPLOY_VERCEL.md](./DEPLOY_VERCEL.md).
