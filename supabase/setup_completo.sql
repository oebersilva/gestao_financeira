-- =============================================================================
-- Personal Finance Intelligence (PFI) — Setup Completo do Banco (1 clique)
-- =============================================================================
-- COMO EXECUTAR NO SUPABASE:
--   1. Acesse seu projeto no painel do Supabase (https://supabase.com/dashboard)
--   2. No menu lateral, clique em "SQL Editor" -> "New query"
--   3. Cole todo o conteúdo deste arquivo e clique em "Run"
--
-- Seguro para reexecutar (idempotente). Prefixo descritivo: gestao_fin_*
-- Inclui:
--   - 13 tabelas financeiras (gestao_fin_*) com NUMERIC(18,2)/(18,8) e RLS
--   - Triggers automáticos de updated_at (gestao_fin_set_updated_at)
--   - Soft-delete (deleted_at) e índices de sincronização incremental
--   - 2 tabelas SaaS: gestao_fin_subscriptions e gestao_fin_audit_logs
--   - Comentários descritivos (COMMENT ON TABLE) visíveis no Table Editor
-- =============================================================================

-- =============================================================================
-- Personal Finance Intelligence (PFI) — Schema Inicial Completo (Fases 1 a 6)
-- Banco alvo: PostgreSQL / Supabase
-- Precisão monetária: NUMERIC(18, 2) | Taxas/Cotas: NUMERIC(18, 8)
-- Segurança: Row Level Security (RLS) obrigatório em todas as tabelas
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Trigger utilitário para manter updated_at sempre atualizado
CREATE OR REPLACE FUNCTION public.gestao_fin_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 1. gestao_fin_user_settings — Perfil financeiro e parâmetros de independência
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gestao_fin_user_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL DEFAULT 'Usuário',
  currency TEXT NOT NULL DEFAULT 'BRL',
  current_age INTEGER NOT NULL DEFAULT 32 CHECK (current_age BETWEEN 14 AND 110),
  target_independence_age INTEGER NOT NULL DEFAULT 55 CHECK (target_independence_age BETWEEN 18 AND 110),
  life_expectancy_age INTEGER NOT NULL DEFAULT 100 CHECK (life_expectancy_age BETWEEN 50 AND 120),
  desired_retirement_monthly_income NUMERIC(18, 2) NOT NULL DEFAULT 10000.00 CHECK (desired_retirement_monthly_income >= 0),
  estimated_social_security_monthly NUMERIC(18, 2) NOT NULL DEFAULT 0.00 CHECK (estimated_social_security_monthly >= 0),
  expected_annual_nominal_return NUMERIC(18, 8) NOT NULL DEFAULT 0.10000000 CHECK (expected_annual_nominal_return > -1),
  expected_annual_inflation NUMERIC(18, 8) NOT NULL DEFAULT 0.04500000 CHECK (expected_annual_inflation > -1),
  safe_withdrawal_rate_annual NUMERIC(18, 8) NOT NULL DEFAULT 0.04000000 CHECK (safe_withdrawal_rate_annual > 0),
  emergency_reserve_months INTEGER NOT NULL DEFAULT 6 CHECK (emergency_reserve_months IN (3, 6, 12)),
  theme TEXT NOT NULL DEFAULT 'dark' CHECK (theme IN ('dark', 'light')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id)
);
COMMENT ON TABLE public.gestao_fin_user_settings IS 'Gestão Financeira (PFI) — Perfil financeiro e parâmetros de independência';

-- -----------------------------------------------------------------------------
-- 2. gestao_fin_accounts — Contas múltiplas com separação de finalidade patrimonial
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gestao_fin_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  institution TEXT,
  type TEXT NOT NULL CHECK (type IN ('checking', 'savings', 'brokerage', 'cash', 'digital_wallet', 'other')),
  purpose TEXT NOT NULL CHECK (purpose IN ('operational', 'emergency_reserve', 'retirement', 'goal')),
  initial_balance NUMERIC(18, 2) NOT NULL DEFAULT 0.00,
  color TEXT NOT NULL DEFAULT '#3B82F6',
  archived BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_gestao_fin_accounts_user_purpose ON public.gestao_fin_accounts(user_id, purpose);
