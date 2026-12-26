import { create } from 'zustand';
import {
  computeWorkspaceLatestTimestamp,
  fetchRemoteSyncRevision,
  getFinanceRepository,
  getSupabaseClient,
  isSupabaseConfigured,
  mergeWorkspaceData,
  pullWorkspaceFromSupabase,
  pushWorkspaceToSupabase,
  restoreSoftDeletedCloudRecords,
  SUPABASE_TABLES,
  type PendingCloudDelete,
} from '@/data/repositories';
import { DEFAULT_CATEGORIES, DEFAULT_MILESTONES, DEFAULT_USER_SETTINGS } from '@/domain/defaults';
import type {
  Account,
  Category,
  CreditCard,
  DateRange,
  Debt,
  DebtInstallment,
  Investment,
  InvestmentMovement,
  Milestone,
  MonthlySnapshot,
  PeriodPreset,
  Recurrence,
  SimulationScenario,
  ThemeMode,
  Transaction,
  UserSettings,
  WorkspaceBackup,
  WorkspaceData,
  WorkspaceMode,
} from '@/domain/types';
import {
  computeRecurrenceDrafts,
  generateAmortizationSchedule,
  getCurrentIsoDate,
  getCurrentMonth,
  resolvePeriodRange,
  roundMoney,
  type Hp12cTvmTransfer,
} from '@/engine';
import { createId } from '@/utils/id';

const STORAGE_MODE_KEY = 'pfi_workspace_mode';
const STORAGE_THEME_KEY = 'pfi_theme_mode';
const STORAGE_LAST_SYNC_PREFIX = 'pfi_last_sync_';
const STORAGE_LAST_LOCAL_MUTATION_KEY = 'pfi_last_local_mutation_real';
const STORAGE_PENDING_DELETES_KEY = 'pfi_pending_deletes_real';
const STORAGE_LAST_AUTH_USER_KEY = 'pfi_last_auth_user_id';
export const STORAGE_MONTHLY_RESERVE_GOAL_KEY = 'pfi_monthly_reserve_goal';

let authListenerRegistered = false;
let focusListenersRegistered = false;
let autoPushTimer: number | null = null;
let autoPushQueued = false;
let syncInFlight = false;
let lastFocusSyncAtMs = 0;
const AUTO_PUSH_DEBOUNCE_MS = 150;
const FOCUS_SYNC_COOLDOWN_MS = 2_000;
const LIVE_POLL_INTERVAL_MS = 10_000;

export interface AuthUserInfo {
  id: string;
  email: string;
}

export interface ActionResult {
  ok: boolean;
  message: string;
}

function readLastSyncedAt(userId: string): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(`${STORAGE_LAST_SYNC_PREFIX}${userId}`);
}

function writeLastSyncedAt(userId: string, iso: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(`${STORAGE_LAST_SYNC_PREFIX}${userId}`, iso);
}

function readLastLocalMutationAt(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(STORAGE_LAST_LOCAL_MUTATION_KEY);
}

function writeLastLocalMutationAt(iso: string | null): void {
  if (typeof window === 'undefined') return;
  if (iso === null) {
    window.localStorage.removeItem(STORAGE_LAST_LOCAL_MUTATION_KEY);
  } else {
    window.localStorage.setItem(STORAGE_LAST_LOCAL_MUTATION_KEY, iso);
  }
}

function readPendingDeletes(): PendingCloudDelete[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_PENDING_DELETES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PendingCloudDelete[]) : [];
  } catch {
    return [];
  }
}

function writePendingDeletes(entries: PendingCloudDelete[]): void {
  if (typeof window === 'undefined') return;
  if (entries.length === 0) {
    window.localStorage.removeItem(STORAGE_PENDING_DELETES_KEY);
  } else {
    window.localStorage.setItem(STORAGE_PENDING_DELETES_KEY, JSON.stringify(entries));
  }
}

function addPendingDeletes(entries: Array<Omit<PendingCloudDelete, 'deletedAt'>>): void {
  if (entries.length === 0) return;
  const now = new Date().toISOString();
  const current = readPendingDeletes();
  const byKey = new Map<string, PendingCloudDelete>();
  for (const item of current) {
    byKey.set(`${item.table}:${item.rawId}`, item);
  }
  for (const entry of entries) {
    byKey.set(`${entry.table}:${entry.rawId}`, { ...entry, deletedAt: now });
  }
  writePendingDeletes(Array.from(byKey.values()));
}

function clearPendingDeletes(): void {
  writePendingDeletes([]);
}

function readInitialMode(): WorkspaceMode {
  if (typeof window === 'undefined') return 'real';
  const saved = window.localStorage.getItem(STORAGE_MODE_KEY);
  return saved === 'demo' ? 'demo' : 'real';
}

function readInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'dark';
  const saved = window.localStorage.getItem(STORAGE_THEME_KEY);
  return saved === 'light' ? 'light' : 'dark';
}

