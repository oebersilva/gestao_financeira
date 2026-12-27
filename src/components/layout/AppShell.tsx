import { useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  ArrowLeftRight,
  CreditCard,
  TrendingUp,
  Calculator,
  Compass,
  FileBarChart2,
  Settings,
  Plus,
  Sun,
  Moon,
  Menu,
  X,
  FlaskConical,
  ShieldCheck,
  PanelLeftClose,
  PanelLeftOpen,
  Cloud,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { useAppStore } from '@/stores/useAppStore';
import { PwaInstallControl } from '@/components/pwa/PwaInstallControl';
import { cn } from '@/utils/id';

interface NavItem {
  to: string;
  label: string;
  shortLabel: string;
  icon: typeof LayoutDashboard;
  phaseBadge?: string;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Dia a dia',
    items: [
      { to: '/', label: 'Dashboard', shortLabel: 'Dashboard', icon: LayoutDashboard },
      { to: '/movimentacoes', label: 'Movimentações', shortLabel: 'Movim.', icon: ArrowLeftRight },
      { to: '/dividas', label: 'Dívidas & Reserva', shortLabel: 'Dívidas', icon: CreditCard },
    ],
  },
  {
    label: 'Patrimônio & Futuro',
    items: [
      { to: '/investimentos', label: 'Investimentos', shortLabel: 'Invest.', icon: TrendingUp },
      { to: '/liberdade', label: 'Liberdade Financeira', shortLabel: 'Liberdade', icon: Compass },
    ],
  },
  {
    label: 'Ferramentas',
    items: [
      { to: '/calculadora', label: 'Calculadora Financeira', shortLabel: 'Calc.', icon: Calculator },
      { to: '/relatorios', label: 'Relatórios', shortLabel: 'Relat.', icon: FileBarChart2 },
    ],
  },
];

const PRIMARY_NAV: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

