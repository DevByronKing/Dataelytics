# 🚀 Guia de Deploy no Vercel (Frontend + FastAPI)

Este projeto está 100% configurado para rodar no **Vercel** como uma aplicação Full-Stack (Frontend React/Vite + Backend Python Serverless com FastAPI).

---

## 📋 Pré-requisitos
1. Uma conta no [Vercel](https://vercel.com).
2. Seu código enviado para um repositório no **GitHub**, **GitLab** ou **Bitbucket**.
3. Banco PostgreSQL no **Supabase** provisionado com o script [`supabase/setup.sql`](./supabase/setup.sql).

---

## 🛠️ Passo a Passo para o Deploy

### 1. Importar o Projeto no Vercel
1. Acesse o [Dashboard da Vercel](https://vercel.com/dashboard) e clique em **"Add New..."** → **"Project"**.
2. Selecione o repositório do **Dataelytics Elis**.
3. O Vercel detectará automaticamente as configurações através do arquivo `vercel.json`.

---

### 2. Configurar as Variáveis de Ambiente (Environment Variables)
Antes de clicar em **Deploy**, abra a seção **"Environment Variables"** no painel da Vercel e adicione as seguintes chaves:

| Nome da Variável | Valor Exemplo / Origem |
| :--- | :--- |
| `SUPABASE_URL` | `https://<seu-projeto-id>.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | *(Chave `service_role` do Supabase — recomendada para o backend)* |
| `SUPABASE_ANON_KEY` | *(Chave `anon` do Supabase — opcional se `SERVICE_ROLE_KEY` estiver definida)* |
| `GEMINI_API_KEY` | `AIzaSy...` *(Sua chave da Google Gemini API)* |
| `JWT_SECRET` | *(Gere um segredo forte, ex.: `openssl rand -hex 32`)* |
| `TEAMS_WEBHOOK_URL` | *(Opcional — URL de Incoming Webhook do Microsoft Teams)* |
| `WHATSAPP_PHONE` | *(Opcional — DDI+DDD+Número para webhook CallMeBot)* |
| `WHATSAPP_APIKEY` | *(Opcional — API Key do CallMeBot para disparo direto)* |

---

### 3. Fazer o Deploy
1. Clique no botão **"Deploy"**.
2. Aguarde cerca de 1 a 2 minutos enquanto o Vercel compila o frontend e prepara as funções Python 3.12.
3. Pronto! Você receberá um link HTTPS de produção.

---

## 💡 Dica para a Apresentação do Hackathon
- **Aquecimento do Servidor (Cold Start):** Como as funções Python rodam no modelo *Serverless*, acesse o sistema no navegador cerca de **1 a 2 minutos antes do seu pitch** e faça um login para "acordar" a API. Isso garante respostas em milissegundos durante a apresentação aos jurados!
- **Resiliência Total:** Todas as notificações omnichannel (WhatsApp/Teams/SLA) e o Copiloto IA possuem fallback nativo *cloud-safe*, funcionando 100% na Vercel sem depender de processos locais na máquina de apresentação.
