# 🎯 Pitch Executivo & Plano Real de Implantação — Datalytics Elis Brasil

> **Autor / Líder do Produto:** **Luiz Barbosa** · Unidade **Ananindeua (PA)** — Regional CNN  
> **Apresentação de slides interativa (12 slides):** [`pitch/index.html`](pitch/index.html) (`←` `→` para avançar, `F` para tela cheia)  
> **Inicializador Localhost (1 clique):** [`iniciar_local.bat`](iniciar_local.bat)

---

## 1. Mensagem Central para a Diretoria

> **"O Datalytics nasceu dentro da operação de Ananindeua. Ele não mostra apenas o que está acontecendo na planta — mostra o que vai acontecer e como evitar. Já funciona hoje com 12 módulos, custa R$ 0 em licenças por usuário e pode rodar como piloto em 60 dias para escalar às 15 unidades da Regional CNN e a todo o Brasil em ~9 meses."**

### Como transformar o fato de você desenvolver sozinho em uma vantagem competitiva enorme
Quando algum diretor perguntar *"Quem desenvolveu isso?"*, responda com segurança:
> *"Desenvolvi integralmente aqui na unidade de Ananindeua, unindo a dor real que vivemos todos os dias na operação com engenharia de software moderna. Isso prova duas coisas para a Elis: primeiro, que a solução ataca exatamente a dor real da planta sem desperdício; segundo, que conseguimos construir internamente, com custo mínimo e altíssima velocidade, algo que consultorias levariam meses. Para escalar ao Brasil inteiro com governança, estruturei o código em tecnologias padrão de mercado (React, Python e PostgreSQL) para plugar direto com a nossa TI Corporativa."*

---

## 2. Roteiro do Pitch (8 a 10 min + 5 min de perguntas)

| Slide | Bloco | Tempo | Fala sugerida / Foco |
| :---: | :--- | :---: | :--- |
| **1** | **Capa & Gancho** | `0:45` | Apresente-se (Luiz Barbosa, Ananindeua — Regional CNN). *"Hoje descobrimos o atraso quando o cliente liga e a ineficiência no fechamento do mês. O Datalytics inverte essa lógica."* |
| **2** | **O Problema Real** | `0:50` | Atraso descoberto pelo cliente, Débito D-1 gerando rotas avulsas caras, planilhas espalhadas entre unidades e gestão reativa. |
| **3** | **A Solução** | `0:50` | Torre de controle única: Farol da Expedição (🟢🟡🔴), Eficiência `(Expedido ÷ Recebido)` com meta ≥ 94%, Custo Oculto em R$, IA Copilot e Modo TV. |
| **4** | **Demo ao Vivo** | `2:30` | Login MyElis → **Troca de idioma PT/EN/FR** → **Seletor das 15 unidades da Regional CNN (Ananindeua)** → Dashboard (Débito D-1 e Custo Oculto) → Farol → IA Copilot → Modo TV. |
| **5** | **Diferencial Competitivo** | `0:50` | 12 módulos prontos, 100% desacoplado do COALA, IA com fallback determinístico, identidade MyElis trilíngue e licença zero por usuário/TV. |
| **6** | **Por Que É Superior** | `0:45` | Matriz comparativa: Planilhas, BI tradicional, relatórios do ERP e dashboards estáticos mostram o passado; o Datalytics previne em tempo real. |
| **7** | **Por Que Implantar** | `0:40` | Proteção de SLA hospitalar/hoteleiro, corte de fretes avulsos/horas extras e horas de liderança devolvidas à gestão da equipe. |
| **8** | **Mapa Real CNN → Brasil** | `0:45` | Piloto em **Ananindeua (PA)** → **7 unidades Norte/Centro-Oeste** → **8 unidades Nordeste** → expansão Sul & Sudeste. |
| **9** | **Cronograma Completo** | `0:45` | Resultado medido em **60 dias** (Ananindeua), **Regional CNN 100% no Mês 5**, **Brasil 100% em ~9 meses**. |
| **10** | **O Que Precisamos Realmente** | `0:50` | Mostre maturidade executiva: os 4 pilares reais de implantação (Dados em 3 níveis, Infra/InfoSec Elis, 1 TV por planta e Governança com TI). |
| **11–12** | **Por Que Vencer & CTA** | `0:30` | Peça a autorização oficial para iniciar o **Piloto de 6 semanas em Ananindeua**. |

