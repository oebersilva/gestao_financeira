# Arquitetura — Personal Finance Intelligence (PFI)

> **Propósito central:** ajudar o usuário a organizar seu dinheiro, eliminar dívidas, construir patrimônio, gerar renda passiva e conquistar independência financeira.

## 1. Visão em Camadas

A aplicação segue uma arquitetura modular em 4 camadas estritas, garantindo que a lógica matemática e contábil seja 100% independente da interface React:

```text
src/
├── domain/              # Contratos TypeScript (13 entidades), schemas Zod e defaults brasileiros
├── engine/              # Motor matemático e contábil PURO (zero React, zero DOM, zero Dexie)
│   ├── money.ts         # Precisão decimal (decimal.js), arredondamento ROUND_HALF_UP e BRL
│   ├── rates.ts         # Conversão de taxas (252/365/mensal/anual) e Equação de Fisher
│   └── accounting.ts    # Consolidação contábil, cestas patrimoniais, snapshots e recorrências
├── data/
│   ├── db/dexieDb.ts    # IndexedDB isolado fisicamente (pfi_real_v1 vs pfi_demo_v1)
│   ├── seed/demoData.ts # Conjunto fictício de 12 meses (carregado apenas no modo Demo)
│   └── repositories/    # Interface FinanceRepository + adapter Dexie + bridge Supabase
├── stores/              # Estado global Zustand (modo Real/Demo, tema, período e CRUD)
├── components/          # Design System fintech (Dark/Light, KPI cards, modais, AppShell)
└── modules/             # Módulos funcionais por rota (Dashboard, Movimentações, Configurações...)
```

## 2. Regras Arquiteturais Inegociáveis

1. **Motor Financeiro Independente (`src/engine/`)**:
   - Utiliza `decimal.js` (28 dígitos de precisão, `ROUND_HALF_UP`) para evitar erros de ponto flutuante (`0.1 + 0.2 !== 0.3`).
   - Será reutilizado integralmente pela HP12C virtual (Fase 4), Simulador Genérico (Fase 4), Dívidas (Fase 2), Investimentos (Fase 3) e Liberdade Financeira (Fase 5).
2. **Integridade Contábil (Anti-Distorção)**:
   - Transferências entre contas próprias (`transfer`) ajustam os saldos de origem e destino, mas **nunca** entram em receitas ou despesas.
   - Pagamentos de fatura de cartão (`card_payment`) debitam a conta pagadora sem duplicar as despesas individuais do cartão.
   - Receitas aceitam detalhamento explícito de **Renda Bruta**, **Impostos** e **Provisões**, preservando a **Renda Líquida Disponível**.
3. **Separação Patrimonial por Finalidade**:
   - `operational`: liquidez do dia a dia (contas correntes e dinheiro).
   - `emergency_reserve`: reserva de emergência (segregada da aposentadoria).
   - `retirement`: patrimônio destinado à independência financeira / aposentadoria.
   - `goal`: patrimônio destinado a outros objetivos de curto/médio prazo.
4. **Isolamento Real vs. Demonstração**:
   - Dois bancos IndexedDB fisicamente separados (`pfi_real_v1` e `pfi_demo_v1`).
   - O modo Real inicia limpo (apenas configurações, categorias padrão e marcos).
   - O modo Demonstração exibe banner de aviso âmbar persistente e permite restauração rápida.
5. **Renda Passiva Sustentável Conservadora**:
   - Para evitar que um rendimento extraordinário de um único mês distorça o Índice de Liberdade Financeira (ILF), `computeSustainablePassiveIncome` analisa os últimos 12 meses, dilui históricos muito curtos (< 3 meses) por 12 e aplica teto de 2× a mediana dos meses positivos antes de calcular a média móvel.

## 3. Persistência Dual-Mode & Segurança

- **Local-First (ativo na Fase 1)**: `Dexie.js` (IndexedDB) com persistência real offline, suporte a backup/restauração JSON validado por Zod e PWA instalável (`vite-plugin-pwa`).
- **Supabase Cloud (schema pronto)**: migração SQL completa em `supabase/migrations/20260101000000_initial_schema.sql` com `NUMERIC(18,2)` para moeda, `NUMERIC(18,8)` para taxas/cotas, triggers `updated_at` e **Row Level Security (RLS)** estrito (`auth.uid() = user_id`) em todas as 13 tabelas. Ativação via `.env` (`VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`).

## 4. Referências Visuais

- A imagem de referência fornecida para a HP12C virtual está preservada em `docs/references/hp12c-reference.jpg` para uso fiel na **Fase 4**.
