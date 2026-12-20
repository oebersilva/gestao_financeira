# Personal Finance Intelligence (PFI)

Plataforma completa de gestão financeira pessoal, investimentos e independência financeira — **arquitetura SaaS escalável por baixo do capô e experiência simples no dia a dia**.

> **Propósito central:** ajudar o usuário a organizar o dinheiro, eliminar dívidas, construir patrimônio, gerar renda passiva e conquistar liberdade financeira.

## Módulos Principais (7/7 ativos)

1. **Dashboard (`/`)** — 10 KPIs reais, 6 gráficos interativos, filtros de período, card *"Seu próximo passo"*, **Painel de Inteligência Financeira** e histórico patrimonial mensal plurianual.
2. **Movimentações (`/movimentacoes`)** — Extrato (renda bruta, impostos, provisões e líquida), Contas a Pagar/Receber, Contas & Transferências sem dupla contagem, Cartões de Crédito & Faturas, Fluxo de Caixa Projetado (3/6/12m), Recorrências idempotentes e Importação CSV/Excel com deduplicação.
3. **Dívidas & Reserva (`/dividas`)** — Sistemas PRICE, SAC, SAM e CUSTOM, CET, amortização extraordinária (*reduzir prazo* vs. *reduzir parcela*), quitação antecipada, comparador **Avalanche vs. Bola de Neve** e módulo dedicado de **Reserva de Emergência** (3/6/12 meses, separada da aposentadoria).
4. **Investimentos (`/investimentos`)** — Carteira segregada por finalidade (*Aposentadoria*, *Reserva*, *Outros Objetivos*), atualização manual transparente (nunca inventa cotações), aportes/resgates/proventos vinculados à renda passiva, rentabilidade nominal e real (Equação de Fisher), alocação, escada de liquidez e vencimentos.
5. **Calculadora Financeira (`/calculadora`)** — **HP12C Virtual** fiel à imagem de referência (RPN completo, `f` laranja, `g` azul, TVM, `NPV`, `IRR`, `AMORT`, **auto-paisagem no mobile**) + **Simulador Genérico** (4 modalidades, até 5 cenários comparativos e envio direto para HP12C).
6. **Liberdade Financeira (`/liberdade`)** — Painel & **Índice de Liberdade Financeira (ILF) sustentável**, Calculadora de Aposentadoria (nominal vs. poder de compra real), Simulador de Retiradas até 100–115 anos (Fixa, Inflação, Percentual), **7 Testes de Estresse** e Marcos Patrimoniais.
7. **Relatórios (`/relatorios`)** — 9 relatórios exportáveis em **Excel (`.xlsx`)** e **PDF executivo**, além de pacote completo multi-aba e backup JSON.

## Scripts Disponíveis

```powershell
npm run dev        # Inicia servidor local em http://localhost:5185/
npm run typecheck  # Verifica tipos TypeScript (strict)
npm test           # Executa suíte completa de testes automatizados (Vitest)
npm run build      # Gera build de produção otimizado com code-splitting + PWA
```

## Arquitetura & Documentação

- [ARCHITECTURE.md](docs/ARCHITECTURE.md) — camadas, motor financeiro puro (`decimal.js`), regras contábeis e isolamento Real vs. Demo.
- [DATABASE.md](docs/DATABASE.md) — schema PostgreSQL/Supabase com RLS + evolução SaaS (`deleted_at`, `subscriptions`, `audit_logs`).
- Migrações SQL: `supabase/migrations/20260101000000_initial_schema.sql` e `supabase/migrations/20260102000000_saas_evolution.sql`.
- Relatórios por fase: `docs/PHASE_1_REPORT.md` até `docs/PHASE_6_REPORT.md`.

## Ativação Futura de Supabase Cloud (SaaS Multi-Dispositivo)

Crie um arquivo `.env` a partir de `.env.example` e informe:
```env
VITE_SUPABASE_URL=https://seu-projeto.supabase.co
VITE_SUPABASE_ANON_KEY=sua-chave-anon
```
Sem essas variáveis, a plataforma opera normalmente em modo **Local-First (IndexedDB)** com isolamento físico entre **Dados Reais** e **Demonstração**.
