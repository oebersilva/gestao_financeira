import { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useAppStore } from '@/stores/useAppStore';
import { AppShell } from '@/components/layout/AppShell';
import { ToastContainer } from '@/components/ui/ToastContainer';
import { TransactionFormModal } from '@/modules/transactions/TransactionFormModal';
import { AuthModal } from '@/modules/auth/AuthModal';
import { AuthPage } from '@/modules/auth/AuthPage';

const DashboardPage = lazy(() =>
  import('@/modules/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const TransactionsPage = lazy(() =>
  import('@/modules/transactions/TransactionsPage').then((m) => ({ default: m.TransactionsPage })),
);
const DebtsPage = lazy(() =>
  import('@/modules/debts/DebtsPage').then((m) => ({ default: m.DebtsPage })),
);
const InvestmentsPage = lazy(() =>
  import('@/modules/investments/InvestmentsPage').then((m) => ({ default: m.InvestmentsPage })),
);
const CalculatorPage = lazy(() =>
  import('@/modules/calculator/CalculatorPage').then((m) => ({ default: m.CalculatorPage })),
);
const FreedomPage = lazy(() =>
  import('@/modules/freedom/FreedomPage').then((m) => ({ default: m.FreedomPage })),
);
const ReportsPage = lazy(() =>
  import('@/modules/reports/ReportsPage').then((m) => ({ default: m.ReportsPage })),
);
const SettingsPage = lazy(() =>
  import('@/modules/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);

function RouteFallback() {
  return (
    <div className="flex items-center justify-center py-20">
      <div className="h-7 w-7 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent" />
    </div>
  );
}

export function App() {
  const init = useAppStore((s) => s.init);
  const initialized = useAppStore((s) => s.initialized);
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const supabaseConfigured = useAppStore((s) => s.supabaseConfigured);
  const authUser = useAppStore((s) => s.authUser);
  const workspaceMode = useAppStore((s) => s.workspaceMode);
  const quickTxModal = useAppStore((s) => s.quickTxModal);
  const closeQuickTxModal = useAppStore((s) => s.closeQuickTxModal);

  useEffect(() => {
    void init();
  }, [init]);

  if (!initialized && loading) {
    return (
      <div className="min-h-screen bg-app-canvas text-app-text flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="h-9 w-9 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent" />
          <p className="text-[13px] text-app-text-muted">Preparando seu painel financeiro...</p>
        </div>
      </div>
    );
  }

  if (error && !initialized) {
    return (
      <div className="min-h-screen bg-app-canvas text-app-text flex items-center justify-center p-4">
        <div className="max-w-md rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-center space-y-2">
          <h1 className="text-[16px] font-bold text-rose-400">Erro ao iniciar a plataforma</h1>
          <p className="text-[13px] text-app-text-muted">{error}</p>
        </div>
      </div>
    );
  }

  if (initialized && supabaseConfigured && !authUser && workspaceMode === 'real') {
    return (
      <>
        <AuthPage />
        <ToastContainer />
      </>
    );
  }

  return (
    <BrowserRouter>
      <AppShell>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/movimentacoes" element={<TransactionsPage />} />
            <Route path="/dividas" element={<DebtsPage />} />
            <Route path="/investimentos" element={<InvestmentsPage />} />
            <Route path="/calculadora" element={<CalculatorPage />} />
            <Route path="/liberdade" element={<FreedomPage />} />
            <Route path="/relatorios" element={<ReportsPage />} />
            <Route path="/configuracoes" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </AppShell>

      <TransactionFormModal
        open={quickTxModal.open}
        onClose={closeQuickTxModal}
        defaultType={quickTxModal.defaultType}
        defaultStatus={quickTxModal.defaultStatus}
        defaultCardId={quickTxModal.defaultCardId}
        defaultInvoiceMonth={quickTxModal.defaultInvoiceMonth}
        defaultDestinationAccountId={quickTxModal.defaultDestinationAccountId}
        defaultDescription={quickTxModal.defaultDescription}
        editingTx={quickTxModal.editingTx}
      />

      <AuthModal />

      <ToastContainer />
    </BrowserRouter>
  );
}
export default App;
