# 🚀 Guia de Deploy no Vercel (Frontend + FastAPI)

Este projeto está 100% configurado para rodar no **Vercel** como uma aplicação Full-Stack (Frontend React/Vite + Backend Python Serverless com FastAPI).

---

## 📋 Pré-requisitos
1. Uma conta no [Vercel](https://vercel.com).
2. Seu código enviado para um repositório no **GitHub**, **GitLab** ou **Bitbucket**.

---

## 🛠️ Passo a Passo para o Deploy

### 1. Importar o Projeto no Vercel
1. Acesse o [Dashboard da Vercel](https://vercel.com/dashboard) e clique em **"Add New..."** → **"Project"**.
2. Selecione o repositório do **Datalytics Elis**.
3. O Vercel detectará automaticamente as configurações através do arquivo `vercel.json`.

---

### 2. Configurar as Variáveis de Ambiente (Environment Variables)
Antes de clicar em **Deploy**, abra a seção **"Environment Variables"** no painel da Vercel e adicione as seguintes chaves:

| Nome da Variável | Valor Exemplo / Origem |
| :--- | :--- |
| `SUPABASE_URL` | URL do seu projeto Supabase |
| `SUPABASE_ANON_KEY` | Chave anon do Supabase, se necessária |
| `SUPABASE_SERVICE_ROLE_KEY` | Chave privada do backend; nunca a exponha no frontend |
| `GEMINI_API_KEY` | Chave de IA Gemini, armazenada como segredo |
| `JWT_SECRET` | Segredo aleatório forte e exclusivo para este ambiente |
| `CRON_SECRET` | Segredo aleatório de pelo menos 16 caracteres alfanuméricos |
| `WHATSAPP_PHONE` | Telefone do destinatário com DDD e código do país |
| `WHATSAPP_APIKEY` | Chave do CallMeBot associada ao telefone acima |

### 2.1 Aplicar migrations do Supabase
No projeto Supabase apontado por `SUPABASE_URL`, execute no **SQL Editor** os arquivos necessários de `supabase/migrations/`. A migration `20261228_create_estoque_tables.sql` cria as tabelas de estoque e policies de leitura; alterações devem passar pelo backend autenticado, usando `SUPABASE_SERVICE_ROLE_KEY`. Sem as tabelas, endpoints de indicadores e IA podem falhar com `PGRST205`.

### 2.2 Alertas de fim de turno
O `vercel.json` agenda `GET /api/expedicao/alerta-fim-turno` diariamente às **21:00 UTC (18:00 BRT)**. O endpoint exige `Authorization: Bearer <CRON_SECRET>`, considera as expedições do dia ainda não concluídas, envia um alerta por planta via WhatsApp e grava a auditoria em `alertas_log`. A chave `CRON_SECRET` deve ser configurada no ambiente **Production** da Vercel antes do deploy.

Se o WhatsApp não estiver configurado ou a entrega falhar, o endpoint retorna erro HTTP em vez de registrar o alerta como entregue. Confira os logs do Cron em **Vercel → Observability → Schedules → Cron Jobs**. A Vercel não repete automaticamente uma execução que falha; corrija a configuração e invoque novamente com o segredo configurado.

`WHATSAPP_LOCAL_BRIDGE_URL` continua opcional para instalações que já usam a ponte local. Não coloque valores secretos neste arquivo ou no repositório.

### 2.3 Fonte de dados e modo de demonstração
O fluxo não consulta nem integra com o banco do COALA. A demonstração usa dados sintéticos gerados pela aplicação; deixe `ENABLE_DEMO_SEED=false` e `INCLUDE_SIMULATED_DATA=false` no ambiente de produção quando operar exclusivamente com dados reais. Configure uma fonte autorizada independente para alimentar as tabelas próprias antes de usar os indicadores como métricas operacionais.

O fluxograma do fluxo de dados e alertas está em [`CNN TEAM/Fluxograma_Dataelytics.drawio`](CNN%20TEAM/Fluxograma_Dataelytics.drawio).

---

### 3. Fazer o Deploy
1. Clique no botão **"Deploy"**.
2. Aguarde cerca de 1 a 2 minutos enquanto o Vercel compila o frontend e prepara as funções Python.
3. Pronto! Você receberá um link como: `https://datalytics-elis.vercel.app`.

---

## 💡 Dica para a Apresentação do Hackathon
- **Aquecimento do Servidor (Cold Start):** Como as funções Python rodam no modelo *Serverless*, acesse o sistema no navegador cerca de **1 a 2 minutos antes do seu pitch** e faça um login para "acordar" a API. Isso garante respostas em milissegundos durante a apresentação aos jurados!