COMMENT ON TABLE public.gestao_fin_accounts IS 'Gestão Financeira (PFI) — Contas bancárias e carteiras segregadas por finalidade';

-- -----------------------------------------------------------------------------
-- 3. gestao_fin_credit_cards — Cartões vinculados a conta pagadora
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gestao_fin_credit_cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  brand TEXT,
  payment_account_id UUID NOT NULL REFERENCES public.gestao_fin_accounts(id) ON DELETE RESTRICT,
  limit_amount NUMERIC(18, 2) NOT NULL DEFAULT 0.00 CHECK (limit_amount >= 0),
  closing_day INTEGER NOT NULL CHECK (closing_day BETWEEN 1 AND 31),
  due_day INTEGER NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  color TEXT NOT NULL DEFAULT '#6366F1',
  archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
COMMENT ON TABLE public.gestao_fin_credit_cards IS 'Gestão Financeira (PFI) — Cartões de crédito vinculados a conta pagadora';

-- -----------------------------------------------------------------------------
-- 4. gestao_fin_categories — Categorias de receita e despesa
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gestao_fin_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
  income_subtype TEXT CHECK (income_subtype IN ('salary', 'pro_labore', 'service', 'extra', 'yield', 'other')),
  is_essential BOOLEAN NOT NULL DEFAULT FALSE,
  is_tax BOOLEAN NOT NULL DEFAULT FALSE,
  is_provision BOOLEAN NOT NULL DEFAULT FALSE,
  color TEXT NOT NULL DEFAULT '#64748B',
  icon TEXT NOT NULL DEFAULT 'Tag',
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_gestao_fin_categories_user_type ON public.gestao_fin_categories(user_id, type);
COMMENT ON TABLE public.gestao_fin_categories IS 'Gestão Financeira (PFI) — Categorias de receitas e despesas';

-- -----------------------------------------------------------------------------
-- 5. gestao_fin_recurrences — Regras de recorrência (contas fixas / salários)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gestao_fin_recurrences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
  amount NUMERIC(18, 2) NOT NULL CHECK (amount > 0),
  gross_amount NUMERIC(18, 2) CHECK (gross_amount IS NULL OR gross_amount >= 0),
  tax_amount NUMERIC(18, 2) CHECK (tax_amount IS NULL OR tax_amount >= 0),
  provision_amount NUMERIC(18, 2) CHECK (provision_amount IS NULL OR provision_amount >= 0),
  frequency TEXT NOT NULL CHECK (frequency IN ('weekly', 'monthly', 'quarterly', 'semiannual', 'annual')),
  day_of_month INTEGER NOT NULL CHECK (day_of_month BETWEEN 1 AND 31),
  account_id UUID NOT NULL REFERENCES public.gestao_fin_accounts(id) ON DELETE RESTRICT,
  category_id UUID NOT NULL REFERENCES public.gestao_fin_categories(id) ON DELETE RESTRICT,
  start_date DATE NOT NULL,
  end_date DATE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
COMMENT ON TABLE public.gestao_fin_recurrences IS 'Gestão Financeira (PFI) — Regras de receitas e despesas recorrentes';

