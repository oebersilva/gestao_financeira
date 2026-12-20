import type {
  Account,
  Category,
  CreditCard,
  Debt,
  DebtInstallment,
  Investment,
  InvestmentMovement,
  Milestone,
  MonthlySnapshot,
  Recurrence,
  SimulationScenario,
  Transaction,
  UserSettings,
  WorkspaceBackup,
  WorkspaceData,
  WorkspaceMode,
} from '@/domain/types';

export interface FinanceRepository {
  readonly mode: WorkspaceMode;
  initialize(): Promise<void>;
  loadAll(): Promise<WorkspaceData>;

  // Settings
  updateSettings(patch: Partial<UserSettings>): Promise<UserSettings>;

  // Accounts
  upsertAccount(account: Account): Promise<Account>;
  deleteAccount(id: string): Promise<void>;

  // Credit Cards
  upsertCreditCard(card: CreditCard): Promise<CreditCard>;
  deleteCreditCard(id: string): Promise<void>;

  // Categories
  upsertCategory(category: Category): Promise<Category>;
  deleteCategory(id: string): Promise<void>;

  // Transactions
  upsertTransaction(tx: Transaction): Promise<Transaction>;
  bulkAddTransactions(txs: Transaction[]): Promise<number>;
  deleteTransaction(id: string): Promise<void>;

  // Recurrences
  upsertRecurrence(rec: Recurrence): Promise<Recurrence>;
  deleteRecurrence(id: string): Promise<void>;

  // Debts & Installments
  upsertDebt(debt: Debt): Promise<Debt>;
  deleteDebt(id: string): Promise<void>;
  replaceDebtInstallments(debtId: string, installments: DebtInstallment[]): Promise<void>;
  markDebtInstallmentPaid(params: {
    installmentId: string;
    paidAt: string;
    accountId?: string;
    categoryId?: string;
  }): Promise<void>;
  applyExtraordinaryDebtPayment(params: {
    debtId: string;
    extraAmount: number;
    paidAt: string;
    mode: 'reduce_term' | 'reduce_installment';
    accountId?: string;
    categoryId?: string;
    notes?: string;
  }): Promise<void>;

  // Investments & Movements
  upsertInvestment(investment: Investment): Promise<Investment>;
  deleteInvestment(id: string): Promise<void>;
  updateInvestmentMarketValue(
    investmentId: string,
    newMarketValue: number,
    updatedAt?: string,
  ): Promise<void>;
  recordInvestmentMovement(
    movement: InvestmentMovement,
    options?: { createPassiveIncomeTx?: boolean },
  ): Promise<InvestmentMovement>;
  deleteInvestmentMovement(id: string): Promise<void>;

  // Monthly Snapshots (histórico patrimonial plurianual)
  upsertMonthlySnapshot(snapshot: MonthlySnapshot): Promise<MonthlySnapshot>;
  deleteMonthlySnapshot(id: string): Promise<void>;
  syncCurrentMonthSnapshot(month?: string): Promise<MonthlySnapshot>;

  // Simulation Scenarios
  upsertSimulationScenario(scenario: SimulationScenario): Promise<SimulationScenario>;
  deleteSimulationScenario(id: string): Promise<void>;

  // Milestones
  upsertMilestone(milestone: Milestone): Promise<Milestone>;
  deleteMilestone(id: string): Promise<void>;

  // Backup / Reset
  exportBackup(): Promise<WorkspaceBackup>;
  importBackup(backup: WorkspaceBackup): Promise<void>;
  resetDemoData(): Promise<void>;
}