---

## 3. Mapa Real de Implantação: As 15 Unidades da Regional CNN → Brasil

### Planta Piloto (Fase 2 — Dias 30 a 60)
- ★ **Ananindeua (PA)** — *Unidade de origem do sistema, onde o desenvolvedor atua diretamente na operação (facilita ajustes rápidos, validação diária no chão de fábrica e medição rigorosa de baseline × ganho real).*

### Onda 1 — Eixo Norte & Centro-Oeste (7 unidades)
1. **Ananindeua (PA)** *(Piloto concluído → referência regional)*
2. **Anápolis (GO)**
3. **Brasília 1 (DF)**
4. **Brasília 2 - Acqua Flash (DF)**
5. **Cuiabá (MT)**
6. **Dourados (MS)**
7. **Palmas (TO)**

### Onda 2 — Eixo Nordeste (8 unidades)
8. **Eusébio (CE)**
9. **Eusébio Confecção (CE)**
10. **Maceió (AL)**
11. **Natal (RN)**
12. **Paço do Lumiar (MA)**
13. **Paulista (PE)**
14. **Sauípe - MJO (BA)**
15. **Timon (MA)**

### Onda 3 — Expansão Nacional (Meses 6 a 8)
- Replicação padronizada para todas as plantas das regionais **Sudeste e Sul**, consolidando um **Painel Executivo Nacional Elis Brasil**.

---

## 4. O Que Você Precisa REALMENTE para Implantar (Todas as Possibilidades)

Para implantar de verdade em ambiente industrial corporativo (e responder a qualquer pergunta de Diretores de Operações, Financeiro ou TI/Segurança), existem **6 frentes reais** e **4 cenários de evolução**:

### 4.1. Alimentação de Dados sem Tocar no Banco do COALA (4 Possibilidades)

| Cenário de Dados | Como Funciona na Prática | Dependência de TI | Quando Usar |
| :--- | :--- | :---: | :--- |
| **A. Upload de Planilha Exportada (Pronto hoje!)** | O sistema já possui os endpoints `/api/ingestao/excel` e `/api/ingestao/excel-producao`. O líder/analista exporta o relatório padrão e sobe em 15 segundos no painel. | **Zero** | **Dia 1 do Piloto em Ananindeua**, sem esperar nenhuma integração. |
| **B. Automação via Pasta SharePoint / OneDrive / SFTP** | Aproveita a estrutura de pastas por unidade no SharePoint (*Ananindeua, Anápolis, Eusébio...*). Um conector (Power Automate ou script Python agendado a cada 15 min) lê as planilhas salvas na pasta da planta e alimenta a API automaticamente. | **Muito Baixa** | **Curto prazo (Meses 1–3)** para automatizar as 15 unidades da CNN sem mexer no ERP. |
| **C. Leitura de Réplica BI / Data Lake Corporativo** | O backend lê views consolidadas do Data Warehouse/BI da Elis (nunca o banco transacional do COALA). | **Média** | **Rollout Nacional (Meses 4–8)** junto à TI Corporativa. |
| **D. Integração Industrial Direta (Planta 4.0)** | Webhooks/APIs recebendo peso direto das balanças de recepção/expedição, portais RFID UHF nas docas e telemetria CLP/OPC-UA das lavadoras e calandras. | **Alta (Engenharia + TI)** | **Evolução Fase 4.0** nas plantas com automação física. |

### 4.2. Hospedagem, Rede e Infraestrutura de Servidor (3 Possibilidades)
1. **Nuvem Corporativa Elis (Recomendado para produção oficial):** Hospedar dentro da conta oficial **Microsoft Azure ou AWS da Elis**, usando Web App / Container para o Frontend + FastAPI e **Azure Database for PostgreSQL** (com backup diário automático e rede privada/VPN).
2. **Servidor Interno / On-Premise via Docker:** Caso a política da matriz exija rodar dentro do data center interno da Elis, toda a aplicação (React + Python FastAPI + PostgreSQL) pode ser empacotada em um `docker-compose` em uma única máquina virtual Linux (4 vCPUs, 8 GB RAM atendem tranquilamente toda a Regional CNN).
3. **Cloud Serverless Gerenciada (Vercel + Supabase Pro):** Ideal para homologação rápida ou piloto isolado com custo próximo de US$ 25–45/mês, desde que aprovado por Segurança da Informação.

