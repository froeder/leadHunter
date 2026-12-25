# LeadHunter

Radar próprio de prospecção local com **scraper de Google Maps (Playwright)**, **auditoria técnica de sites e sinais de automação**, **scoring configurável**, **insights comerciais via OmniRoute** e **Mini-CRM** — empacotado em um único container Docker para rodar no **Coolify** com acesso privado via **Tailscale**.

## O que ele faz

1. **Coleta genérica no Google Maps**: pesquise qualquer nicho e cidade (ex.: `clínica odontológica` em `Presidente Prudente, SP`), com deduplicação automática, fila única para poupar RAM, progresso em tempo real (SSE) e coleta opcional de avaliações recentes.
2. **Auditoria automática (Sites + Sinais de Automação)**:
   - Classifica entre *Sem site*, *Só rede social/link de bio* (Instagram, Linktree, WhatsApp), *Agregador* (iFood, Anota AI, Wix gratuito) e *Site próprio*.
   - Em sites próprios, verifica: status HTTP, HTTPS/SSL, responsividade mobile, TTFB, botão de WhatsApp, formulários, sistemas de agendamento, Meta Pixel/Google Analytics, chat widget, tecnologias, ano de copyright, e-mails/redes sociais e (opcionalmente) **Google PageSpeed Insights**.
   - Nas avaliações coletadas, detecta sinais de dor ligados a automação (*demora no WhatsApp*, *telefone não atende*, *fricção no agendamento*, *dono não responde reviews*).
3. **Score Determinístico (0–100)** + **Classificação de Oportunidade** (`Criação de Site`, `Redesign + Conversão`, `Automação / WhatsApp`, `Site + Automação`, `Presença Local`).
4. **Insights Comerciais via OmniRoute (IA Local)**: conecta no seu OmniRoute (OpenAI-compatible `/v1/models` e `/v1/chat/completions`), lista os modelos disponíveis direto na UI e gera diagnóstico, dores, pontos fortes, ângulo comercial, mensagem pronta para WhatsApp e roteiro presencial/ligação.
5. **Mini-CRM + Exportação CSV**: status de funil (`Novo → Analisado → Contatado → Respondeu → Reunião → Proposta → Fechado`), follow-ups, anotações, inclusão manual de leads e exportação CSV UTF-8.

---

## Desenvolvimento local

Requisitos: **Node.js 22.14+ / 24+** (usa `node:sqlite` nativo, sem compilação C++).

```bash
npm install
npx playwright install chromium
npm run dev
```

- Frontend (Vite): `http://localhost:5173`
- Backend (Fastify): `http://localhost:3001`

### Testes e build

```bash
npm test
npm run typecheck
npm run build
```

---

## Deploy no Coolify + Acesso via Tailscale + OmniRoute

### 1. Subir no Coolify
1. Faça push desta pasta para um repositório Git (GitHub/Gitea/etc.).
2. No Coolify, crie um novo recurso apontando para o repositório:
   - **Build Pack:** `Dockerfile` (ou `Docker Compose` usando o `docker-compose.yml` já incluído).
   - **Porta do container:** `3001`.
   - **Volume persistente (obrigatório para não perder seus leads):**
     - Destination Path: `/app/data`
   - **Memória compartilhada (recomendado para Chromium):** se usar `docker-compose.yml`, já está configurado `shm_size: "1gb"`. Se usar `Dockerfile` direto, adicione `--shm-size=1g` em *Custom Docker Run Options* no Coolify.
3. Configure as variáveis de ambiente (todas também podem ser ajustadas depois na aba **Configurações** do painel):
   - `DATA_DIR=/app/data`
   - `LLM_BASE_URL=http://<IP-TAILSCALE-DO-SEU-SERVIDOR-CASA>:20128/v1`
   - `LLM_API_KEY=` *(opcional, conforme sua config do OmniRoute)*
   - `LLM_MODEL=` *(opcional — você pode escolher no dropdown dentro do painel)*
   - `APP_PASSWORD=` *(opcional — deixe vazio se só você acessa via Tailscale)*

### 2. Acesso privado via Tailscale (sem expor na internet)
- Se a VPS do Coolify está na sua **Tailnet**:
  - Não configure domínio público no Coolify (deixe o campo *Domains* vazio).
  - Em *Ports Mappings* no Coolify, mapeie `3001:3001` (ou `<IP-TAILSCALE-DA-VPS>:3001:3001` para restringir o bind somente à interface Tailscale).
  - Acesse pelo navegador do PC ou celular em `http://<IP-TAILSCALE-DA-VPS>:3001` (ou via MagicDNS, ex.: `http://vps-coolify:3001`).

### 3. Conectando ao OmniRoute rodando em casa
- Como o container do LeadHunter na VPS precisa alcançar o **OmniRoute** no seu servidor de casa:
  1. Garanta que tanto a VPS (Coolify) quanto o servidor de casa estejam na mesma **Tailnet** do Tailscale.
  2. Garanta que o OmniRoute em casa escute em `0.0.0.0:20128` (ou no IP Tailscale da máquina de casa) e libere a porta `20128` no firewall local para a interface `tailscale0`.
  3. No LeadHunter, abra **Configurações → OmniRoute**, informe `http://<IP-TAILSCALE-CASA>:20128/v1` e clique em **Testar conexão** e **Carregar modelos**.
