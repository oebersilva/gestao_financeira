# Modelagem do Banco de Dados (Fases 1 a 6)

O schema está sincronizado entre:
- **PostgreSQL / Supabase:** `supabase/migrations/20260101000000_initial_schema.sql`
- **IndexedDB / Dexie:** `src/data/db/dexieDb.ts`
- **Contratos TypeScript / Zod:** `src/domain/types.ts` e `src/domain/schemas.ts`

## Tabelas Provisionadas (13 entidades)

| Tabela | Finalidade | Precisão / Regras-chave |
| :--- | :--- | :--- |
| `user_settings` | Perfil do CFO, idade, meta de independência, inflação, rentabilidade, SWR e meta de reserva (3/6/12m) | `NUMERIC(18,2)` moeda, `NUMERIC(18,8)` taxas, `UNIQUE(user_id)` |
| `accounts` | Contas múltiplas com segregação obrigatória de finalidade | `purpose IN ('operational', 'emergency_reserve', 'retirement', 'goal')` |
| `credit_cards` | Cartões vinculados a conta pagadora (Fase 2) | `closing_day` e `due_day` entre 1 e 31 |
| `categories` | Categorias de receita e despesa | Flags `is_essential`, `is_tax`, `is_provision`, `income_subtype` |
| `recurrences` | Regras de receitas/despesas recorrentes | Frequências: semanal, mensal, trimestral, semestral, anual |
| `transactions` | Extrato, transferências, pagamentos de fatura e contas a pagar/receber | `gross_amount`, `tax_amount`, `provision_amount`, `import_hash` único para deduplicação, constraint garantindo `destination_account_id <> account_id` |
| `debts` | Empréstimos, financiamentos e parcelamentos (Fase 2) | `amortization_system IN ('PRICE','SAC','SAM','CUSTOM')`, `cet_annual` |
| `debt_installments` | Parcelas individuais e amortizações extraordinárias (Fase 2) | `is_extraordinary`, ligação com `transactions` |
| `investments` | Carteira patrimonial segregada por finalidade (Fase 3) | `purpose IN ('emergency_reserve','retirement','goal')`, `current_market_value` manual |
| `investment_movements` | Aportes, resgates, dividendos, JCP, taxas e IR (Fase 3) | `quantity` e `unit_price` em `NUMERIC(18,8)` |
| `milestones` | Marcos patrimoniais (R$ 10k, 50k, 100k, 250k, 500k, 1M+ e personalizados) (Fase 5) | `type`, `target_amount`, `purpose` |
| `simulation_scenarios` | Cenários salvos de Simulador, HP12C, Aposentadoria, Retiradas e Estresse (Fases 4–5) | `parameters JSONB`, `results JSONB` |
| `monthly_snapshots` | Histórico patrimonial plurianual consolidado | `UNIQUE(user_id, month)`, separa `operational_balance`, `emergency_reserve_total`, `retirement_invested_total`, `goal_invested_total`, `total_debt_balance`, `net_worth`, `passive_income` e `is_manual_override` |

## Política de Histórico Patrimonial (`monthly_snapshots`)

- Cada mês (`YYYY-MM`) possui no máximo um registro consolidado por workspace.
- Mutações em contas ou transações recalculam automaticamente o snapshot do mês afetado e do mês atual, **exceto** quando `is_manual_override = true` (fechamentos históricos cadastrados manualmente pelo usuário ficam protegidos contra sobrescrita).
- Permite acompanhar a evolução do patrimônio líquido, dívidas, investimentos por finalidade e renda passiva ao longo de múltiplos anos, mesmo antes do cadastro detalhado de todos os ativos/dívidas da Fase 2 e Fase 3.

## Segurança (RLS)

Todas as 13 tabelas no PostgreSQL possuem:
- `ALTER TABLE ... ENABLE ROW LEVEL SECURITY;`
- Políticas individuais de `SELECT`, `INSERT`, `UPDATE` e `DELETE` exigindo `auth.uid() = user_id`.
- Trigger `trg_<table>_updated_at` para auditoria automática de atualização.

## Evolução SaaS Multi-Tenant (`20260102000000_saas_evolution.sql`)

- **`deleted_at` + índice `(user_id, updated_at DESC)`** em todas as 13 tabelas para sincronização incremental offline/online entre dispositivos.
- **`subscriptions`**: planos (`free`, `pro`, `wealth`), status e campos de integração com Stripe/Asaas; leitura restrita ao próprio usuário (`SELECT`) e escritas reservadas a webhooks (`service_role`).
- **`audit_logs`**: registro de eventos críticos e conformidade LGPD com RLS por usuário.