### 4.3. Segurança da Informação, Acessos e LGPD
- **SSO Corporativo (Microsoft Entra ID / Azure AD):** Substituir ou complementar o login por senha pelo login único `@elis.com` da empresa (MFA corporativo + bloqueio automático quando um colaborador sai da empresa).
- **Segurança de API e Segredos:** Domínio oficial (ex.: `datalytics.elis.com.br`) com certificado TLS/HTTPS, chaves guardadas em cofre corporativo (*Azure Key Vault*), limitação de requisições (*rate-limit* já implementado no `main.py`) e trilha de auditoria (*quem concluiu qual expedição e quando*).
- **Conformidade LGPD:** Risco baixíssimo porque os dados centrais são operacionais B2B (quilos de enxoval, horários de rotas, códigos de contratos). Basta validar com o DPO/Jurídico o uso de e-mail corporativo dos usuários e números corporativos para alertas.

### 4.4. Equipamentos no Chão de Fábrica (Por Unidade)
- **Para o Modo TV na Doca de Expedição:**
  - 1 TV de 43" a 55" + suporte de parede em local visível para produção e expedição;
  - 1 Mini-PC / Stick HDMI / Raspberry Pi configurado em **Modo Kiosk** (abre o navegador automaticamente em `/tv` ao ligar a energia, sem precisar de mouse/teclado);
  - Ponto de energia + sinal Wi-Fi corporativo estável ou cabo de rede Ethernet na doca.
- **Para Supervisores, Expedidores e Diretores:**
  - **Zero compra de computadores ou celulares novos** — o sistema é 100% web responsivo e roda nos PCs atuais da expedição, tablets e smartphones corporativos.
- **Importante sobre RFID e IoT (transparência com a Diretoria):**
  - Os módulos de **Rastreabilidade RFID** e **Eficiência de Máquinas (IoT)** já estão prontos no software, mas sua leitura automática em tempo real depende de a planta possuir **tags RFID no enxoval + portais leitores** e **sensores/CLP conectados**. Nas plantas que ainda não têm esse hardware, os módulos centrais (**Dashboard, Farol de Expedição, Eficiência 94%, Débito D-1, Custo Oculto, Histórico, Estoque, NPS e Modo TV**) funcionam **100% sem nenhum sensor físico adicional**!

### 4.5. Canal Oficial de Alertas (Evitando Bloqueios)
- **Atenção técnica importante:** Bibliotecas não-oficiais de WhatsApp Web (`whatsapp-web.js` via QR Code) servem bem para protótipo/hackathon, mas em produção corporativa podem desconectar ou sofrer bloqueio da Meta.
- **Caminhos reais recomendados para produção:**
  1. **Webhook Microsoft Teams + E-mail Corporativo (Custo R$ 0, imediato e 100% homologado pela TI):** cria-se um canal do Teams por planta (ex.: `#Alertas-Ananindeua`) e os alertas chegam no celular e PC dos gestores na hora.
  2. **API Oficial do WhatsApp Business (Meta Cloud API / Zenvia / Twilio):** número verificado da Elis com custo de centavos por alerta crítico disparado e 99,9% de estabilidade.

### 4.6. Governança, Pessoas e Sustentação (Eliminando o "Risco de 1 Pessoa Só")
- **Fase Piloto (Ananindeua):** Você (**Luiz Barbosa**) lidera o produto e os ajustes operacionais na planta piloto + **1 ponto focal da TI Corporativa** (infraestrutura/segurança).
- **Fase Rollout CNN & Brasil:**
  - Formalização do código no repositório oficial Git corporativo da TI Elis + documentação técnica;
  - **1 Multiplicador Operacional** nomeado por planta (líder de expedição ou analista de PCP), treinado em 2 horas para operar o painel e garantir a rotina diária;
  - Passagem formal (*Handover*) de sustentação N1/N2 para o time de TI na Fase 5, mantendo você na evolução estratégica do produto.