function applyThemeToDom(theme: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface QuickTxModalState {
  open: boolean;
  defaultType?: Transaction['type'];
  defaultStatus?: Transaction['status'];
  defaultCardId?: string;
  defaultInvoiceMonth?: string;
  defaultDestinationAccountId?: string;
  defaultDescription?: string;
  editingTx?: Transaction | null;
}

interface AppStoreState {
  initialized: boolean;
  loading: boolean;
  error: string | null;
  workspaceMode: WorkspaceMode;
  theme: ThemeMode;
  periodPreset: PeriodPreset;
  referenceMonth: string;
  customRange: DateRange;
  data: WorkspaceData;
  toasts: ToastMessage[];
  quickTxModal: QuickTxModalState;
  hp12cTransferPayload: Hp12cTvmTransfer | null;

  // Auth & Cloud Sync
  supabaseConfigured: boolean;
  authUser: AuthUserInfo | null;
  authModalOpen: boolean;
  syncing: boolean;
  syncError: string | null;
  lastSyncedAt: string | null;
  deletedCloudCount: number;

  // Actions
  init: () => Promise<void>;
  openAuthModal: () => void;
  closeAuthModal: () => void;
  signInWithPassword: (email: string, password: string) => Promise<ActionResult>;
  signUpWithPassword: (email: string, password: string) => Promise<ActionResult>;
  signInWithMagicLink: (email: string) => Promise<ActionResult>;
  resetPasswordForEmail: (email: string) => Promise<ActionResult>;
  updatePassword: (newPassword: string) => Promise<ActionResult>;
  signOut: () => Promise<void>;
  syncWithCloudSmart: (opts?: { silent?: boolean; force?: boolean }) => Promise<ActionResult>;
  syncPushToCloud: () => Promise<ActionResult>;
  syncPullFromCloud: () => Promise<ActionResult>;
  restoreCloudTrash: () => Promise<ActionResult>;
  refreshData: () => Promise<void>;
  setWorkspaceMode: (mode: WorkspaceMode) => Promise<void>;
  setTheme: (theme: ThemeMode) => Promise<void>;
  toggleTheme: () => Promise<void>;
  setPeriodPreset: (preset: PeriodPreset) => void;
  setReferenceMonth: (month: string) => void;
  setCustomRange: (range: DateRange) => void;
  openQuickTxModal: (opts?: {
    defaultType?: Transaction['type'];
    defaultStatus?: Transaction['status'];
    defaultCardId?: string;
    defaultInvoiceMonth?: string;
    defaultDestinationAccountId?: string;
    defaultDescription?: string;
    editingTx?: Transaction | null;
  }) => void;
  closeQuickTxModal: () => void;
  pushToast: (type: ToastMessage['type'], message: string) => void;
  dismissToast: (id: string) => void;

  // CRUD
  updateSettings: (patch: Partial<UserSettings>) => Promise<void>;
  saveAccount: (account: Account) => Promise<void>;
  deleteAccount: (id: string) => Promise<void>;
  saveCreditCard: (card: CreditCard) => Promise<void>;
  deleteCreditCard: (id: string) => Promise<void>;
  saveCategory: (category: Category) => Promise<void>;
  deleteCategory: (id: string) => Promise<void>;
  saveTransaction: (tx: Transaction) => Promise<void>;
  bulkImportTransactions: (txs: Transaction[]) => Promise<number>;
  deleteTransaction: (id: string) => Promise<void>;
  markTransactionPaid: (tx: Transaction) => Promise<void>;
  saveRecurrence: (rec: Recurrence) => Promise<void>;
  deleteRecurrence: (id: string) => Promise<void>;
  generateMonthRecurrences: (targetMonth?: string) => Promise<number>;
  saveDebt: (debt: Debt, regenerateSchedule?: boolean) => Promise<void>;
  deleteDebt: (id: string) => Promise<void>;
  payDebtInstallment: (params: {
    installmentId: string;
    paidAt?: string;
    accountId?: string;
    categoryId?: string;
  }) => Promise<void>;
  applyExtraordinaryAmortization: (params: {
    debtId: string;
    extraAmount: number;
    paidAt?: string;
    mode: 'reduce_term' | 'reduce_installment';
    accountId?: string;
    notes?: string;
  }) => Promise<void>;
  saveInvestment: (
    investment: Investment,
    options?: { debitInitialFromAccount?: boolean },
  ) => Promise<void>;
  deleteInvestment: (id: string) => Promise<void>;
  updateInvestmentValuation: (investmentId: string, newMarketValue: number) => Promise<void>;
  recordInvestmentMovement: (
    movement: InvestmentMovement,
    options?: { createPassiveIncomeTx?: boolean },
  ) => Promise<void>;
  deleteInvestmentMovement: (id: string) => Promise<void>;
  saveSimulationScenario: (scenario: SimulationScenario) => Promise<void>;
  deleteSimulationScenario: (id: string) => Promise<void>;
  saveMilestone: (milestone: Milestone) => Promise<void>;
  deleteMilestone: (id: string) => Promise<void>;
  sendToHp12c: (payload: Hp12cTvmTransfer) => void;
  clearHp12cTransfer: () => void;
  completeQuickOnboarding: (params: {
    displayName: string;
    currentAge?: number;
    targetIndependenceAge?: number;
    operationalBalance: number;
    emergencyReserveBalance: number;
    monthlyNetIncome: number;
    incomeAlreadyReceivedThisMonth?: boolean;
    knowsEssentialExpenses?: boolean;
    monthlyEssentialExpenses: number;
    monthlyReserveGoal?: number;
    emergencyReserveMonths: 3 | 6 | 12;
    desiredRetirementMonthlyIncome: number;
  }) => Promise<void>;
  saveMonthlySnapshot: (snapshot: MonthlySnapshot) => Promise<void>;
  deleteMonthlySnapshot: (id: string) => Promise<void>;
  syncSnapshotNow: (month?: string) => Promise<void>;
  exportBackup: () => Promise<WorkspaceBackup>;
  importBackup: (backup: WorkspaceBackup) => Promise<void>;
  resetDemoData: () => Promise<void>;
}

const emptyData: WorkspaceData = {
  settings: { ...DEFAULT_USER_SETTINGS },
  accounts: [],
  creditCards: [],
  categories: [],
  transactions: [],
  recurrences: [],
  debts: [],
  debtInstallments: [],
  investments: [],
  investmentMovements: [],
  milestones: [],
  simulationScenarios: [],
  monthlySnapshots: [],
};

const initialMonth = getCurrentMonth();
const initialMode = readInitialMode();

export const useAppStore = create<AppStoreState>((set, get) => {
  const scheduleAutoPush = () => {
    if (typeof window === 'undefined') return;
    if (get().workspaceMode !== 'real' || !get().supabaseConfigured || !get().authUser) return;
    if (autoPushTimer !== null) {
      window.clearTimeout(autoPushTimer);
    }
    autoPushTimer = window.setTimeout(() => {
      autoPushTimer = null;
      void runSilentBackgroundPush();
    }, AUTO_PUSH_DEBOUNCE_MS);
  };

  const prepareLocalWorkspaceForUser = async (userId: string) => {
    if (typeof window === 'undefined') return;
    const prevUserId = window.localStorage.getItem(STORAGE_LAST_AUTH_USER_KEY);
    if (prevUserId && prevUserId !== userId) {
      // Usuário diferente entrou neste aparelho: limpa o banco local real para não vazar dados do usuário anterior
      const repo = getFinanceRepository('real');
      await repo.importBackup({
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        workspaceMode: 'real',
        data: {
          ...emptyData,
          settings: { ...DEFAULT_USER_SETTINGS },
          categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
          milestones: DEFAULT_MILESTONES.map((m) => ({ ...m })),
        },
      });
      writeLastLocalMutationAt(null);
      clearPendingDeletes();
      if (get().workspaceMode === 'real') {
        await get().refreshData();
      }
    }
    window.localStorage.setItem(STORAGE_LAST_AUTH_USER_KEY, userId);
  };

  const runSilentBackgroundPush = async () => {
    const { workspaceMode, authUser, supabaseConfigured } = get();
    if (workspaceMode !== 'real' || !authUser || !supabaseConfigured) return;
    if (syncInFlight) {
      autoPushQueued = true;
      return;
    }
    // Trava de segurança: se este aparelho nunca fez merge com a nuvem, faz merge primeiro!
    if (!readLastSyncedAt(authUser.id)) {
      void get().syncWithCloudSmart({ silent: true, force: true });
      return;
    }
    syncInFlight = true;
    set({ syncing: true, syncError: null });
    try {
      const freshData = await getFinanceRepository('real').loadAll();
      const pendingDeletes = readPendingDeletes();
      const result = await pushWorkspaceToSupabase(freshData, authUser.id, pendingDeletes);
      writeLastSyncedAt(authUser.id, result.syncedAt);
      writeLastLocalMutationAt(null);
      clearPendingDeletes();
      set({ syncing: false, lastSyncedAt: result.syncedAt, syncError: null });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Falha na sincronização automática.';
      set({ syncing: false, syncError: msg });
      get().pushToast('error', `Erro ao salvar no Supabase: ${msg}`);
    } finally {
      syncInFlight = false;
      if (autoPushQueued) {
        autoPushQueued = false;
        scheduleAutoPush();
      }
    }
  };

  const flushPendingAutoPush = () => {
    if (typeof window === 'undefined') return;
    if (autoPushTimer !== null) {
      window.clearTimeout(autoPushTimer);
      autoPushTimer = null;
      void runSilentBackgroundPush();
    }
  };

  const afterLocalMutation = async () => {
    await get().refreshData();
    if (get().workspaceMode === 'real') {
      writeLastLocalMutationAt(new Date().toISOString());
      scheduleAutoPush();
    }
  };

  return {
  initialized: false,
  loading: true,
  error: null,
  workspaceMode: initialMode,
  theme: readInitialTheme(),
  periodPreset: initialMode === 'demo' ? 'year' : 'month',
  referenceMonth: initialMonth,
  customRange: resolvePeriodRange('month', initialMonth),
  data: emptyData,
  toasts: [],
  quickTxModal: { open: false, defaultType: 'expense', editingTx: null },
  hp12cTransferPayload: null,
  supabaseConfigured: isSupabaseConfigured(),
  authUser: null,
  authModalOpen: false,
  syncing: false,
  syncError: null,
  lastSyncedAt: null,
  deletedCloudCount: 0,

  pushToast: (type, message) => {
    const id = createId('toast');
    set((state) => ({ toasts: [...state.toasts, { id, type, message }] }));
    window.setTimeout(() => {
      get().dismissToast(id);
    }, 4200);
  },

  dismissToast: (id) => {
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
  },

  init: async () => {
    const theme = get().theme;
    applyThemeToDom(theme);
    const mode = get().workspaceMode;
    const configured = isSupabaseConfigured();
    set({ loading: true, error: null, supabaseConfigured: configured });
    try {
      const repo = getFinanceRepository(mode);
      await repo.initialize();
      const data = await repo.loadAll();

      let authUser: AuthUserInfo | null = null;
      let lastSyncedAt: string | null = null;
      if (configured) {
        const client = getSupabaseClient();
        if (client) {
          const { data: sessionData } = await client.auth.getSession();
          const u = sessionData.session?.user;
          if (u?.id) {
            await prepareLocalWorkspaceForUser(u.id);
            authUser = { id: u.id, email: u.email ?? '' };
            lastSyncedAt = readLastSyncedAt(u.id);
          }
          if (!authListenerRegistered) {
            authListenerRegistered = true;
            client.auth.onAuthStateChange((event, session) => {
              const user = session?.user;
              if (user?.id) {
                set({
                  authUser: { id: user.id, email: user.email ?? '' },
                  lastSyncedAt: readLastSyncedAt(user.id),
                });
                if (event === 'SIGNED_IN' && get().workspaceMode === 'real') {
                  void get().syncWithCloudSmart({ silent: true, force: true });
                }
              } else {
                set({ authUser: null, lastSyncedAt: null, syncError: null });
              }
            });
          }
        }
      }

      if (!focusListenersRegistered && typeof window !== 'undefined') {
        focusListenersRegistered = true;
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'hidden') {
            flushPendingAutoPush();
            return;
          }
          if (
            document.visibilityState === 'visible' &&
            get().authUser &&
            get().workspaceMode === 'real'
          ) {
            void get().syncWithCloudSmart({ silent: true, force: false });
          }
        });
        window.addEventListener('pagehide', () => {
          flushPendingAutoPush();
        });
        window.addEventListener('focus', () => {
          if (get().authUser && get().workspaceMode === 'real') {
            void get().syncWithCloudSmart({ silent: true, force: false });
          }
        });
        window.addEventListener('online', () => {
          if (get().authUser && get().workspaceMode === 'real') {
            void get().syncWithCloudSmart({ silent: true, force: true });
          }
        });
        window.setInterval(() => {
          const { authUser: currentUser, workspaceMode: currentMode, supabaseConfigured: isCfg } =
            get();
          if (
            !isCfg ||
            !currentUser ||
            currentMode !== 'real' ||
            document.visibilityState !== 'visible' ||
            syncInFlight ||
            autoPushTimer !== null
          ) {
            return;
          }
          void (async () => {
            const remoteRev = await fetchRemoteSyncRevision(currentUser.id);
            if (!remoteRev) return;
            const localRev = readLastSyncedAt(currentUser.id);
            if (remoteRev !== localRev) {
              void get().syncWithCloudSmart({ silent: true, force: true });
            }
          })();
        }, LIVE_POLL_INTERVAL_MS);
      }

      set({ data, authUser, lastSyncedAt, initialized: true, loading: false });

      if (configured && authUser && mode === 'real') {
        void get().syncWithCloudSmart({ silent: true, force: true });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erro ao inicializar banco de dados.';
      set({ error: message, loading: false, initialized: true });
    }
  },

  openAuthModal: () => set({ authModalOpen: true }),
  closeAuthModal: () => set({ authModalOpen: false }),

  signInWithPassword: async (email, password) => {
    const client = getSupabaseClient();
    if (!client) return { ok: false, message: 'Supabase não configurado neste ambiente.' };
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) {
      const msg = /invalid login/i.test(error.message)
        ? 'E-mail ou senha incorretos.'
        : /email not confirmed/i.test(error.message)
          ? 'Confirme seu e-mail antes de entrar (verifique sua caixa de entrada).'
          : error.message;
      return { ok: false, message: msg };
    }
    if (data.user) {
      await prepareLocalWorkspaceForUser(data.user.id);
      set({
        authUser: { id: data.user.id, email: data.user.email ?? email },
        lastSyncedAt: readLastSyncedAt(data.user.id),
        syncError: null,
      });
      if (get().workspaceMode === 'real') {
        await get().syncWithCloudSmart({ silent: true, force: true });
      }
    }
    get().pushToast('success', 'Login realizado com sucesso!');
    return { ok: true, message: 'Conectado.' };
  },

  signUpWithPassword: async (email, password) => {
    const client = getSupabaseClient();
    if (!client) return { ok: false, message: 'Supabase não configurado neste ambiente.' };
    const { data, error } = await client.auth.signUp({ email, password });
    if (error) return { ok: false, message: error.message };
    if (data.session?.user) {
      await prepareLocalWorkspaceForUser(data.session.user.id);
      set({
        authUser: { id: data.session.user.id, email: data.session.user.email ?? email },
        lastSyncedAt: readLastSyncedAt(data.session.user.id),
        syncError: null,
      });
      if (get().workspaceMode === 'real') {
        await get().syncWithCloudSmart({ silent: true, force: true });
      }
      get().pushToast('success', 'Conta criada e conectada!');
      return { ok: true, message: 'Conta criada e pronta para sincronizar!' };
    }
    return {
      ok: true,
      message: 'Conta criada! Verifique seu e-mail para confirmar o cadastro antes de entrar.',
    };
  },

  signInWithMagicLink: async (email) => {
    const client = getSupabaseClient();
    if (!client) return { ok: false, message: 'Supabase não configurado neste ambiente.' };
    const redirectTo = typeof window !== 'undefined' ? window.location.origin : undefined;
    const { error } = await client.auth.signInWithOtp({
      email,
      options: redirectTo ? { emailRedirectTo: redirectTo } : undefined,
    });
    if (error) return { ok: false, message: error.message };
    return {
      ok: true,
      message: 'Link enviado! Abra seu e-mail e clique no link para entrar automaticamente.',
    };
  },

  resetPasswordForEmail: async (email) => {
    const client = getSupabaseClient();
    if (!client) return { ok: false, message: 'Supabase não configurado neste ambiente.' };
    const redirectTo = typeof window !== 'undefined' ? window.location.origin : undefined;
    const { error } = await client.auth.resetPasswordForEmail(
      email,
      redirectTo ? { redirectTo } : undefined,
    );
    if (error) return { ok: false, message: error.message };
    return {
      ok: true,
      message: 'Enviamos um e-mail com o link para redefinir sua senha.',
    };
  },

  updatePassword: async (newPassword) => {
    const client = getSupabaseClient();
    if (!client) return { ok: false, message: 'Supabase não configurado neste ambiente.' };
    if (newPassword.length < 6) {
      return { ok: false, message: 'A nova senha precisa ter pelo menos 6 caracteres.' };
    }
    const { error } = await client.auth.updateUser({ password: newPassword });
    if (error) return { ok: false, message: error.message };
    get().pushToast('success', 'Senha alterada com sucesso!');
    return { ok: true, message: 'Senha atualizada com sucesso.' };
  },

  signOut: async () => {
    const client = getSupabaseClient();
    if (client) {
      await client.auth.signOut();
    }
    if (autoPushTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(autoPushTimer);
      autoPushTimer = null;
    }
    autoPushQueued = false;
    set({ authUser: null, lastSyncedAt: null, syncError: null });
    get().pushToast('info', 'Você saiu da sua conta. Seus dados locais continuam salvos.');
  },

  syncWithCloudSmart: async (opts) => {
    const silent = opts?.silent ?? false;
    const force = opts?.force ?? false;
    const { workspaceMode, authUser, supabaseConfigured } = get();

    if (!supabaseConfigured) {
      const msg = 'Supabase não configurado neste ambiente.';
      return { ok: false, message: msg };
    }
    if (workspaceMode !== 'real') {
      const msg = 'Troque para Dados Reais para sincronizar com a nuvem.';
      if (!silent) get().pushToast('error', msg);
      return { ok: false, message: msg };
    }
    if (!authUser) {
      if (!silent) set({ authModalOpen: true });
      return { ok: false, message: 'Faça login para sincronizar.' };
    }
    if (syncInFlight) {
      return { ok: true, message: 'Sincronização já em andamento.' };
    }
    if (!force && Date.now() - lastFocusSyncAtMs < FOCUS_SYNC_COOLDOWN_MS) {
      return { ok: true, message: 'Já sincronizado recentemente.' };
    }

    if (autoPushTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(autoPushTimer);
      autoPushTimer = null;
    }

    syncInFlight = true;
    lastFocusSyncAtMs = Date.now();
    set({ syncing: true, syncError: null });

    try {
      const repo = getFinanceRepository('real');
      const localData = await repo.loadAll();
      const pulled = await pullWorkspaceFromSupabase(authUser.id);
      const pendingDeletes = readPendingDeletes();

      set({ deletedCloudCount: pulled.deletedCount });

      const { merged, localHadChangesToPush } = mergeWorkspaceData({
        localData,
        remoteData: pulled.data,
        userId: authUser.id,
        remoteTombstones: pulled.tombstones,
        pendingDeletes,
      });

      await repo.importBackup({
        schemaVersion: 1,
        exportedAt: pulled.syncedAt,
        workspaceMode: 'real',
        data: merged,
      });
      await get().refreshData();

      const shouldPush =
        localHadChangesToPush ||
        Boolean(readLastLocalMutationAt()) ||
        !pulled.hasRemoteData;

      if (shouldPush) {
        const res = await pushWorkspaceToSupabase(merged, authUser.id, pendingDeletes);
        writeLastSyncedAt(authUser.id, res.syncedAt);
        writeLastLocalMutationAt(null);
        clearPendingDeletes();
        set({ syncing: false, lastSyncedAt: res.syncedAt, syncError: null });
        if (!silent) get().pushToast('success', 'Dados mesclados e sincronizados com a nuvem!');
        return { ok: true, message: 'Dados mesclados e sincronizados com a nuvem!' };
      }

      const effectiveSyncTs = computeWorkspaceLatestTimestamp(pulled.data) ?? pulled.syncedAt;
      writeLastSyncedAt(authUser.id, effectiveSyncTs);
      writeLastLocalMutationAt(null);
      set({ syncing: false, lastSyncedAt: effectiveSyncTs, syncError: null });
      if (!silent) get().pushToast('success', 'Dados atualizados com a nuvem!');
      return { ok: true, message: 'Dados atualizados com a nuvem!' };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha ao sincronizar com a nuvem.';
      set({ syncing: false, syncError: msg });
      if (!silent) get().pushToast('error', msg);
      return { ok: false, message: msg };
    } finally {
      syncInFlight = false;
      if (autoPushQueued) {
        autoPushQueued = false;
        scheduleAutoPush();
      }
    }
  },

  syncPushToCloud: async () => {
    const { workspaceMode, authUser } = get();
    if (workspaceMode !== 'real') {
      const msg = 'Troque para Dados Reais para sincronizar com a nuvem.';
      get().pushToast('error', msg);
      return { ok: false, message: msg };
    }
    if (!authUser) {
      set({ authModalOpen: true });
      return { ok: false, message: 'Faça login para sincronizar.' };
    }
    if (syncInFlight) {
      return { ok: true, message: 'Sincronização já em andamento.' };
    }
    if (autoPushTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(autoPushTimer);
      autoPushTimer = null;
    }
    syncInFlight = true;
    set({ syncing: true, syncError: null });
    try {
      const freshData = await getFinanceRepository('real').loadAll();
      const pendingDeletes = readPendingDeletes();
      const result = await pushWorkspaceToSupabase(freshData, authUser.id, pendingDeletes);
      writeLastSyncedAt(authUser.id, result.syncedAt);
      writeLastLocalMutationAt(null);
      clearPendingDeletes();
      set({ syncing: false, lastSyncedAt: result.syncedAt, syncError: null });
      const msg = 'Dados reais enviados para a nuvem com sucesso!';
      get().pushToast('success', msg);
      return { ok: true, message: msg };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha ao enviar dados para a nuvem.';
      set({ syncing: false, syncError: msg });
      get().pushToast('error', msg);
      return { ok: false, message: msg };
    } finally {
      syncInFlight = false;
      if (autoPushQueued) {
        autoPushQueued = false;
        scheduleAutoPush();
      }
    }
  },

  syncPullFromCloud: async () => {
    const { workspaceMode, authUser } = get();
    if (workspaceMode !== 'real') {
      const msg = 'Troque para Dados Reais para sincronizar com a nuvem.';
      get().pushToast('error', msg);
      return { ok: false, message: msg };
    }
    if (!authUser) {
      set({ authModalOpen: true });
      return { ok: false, message: 'Faça login para baixar seus dados.' };
    }
    if (syncInFlight) {
      return { ok: true, message: 'Sincronização já em andamento.' };
    }
    if (autoPushTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(autoPushTimer);
      autoPushTimer = null;
    }
    syncInFlight = true;
    set({ syncing: true, syncError: null });
    try {
      const pulled = await pullWorkspaceFromSupabase(authUser.id);
      set({ deletedCloudCount: pulled.deletedCount });
      if (!pulled.hasRemoteData) {
        set({ syncing: false });
        const msg =
          'Ainda não há dados salvos na nuvem para esta conta. Envie seus dados locais primeiro.';
        get().pushToast('info', msg);
        return { ok: false, message: msg };
      }
      const repo = getFinanceRepository('real');
      const localData = await repo.loadAll();
      const { merged } = mergeWorkspaceData({
        localData,
        remoteData: pulled.data,
        userId: authUser.id,
        remoteTombstones: pulled.tombstones,
        pendingDeletes: readPendingDeletes(),
      });
      await repo.importBackup({
        schemaVersion: 1,
        exportedAt: pulled.syncedAt,
        workspaceMode: 'real',
        data: merged,
      });
      await get().refreshData();
      const effectiveSyncTs = computeWorkspaceLatestTimestamp(pulled.data) ?? pulled.syncedAt;
      writeLastSyncedAt(authUser.id, effectiveSyncTs);
      writeLastLocalMutationAt(null);
      set({ syncing: false, lastSyncedAt: effectiveSyncTs, syncError: null });
      const msg = 'Dados baixados e mesclados da nuvem neste dispositivo!';
      get().pushToast('success', msg);
      return { ok: true, message: msg };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha ao baixar dados da nuvem.';
      set({ syncing: false, syncError: msg });
      get().pushToast('error', msg);
      return { ok: false, message: msg };
    } finally {
      syncInFlight = false;
      if (autoPushQueued) {
        autoPushQueued = false;
        scheduleAutoPush();
      }
    }
  },

  restoreCloudTrash: async () => {
    const { workspaceMode, authUser } = get();
    if (workspaceMode !== 'real') {
      const msg = 'Troque para Dados Reais para restaurar dados da nuvem.';
      get().pushToast('error', msg);
      return { ok: false, message: msg };
    }
    if (!authUser) {
      set({ authModalOpen: true });
      return { ok: false, message: 'Faça login para restaurar seus dados.' };
    }
    if (syncInFlight) {
      return { ok: false, message: 'Aguarde a sincronização atual terminar.' };
    }
    if (autoPushTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(autoPushTimer);
      autoPushTimer = null;
    }
    syncInFlight = true;
    set({ syncing: true, syncError: null });
    try {
      const { restoredTotal } = await restoreSoftDeletedCloudRecords(authUser.id);
      clearPendingDeletes();

      const repo = getFinanceRepository('real');
      const localData = await repo.loadAll();
      const pulled = await pullWorkspaceFromSupabase(authUser.id);
      const { merged, localHadChangesToPush } = mergeWorkspaceData({
        localData,
        remoteData: pulled.data,
        userId: authUser.id,
        pendingDeletes: [],
      });

      await repo.importBackup({
        schemaVersion: 1,
        exportedAt: pulled.syncedAt,
        workspaceMode: 'real',
        data: merged,
      });
      await get().refreshData();

      let finalSyncTs = computeWorkspaceLatestTimestamp(pulled.data) ?? pulled.syncedAt;
      if (localHadChangesToPush) {
        const pushRes = await pushWorkspaceToSupabase(merged, authUser.id, []);
        finalSyncTs = pushRes.syncedAt;
      }

      writeLastSyncedAt(authUser.id, finalSyncTs);
      writeLastLocalMutationAt(null);
      set({
        syncing: false,
        lastSyncedAt: finalSyncTs,
        deletedCloudCount: 0,
        syncError: null,
      });

      const msg =
        restoredTotal > 0
          ? `${restoredTotal} registro(s) restaurado(s) da nuvem com sucesso!`
          : 'Nenhum registro excluído encontrado na lixeira da nuvem.';
      get().pushToast(restoredTotal > 0 ? 'success' : 'info', msg);
      return { ok: true, message: msg };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha ao restaurar dados da nuvem.';
      set({ syncing: false, syncError: msg });
      get().pushToast('error', msg);
      return { ok: false, message: msg };
    } finally {
      syncInFlight = false;
      if (autoPushQueued) {
        autoPushQueued = false;
        scheduleAutoPush();
      }
    }
  },

  refreshData: async () => {
    const repo = getFinanceRepository(get().workspaceMode);
    const data = await repo.loadAll();
    set({ data });
  },

  setWorkspaceMode: async (mode) => {
    if (mode === get().workspaceMode && get().initialized) return;
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_MODE_KEY, mode);
    }
    set({ workspaceMode: mode, loading: true, error: null });
    try {
      const repo = getFinanceRepository(mode);
      await repo.initialize();
      const data = await repo.loadAll();
      set({
        data,
        loading: false,
        periodPreset: mode === 'demo' ? 'year' : 'month',
      });
      if (mode === 'real' && get().authUser) {
        void get().syncWithCloudSmart({ silent: true, force: true });
      }
      get().pushToast(
        'info',
        mode === 'demo'
          ? 'Modo Demonstração ativo (banco isolado).'
          : 'Modo Dados Reais ativo (banco pessoal isolado).',
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Falha ao alternar ambiente.';
      set({ error: message, loading: false });
      get().pushToast('error', message);
    }
  },

  setTheme: async (theme) => {
    applyThemeToDom(theme);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_THEME_KEY, theme);
    }
    set({ theme });
    try {
      const repo = getFinanceRepository(get().workspaceMode);
      const updated = await repo.updateSettings({ theme });
      set((state) => ({ data: { ...state.data, settings: updated } }));
      if (get().workspaceMode === 'real') {
        writeLastLocalMutationAt(new Date().toISOString());
        scheduleAutoPush();
      }
    } catch {
      // Tema já aplicado visualmente
    }
  },

  toggleTheme: async () => {
    await get().setTheme(get().theme === 'dark' ? 'light' : 'dark');
  },

  setPeriodPreset: (preset) => set({ periodPreset: preset }),
  setReferenceMonth: (month) => set({ referenceMonth: month }),
  setCustomRange: (range) => set({ customRange: range, periodPreset: 'custom' }),

  openQuickTxModal: (opts) =>
    set({
      quickTxModal: {
        open: true,
        defaultType: opts?.defaultType ?? 'expense',
        defaultStatus: opts?.defaultStatus,
        defaultCardId: opts?.defaultCardId,
        defaultInvoiceMonth: opts?.defaultInvoiceMonth,
        defaultDestinationAccountId: opts?.defaultDestinationAccountId,
        defaultDescription: opts?.defaultDescription,
        editingTx: opts?.editingTx ?? null,
      },
    }),

  closeQuickTxModal: () =>
    set({
      quickTxModal: {
        open: false,
        defaultType: 'expense',
        defaultStatus: undefined,
        defaultCardId: undefined,
        defaultInvoiceMonth: undefined,
        defaultDestinationAccountId: undefined,
        defaultDescription: undefined,
        editingTx: null,
      },
    }),

  updateSettings: async (patch) => {
    const repo = getFinanceRepository(get().workspaceMode);
    await repo.updateSettings(patch);
    await afterLocalMutation();
    get().pushToast('success', 'Configurações salvas.');
  },

  saveAccount: async (account) => {
    const repo = getFinanceRepository(get().workspaceMode);
    await repo.upsertAccount(account);
    await afterLocalMutation();
    get().pushToast('success', 'Conta salva com sucesso.');
  },

  deleteAccount: async (id) => {
    const mode = get().workspaceMode;
    const repo = getFinanceRepository(mode);
    await repo.deleteAccount(id);
    if (mode === 'real') {
      addPendingDeletes([{ table: SUPABASE_TABLES.accounts, namespace: 'accounts', rawId: id }]);
    }
    await afterLocalMutation();
    get().pushToast('success', 'Conta excluída.');
  },

  saveCreditCard: async (card) => {
    const repo = getFinanceRepository(get().workspaceMode);
    await repo.upsertCreditCard(card);
    await afterLocalMutation();
    get().pushToast('success', 'Cartão salvo com sucesso.');
  },

  deleteCreditCard: async (id) => {
    const mode = get().workspaceMode;
    const repo = getFinanceRepository(mode);
    await repo.deleteCreditCard(id);
    if (mode === 'real') {
      addPendingDeletes([
        { table: SUPABASE_TABLES.creditCards, namespace: 'credit_cards', rawId: id },
      ]);
    }
    await afterLocalMutation();
    get().pushToast('success', 'Cartão excluído.');
  },

  saveCategory: async (category) => {
    const repo = getFinanceRepository(get().workspaceMode);
    await repo.upsertCategory(category);
    await afterLocalMutation();
    get().pushToast('success', 'Categoria salva.');
  },

  deleteCategory: async (id) => {
    const mode = get().workspaceMode;
    const repo = getFinanceRepository(mode);
    await repo.deleteCategory(id);
    if (mode === 'real') {
      addPendingDeletes([
        { table: SUPABASE_TABLES.categories, namespace: 'categories', rawId: id },
      ]);
    }
    await afterLocalMutation();
    get().pushToast('success', 'Categoria excluída.');
  },

  saveTransaction: async (tx) => {
    const repo = getFinanceRepository(get().workspaceMode);
    await repo.upsertTransaction(tx);
    await afterLocalMutation();
    get().pushToast('success', 'Movimentação registrada.');
  },

  bulkImportTransactions: async (txs) => {
    const repo = getFinanceRepository(get().workspaceMode);
    const count = await repo.bulkAddTransactions(txs);
    await afterLocalMutation();
    if (count > 0) {
      get().pushToast('success', `${count} lançamento(s) adicionado(s) com sucesso.`);
    } else {
      get().pushToast('info', 'Todos os lançamentos selecionados já existiam no extrato.');
    }
    return count;
  },

  deleteTransaction: async (id) => {
    const mode = get().workspaceMode;
    const repo = getFinanceRepository(mode);
    await repo.deleteTransaction(id);
    if (mode === 'real') {
      addPendingDeletes([
        { table: SUPABASE_TABLES.transactions, namespace: 'transactions', rawId: id },
      ]);
    }
    await afterLocalMutation();
    get().pushToast('success', 'Movimentação excluída.');
  },

  markTransactionPaid: async (tx) => {
    const nowIso = new Date().toISOString();
    const today = nowIso.slice(0, 10);
    await get().saveTransaction({
      ...tx,
      status: 'paid',
      paidAt: today,
      updatedAt: nowIso,
    });
  },

  saveRecurrence: async (rec) => {
    const repo = getFinanceRepository(get().workspaceMode);
    await repo.upsertRecurrence(rec);
    await afterLocalMutation();
    get().pushToast('success', 'Recorrência salva.');
  },

  deleteRecurrence: async (id) => {
    const mode = get().workspaceMode;
    const repo = getFinanceRepository(mode);
    await repo.deleteRecurrence(id);
    if (mode === 'real') {
      addPendingDeletes([
        { table: SUPABASE_TABLES.recurrences, namespace: 'recurrences', rawId: id },
      ]);
    }
    await afterLocalMutation();
    get().pushToast('success', 'Recorrência removida.');
  },

  generateMonthRecurrences: async (targetMonth = getCurrentMonth()) => {
    const { data, workspaceMode } = get();
    const drafts = computeRecurrenceDrafts(data.recurrences, data.transactions, targetMonth);
    if (drafts.length === 0) {
      get().pushToast('info', 'Nenhum lançamento recorrente pendente para este mês.');
      return 0;
    }
    const now = new Date().toISOString();
    const txs: Transaction[] = drafts.map((d) => ({
      ...d,
      id: createId('tx'),
      createdAt: now,
      updatedAt: now,
    }));
    const repo = getFinanceRepository(workspaceMode);
    const count = await repo.bulkAddTransactions(txs);
    await afterLocalMutation();
    get().pushToast('success', `${count} lançamento(s) recorrente(s) gerado(s) para ${targetMonth}.`);
    return count;
  },

  saveDebt: async (debt, regenerateSchedule = true) => {
    const mode = get().workspaceMode;
    const repo = getFinanceRepository(mode);
    const oldInstallments =
      regenerateSchedule && mode === 'real'
        ? get().data.debtInstallments.filter((i) => i.debtId === debt.id)
        : [];
    await repo.upsertDebt(debt);
    if (regenerateSchedule) {
      const remaining = Math.max(0, debt.totalInstallments - debt.paidInstallments);
      const schedule = generateAmortizationSchedule({
        principal: debt.currentBalance,
        monthlyRate: debt.nominalInterestRateMonthly,
        totalInstallments: remaining,
        system: debt.amortizationSystem,
        customInstallment: debt.amortizationSystem === 'CUSTOM' ? debt.installmentAmount : undefined,
        firstDueDate: debt.firstDueDate,
      });
      const now = new Date().toISOString();
      const installments: DebtInstallment[] = schedule.rows.map((row) => ({
        id: createId('inst'),
        debtId: debt.id,
        ...row,
        status: 'pending',
        isExtraordinary: false,
        createdAt: now,
        updatedAt: now,
      }));
      await repo.replaceDebtInstallments(debt.id, installments);
      if (oldInstallments.length > 0) {
        addPendingDeletes(
          oldInstallments.map((inst) => ({
            table: SUPABASE_TABLES.debtInstallments,
            namespace: 'debt_installments',
            rawId: inst.id,
          })),
        );
      }
      if (schedule.firstInstallment > 0 && !debt.installmentAmount) {
        await repo.upsertDebt({ ...debt, installmentAmount: schedule.firstInstallment });
      }
    }
    await afterLocalMutation();
    get().pushToast('success', 'Dívida salva com cronograma de parcelas.');
  },

  deleteDebt: async (id) => {
    const mode = get().workspaceMode;
    const oldInstallments =
      mode === 'real' ? get().data.debtInstallments.filter((i) => i.debtId === id) : [];
    const repo = getFinanceRepository(mode);
    await repo.deleteDebt(id);
    if (mode === 'real') {
      addPendingDeletes([
        { table: SUPABASE_TABLES.debts, namespace: 'debts', rawId: id },
        ...oldInstallments.map((inst) => ({
          table: SUPABASE_TABLES.debtInstallments,
          namespace: 'debt_installments',
          rawId: inst.id,
        })),
      ]);
    }
    await afterLocalMutation();
    get().pushToast('success', 'Dívida removida.');
  },

  payDebtInstallment: async ({ installmentId, paidAt, accountId, categoryId }) => {
    const repo = getFinanceRepository(get().workspaceMode);
    await repo.markDebtInstallmentPaid({
      installmentId,
      paidAt: paidAt ?? getCurrentIsoDate(),
      accountId,
      categoryId,
    });
    await afterLocalMutation();
    get().pushToast('success', 'Parcela marcada como paga!');
  },

  applyExtraordinaryAmortization: async ({ debtId, extraAmount, paidAt, mode, accountId, notes }) => {
    const repo = getFinanceRepository(get().workspaceMode);
    await repo.applyExtraordinaryDebtPayment({
      debtId,
      extraAmount,
      paidAt: paidAt ?? getCurrentIsoDate(),
      mode,
      accountId,
      notes,
    });
    await afterLocalMutation();
    get().pushToast('success', 'Amortização extraordinária aplicada com sucesso!');
  },

  saveInvestment: async (investment, options) => {
    const repo = getFinanceRepository(get().workspaceMode);
    const existing = get().data.investments.find((i) => i.id === investment.id);
    await repo.upsertInvestment(investment);

    if (!existing && options?.debitInitialFromAccount && investment.accountId && investment.totalContributed > 0) {
      const now = new Date().toISOString();
      await repo.recordInvestmentMovement({
        id: createId('mov'),
        investmentId: investment.id,
        type: 'contribution',
        date: getCurrentIsoDate(),
        quantity: investment.quantity > 0 ? investment.quantity : undefined,
        unitPrice: investment.averageCost > 0 ? investment.averageCost : undefined,
        grossAmount: investment.totalContributed,
        feeAmount: 0,
        taxAmount: 0,
        netAmount: investment.totalContributed,
        linkedAccountId: investment.accountId,
        notes: 'Aplicação inicial',
        createdAt: now,
        updatedAt: now,
      });
      // Garante que o valor de mercado permaneça exatamente o informado pelo usuário
      await repo.updateInvestmentMarketValue(investment.id, investment.currentMarketValue, now);
    }

    await afterLocalMutation();
    get().pushToast('success', 'Investimento salvo na carteira.');
  },

  deleteInvestment: async (id) => {
    const mode = get().workspaceMode;
    const oldMovs =
      mode === 'real' ? get().data.investmentMovements.filter((m) => m.investmentId === id) : [];
    const repo = getFinanceRepository(mode);
    await repo.deleteInvestment(id);
    if (mode === 'real') {
      const deletes: Array<Omit<PendingCloudDelete, 'deletedAt'>> = [
        { table: SUPABASE_TABLES.investments, namespace: 'investments', rawId: id },
        ...oldMovs.map((m) => ({
          table: SUPABASE_TABLES.investmentMovements,
          namespace: 'investment_movements',
          rawId: m.id,
        })),
      ];
      for (const m of oldMovs) {
        if (m.linkedTransactionId) {
          deletes.push({
            table: SUPABASE_TABLES.transactions,
            namespace: 'transactions',
            rawId: m.linkedTransactionId,
          });
        }
      }
      addPendingDeletes(deletes);
    }
    await afterLocalMutation();
    get().pushToast('success', 'Investimento removido.');
  },

  updateInvestmentValuation: async (investmentId, newMarketValue) => {
    const repo = getFinanceRepository(get().workspaceMode);
    await repo.updateInvestmentMarketValue(investmentId, newMarketValue);
    await afterLocalMutation();
    get().pushToast('success', 'Valor atual atualizado.');
  },

  recordInvestmentMovement: async (movement, options) => {
    const repo = getFinanceRepository(get().workspaceMode);
    await repo.recordInvestmentMovement(movement, options);
    await afterLocalMutation();
    get().pushToast('success', 'Movimentação de investimento registrada.');
  },

  deleteInvestmentMovement: async (id) => {
    const mode = get().workspaceMode;
    const repo = getFinanceRepository(mode);
    await repo.deleteInvestmentMovement(id);
    if (mode === 'real') {
      addPendingDeletes([
        {
          table: SUPABASE_TABLES.investmentMovements,
          namespace: 'investment_movements',
          rawId: id,
        },
      ]);
    }
    await afterLocalMutation();
    get().pushToast('success', 'Movimentação removida.');
  },

  saveSimulationScenario: async (scenario) => {
    const repo = getFinanceRepository(get().workspaceMode);
    await repo.upsertSimulationScenario(scenario);
    await afterLocalMutation();
    get().pushToast('success', `Cenário "${scenario.name}" salvo.`);
  },

  deleteSimulationScenario: async (id) => {
    const mode = get().workspaceMode;
    const repo = getFinanceRepository(mode);
    await repo.deleteSimulationScenario(id);
    if (mode === 'real') {
      addPendingDeletes([
        {
          table: SUPABASE_TABLES.simulationScenarios,
          namespace: 'simulation_scenarios',
          rawId: id,
        },
      ]);
    }
    await afterLocalMutation();
    get().pushToast('success', 'Cenário removido.');
  },

  saveMilestone: async (milestone) => {
    const repo = getFinanceRepository(get().workspaceMode);
    await repo.upsertMilestone(milestone);
    await afterLocalMutation();
    get().pushToast('success', 'Marco patrimonial salvo.');
  },

  deleteMilestone: async (id) => {
    const mode = get().workspaceMode;
    const repo = getFinanceRepository(mode);
    await repo.deleteMilestone(id);
    if (mode === 'real') {
      addPendingDeletes([
        { table: SUPABASE_TABLES.milestones, namespace: 'milestones', rawId: id },
      ]);
    }
    await afterLocalMutation();
    get().pushToast('success', 'Marco removido.');
  },

  sendToHp12c: (payload) => set({ hp12cTransferPayload: payload }),
  clearHp12cTransfer: () => set({ hp12cTransferPayload: null }),

  completeQuickOnboarding: async (params) => {
    const repo = getFinanceRepository(get().workspaceMode);
    const now = new Date().toISOString();
    const today = getCurrentIsoDate();
    const currentMonth = getCurrentMonth();
    const checkingId = createId('acc');
    const incomeRecId = createId('rec');

    const alreadyReceived = params.incomeAlreadyReceivedThisMonth ?? true;
    const knowsEssential =
      params.knowsEssentialExpenses ?? params.monthlyEssentialExpenses > 0;
    const monthlyIncome = Math.max(0, roundMoney(params.monthlyNetIncome));
    const currentOpBalance = roundMoney(params.operationalBalance);

    // Se a renda do mês já entrou na conta, desconta do initialBalance para que o
    // Saldo Disponível exibido continue exatamente igual ao informado (inclusive negativo!).
    const checkingInitialBalance =
      monthlyIncome > 0 && alreadyReceived
        ? roundMoney(currentOpBalance - monthlyIncome)
        : currentOpBalance;

    await repo.upsertAccount({
      id: checkingId,
      name: 'Conta do Dia a Dia',
      type: 'checking',
      purpose: 'operational',
      initialBalance: checkingInitialBalance,
      color: '#3B82F6',
      archived: false,
      createdAt: now,
      updatedAt: now,
    });

    await repo.upsertAccount({
      id: createId('acc'),
      name: 'Reserva de Emergência (Poupança)',
      type: 'savings',
      purpose: 'emergency_reserve',
      initialBalance: Math.max(0, roundMoney(params.emergencyReserveBalance)),
      color: '#06B6D4',
      archived: false,
      notes: 'Separada do dinheiro de longo prazo. Pode começar na Poupança!',
      createdAt: now,
      updatedAt: now,
    });

    await repo.upsertAccount({
      id: createId('acc'),
      name: 'Investimentos Longo Prazo',
      type: 'brokerage',
      purpose: 'retirement',
      initialBalance: 0,
      color: '#10B981',
      archived: false,
      notes: 'Patrimônio focado em independência financeira.',
      createdAt: now,
      updatedAt: now,
    });

    if (monthlyIncome > 0) {
      await repo.upsertRecurrence({
        id: incomeRecId,
        description: 'Renda mensal principal',
        type: 'income',
        amount: monthlyIncome,
        frequency: 'monthly',
        dayOfMonth: 5,
        accountId: checkingId,
        categoryId: 'cat-inc-salary',
        startDate: today,
        active: true,
        createdAt: now,
        updatedAt: now,
      });

      // Lança imediatamente no mês atual para já aparecer no Dashboard
      await repo.upsertTransaction({
        id: createId('tx'),
        description: 'Renda mensal principal',
        type: 'income',
        status: alreadyReceived ? 'paid' : 'pending',
        amount: monthlyIncome,
        date: today,
        dueDate: alreadyReceived ? undefined : today,
        paidAt: alreadyReceived ? today : undefined,
        accountId: checkingId,
        categoryId: 'cat-inc-salary',
        recurrenceId: incomeRecId,
        competenceMonth: currentMonth,
        notes: 'Criado automaticamente pelo guia rápido.',
        createdAt: now,
        updatedAt: now,
      });
    }

    if (knowsEssential && params.monthlyEssentialExpenses > 0) {
      await repo.upsertRecurrence({
        id: createId('rec'),
        description: 'Despesas essenciais estimadas',
        type: 'expense',
        amount: roundMoney(params.monthlyEssentialExpenses),
        frequency: 'monthly',
        dayOfMonth: 10,
        accountId: checkingId,
        categoryId: 'cat-exp-housing',
        startDate: today,
        active: true,
        createdAt: now,
        updatedAt: now,
      });
    }

    const monthlyReserveGoal = Math.max(0, roundMoney(params.monthlyReserveGoal ?? 0));
    if (monthlyReserveGoal > 0) {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(STORAGE_MONTHLY_RESERVE_GOAL_KEY, String(monthlyReserveGoal));
      }
      const starterTarget =
        knowsEssential && params.monthlyEssentialExpenses > 0
          ? roundMoney(params.monthlyEssentialExpenses * params.emergencyReserveMonths)
          : Math.max(1000, roundMoney(monthlyReserveGoal * 6));
      await repo.upsertMilestone({
        id: 'ms-starter-reserve',
        title: 'Primeira Reserva (Poupança / Liquidez)',
        type: 'emergency_reserve',
        targetAmount: starterTarget,
        purpose: 'emergency_reserve',
        isSystem: false,
        notes: `Aporte mensal planejado: R$ ${monthlyReserveGoal.toFixed(2).replace('.', ',')}`,
        createdAt: now,
        updatedAt: now,
      });
    }

    const currentAge =
      params.currentAge !== undefined && Number.isFinite(params.currentAge)
        ? Math.min(100, Math.max(14, Math.round(params.currentAge)))
        : undefined;
    const minTargetAge = Math.max(18, (currentAge ?? 32) + 1);
    const targetIndependenceAge =
      params.targetIndependenceAge !== undefined && Number.isFinite(params.targetIndependenceAge)
        ? Math.min(110, Math.max(minTargetAge, Math.round(params.targetIndependenceAge)))
        : undefined;

    await repo.updateSettings({
      displayName: params.displayName || 'Usuário',
      ...(currentAge !== undefined ? { currentAge } : {}),
      ...(targetIndependenceAge !== undefined ? { targetIndependenceAge } : {}),
      emergencyReserveMonths: params.emergencyReserveMonths,
      desiredRetirementMonthlyIncome: params.desiredRetirementMonthlyIncome,
    });

    await repo.syncCurrentMonthSnapshot(currentMonth);
    await afterLocalMutation();
    set({ periodPreset: 'month', referenceMonth: currentMonth });
    get().pushToast('success', 'Pronto! Seu painel foi atualizado com seus dados.');
  },

  saveMonthlySnapshot: async (snapshot) => {
    const repo = getFinanceRepository(get().workspaceMode);
    await repo.upsertMonthlySnapshot(snapshot);
    await afterLocalMutation();
    get().pushToast('success', `Fechamento patrimonial de ${snapshot.month} salvo.`);
  },

  deleteMonthlySnapshot: async (id) => {
    const mode = get().workspaceMode;
    const snap = get().data.monthlySnapshots.find((s) => s.id === id);
    const repo = getFinanceRepository(mode);
    await repo.deleteMonthlySnapshot(id);
    if (mode === 'real') {
      addPendingDeletes([
        {
          table: SUPABASE_TABLES.monthlySnapshots,
          namespace: 'monthly_snapshots',
          rawId: snap?.month ?? id,
        },
      ]);
    }
    await afterLocalMutation();
    get().pushToast('success', 'Fechamento mensal removido.');
  },

  syncSnapshotNow: async (month = getCurrentMonth()) => {
    const repo = getFinanceRepository(get().workspaceMode);
    await repo.syncCurrentMonthSnapshot(month);
    await afterLocalMutation();
    get().pushToast('success', `Fechamento de ${month} recalculado.`);
  },

  exportBackup: async () => {
    const repo = getFinanceRepository(get().workspaceMode);
    return repo.exportBackup();
  },

  importBackup: async (backup) => {
    const repo = getFinanceRepository(get().workspaceMode);
    await repo.importBackup(backup);
    await afterLocalMutation();
    get().pushToast('success', 'Backup importado com sucesso.');
  },

  resetDemoData: async () => {
    const repo = getFinanceRepository(get().workspaceMode);
    await repo.resetDemoData();
    await get().refreshData();
    get().pushToast('success', 'Dados de demonstração restaurados para 12 meses.');
  },
  };
});