const MOBILE_BAR_ITEMS = [
  PRIMARY_NAV[0], // Dashboard
  PRIMARY_NAV[1], // Movimentações
  PRIMARY_NAV[3], // Investimentos
  PRIMARY_NAV[4], // Liberdade
];

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();

  const workspaceMode = useAppStore((s) => s.workspaceMode);
  const setWorkspaceMode = useAppStore((s) => s.setWorkspaceMode);
  const theme = useAppStore((s) => s.theme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const openQuickTxModal = useAppStore((s) => s.openQuickTxModal);
  const authUser = useAppStore((s) => s.authUser);
  const openAuthModal = useAppStore((s) => s.openAuthModal);
  const syncing = useAppStore((s) => s.syncing);
  const syncError = useAppStore((s) => s.syncError);
  const deletedCloudCount = useAppStore((s) => s.deletedCloudCount);
  const accountsCount = useAppStore((s) => s.data.accounts.length);
  const transactionsCount = useAppStore((s) => s.data.transactions.length);
  const syncWithCloudSmart = useAppStore((s) => s.syncWithCloudSmart);
  const restoreCloudTrash = useAppStore((s) => s.restoreCloudTrash);

  const isDemo = workspaceMode === 'demo';
  const currentTitle =
    location.pathname === '/configuracoes'
      ? 'Configurações'
      : PRIMARY_NAV.find((n) => n.to === location.pathname)?.label ?? 'Dashboard';

  return (
    <div className="min-h-screen bg-app-canvas text-app-text flex">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden lg:flex flex-col shrink-0 border-r border-app-border bg-app-sidebar sticky top-0 h-screen transition-all duration-200 z-30',
          collapsed ? 'w-[74px]' : 'w-[258px]',
        )}
      >
        <div className="flex items-center justify-between gap-2 px-4 h-16 border-b border-app-border">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 text-white shadow-sm">
              <TrendingUp className="h-5 w-5" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="text-[13.5px] font-bold tracking-tight text-app-text truncate">
                  PFI · CFO Pessoal
                </div>
                <div className="text-[10.5px] font-medium text-emerald-600 dark:text-emerald-400 truncate">
                  Liberdade Financeira
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            title={collapsed ? 'Expandir menu' : 'Recolher menu'}
            className="rounded-lg p-1.5 text-app-text-subtle hover:bg-app-surface-hover hover:text-app-text"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        <div className="px-3 pt-4 pb-2">
          <button
            type="button"
            onClick={() => openQuickTxModal({ defaultType: 'expense' })}
            className={cn(
              'w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[13px] font-semibold shadow-sm transition-colors',
              collapsed ? 'h-10 px-0' : 'py-2.5 px-3.5',
            )}
            title="Novo lançamento"
          >
            <Plus className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Novo Lançamento</span>}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-4">
          {NAV_GROUPS.map((group) => (
            <div key={group.label} className="space-y-1">
              {!collapsed && (
                <div className="px-3 pb-1 text-[10.5px] font-semibold uppercase tracking-wider text-app-text-subtle">
                  {group.label}
                </div>
              )}
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    title={collapsed ? item.label : undefined}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition-colors',
                        collapsed && 'justify-center px-0',
                        isActive
                          ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20'
                          : 'text-app-text-muted hover:bg-app-surface-hover hover:text-app-text border border-transparent',
                      )
                    }
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" />
                    {!collapsed && (
                      <>
                        <span className="truncate flex-1">{item.label}</span>
                        {item.phaseBadge && (
                          <span className="rounded-md bg-app-surface-hover border border-app-border px-1.5 py-0.5 text-[10px] font-semibold text-app-text-subtle">
                            {item.phaseBadge}
                          </span>
                        )}
                      </>
                    )}
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="border-t border-app-border p-3 space-y-1.5">
          <NavLink
            to="/configuracoes"
            title={collapsed ? 'Configurações' : undefined}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition-colors',
                collapsed && 'justify-center px-0',
                isActive
                  ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20'
                  : 'text-app-text-muted hover:bg-app-surface-hover hover:text-app-text border border-transparent',
              )
            }
          >
            <Settings className="h-[18px] w-[18px] shrink-0" />
            {!collapsed && <span>Configurações</span>}
          </NavLink>

          {!collapsed && (
            authUser && !isDemo ? (
              <div className="px-2 pt-1 text-[10.5px] text-emerald-600 dark:text-emerald-400">
                {syncing ? 'Sincronizando com a nuvem...' : syncError ? 'Erro no sync · clique em Nuvem' : 'Sincronização automática ativa'}
              </div>
            ) : !isDemo ? (
              <button
                type="button"
                onClick={openAuthModal}
                className="w-full text-left px-2 pt-1 text-[10.5px] text-app-text-subtle hover:text-sky-500 transition-colors"
              >
                Apenas neste aparelho · Conectar nuvem
              </button>
            ) : (
              <div className="px-2 pt-1 text-[10.5px] text-app-text-subtle">
                Modo Demonstração (isolado)
              </div>
            )
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Topbar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-app-border bg-app-surface/85 backdrop-blur-md px-4 lg:px-6">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menu lateral"
              className="lg:hidden flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-app-border bg-app-surface-2 text-app-text-muted hover:bg-app-surface-hover hover:text-app-text"
            >
              <Menu className="h-4.5 w-4.5" />
            </button>
            <div className="flex lg:hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 to-teal-700 text-white">
              <TrendingUp className="h-4 w-4" />
            </div>
            <h1 className="text-[15px] sm:text-[17px] font-semibold tracking-tight text-app-text truncate">
              {currentTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Workspace Switcher: Real vs Demo */}
            <div
              className="inline-flex items-center rounded-xl border border-app-border bg-app-surface-2 p-0.5"
              role="group"
              aria-label="Alternar ambiente de dados"
            >
              <button
                type="button"
                onClick={() => void setWorkspaceMode('real')}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11.5px] font-semibold transition-colors',
                  !isDemo
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-app-text-muted hover:text-app-text',
                )}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Dados Reais</span>
                <span className="sm:hidden">Real</span>
              </button>
              <button
                type="button"
                onClick={() => void setWorkspaceMode('demo')}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11.5px] font-semibold transition-colors',
                  isDemo
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-app-text-muted hover:text-app-text',
                )}
              >
                <FlaskConical className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Demonstração</span>
                <span className="sm:hidden">Demo</span>
              </button>
            </div>

            <button
              type="button"
              onClick={openAuthModal}
              title={
                syncError
                  ? `Erro na sincronização: ${syncError}`
                  : authUser
                    ? `Sincronização automática ativa: ${authUser.email}`
                    : 'Entre com sua conta para sincronizar notebook e celular'
              }
              aria-label="Conta e sincronização em nuvem"
              className={cn(
                'inline-flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-[11.5px] font-semibold transition-colors',
                syncError
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300 hover:bg-amber-500/20'
                  : authUser
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                    : 'border-app-border bg-app-surface-2 text-app-text-muted hover:bg-app-surface-hover hover:text-app-text',
              )}
            >
              <span className="relative inline-flex">
                <Cloud className={cn('h-4 w-4 shrink-0', syncing && 'animate-pulse text-sky-500')} />
                {authUser && (
                  <span
                    className={cn(
                      'absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full ring-2 ring-app-surface',
                      syncError ? 'bg-amber-500' : 'bg-emerald-500',
                    )}
                  />
                )}
              </span>
              <span className="hidden md:inline max-w-[110px] truncate">
                {syncing ? 'Sync...' : authUser ? authUser.email.split('@')[0] : 'Nuvem'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void toggleTheme()}
              title={theme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro'}
              aria-label="Alternar tema"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-app-border bg-app-surface-2 text-app-text-muted transition-colors hover:bg-app-surface-hover hover:text-app-text"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <PwaInstallControl variant="topbar" />

            <button
              type="button"
              onClick={() => openQuickTxModal({ defaultType: 'expense' })}
              className="hidden sm:inline-flex lg:hidden items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-[12px] font-semibold text-white hover:bg-emerald-500"
            >
              <Plus className="h-4 w-4" />
              Lançar
            </button>
          </div>
        </header>

        {/* Demo Mode Safety Banner */}
        {isDemo && (
          <div className="border-b border-amber-500/30 bg-amber-500/10 px-4 lg:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-[12px] text-amber-800 dark:text-amber-200">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                <strong>Modo Demonstração:</strong> você está explorando dados de exemplo. Seus dados reais continuam totalmente separados e intactos.
              </span>
            </div>
            <button
              type="button"
              onClick={() => void setWorkspaceMode('real')}
              className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold hover:bg-amber-500/25 transition-colors"
            >
              Ir para Dados Reais
            </button>
          </div>
        )}

        {/* Cloud Trash Recovery Banner */}
        {authUser && !isDemo && deletedCloudCount > 0 && accountsCount === 0 && transactionsCount === 0 && (
          <div className="border-b border-sky-500/35 bg-sky-500/12 px-4 lg:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px] text-sky-900 dark:text-sky-100">
            <div className="flex items-center gap-2 min-w-0">
              <RotateCcw className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
              <span>
                Encontramos <strong>{deletedCloudCount} registro(s)</strong> salvos na lixeira da nuvem.
              </span>
            </div>
            <button
              type="button"
              disabled={syncing}
              onClick={() => void restoreCloudTrash()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 px-3 py-1.5 text-[11.5px] font-semibold text-white disabled:opacity-50 transition-colors"
            >
              <RotateCcw className={cn('h-3.5 w-3.5', syncing && 'animate-spin')} />
              Restaurar meus dados agora
            </button>
          </div>
        )}

        {/* Sync Error Actionable Banner */}
        {authUser && !isDemo && syncError && (
          <div className="border-b border-amber-500/35 bg-amber-500/12 px-4 lg:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-[12px] text-amber-800 dark:text-amber-200">
            <div className="flex items-center gap-2 min-w-0">
              <Cloud className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span className="truncate">
                <strong>Erro ao sincronizar com a nuvem:</strong> {syncError}
              </span>
            </div>
            <button
              type="button"
              disabled={syncing}
              onClick={() => void syncWithCloudSmart({ silent: false, force: true })}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold hover:bg-amber-500/25 disabled:opacity-50 transition-colors"
            >
              <RefreshCw className={cn('h-3 w-3', syncing && 'animate-spin')} />
              Tentar novamente
            </button>
          </div>
        )}

        {/* Page Container */}
        <main className="flex-1 px-4 lg:px-6 py-5 pb-24 lg:pb-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Floating Action Button */}
      <button
        type="button"
        onClick={() => openQuickTxModal({ defaultType: 'expense' })}
        aria-label="Novo lançamento"
        className="sm:hidden fixed right-4 bottom-20 z-30 flex h-13 w-13 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-lg shadow-emerald-950/40 hover:bg-emerald-500 active:scale-95 transition"
      >
        <Plus className="h-6 w-6" />
      </button>

      {/* Mobile Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-app-border bg-app-sidebar/95 backdrop-blur-md pb-safe">
        <div className="grid grid-cols-5 h-16">
          {MOBILE_BAR_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  cn(
                    'flex flex-col items-center justify-center gap-1 text-[10.5px] font-medium transition-colors',
                    isActive
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-app-text-subtle',
                  )
                }
              >
                <Icon className="h-5 w-5" />
                <span>{item.shortLabel}</span>
              </NavLink>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="flex flex-col items-center justify-center gap-1 text-[10.5px] font-medium text-app-text-subtle"
          >
            <Menu className="h-5 w-5" />
            <span>Menu</span>
          </button>
        </div>
      </nav>

      {/* Mobile Drawer Menu (lateral esquerda organizada por seções) */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex justify-start">
          <div
            className="absolute inset-0 bg-slate-950/70 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-[290px] max-w-[85vw] h-full bg-app-sidebar border-r border-app-border flex flex-col pt-safe">
            <div className="flex items-center justify-between px-4 h-16 border-b border-app-border shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 to-teal-700 text-white shadow-sm">
                  <TrendingUp className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[13px] font-bold tracking-tight text-app-text truncate">
                    PFI · CFO Pessoal
                  </div>
                  <div className="text-[10.5px] font-medium text-emerald-600 dark:text-emerald-400 truncate">
                    Liberdade Financeira
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Fechar menu"
                className="rounded-lg p-1.5 text-app-text-muted hover:bg-app-surface-hover hover:text-app-text"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto p-3 space-y-4">
              {NAV_GROUPS.map((group) => (
                <div key={group.label} className="space-y-1">
                  <div className="px-3 pb-1 text-[10.5px] font-semibold uppercase tracking-wider text-app-text-subtle">
                    {group.label}
                  </div>
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.to === '/'}
                        onClick={() => setMobileMenuOpen(false)}
                        className={({ isActive }) =>
                          cn(
                            'flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] font-medium transition-colors border',
                            isActive
                              ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/20'
                              : 'text-app-text-muted hover:bg-app-surface-hover hover:text-app-text border-transparent',
                          )
                        }
                      >
                        <Icon className="h-[18px] w-[18px] shrink-0" />
                        <span className="flex-1 truncate">{item.label}</span>
                        {item.phaseBadge && (
                          <span className="rounded bg-app-surface-hover border border-app-border px-1.5 py-0.5 text-[10px] font-semibold text-app-text-subtle">
                            {item.phaseBadge}
                          </span>
                        )}
                      </NavLink>
                    );
                  })}
                </div>
              ))}
            </nav>

            <div className="border-t border-app-border p-3 pb-safe shrink-0 space-y-1.5">
              <PwaInstallControl variant="drawer" onAction={() => setMobileMenuOpen(false)} />
              <NavLink
                to="/configuracoes"
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] font-medium transition-colors border',
                    isActive
                      ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/20'
                      : 'text-app-text-muted hover:bg-app-surface-hover hover:text-app-text border-transparent',
                  )
                }
              >
                <Settings className="h-[18px] w-[18px] shrink-0" />
                <span>Configurações</span>
              </NavLink>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
