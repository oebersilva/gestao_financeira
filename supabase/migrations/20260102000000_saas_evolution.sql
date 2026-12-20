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