-- -----------------------------------------------------------------------------
-- 6. gestao_fin_debts — Dívidas, empréstimos e financiamentos
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gestao_fin_debts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  creditor TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('loan', 'financing', 'personal', 'installment', 'credit_card', 'other')),
  original_amount NUMERIC(18, 2) NOT NULL CHECK (original_amount >= 0),
  current_balance NUMERIC(18, 2) NOT NULL CHECK (current_balance >= 0),
  nominal_interest_rate_monthly NUMERIC(18, 8) NOT NULL DEFAULT 0,
  cet_annual NUMERIC(18, 8),
  amortization_system TEXT NOT NULL CHECK (amortization_system IN ('PRICE', 'SAC', 'SAM', 'CUSTOM')),
  total_installments INTEGER NOT NULL CHECK (total_installments >= 0),
  paid_installments INTEGER NOT NULL DEFAULT 0 CHECK (paid_installments >= 0),
  installment_amount NUMERIC(18, 2),
  start_date DATE NOT NULL,
  first_due_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paid_off', 'renegotiated')),
  linked_account_id UUID REFERENCES public.gestao_fin_accounts(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_gestao_fin_debts_user_status ON public.gestao_fin_debts(user_id, status);
COMMENT ON TABLE public.gestao_fin_debts IS 'Gestão Financeira (PFI) — Dívidas, empréstimos e financiamentos';

-- -----------------------------------------------------------------------------
-- 7. gestao_fin_transactions — Movimentações, transferências e pagamentos de fatura
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gestao_fin_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('income', 'expense', 'transfer', 'card_payment')),
  status TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'pending', 'scheduled', 'cancelled')),
  amount NUMERIC(18, 2) NOT NULL CHECK (amount > 0),
  gross_amount NUMERIC(18, 2) CHECK (gross_amount IS NULL OR gross_amount >= 0),
  tax_amount NUMERIC(18, 2) CHECK (tax_amount IS NULL OR tax_amount >= 0),
  provision_amount NUMERIC(18, 2) CHECK (provision_amount IS NULL OR provision_amount >= 0),
  date DATE NOT NULL,
  due_date DATE,
  paid_at DATE,
  account_id UUID NOT NULL REFERENCES public.gestao_fin_accounts(id) ON DELETE RESTRICT,
  destination_account_id UUID REFERENCES public.gestao_fin_accounts(id) ON DELETE RESTRICT,
  credit_card_id UUID REFERENCES public.gestao_fin_credit_cards(id) ON DELETE SET NULL,
  invoice_month TEXT CHECK (invoice_month IS NULL OR invoice_month ~ '^\d{4}-\d{2}$'),
  category_id UUID REFERENCES public.gestao_fin_categories(id) ON DELETE SET NULL,
  recurrence_id UUID REFERENCES public.gestao_fin_recurrences(id) ON DELETE SET NULL,
  debt_installment_id UUID,
  competence_month TEXT CHECK (competence_month IS NULL OR competence_month ~ '^\d{4}-\d{2}$'),
  import_hash TEXT,
  tags TEXT[] DEFAULT '{}',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_transfer_distinct_accounts CHECK (
    type <> 'transfer' OR (destination_account_id IS NOT NULL AND destination_account_id <> account_id)
  )
);
CREATE INDEX IF NOT EXISTS idx_gestao_fin_transactions_user_date ON public.gestao_fin_transactions(user_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_gestao_fin_transactions_user_type_status ON public.gestao_fin_transactions(user_id, type, status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_gestao_fin_transactions_import_hash ON public.gestao_fin_transactions(user_id, import_hash) WHERE import_hash IS NOT NULL;
COMMENT ON TABLE public.gestao_fin_transactions IS 'Gestão Financeira (PFI) — Extrato, transferências e pagamentos de fatura';

-- -----------------------------------------------------------------------------
-- 8. gestao_fin_debt_installments — Parcelas e histórico de amortizações
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gestao_fin_debt_installments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  debt_id UUID NOT NULL REFERENCES public.gestao_fin_debts(id) ON DELETE CASCADE,
  installment_number INTEGER NOT NULL CHECK (installment_number >= 1),
  due_date DATE NOT NULL,
  paid_at DATE,
  principal_amount NUMERIC(18, 2) NOT NULL DEFAULT 0.00,
  interest_amount NUMERIC(18, 2) NOT NULL DEFAULT 0.00,
  fee_amount NUMERIC(18, 2) NOT NULL DEFAULT 0.00,
  total_amount NUMERIC(18, 2) NOT NULL DEFAULT 0.00,
  remaining_balance_after NUMERIC(18, 2) NOT NULL DEFAULT 0.00,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('paid', 'pending', 'overdue')),
  is_extraordinary BOOLEAN NOT NULL DEFAULT FALSE,
  transaction_id UUID REFERENCES public.gestao_fin_transactions(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_gestao_fin_debt_installments_debt ON public.gestao_fin_debt_installments(debt_id, installment_number);
COMMENT ON TABLE public.gestao_fin_debt_installments IS 'Gestão Financeira (PFI) — Parcelas e amortizações extraordinárias de dívidas';

-- -----------------------------------------------------------------------------
-- 9. gestao_fin_investments — Carteira patrimonial segregada por finalidade
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gestao_fin_investments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  ticker TEXT,
  asset_class TEXT NOT NULL CHECK (asset_class IN ('tesouro_direto', 'cdb', 'lci', 'lca', 'fund', 'stock', 'etf', 'fii', 'crypto', 'other')),
  purpose TEXT NOT NULL CHECK (purpose IN ('emergency_reserve', 'retirement', 'goal')),
  institution TEXT,
  account_id UUID REFERENCES public.gestao_fin_accounts(id) ON DELETE SET NULL,
  liquidity TEXT NOT NULL CHECK (liquidity IN ('daily', 'd1', 'd30', 'maturity', 'low')),
  indexer TEXT,
  contracted_rate NUMERIC(18, 8),
  maturity_date DATE,
  quantity NUMERIC(18, 8) NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  average_cost NUMERIC(18, 8) NOT NULL DEFAULT 0 CHECK (average_cost >= 0),
  current_market_value NUMERIC(18, 2) NOT NULL DEFAULT 0.00 CHECK (current_market_value >= 0),
  total_contributed NUMERIC(18, 2) NOT NULL DEFAULT 0.00 CHECK (total_contributed >= 0),
  total_redeemed NUMERIC(18, 2) NOT NULL DEFAULT 0.00 CHECK (total_redeemed >= 0),
  total_dividends_received NUMERIC(18, 2) NOT NULL DEFAULT 0.00 CHECK (total_dividends_received >= 0),
  price_updated_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_gestao_fin_investments_user_purpose ON public.gestao_fin_investments(user_id, purpose);
COMMENT ON TABLE public.gestao_fin_investments IS 'Gestão Financeira (PFI) — Carteira de investimentos segregada por finalidade';

-- -----------------------------------------------------------------------------
-- 10. gestao_fin_investment_movements — Aportes, resgates, dividendos, taxas e IR
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gestao_fin_investment_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  investment_id UUID NOT NULL REFERENCES public.gestao_fin_investments(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('contribution', 'redemption', 'dividend', 'jcp', 'interest', 'fee', 'tax', 'split', 'adjustment')),
  date DATE NOT NULL,
  quantity NUMERIC(18, 8),
  unit_price NUMERIC(18, 8),
  gross_amount NUMERIC(18, 2) NOT NULL,
  fee_amount NUMERIC(18, 2) NOT NULL DEFAULT 0.00,
  tax_amount NUMERIC(18, 2) NOT NULL DEFAULT 0.00,
  net_amount NUMERIC(18, 2) NOT NULL,
  linked_account_id UUID REFERENCES public.gestao_fin_accounts(id) ON DELETE SET NULL,
  linked_transaction_id UUID REFERENCES public.gestao_fin_transactions(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_gestao_fin_inv_mov_inv_date ON public.gestao_fin_investment_movements(investment_id, date DESC);
COMMENT ON TABLE public.gestao_fin_investment_movements IS 'Gestão Financeira (PFI) — Aportes, resgates, dividendos, JCP, taxas e IR';

-- -----------------------------------------------------------------------------
-- 11. gestao_fin_milestones — Marcos patrimoniais (R$ 10k, 50k, 100k, 250k, 500k, 1M+)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gestao_fin_milestones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('net_worth', 'invested', 'emergency_reserve', 'passive_income', 'custom')),
  target_amount NUMERIC(18, 2) NOT NULL CHECK (target_amount > 0),
  current_amount_override NUMERIC(18, 2),
  target_date DATE,
  purpose TEXT CHECK (purpose IS NULL OR purpose IN ('emergency_reserve', 'retirement', 'goal')),
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  achieved_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
COMMENT ON TABLE public.gestao_fin_milestones IS 'Gestão Financeira (PFI) — Marcos e metas patrimoniais';

-- -----------------------------------------------------------------------------
-- 12. gestao_fin_simulation_scenarios — Cenários salvos (Simulador, HP12C, Aposentadoria, Estresse)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gestao_fin_simulation_scenarios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tool TEXT NOT NULL CHECK (tool IN ('investment_simulator', 'retirement', 'withdrawal', 'stress_test', 'debt_strategy', 'hp12c_snapshot')),
  name TEXT NOT NULL,
  description TEXT,
  parameters JSONB NOT NULL DEFAULT '{}'::jsonb,
  results JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_baseline BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_gestao_fin_scenarios_user_tool ON public.gestao_fin_simulation_scenarios(user_id, tool);
COMMENT ON TABLE public.gestao_fin_simulation_scenarios IS 'Gestão Financeira (PFI) — Cenários salvos de simulações financeiras';

-- -----------------------------------------------------------------------------
-- 13. gestao_fin_monthly_snapshots — Histórico patrimonial plurianual consolidado
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gestao_fin_monthly_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  month TEXT NOT NULL CHECK (month ~ '^\d{4}-\d{2}$'),
  operational_balance NUMERIC(18, 2) NOT NULL DEFAULT 0.00,
  emergency_reserve_total NUMERIC(18, 2) NOT NULL DEFAULT 0.00,
  retirement_invested_total NUMERIC(18, 2) NOT NULL DEFAULT 0.00,
  goal_invested_total NUMERIC(18, 2) NOT NULL DEFAULT 0.00,
  invested_total NUMERIC(18, 2) NOT NULL DEFAULT 0.00,
  total_debt_balance NUMERIC(18, 2) NOT NULL DEFAULT 0.00,
  net_worth NUMERIC(18, 2) NOT NULL DEFAULT 0.00,
  gross_income NUMERIC(18, 2) NOT NULL DEFAULT 0.00,
  taxes_and_provisions NUMERIC(18, 2) NOT NULL DEFAULT 0.00,
  net_income NUMERIC(18, 2) NOT NULL DEFAULT 0.00,
  essential_expenses NUMERIC(18, 2) NOT NULL DEFAULT 0.00,
  total_expenses NUMERIC(18, 2) NOT NULL DEFAULT 0.00,
  passive_income NUMERIC(18, 2) NOT NULL DEFAULT 0.00,
  sustainable_passive_income NUMERIC(18, 2) NOT NULL DEFAULT 0.00,
  is_manual_override BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, month)
);
CREATE INDEX IF NOT EXISTS idx_gestao_fin_snapshots_user_month ON public.gestao_fin_monthly_snapshots(user_id, month DESC);
COMMENT ON TABLE public.gestao_fin_monthly_snapshots IS 'Gestão Financeira (PFI) — Fechamento patrimonial mensal consolidado';

