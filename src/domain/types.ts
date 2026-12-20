export type WorkspaceMode = 'real' | 'demo';

export type ThemeMode = 'dark' | 'light';

/**
 * Finalidade patrimonial obrigatória para segregação estrita:
 * - operational: liquidez do dia a dia (conta corrente, carteira física)
 * - emergency_reserve: reserva de emergência (não entra em patrimônio de aposentadoria)
 * - retirement: patrimônio destinado à independência financeira / aposentadoria
 * - goal: patrimônio destinado a outros objetivos (viagem, imóvel, troca de carro etc.)
 */
export type AccountPurpose = 'operational' | 'emergency_reserve' | 'retirement' | 'goal';
export type WealthPurpose = 'emergency_reserve' | 'retirement' | 'goal';

export type AccountType = 'checking' | 'savings' | 'brokerage' | 'cash' | 'digital_wallet' | 'other';

export type CategoryType = 'income' | 'expense';

export type IncomeSubtype =
  | 'salary'
  | 'pro_labore'
  | 'service'
  | 'extra'
  | 'yield'
  | 'other';

export type TransactionType = 'income' | 'expense' | 'transfer' | 'card_payment';

export type TransactionStatus = 'paid' | 'pending' | 'scheduled' | 'cancelled';

export type RecurrenceFrequency =
  | 'weekly'
  | 'monthly'
  | 'quarterly'
  | 'semiannual'
  | 'annual';

export type DebtType =
  | 'loan'
  | 'financing'
  | 'personal'
  | 'installment'
  | 'credit_card'
  | 'other';

export type AmortizationSystem = 'PRICE' | 'SAC' | 'SAM' | 'CUSTOM';

export type AssetClass =
  | 'tesouro_direto'
  | 'cdb'
  | 'lci'
  | 'lca'
  | 'fund'
  | 'stock'
  | 'etf'
  | 'fii'
  | 'crypto'
  | 'other';

export type LiquidityType = 'daily' | 'd1' | 'd30' | 'maturity' | 'low';

export type InvestmentMovementType =
  | 'contribution'
  | 'redemption'
  | 'dividend'
  | 'jcp'
  | 'interest'
  | 'fee'
  | 'tax'
  | 'split'
  | 'adjustment';

export type MilestoneType = 'net_worth' | 'invested' | 'emergency_reserve' | 'passive_income' | 'custom';

export type SimulationToolType =
  | 'investment_simulator'
  | 'retirement'
  | 'withdrawal'
  | 'stress_test'
  | 'debt_strategy'
  | 'hp12c_snapshot';

export type PeriodPreset = 'month' | 'quarter' | 'semester' | 'year' | 'custom';

export interface DateRange {
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
}

export interface BaseEntity {
  id: string;
  userId?: string;
  createdAt: string; // ISO timestamp
  updatedAt: string; // ISO timestamp
}

export interface UserSettings extends BaseEntity {
  displayName: string;
  currency: 'BRL';
  currentAge: number;
  targetIndependenceAge: number;
  lifeExpectancyAge: number;
  desiredRetirementMonthlyIncome: number;
  estimatedSocialSecurityMonthly: number;
  expectedAnnualNominalReturn: number; // ex.: 0.105 = 10,5% a.a.
  expectedAnnualInflation: number;     // ex.: 0.045 = 4,5% a.a.
  safeWithdrawalRateAnnual: number;    // ex.: 0.04  = 4,0% a.a.
  emergencyReserveMonths: 3 | 6 | 12;
  theme: ThemeMode;
}

export interface Account extends BaseEntity {
  name: string;
  institution?: string;
  type: AccountType;
  purpose: AccountPurpose;
  initialBalance: number;
  color: string;
  archived: boolean;
  notes?: string;
}

export interface CreditCard extends BaseEntity {
  name: string;
  brand?: string;
  paymentAccountId: string;
  limitAmount: number;
  closingDay: number; // 1..28/31
  dueDay: number;     // 1..28/31
  color: string;
  archived: boolean;
}

export interface Category extends BaseEntity {
  name: string;
  type: CategoryType;
  incomeSubtype?: IncomeSubtype;
  isEssential: boolean;
  isTax: boolean;
  isProvision: boolean;
  color: string;
  icon: string;
  isSystem: boolean;
  archived: boolean;
}

export interface Transaction extends BaseEntity {
  description: string;
  type: TransactionType;
  status: TransactionStatus;
  /**
   * Para receitas: valor líquido efetivamente disponível (grossAmount - taxAmount - provisionAmount).
   * Para despesas, transferências e pagamento de fatura: valor absoluto positivo (> 0).
   */
  amount: number;
  /** Valor bruto opcional (principalmente para salários, pró-labore e prestação de serviços) */
  grossAmount?: number;
  /** Impostos retidos / associados ao lançamento */
  taxAmount?: number;
  /** Provisões retidas (ex.: 13º, férias, IR anual, reserva de tributos PJ) */
  provisionAmount?: number;
  date: string;            // YYYY-MM-DD (data de competência / realização)
  dueDate?: string;        // YYYY-MM-DD (vencimento para contas a pagar/receber)
  paidAt?: string;         // YYYY-MM-DD (data efetiva de liquidação)
  accountId: string;
  /** Obrigatório quando type === 'transfer' e diferente de accountId */
  destinationAccountId?: string;
  /** Opcional quando compra pertence a um cartão de crédito */
  creditCardId?: string;
  /** Mês de competência da fatura (YYYY-MM) */
  invoiceMonth?: string;
  /** Obrigatório para income/expense; omitido em transfer/card_payment */
  categoryId?: string;
  recurrenceId?: string;
  debtInstallmentId?: string;
  /** Mês de referência da geração de recorrência (YYYY-MM) */
  competenceMonth?: string;
  /** Hash determinístico para detecção de duplicidades em importações CSV/Excel */
  importHash?: string;
  tags?: string[];
  notes?: string;
}