---

## 5. Cronograma Executivo de Implantação (~9 Meses)

| Fase | Período | Duração | Escopo Real | Marco |
| :--- | :--- | :---: | :--- | :--- |
| **0. Kick-off & Alinhamento TI** | Mês 1 | 4 sem | Aprovação do sponsor, alinhamento com InfoSec/TI, levantamento do baseline atual de **Ananindeua**. | ✅ Kick-off aprovado |
| **1. Fundação Corporativa** | Mês 2 | 4 sem | Provisionamento em nuvem Elis (ou Docker interno), SSO `@elis.com`, conector automático SharePoint/planilhas e alertas no MS Teams. | ✅ Ambiente homologado |
| **2. Piloto em Ananindeua (PA)** | Meses 2–3 | 6 sem | TV instalada na expedição de Ananindeua, uso real nos turnos, medição de redução de atrasos e rotas avulsas. | ✅ **Comitê Go/No-Go (Dia 60)** |
| **3. Rollout Regional CNN (15 plantas)** | Meses 4–5 | 8 sem | Onda CO/Norte (*Anápolis, Brasília 1, Brasília 2 - Acqua Flash, Cuiabá, Dourados, Palmas*) + Onda Nordeste (*Eusébio, Eusébio Confecção, Maceió, Natal, Paço do Lumiar, Paulista, Sauípe - MJO, Timon*). | ✅ **100% Regional CNN** |
| **4. Expansão Nacional Brasil** | Meses 6–8 | 13 sem | Implantação em ondas nas regionais Sul e Sudeste + Visão Consolidada Diretoria Brasil. | ✅ **100% Elis Brasil** |
| **5. Handover TI & Roadmap 4.0** | Mês 9 | 4 sem | Passagem para sustentação corporativa e início das integrações avançadas (RFID, balanças e portal MyElis). | 🏁 **Implantação Completa** |

---

## 6. Como Acessar e Rodar no Localhost

### Opção 1 — Acesso Imediato (ou com 1 Duplo Clique)
Deixei um inicializador automático na raiz do projeto: basta dar **duplo clique** em [`iniciar_local.bat`](iniciar_local.bat) e ele abrirá:
- **Sistema Datalytics (Frontend):** `http://localhost:5173/login`
- **Slides Interativos do Pitch:** `http://localhost:8090/pitch/index.html`
- **API Backend (se `.env` estiver configurado):** `http://localhost:3001/docs`

### Opção 2 — Passo a Passo Manual pelo Terminal (PowerShell / CMD)

**1. Rodar o Frontend (Tela de carregamento clara, Login MyElis, Idiomas PT/EN/FR):**
```powershell
cd Dataelytics-main\frontend
npm install
npm run dev
```
👉 Acesse no navegador: **`http://localhost:5173`**

**2. Rodar o Backend Python (para login real, dados do banco e IA Copilot localmente):**
1. Na pasta `Dataelytics-main\backend-python`, copie o arquivo `.env.example` para `.env` e preencha suas chaves `SUPABASE_URL` e `SUPABASE_ANON_KEY` (as mesmas usadas no deploy da Vercel) e opcionalmente `GEMINI_API_KEY`.
2. Execute:
```powershell
cd Dataelytics-main\backend-python
pip install -r requirements.txt
python -m uvicorn main:app --reload --port 3001
```
👉 Ao subir pela primeira vez com o Supabase conectado, o backend cria automaticamente os usuários iniciais de demonstração:
- **Gestor (acesso total aos 12 módulos):** `gestor@elis.com` · senha: `elis2026`
- **Expedidor (foco chão de fábrica):** `expedidor@elis.com` · senha: `elis2026`

**3. Abrir os Slides do Pitch no Navegador:**
```powershell
cd Dataelytics-main
python -m http.server 8090
```
👉 Acesse no navegador: **`http://localhost:8090/pitch/index.html`** *(pressione `F` para tela cheia no projetor da diretoria).*