-- =============================================================================
-- Triggers updated_at e Row Level Security (RLS) em TODAS as 13 tabelas
-- =============================================================================
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'gestao_fin_user_settings',
    'gestao_fin_accounts',
    'gestao_fin_credit_cards',
    'gestao_fin_categories',
    'gestao_fin_recurrences',
    'gestao_fin_debts',
    'gestao_fin_transactions',
    'gestao_fin_debt_installments',
    'gestao_fin_investments',
    'gestao_fin_investment_movements',
    'gestao_fin_milestones',
    'gestao_fin_simulation_scenarios',
    'gestao_fin_monthly_snapshots'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.gestao_fin_set_updated_at();',
      tbl, tbl
    );

    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);

    EXECUTE format('DROP POLICY IF EXISTS %I_select_own ON public.%I;', tbl, tbl);
    EXECUTE format('CREATE POLICY %I_select_own ON public.%I FOR SELECT USING (auth.uid() = user_id);', tbl, tbl);

    EXECUTE format('DROP POLICY IF EXISTS %I_insert_own ON public.%I;', tbl, tbl);
    EXECUTE format('CREATE POLICY %I_insert_own ON public.%I FOR INSERT WITH CHECK (auth.uid() = user_id);', tbl, tbl);

    EXECUTE format('DROP POLICY IF EXISTS %I_update_own ON public.%I;', tbl, tbl);
    EXECUTE format('CREATE POLICY %I_update_own ON public.%I FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);', tbl, tbl);

    EXECUTE format('DROP POLICY IF EXISTS %I_delete_own ON public.%I;', tbl, tbl);
    EXECUTE format('CREATE POLICY %I_delete_own ON public.%I FOR DELETE USING (auth.uid() = user_id);', tbl, tbl);
  END LOOP;