export interface Recurrence extends BaseEntity {
  description: string;
  type: 'income' | 'expense';
  amount: number;
  grossAmount?: number;
  taxAmount?: number;
  provisionAmount?: number;
  frequency: RecurrenceFrequency;
  dayOfMonth: number; // 1..28/31
  accountId: string;
  categoryId: string;
  startDate: string;  // YYYY-MM-DD
  endDate?: string;   // YYYY-MM-DD
  active: boolean;
  notes?: string;
}

export interface Debt extends BaseEntity {
  name: string;
  creditor: string;
  type: DebtType;
  originalAmount: number;
  currentBalance: number;
  nominalInterestRateMonthly: number; // ex.: 0.015 = 1,5% a.m.
  cetAnnual?: number;                 // ex.: 0.21  = 21% a.a.
  amortizationSystem: AmortizationSystem;
  totalInstallments: number;
  paidInstallments: number;
  installmentAmount?: number;
  startDate: string;      // YYYY-MM-DD
  firstDueDate: string;   // YYYY-MM-DD
  status: 'active' | 'paid_off' | 'renegotiated';
  linkedAccountId?: string;
  notes?: string;
}

export interface DebtInstallment extends BaseEntity {
  debtId: string;
  installmentNumber: number;
  dueDate: string; // YYYY-MM-DD
  paidAt?: string;
  principalAmount: number;
  interestAmount: number;
  feeAmount: number;
  totalAmount: number;
  remainingBalanceAfter: number;
  status: 'paid' | 'pending' | 'overdue';
  isExtraordinary: boolean;
  transactionId?: string;
}

export interface Investment extends BaseEntity {
  name: string;
  ticker?: string;
  assetClass: AssetClass;
  purpose: WealthPurpose;
  institution?: string;
  accountId?: string;
  liquidity: LiquidityType;
  indexer?: string;       // ex.: 'CDI', 'IPCA+', 'PRE', 'DIVIDENDS'
  contractedRate?: number;
  maturityDate?: string;  // YYYY-MM-DD
  quantity: number;
  averageCost: number;
  /** Atualização manual — o aplicativo nunca inventa cotações */
  currentMarketValue: number;
  totalContributed: number;
  totalRedeemed: number;
  totalDividendsReceived: number;
  priceUpdatedAt?: string; // ISO timestamp
  notes?: string;
}

export interface InvestmentMovement extends BaseEntity {
  investmentId: string;
  type: InvestmentMovementType;
  date: string; // YYYY-MM-DD
  quantity?: number;
  unitPrice?: number;
  grossAmount: number;
  feeAmount: number;
  taxAmount: number;
  netAmount: number;
  linkedAccountId?: string;
  linkedTransactionId?: string;
  notes?: string;
}

export interface Milestone extends BaseEntity {
  title: string;
  type: MilestoneType;
  targetAmount: number;
  currentAmountOverride?: number;
  targetDate?: string; // YYYY-MM-DD
  purpose?: WealthPurpose;
  isSystem: boolean;
  achievedAt?: string;
  notes?: string;
}

export interface SimulationScenario extends BaseEntity {
  tool: SimulationToolType;
  name: string;
  description?: string;
  parameters: Record<string, unknown>;
  results: Record<string, unknown>;
  isBaseline: boolean;
}

/**
 * Fechamento patrimonial mensal para acompanhamento histórico plurianual.
 * Mantém separação explícita entre Reserva de Emergência, Aposentadoria e Outros Objetivos.
 */
export interface MonthlySnapshot extends BaseEntity {
  month: string; // YYYY-MM (único por workspace)
  operationalBalance: number;
  emergencyReserveTotal: number;
  retirementInvestedTotal: number;
  goalInvestedTotal: number;
  investedTotal: number;
  totalDebtBalance: number;
  netWorth: number;
  grossIncome: number;
  taxesAndProvisions: number;
  netIncome: number;
  essentialExpenses: number;
  totalExpenses: number;
  passiveIncome: number;
  sustainablePassiveIncome: number;
  /** True quando editado manualmente pelo usuário (não será sobrescrito por recalculo automático) */
  isManualOverride: boolean;
  notes?: string;
}

export interface WorkspaceData {
  settings: UserSettings;
  accounts: Account[];
  creditCards: CreditCard[];
  categories: Category[];
  transactions: Transaction[];
  recurrences: Recurrence[];
  debts: Debt[];
  debtInstallments: DebtInstallment[];
  investments: Investment[];
  investmentMovements: InvestmentMovement[];
  milestones: Milestone[];
  simulationScenarios: SimulationScenario[];
  monthlySnapshots: MonthlySnapshot[];
}

export interface WorkspaceBackup {
  schemaVersion: number;
  exportedAt: string;
  workspaceMode: WorkspaceMode;
  data: WorkspaceData;
}
