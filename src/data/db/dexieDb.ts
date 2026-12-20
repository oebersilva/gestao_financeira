import Dexie, { type Table } from 'dexie';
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
  WorkspaceMode,
} from '@/domain/types';

export const WORKSPACE_DB_NAMES: Record<WorkspaceMode, string> = {
  real: 'pfi_real_v1',
  demo: 'pfi_demo_v1',
};

export class PersonalFinanceDB extends Dexie {
  settings!: Table<UserSettings, string>;
  accounts!: Table<Account, string>;
  creditCards!: Table<CreditCard, string>;
  categories!: Table<Category, string>;
  transactions!: Table<Transaction, string>;
  recurrences!: Table<Recurrence, string>;
  debts!: Table<Debt, string>;
  debtInstallments!: Table<DebtInstallment, string>;
  investments!: Table<Investment, string>;
  investmentMovements!: Table<InvestmentMovement, string>;
  milestones!: Table<Milestone, string>;
  simulationScenarios!: Table<SimulationScenario, string>;
  monthlySnapshots!: Table<MonthlySnapshot, string>;

  constructor(dbName: string) {
    super(dbName);
    this.version(1).stores({
      settings: 'id',
      accounts: 'id, purpose, type, archived',
      creditCards: 'id, paymentAccountId, archived',
      categories: 'id, type, isSystem, archived',
      transactions:
        'id, date, type, status, accountId, destinationAccountId, categoryId, creditCardId, invoiceMonth, recurrenceId, competenceMonth, importHash',
      recurrences: 'id, type, active, accountId, categoryId',
      debts: 'id, status, type, amortizationSystem',
      debtInstallments: 'id, debtId, status, dueDate, installmentNumber',
      investments: 'id, purpose, assetClass, accountId',
      investmentMovements: 'id, investmentId, type, date',
      milestones: 'id, type, purpose, isSystem',
      simulationScenarios: 'id, tool, isBaseline',
      monthlySnapshots: 'id, &month, isManualOverride',
    });
  }
}

const dbCache = new Map<WorkspaceMode, PersonalFinanceDB>();

/**
 * Retorna a instância IndexedDB isolada para o modo selecionado.
 * Dados reais (`pfi_real_v1`) e demonstração (`pfi_demo_v1`) são fisicamente separados.
 */
export function getWorkspaceDb(mode: WorkspaceMode): PersonalFinanceDB {
  let instance = dbCache.get(mode);
  if (!instance) {
    instance = new PersonalFinanceDB(WORKSPACE_DB_NAMES[mode]);
    dbCache.set(mode, instance);
  }
  return instance;
}

export function closeWorkspaceDb(mode: WorkspaceMode): void {
  const instance = dbCache.get(mode);
  if (instance) {
    instance.close();
    dbCache.delete(mode);
  }
}