END;
$$;


-- =============================================================================
-- Personal Finance Intelligence (PFI) — Evolução SaaS Multi-Tenant
-- Adiciona soft-delete (deleted_at) + índices de sync incremental nas 13 tabelas,
-- tabela gestao_fin_subscriptions (billing Stripe/Asaas) e gestao_fin_audit_logs (LGPD).
-- Idempotente: pode ser executada múltiplas vezes sem erros.
-- =============================================================================

-- 1. Soft-delete (deleted_at) e índice de sincronização incremental em todas as 13 tabelas
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'gestao_fin_user_settings',
    'gestao_fin_accounts',
    'gestao_fin_credit_cards',
    'gestao_fin_categories',
    'gestao_fin_recurrences',
    'gestao_fin_debts',
    'gestao_fin_transactions',
    'gestao_fin_debt_installments',
    'gestao_fin_investments',
    'gestao_fin_investment_movements',
    'gestao_fin_milestones',
    'gestao_fin_simulation_scenarios',
    'gestao_fin_monthly_snapshots'
  ]
  LOOP
    EXECUTE format(
      'ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;',
      tbl
    );
    EXECUTE format(
      'CREATE INDEX IF NOT EXISTS idx_%I_user_updated_at ON public.%I(user_id, updated_at DESC);',
      tbl, tbl
    );
  END LOOP;
