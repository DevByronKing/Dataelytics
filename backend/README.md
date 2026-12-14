# Ponte Auxiliar Local de WhatsApp (Opcional) — Dataelytics Elis

> **Nota de Arquitetura:** O backend oficial de produção do Dataelytics Elis é o **`backend-python/` (FastAPI + Supabase + Central Omnichannel Cloud-Safe)**, que funciona 100% na Vercel sem precisar deste serviço Node.js.
>
> Utilize esta pasta **apenas** se desejar conectar uma sessão local do WhatsApp Web via Puppeteer (`WHATSAPP_LOCAL_BRIDGE_URL=http://localhost:3005/api/notify` no `.env` do `backend-python`).

## Como rodar opcionalmente em ambiente local

1. Instale as dependências:
   ```bash
   cd backend
   npm install
   ```
2. Inicie a ponte do WhatsApp (porta `3005`):
   ```bash
   npm start
   ```
3. Escaneie o QR Code exibido no terminal com um número dedicado de testes.
4. Por segurança, o cliente utiliza `NoAuth()` e `.gitignore` bloqueia `.wwebjs_auth/` e `.wwebjs_cache/` para que cookies ou sessões nunca sejam versionados.
