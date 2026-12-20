-- =============================================================================
-- Personal Finance Intelligence (PFI) — Evolução SaaS Multi-Tenant
-- Adiciona soft-delete (deleted_at) + índices de sync incremental nas 13 tabelas,
-- tabela subscriptions (billing Stripe/Asaas) e tabela audit_logs (LGPD).
-- Idempotente: pode ser executada múltiplas vezes sem erros.
-- =============================================================================

-- 1. Soft-delete (deleted_at) e índice de sincronização incremental em todas as 13 tabelas
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'user_settings',
    'accounts',
    'credit_cards',
    'categories',
    'recurrences',
    'debts',
    'transactions',
    'debt_installments',
    'investments',
    'investment_movements',
    'milestones',
    'simulation_scenarios',
    'monthly_snapshots'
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
CREATE TABLE IF NOT EXISTS public.subscriptions (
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

CREATE INDEX IF NOT EXISTS idx_subscriptions_provider_sub ON public.subscriptions(provider, provider_subscription_id);

DROP TRIGGER IF EXISTS trg_subscriptions_updated_at ON public.subscriptions;
CREATE TRIGGER trg_subscriptions_updated_at
  BEFORE UPDATE ON public.subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS subscriptions_select_own ON public.subscriptions;
CREATE POLICY subscriptions_select_own
  ON public.subscriptions
  FOR SELECT
  USING (auth.uid() = user_id);

-- 3. Logs de auditoria e conformidade LGPD
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  entity_table TEXT,
  entity_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_user_created ON public.audit_logs(user_id, created_at DESC);

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS audit_logs_select_own ON public.audit_logs;
CREATE POLICY audit_logs_select_own
  ON public.audit_logs
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS audit_logs_insert_own ON public.audit_logs;
CREATE POLICY audit_logs_insert_own
  ON public.audit_logs
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);