END;
$$;

-- 2. Assinaturas SaaS (leitura pelo próprio usuário; escrita restrita a webhooks service_role)
CREATE TABLE IF NOT EXISTS public.gestao_fin_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'pro', 'wealth')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('trialing', 'active', 'past_due', 'canceled', 'expired')),
  provider TEXT CHECK (provider IS NULL OR provider IN ('stripe', 'asaas', 'manual')),
  provider_customer_id TEXT,
  provider_subscription_id TEXT,
  current_period_start TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id)
);

COMMENT ON TABLE public.gestao_fin_subscriptions IS 'Gestão Financeira (PFI) — Planos e assinaturas SaaS por usuário';

CREATE INDEX IF NOT EXISTS idx_gestao_fin_subs_provider_sub ON public.gestao_fin_subscriptions(provider, provider_subscription_id);

DROP TRIGGER IF EXISTS trg_gestao_fin_subscriptions_updated_at ON public.gestao_fin_subscriptions;
CREATE TRIGGER trg_gestao_fin_subscriptions_updated_at
  BEFORE UPDATE ON public.gestao_fin_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.gestao_fin_set_updated_at();

ALTER TABLE public.gestao_fin_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS gestao_fin_subscriptions_select_own ON public.gestao_fin_subscriptions;
CREATE POLICY gestao_fin_subscriptions_select_own
  ON public.gestao_fin_subscriptions
  FOR SELECT
  USING (auth.uid() = user_id);

-- 3. Logs de auditoria e conformidade LGPD
CREATE TABLE IF NOT EXISTS public.gestao_fin_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  entity_table TEXT,
  entity_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.gestao_fin_audit_logs IS 'Gestão Financeira (PFI) — Logs de auditoria e conformidade LGPD';

CREATE INDEX IF NOT EXISTS idx_gestao_fin_audit_user_created ON public.gestao_fin_audit_logs(user_id, created_at DESC);

ALTER TABLE public.gestao_fin_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS gestao_fin_audit_logs_select_own ON public.gestao_fin_audit_logs;
CREATE POLICY gestao_fin_audit_logs_select_own
  ON public.gestao_fin_audit_logs
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS gestao_fin_audit_logs_insert_own ON public.gestao_fin_audit_logs;
CREATE POLICY gestao_fin_audit_logs_insert_own
  ON public.gestao_fin_audit_logs
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

