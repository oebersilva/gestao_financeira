import { useState } from 'react';
import {
  Cloud,
  CloudUpload,
  CloudDownload,
  RefreshCw,
  RotateCcw,
  LogOut,
  Mail,
  Lock,
  ShieldCheck,
  AlertTriangle,
  Loader2,
  X,
} from 'lucide-react';
import { useAppStore } from '@/stores/useAppStore';
import { Badge } from '@/components/ui/Badge';
import { cn } from '@/utils/id';

type AuthTab = 'login' | 'signup' | 'magic';

function formatSyncTime(iso: string | null): string {
  if (!iso) return 'Ainda não sincronizado neste dispositivo';
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function AuthModal() {
  const open = useAppStore((s) => s.authModalOpen);
  const closeAuthModal = useAppStore((s) => s.closeAuthModal);
  const supabaseConfigured = useAppStore((s) => s.supabaseConfigured);
  const authUser = useAppStore((s) => s.authUser);
  const workspaceMode = useAppStore((s) => s.workspaceMode);
  const syncing = useAppStore((s) => s.syncing);
  const syncError = useAppStore((s) => s.syncError);
  const lastSyncedAt = useAppStore((s) => s.lastSyncedAt);
  const deletedCloudCount = useAppStore((s) => s.deletedCloudCount);

  const signInWithPassword = useAppStore((s) => s.signInWithPassword);
  const signUpWithPassword = useAppStore((s) => s.signUpWithPassword);
  const signInWithMagicLink = useAppStore((s) => s.signInWithMagicLink);
  const updatePassword = useAppStore((s) => s.updatePassword);
  const signOut = useAppStore((s) => s.signOut);
  const syncWithCloudSmart = useAppStore((s) => s.syncWithCloudSmart);
  const syncPushToCloud = useAppStore((s) => s.syncPushToCloud);
  const syncPullFromCloud = useAppStore((s) => s.syncPullFromCloud);
  const restoreCloudTrash = useAppStore((s) => s.restoreCloudTrash);
  const setWorkspaceMode = useAppStore((s) => s.setWorkspaceMode);

  const [tab, setTab] = useState<AuthTab>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [inlineInfo, setInlineInfo] = useState<string | null>(null);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [newPassword, setNewPassword] = useState('');

  if (!open) return null;

  const isDemo = workspaceMode === 'demo';
  const busy = submitting || syncing;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setInlineError(null);
    setInlineInfo(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setInlineError('Informe um e-mail válido.');
      return;
    }

    if (tab !== 'magic' && password.length < 6) {
      setInlineError('A senha precisa ter pelo menos 6 caracteres.');
      return;
    }

    setSubmitting(true);
    try {
      if (tab === 'login') {
        const res = await signInWithPassword(cleanEmail, password);
        if (!res.ok) {
          setInlineError(res.message);
        } else {
          setPassword('');
        }
      } else if (tab === 'signup') {
        const res = await signUpWithPassword(cleanEmail, password);
        if (!res.ok) {
          setInlineError(res.message);
        } else {
          setInlineInfo(res.message);
          setPassword('');
        }
      } else {
        const res = await signInWithMagicLink(cleanEmail);
        if (!res.ok) {
          setInlineError(res.message);
        } else {
          setInlineInfo(res.message);
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSmartSync = async () => {
    setInlineError(null);
    setInlineInfo(null);
    const res = await syncWithCloudSmart({ silent: false, force: true });
    if (!res.ok) setInlineError(res.message);
    else setInlineInfo(res.message);
  };

  const handlePush = async () => {
    setInlineError(null);
    setInlineInfo(null);
    const res = await syncPushToCloud();
    if (!res.ok) setInlineError(res.message);
    else setInlineInfo(res.message);
  };

  const handlePull = async () => {
    setInlineError(null);
    setInlineInfo(null);
    const res = await syncPullFromCloud();
    if (!res.ok) setInlineError(res.message);
    else setInlineInfo(res.message);
  };

  const handleRestoreTrash = async () => {
    setInlineError(null);
    setInlineInfo(null);
    const res = await restoreCloudTrash();
    if (!res.ok) setInlineError(res.message);
    else setInlineInfo(res.message);
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setInlineError(null);
    setInlineInfo(null);
    setSubmitting(true);
    try {
      const res = await updatePassword(newPassword);
      if (!res.ok) setInlineError(res.message);
      else {
        setInlineInfo(res.message);
        setNewPassword('');
        setShowChangePassword(false);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-slate-950/75 backdrop-blur-[2px]"
        onClick={closeAuthModal}
      />
      <div className="relative z-10 w-full max-w-md rounded-2xl border border-app-border bg-app-surface shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-app-border">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 text-sky-500">
              <Cloud className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-[15px] font-bold text-app-text">
                {authUser ? 'Sua Conta na Nuvem' : 'Entrar ou Criar Conta'}
              </h2>
              <p className="text-[11.5px] text-app-text-muted">
                Sincronize seus dados reais entre celular e computador
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeAuthModal}
            aria-label="Fechar"
            className="rounded-lg p-1.5 text-app-text-muted hover:bg-app-surface-hover hover:text-app-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {!supabaseConfigured ? (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-[12.5px] text-amber-700 dark:text-amber-200 space-y-1.5">
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Nuvem ainda não configurada
              </div>
              <p>
                O aplicativo continua funcionando normalmente salvo neste dispositivo. Para ativar
                sincronização em nuvem, configure <code className="font-mono">VITE_SUPABASE_URL</code>{' '}
                e <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> no ambiente de hospedagem.
              </p>
            </div>
          ) : authUser ? (
            /* Signed-in view */
            <div className="space-y-4">
              <div className="rounded-xl border border-app-border bg-app-surface-2 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-app-text-muted">Conectado como</span>
                  <Badge variant="emerald">Sincronização automática ativa</Badge>
                </div>
                <p className="text-[13.5px] font-semibold text-app-text break-all">
                  {authUser.email}
                </p>
                <p className="text-[11.5px] text-app-text-subtle">
                  Última sincronização: {formatSyncTime(lastSyncedAt)}
                </p>
                <p className="text-[11px] text-app-text-muted leading-relaxed">
                  Qualquer alteração em Dados Reais é sincronizada automaticamente. Use o mesmo e-mail no notebook e no celular.
                </p>
              </div>

              {isDemo && (
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-[12px] text-amber-800 dark:text-amber-200 space-y-2">
                  <div className="flex items-start gap-2">
                    <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                    <span>
                      Por segurança, os <strong>dados de demonstração</strong> nunca são enviados
                      para a nuvem. Troque para <strong>Dados Reais</strong> para sincronizar.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void setWorkspaceMode('real')}
                    className="w-full rounded-lg border border-amber-500/40 bg-amber-500/15 py-1.5 text-[12px] font-semibold hover:bg-amber-500/25 transition-colors"
                  >
                    Trocar para Dados Reais
                  </button>
                </div>
              )}

              {syncError && !inlineError && (
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2.5 text-[12px] text-amber-700 dark:text-amber-300">
                  {syncError}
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

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={busy || isDemo}
                  onClick={() => void handleSmartSync()}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-4 py-2.5 text-[13px] font-semibold text-white transition-colors"
                >
                  {syncing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <RefreshCw className="h-4 w-4" />
                  )}
                  Sincronizar agora
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busy || isDemo}
                    onClick={() => void handlePush()}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-app-border bg-app-surface-2 hover:bg-app-surface-hover disabled:opacity-50 px-3 py-2 text-[11.5px] font-semibold text-app-text transition-colors"
                  >
                    <CloudUpload className="h-3.5 w-3.5 shrink-0" />
                    Enviar local → Nuvem
                  </button>
                  <button
                    type="button"
                    disabled={busy || isDemo}
                    onClick={() => void handlePull()}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-app-border bg-app-surface-2 hover:bg-app-surface-hover disabled:opacity-50 px-3 py-2 text-[11.5px] font-semibold text-app-text transition-colors"
                  >
                    <CloudDownload className="h-3.5 w-3.5 shrink-0" />
                    Baixar Nuvem → Local
                  </button>
                </div>
                <button
                  type="button"
                  disabled={busy || isDemo}
                  onClick={() => void handleRestoreTrash()}
                  className={cn(
                    'w-full inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-[12px] font-semibold disabled:opacity-50 transition-colors',
                    deletedCloudCount > 0
                      ? 'border-sky-500/45 bg-sky-500/15 text-sky-700 dark:text-sky-200 hover:bg-sky-500/25'
                      : 'border-app-border bg-app-surface text-app-text-muted hover:bg-app-surface-hover',
                  )}
                >
                  <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                  <span>Restaurar dados da lixeira da nuvem</span>
                  {deletedCloudCount > 0 && (
                    <Badge variant="sky">{deletedCloudCount} encontrado(s)</Badge>
                  )}
                </button>
              </div>

              <div className="pt-2 border-t border-app-border space-y-2.5">
                {showChangePassword ? (
                  <form onSubmit={handleUpdatePassword} className="space-y-2">
                    <input
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={6}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Nova senha (mín. 6 caracteres)"
                      className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[12.5px] text-app-text focus:outline-none focus:border-emerald-500"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={busy}
                        className="flex-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 py-1.5 text-[12px] font-semibold text-white"
                      >
                        Salvar senha
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowChangePassword(false);
                          setNewPassword('');
                        }}
                        className="rounded-lg border border-app-border px-3 py-1.5 text-[12px] font-medium text-app-text-muted hover:bg-app-surface-hover"
                      >
                        Cancelar
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setShowChangePassword(true)}
                      className="text-[11.5px] font-medium text-sky-500 hover:underline"
                    >
                      Alterar senha
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void signOut()}
                      className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium text-rose-500 hover:bg-rose-500/10 transition-colors"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sair da conta
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Signed-out auth form */
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-1 rounded-xl border border-app-border bg-app-surface-2 p-1">
                {(
                  [
                    { id: 'login', label: 'Entrar' },
                    { id: 'signup', label: 'Criar conta' },
                    { id: 'magic', label: 'Link mágico' },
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
                      'rounded-lg py-1.5 text-[12px] font-semibold transition-colors',
                      tab === item.id
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-app-text-muted hover:text-app-text',
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <form onSubmit={handleSubmit} className="space-y-3">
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
                      placeholder="voce@exemplo.com"
                      className="w-full rounded-xl border border-app-border bg-app-surface-2 pl-9 pr-3 py-2.5 text-[13px] text-app-text focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                {tab !== 'magic' && (
                  <div>
                    <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                      Senha
                    </label>
                    <div className="relative">
                      <Lock className="h-4 w-4 text-app-text-subtle absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Mínimo 6 caracteres"
                        className="w-full rounded-xl border border-app-border bg-app-surface-2 pl-9 pr-3 py-2.5 text-[13px] text-app-text focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>
                )}

                {tab === 'magic' && (
                  <p className="text-[11.5px] text-app-text-muted leading-relaxed">
                    Enviaremos um link seguro para o seu e-mail. Basta clicar nele para entrar sem
                    precisar decorar senha.
                  </p>
                )}

                {inlineError && (
                  <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[12px] text-rose-600 dark:text-rose-300">
                    {inlineError}
                  </div>
                )}
                {inlineInfo && (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[12px] text-emerald-700 dark:text-emerald-300">
                    {inlineInfo}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-4 py-2.5 text-[13px] font-semibold text-white transition-colors"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  {tab === 'login'
                    ? 'Entrar na conta'
                    : tab === 'signup'
                      ? 'Criar conta gratuita'
                      : 'Enviar link de acesso'}
                </button>
              </form>

              <p className="text-[11px] text-center text-app-text-subtle">
                Você também pode usar o app totalmente offline sem criar conta. Seus dados locais
                permanecem salvos com segurança.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
