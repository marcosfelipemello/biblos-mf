# Biblos MF

Espaço de fé, leitura bíblica, estudos, devocionais, planos de leitura e hinário em formato PWA (Web + Mobile + Desktop).

- **Produção:** [https://biblos.devmf.com.br](https://biblos.devmf.com.br)
- **Stack:** React 19, Vite 7, Tailwind CSS v4, `vite-plugin-pwa`, Firebase (Auth, Firestore, Cloud Messaging) e Netlify Functions.

---

## Funcionalidades

- **Bíblia Sagrada offline (`src/data/bible.json`):** 66 livros, 1.189 capítulos, marcação/destaques sincronizados por conta, navegação por livro/capítulo/versículo, modo tela cheia no desktop e links inteligentes (`SmartText`) para entidades do Atlas.
- **Atlas Bíblico (`src/components/Atlas.jsx`):** 812 entidades (Personagens, Lugares, Parábolas, Símbolos, Artefatos e Termos & Grupos) sincronizadas no Firestore, busca textual na Bíblia completa com normalização de acentos e paginação de menções.
- **Devocional & Planos (`src/components/Devotionals.jsx`, `ReadingPlans.jsx`):**
  - **Pão Diário:** versículo e reflexão diários alinhados ao fuso de Brasília (`America/Sao_Paulo`).
  - **Plano da Salvação (30 dias):** jornada especial em 7 blocos (`src/data/planoSalvacao.js`) com texto bíblico embutido e lembrete diário às 19h.
  - **Plano para Casais (681 dias / 29 fases):** contas separadas com código de pareamento de 8 caracteres, progresso compartilhado, trilhas **Noivos** e **Casados**, reflexões do casal e notificação instantânea ao parceiro.
  - **8 Planos de Leitura individuais:** Evangelhos (30d), Provérbios (31d), Salmos (30d), Novo Testamento (90d), Cartas de Paulo (30d), Pentateuco (60d), Bíblia em 2 anos (730d) e Bíblia em 1 ano (365d).
  - **Favoritos:** lista de versículos destacados com leitura e remoção direta.
  - **Motivos de Oração** e **Meu Devocional (Diário):** privados por usuário no Firestore.
- **Hinário (`src/components/Hymnal.jsx`):** Harpa Cristã (640 hinos) e Cantor Cristão (581 hinos), carregados sob demanda e cacheados via PWA.
- **Discípulo Biblos (`src/components/BiblosChat.jsx`):** assistente de IA focado nas Escrituras via proxy serverless `/api/chat` (Groq), protegido por autenticação Firebase e rate-limit.
- **Notificações Web Push (`src/hooks/usePush.js`, `public/firebase-messaging-sw.js`):** suporte a Android, Desktop e iOS (PWA instalado na Tela de Início, iOS 16.4+), controle granular de preferências (Pão Diário, Plano Parado, Plano da Salvação e Plano de Casal), deep-link no clique e aviso em primeiro plano.

---

## Estrutura do Projeto

```text
├── firestore.rules               # Regras de segurança do Firestore (deployadas no projeto Firebase)
├── netlify.toml                  # Build, redirects (/api/*) e configuração do esbuild/firebase-admin
├── public/
│   ├── firebase-messaging-sw.js  # Service Worker dedicado ao FCM (escopo isolado do Workbox)
│   └── pwa-*.png / favicon.svg   # Ícones PWA e iOS
├── netlify/
│   ├── functions/
│   │   ├── chat.js               # Proxy Groq autenticado (/api/chat)
│   │   ├── avisar-par.js         # Push instantâneo ao cônjuge (/api/avisar-par)
│   │   ├── pao-diario.js         # Cron 0 12 * * * (09h Brasília)
│   │   ├── plano-parado.js       # Cron 0 22 * * * (19h Brasília)
│   │   ├── salvacao-do-dia.js    # Cron 0 22 * * * (19h Brasília)
│   │   ├── casal-do-dia.js       # Cron 0 23 * * * (20h Brasília)
│   │   └── push-teste.js         # Diagnóstico/disparo manual protegido por PUSH_TEST_SECRET
│   └── lib/                      # Lógica compartilhada (auth, push, regras de disparo)
├── src/
│   ├── components/               # Telas e componentes React
│   ├── config/firebase.js        # Configuração pública do cliente Firebase + chave VAPID pública
│   ├── context/AuthContext.jsx   # Sessão Firebase Auth compartilhada (Google + visitante)
│   ├── data/                     # Bíblia, hinários, planos, Pão Diário e Base de Conhecimento
│   └── hooks/                    # Hooks de dados, Auth, Push, Chat, Casal e Planos
└── test_*.js                     # Suítes de validação de integridade (Node nativo)
```

---

## Modelo de Dados e Segurança (Firestore)

- `entities/{entityId}`: leitura pública; escrita restrita a contas com custom claim `admin: true` (via Painel Admin).
- `users/{uid}`: perfil, vínculo de casal (`coupleId`) e preferências/marcadores de notificação (`notif`). Acesso restrito ao próprio usuário autenticado (visitantes anônimos bloqueados).
  - `users/{uid}/journal/{entryId}` — título `< 200` chars, conteúdo `< 50.000` chars (validado em `create` e `update`).
  - `users/{uid}/prayers/{prayerId}` — texto `< 10.000` chars, status `active | answered` (validado em `create` e `update`).
  - `users/{uid}/highlights/{highlightId}` — versículos destacados.
  - `users/{uid}/planProgress/{planId}` — progresso dos planos individuais e do Plano da Salvação.
  - `users/{uid}/pushTokens/{token}` — um documento por aparelho registrado para Web Push.
- `couples/{codigo}`: `get` liberado para contas autenticadas enquanto houver vaga (`members.size() < 2`), `list` restrito a membros, `update` restrito aos campos do próprio usuário ou `restart` validado; `delete` bloqueado.

---

## Variáveis de Ambiente (Netlify)

Configuradas exclusivamente no painel do Netlify (nunca versionadas no Git):

| Variável | Uso |
|---|---|
| `FIREBASE_SERVICE_ACCOUNT` | JSON da conta de serviço Firebase para envio de push e leitura/gravação nas Netlify Functions |
| `PUSH_TEST_SECRET` | Segredo do cabeçalho `x-push-secret` para diagnóstico via `push-teste` |
| `GROQ_API_KEY` | Chave da API Groq usada pelo proxy `/api/chat` (Discípulo Biblos) |
| `GROQ_MODEL` | *(Opcional)* Modelo Groq (padrão: `llama-3.3-70b-versatile`) |

---

## Desenvolvimento, Testes e Deploy

```bash
# Instalar dependências
npm install

# Rodar localmente
npm run dev

# Conferir lint e build de produção
npm run lint
npm run build

# Executar todas as suítes de verificação
for t in test_*.js; do node "$t"; done
```

### Suítes de teste (`test_*.js`)
- `test_bible_nav.js`: valida os 66 livros e 1.189 capítulos em `bible.json`.
- `test_reading_plans.js`: valida a distribuição de capítulos dos 8 planos individuais.
- `test_couples_plan.js`: valida as 29 fases (681 dias) e ambas as trilhas (`casados` e `noivos`).
- `test_plano_salvacao.js`: valida os 30 dias, 7 blocos e 142 referências bíblicas do Plano da Salvação.
- `test_push_decisao.js`: valida a tabela de decisão do lembrete noturno para casais.
- `test_salvacao_do_dia.js`: valida as regras de disparo e fuso horário de Brasília do Plano da Salvação.
- `test_audit_fixes.js`: valida integridade da `knowledgeBase` (sem duplicatas/regex inválidas/refs quebradas), fuso do Pão Diário e bloqueios de autenticação/validação das Functions.

### Deploy
- **Frontend + Netlify Functions:** deploy via Netlify CLI no site `biblos-mf` (`netlify deploy --prod --build`), respeitando `external_node_modules = ["firebase-admin"]` em `netlify.toml`.
- **Regras do Firestore:** publicadas a partir de `firestore.rules` no projeto Firebase `banco-de-dados---dho`.
- **Base do Atlas (`entities`):** sincronizada sem janela vazia pelo Painel Admin (ou via Admin SDK com upsert + remoção de obsoletos).
