import { useState } from 'react';
import {
  TrendingUp,
  Mail,
  Lock,
  Loader2,
  ShieldCheck,
  FlaskConical,
  ArrowRight,
  KeyRound,
  Sparkles,
} from 'lucide-react';
import { useAppStore } from '@/stores/useAppStore';
import { PwaInstallControl } from '@/components/pwa/PwaInstallControl';
import { cn } from '@/utils/id';

type AuthPageTab = 'login' | 'signup' | 'recover';

export function AuthPage() {
  const accountsCount = useAppStore((s) => s.data.accounts.length);
  const transactionsCount = useAppStore((s) => s.data.transactions.length);
  const signInWithPassword = useAppStore((s) => s.signInWithPassword);
  const signUpWithPassword = useAppStore((s) => s.signUpWithPassword);
  const signInWithMagicLink = useAppStore((s) => s.signInWithMagicLink);
  const resetPasswordForEmail = useAppStore((s) => s.resetPasswordForEmail);
  const setWorkspaceMode = useAppStore((s) => s.setWorkspaceMode);

  const [tab, setTab] = useState<AuthPageTab>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [inlineInfo, setInlineInfo] = useState<string | null>(null);

  const hasLocalData = accountsCount > 0 || transactionsCount > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setInlineError(null);
    setInlineInfo(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setInlineError('Informe um e-mail válido.');
      return;
    }

    if (tab !== 'recover' && password.length < 6) {
      setInlineError('A senha precisa ter pelo menos 6 caracteres.');
      return;
    }

    setSubmitting(true);
    try {
      if (tab === 'login') {
        const res = await signInWithPassword(cleanEmail, password);
        if (!res.ok) setInlineError(res.message);
      } else if (tab === 'signup') {
        const res = await signUpWithPassword(cleanEmail, password);
        if (!res.ok) setInlineError(res.message);
        else {
          setInlineInfo(res.message);
          setPassword('');
        }
      } else {
        const res = await resetPasswordForEmail(cleanEmail);
        if (!res.ok) setInlineError(res.message);
        else setInlineInfo(res.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleMagicLink = async () => {
    setInlineError(null);
    setInlineInfo(null);
    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setInlineError('Informe seu e-mail acima para receber o link mágico.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await signInWithMagicLink(cleanEmail);
      if (!res.ok) setInlineError(res.message);
      else setInlineInfo(res.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-app-canvas text-app-text flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md space-y-5">
        {/* Brand */}
        <div className="flex flex-col items-center text-center space-y-2.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-700 text-white shadow-lg shadow-emerald-950/30">
            <TrendingUp className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-[22px] font-bold tracking-tight text-app-text">
              PFI · CFO Pessoal
            </h1>
            <p className="text-[13px] text-app-text-muted mt-0.5">
              Entre para sincronizar seus dados em tempo real entre celular e web
            </p>
          </div>
        </div>

        {/* Local data migration notice */}
        {hasLocalData && (
          <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-3.5 text-[12px] text-emerald-700 dark:text-emerald-200 flex items-start gap-2.5">
            <ShieldCheck className="h-4.5 w-4.5 shrink-0 mt-0.5 text-emerald-500" />
            <span>
              Encontramos <strong>{accountsCount} conta(s)</strong> e{' '}
              <strong>{transactionsCount} lançamento(s)</strong> salvos neste aparelho — ao entrar
              na sua conta, eles serão enviados e mesclados automaticamente no Supabase.
            </span>
          </div>
        )}

        {/* Auth Card */}
        <div className="rounded-2xl border border-app-border bg-app-surface p-5 sm:p-6 shadow-2xl space-y-4">
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-app-border bg-app-surface-2 p-1">
            {(
              [
                { id: 'login', label: 'Entrar' },
                { id: 'signup', label: 'Criar conta' },
                { id: 'recover', label: 'Recuperar' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setInlineError(null);
                  setInlineInfo(null);
                }}
                className={cn(
                  'rounded-lg py-2 text-[12px] font-semibold transition-colors',
                  tab === item.id
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-app-text-muted hover:text-app-text',
                )}
              >
                {item.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                E-mail
              </label>
              <div className="relative">
                <Mail className="h-4 w-4 text-app-text-subtle absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seuemail@exemplo.com"
                  className="w-full rounded-xl border border-app-border bg-app-surface-2 pl-9 pr-3 py-2.5 text-[13.5px] text-app-text focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            {tab !== 'recover' && (
              <div>
                <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                  Senha
                </label>
                <div className="relative">
                  <Lock className="h-4 w-4 text-app-text-subtle absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    autoComplete={tab === 'signup' ? 'new-password' : 'current-password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    className="w-full rounded-xl border border-app-border bg-app-surface-2 pl-9 pr-3 py-2.5 text-[13.5px] text-app-text focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
            )}

            {inlineError && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-[12px] text-rose-600 dark:text-rose-300">
                {inlineError}
              </div>
            )}
            {inlineInfo && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-[12px] text-emerald-700 dark:text-emerald-300">
                {inlineInfo}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 py-2.5 text-[13.5px] font-semibold text-white transition-colors"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : tab === 'recover' ? (
                <KeyRound className="h-4 w-4" />
              ) : (
                <ArrowRight className="h-4 w-4" />
              )}
              {tab === 'login'
                ? 'Entrar na minha conta'
                : tab === 'signup'
                  ? 'Criar conta gratuita'
                  : 'Enviar e-mail de recuperação'}
            </button>

            {tab === 'recover' && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleMagicLink()}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-app-border bg-app-surface-2 hover:bg-app-surface-hover disabled:opacity-50 py-2 text-[12.5px] font-semibold text-app-text transition-colors"
              >
                <Sparkles className="h-3.5 w-3.5 text-sky-500" />
                Ou entrar com link mágico por e-mail
              </button>
            )}
          </form>

          <p className="text-[11px] text-center text-app-text-subtle leading-relaxed">
            Seus dados financeiros ficam isolados com criptografia e Row Level Security (RLS) no Supabase.
          </p>
        </div>

        {/* Demo preview option */}
        <button
          type="button"
          onClick={() => void setWorkspaceMode('demo')}
          className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-app-border bg-app-surface/70 hover:bg-app-surface-hover py-2.5 text-[12.5px] font-medium text-app-text-muted hover:text-app-text transition-colors"
        >
          <FlaskConical className="h-4 w-4 text-amber-500" />
          Explorar modo demonstração sem conta
        </button>

        <PwaInstallControl variant="auth" />
      </div>
    </div>
  );
}
