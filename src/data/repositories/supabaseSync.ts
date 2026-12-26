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
  WorkspaceData,
} from '@/domain/types';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_MILESTONES,
  DEFAULT_TIMESTAMP,
  DEFAULT_USER_SETTINGS,
} from '@/domain/defaults';
import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Nomes oficiais das tabelas no Supabase com prefixo descritivo `gestao_fin_`
 * para evitar colisões quando o projeto compartilha o mesmo banco com outros sistemas.
 */
export const SUPABASE_TABLES = {
  userSettings: 'gestao_fin_user_settings',
  accounts: 'gestao_fin_accounts',
  categories: 'gestao_fin_categories',
  creditCards: 'gestao_fin_credit_cards',
  recurrences: 'gestao_fin_recurrences',
  debts: 'gestao_fin_debts',
  transactions: 'gestao_fin_transactions',
  debtInstallments: 'gestao_fin_debt_installments',
  investments: 'gestao_fin_investments',
  investmentMovements: 'gestao_fin_investment_movements',
  milestones: 'gestao_fin_milestones',
  simulationScenarios: 'gestao_fin_simulation_scenarios',
  monthlySnapshots: 'gestao_fin_monthly_snapshots',
} as const;

/**
 * Hash FNV-1a de 32 bits (determinístico, síncrono, sem dependência de WebCrypto)
 * usado para gerar 128 bits consistentes a partir de chaves string locais.
 */
function fnv1a32(input: string, seed: number): number {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

function toHex8(value: number): string {
  return (value >>> 0).toString(16).padStart(8, '0');
}

/**
 * Converte um ID local qualquer (ex.: "cat-inc-salary", "acc-123") em um UUID
 * RFC-4122 v4 determinístico e estável entre dispositivos.
 * - UUIDs válidos existentes são preservados em lowercase.
 * - Quando `tenantScope` (ex.: `userId`) é informado, evita colisões de PK entre usuários
 *   que compartilham IDs de sistema (ex.: categorias/marcos padrão).
 */
export function toDeterministicUuid(
  rawId: string,
  namespace: string,
  tenantScope?: string,
): string {
  const trimmed = rawId.trim();
  if (UUID_REGEX.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  const source = tenantScope ? `${tenantScope}:${namespace}:${trimmed}` : `${namespace}:${trimmed}`;
  const h1 = fnv1a32(source, 0x811c9dc5);
  const h2 = fnv1a32(`b:${source}`, 0x9e3779b9);
  const h3 = fnv1a32(`c:${source}`, 0x85ebca6b);
  const h4 = fnv1a32(`d:${source}`, 0xc2b2ae35);

  const hex = `${toHex8(h1)}${toHex8(h2)}${toHex8(h3)}${toHex8(h4)}`;
  const part1 = hex.slice(0, 8);
  const part2 = hex.slice(8, 12);
  // Versão 4 (nibble fixo '4')
  const part3 = `4${hex.slice(13, 16)}`;
  // Variante RFC-4122 (nibble em [8, 9, a, b])
  const variantNibble = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  const part4 = `${variantNibble}${hex.slice(17, 20)}`;
  const part5 = hex.slice(20, 32);

  return `${part1}-${part2}-${part3}-${part4}-${part5}`;
}

function toNum(value: unknown, fallback = 0): number {
  if (value === null || value === undefined || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function toOptNum(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function toOptStr(value: unknown): string | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  return String(value);
}

function toOptDate(value: string | undefined | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
  return match ? match[1] : null;
}

function toOptMonth(value: string | undefined | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return /^\d{4}-\d{2}$/.test(trimmed) ? trimmed : null;
}

function toOptIso(value: string | undefined | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return Number.isFinite(Date.parse(trimmed)) ? trimmed : null;
}

// =============================================================================
// Mappers camelCase <-> snake_case (todas as 13 entidades)
// =============================================================================

export function mapSettingsToRow(s: UserSettings, userId: string): Record<string, unknown> {
  return {
    id: toDeterministicUuid(s.id || 'default-settings', 'user_settings', userId),
    user_id: userId,
    display_name: s.displayName,
    currency: s.currency || 'BRL',
    current_age: Math.min(110, Math.max(14, Math.round(s.currentAge))),
    target_independence_age: Math.min(110, Math.max(18, Math.round(s.targetIndependenceAge))),
    life_expectancy_age: Math.min(120, Math.max(50, Math.round(s.lifeExpectancyAge))),
    desired_retirement_monthly_income: Math.max(0, s.desiredRetirementMonthlyIncome),
    estimated_social_security_monthly: Math.max(0, s.estimatedSocialSecurityMonthly),
    expected_annual_nominal_return: s.expectedAnnualNominalReturn,
    expected_annual_inflation: s.expectedAnnualInflation,
    safe_withdrawal_rate_annual: Math.max(0.0001, s.safeWithdrawalRateAnnual),
    emergency_reserve_months: s.emergencyReserveMonths,
    theme: s.theme,
    created_at: s.createdAt,
    updated_at: s.updatedAt,
    deleted_at: null,
  };
}

export function mapSettingsFromRow(r: Record<string, unknown>): UserSettings {
  const reserve = toNum(r.emergency_reserve_months, 6);
  const emergencyReserveMonths: 3 | 6 | 12 =
    reserve === 3 || reserve === 12 ? reserve : 6;
  return {
    id: DEFAULT_USER_SETTINGS.id,
    userId: toOptStr(r.user_id),
    displayName: String(r.display_name ?? DEFAULT_USER_SETTINGS.displayName),
    currency: 'BRL',
    currentAge: toNum(r.current_age, DEFAULT_USER_SETTINGS.currentAge),
    targetIndependenceAge: toNum(
      r.target_independence_age,
      DEFAULT_USER_SETTINGS.targetIndependenceAge,
    ),
    lifeExpectancyAge: toNum(r.life_expectancy_age, DEFAULT_USER_SETTINGS.lifeExpectancyAge),
    desiredRetirementMonthlyIncome: toNum(
      r.desired_retirement_monthly_income,
      DEFAULT_USER_SETTINGS.desiredRetirementMonthlyIncome,
    ),
    estimatedSocialSecurityMonthly: toNum(r.estimated_social_security_monthly, 0),
    expectedAnnualNominalReturn: toNum(
      r.expected_annual_nominal_return,
      DEFAULT_USER_SETTINGS.expectedAnnualNominalReturn,
    ),
    expectedAnnualInflation: toNum(
      r.expected_annual_inflation,
      DEFAULT_USER_SETTINGS.expectedAnnualInflation,
    ),
    safeWithdrawalRateAnnual: toNum(
      r.safe_withdrawal_rate_annual,
      DEFAULT_USER_SETTINGS.safeWithdrawalRateAnnual,
    ),
    emergencyReserveMonths,
    theme: r.theme === 'light' ? 'light' : 'dark',
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function mapAccountToRow(a: Account, userId: string): Record<string, unknown> {
  return {
    id: toDeterministicUuid(a.id, 'accounts', userId),
    user_id: userId,
    name: a.name,
    institution: a.institution ?? null,
    type: a.type,
    purpose: a.purpose,
    initial_balance: a.initialBalance,
    color: a.color,
    archived: a.archived,
    notes: a.notes ?? null,
    created_at: a.createdAt,
    updated_at: a.updatedAt,
    deleted_at: null,
  };
}

export function mapAccountFromRow(r: Record<string, unknown>): Account {
  return {
    id: String(r.id),
    userId: toOptStr(r.user_id),
    name: String(r.name),
    institution: toOptStr(r.institution),
    type: r.type as Account['type'],
    purpose: r.purpose as Account['purpose'],
    initialBalance: toNum(r.initial_balance),
    color: String(r.color ?? '#3B82F6'),
    archived: Boolean(r.archived),
    notes: toOptStr(r.notes),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function mapCreditCardToRow(c: CreditCard, userId: string): Record<string, unknown> {
  return {
    id: toDeterministicUuid(c.id, 'credit_cards', userId),
    user_id: userId,
    name: c.name,
    brand: c.brand ?? null,
    payment_account_id: toDeterministicUuid(c.paymentAccountId, 'accounts', userId),
    limit_amount: Math.max(0, c.limitAmount),
    closing_day: c.closingDay,
    due_day: c.dueDay,
    color: c.color,
    archived: c.archived,
    created_at: c.createdAt,
    updated_at: c.updatedAt,
    deleted_at: null,
  };
}

export function mapCreditCardFromRow(r: Record<string, unknown>): CreditCard {
  return {
    id: String(r.id),
    userId: toOptStr(r.user_id),
    name: String(r.name),
    brand: toOptStr(r.brand),
    paymentAccountId: String(r.payment_account_id),
    limitAmount: toNum(r.limit_amount),
    closingDay: toNum(r.closing_day, 20),
    dueDay: toNum(r.due_day, 28),
    color: String(r.color ?? '#6366F1'),
    archived: Boolean(r.archived),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function mapCategoryToRow(c: Category, userId: string): Record<string, unknown> {
  return {
    id: toDeterministicUuid(c.id, 'categories', userId),
    user_id: userId,
    name: c.name,
    type: c.type,
    income_subtype: c.incomeSubtype ?? null,
    is_essential: c.isEssential,
    is_tax: c.isTax,
    is_provision: c.isProvision,
    color: c.color,
    icon: c.icon,
    is_system: c.isSystem,
    archived: c.archived,
    created_at: c.createdAt,
    updated_at: c.updatedAt,
    deleted_at: null,
  };
}

export function mapCategoryFromRow(r: Record<string, unknown>): Category {
  return {
    id: String(r.id),
    userId: toOptStr(r.user_id),
    name: String(r.name),
    type: r.type as Category['type'],
    incomeSubtype: toOptStr(r.income_subtype) as Category['incomeSubtype'],
    isEssential: Boolean(r.is_essential),
    isTax: Boolean(r.is_tax),
    isProvision: Boolean(r.is_provision),
    color: String(r.color ?? '#64748B'),
    icon: String(r.icon ?? 'Tag'),
    isSystem: Boolean(r.is_system),
    archived: Boolean(r.archived),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function mapRecurrenceToRow(r: Recurrence, userId: string): Record<string, unknown> {
  return {
    id: toDeterministicUuid(r.id, 'recurrences', userId),
    user_id: userId,
    description: r.description,
    type: r.type,
    amount: r.amount,
    gross_amount: r.grossAmount ?? null,
    tax_amount: r.taxAmount ?? null,
    provision_amount: r.provisionAmount ?? null,
    frequency: r.frequency,
    day_of_month: r.dayOfMonth,
    account_id: toDeterministicUuid(r.accountId, 'accounts', userId),
    category_id: toDeterministicUuid(r.categoryId, 'categories', userId),
    start_date: r.startDate,
    end_date: toOptDate(r.endDate),
    active: r.active,
    notes: r.notes ?? null,
    created_at: r.createdAt,
    updated_at: r.updatedAt,
    deleted_at: null,
  };
}

export function mapRecurrenceFromRow(r: Record<string, unknown>): Recurrence {
  return {
    id: String(r.id),
    userId: toOptStr(r.user_id),
    description: String(r.description),
    type: r.type as Recurrence['type'],
    amount: toNum(r.amount),
    grossAmount: toOptNum(r.gross_amount),
    taxAmount: toOptNum(r.tax_amount),
    provisionAmount: toOptNum(r.provision_amount),
    frequency: r.frequency as Recurrence['frequency'],
    dayOfMonth: toNum(r.day_of_month, 5),
    accountId: String(r.account_id),
    categoryId: String(r.category_id),
    startDate: String(r.start_date),
    endDate: toOptStr(r.end_date),
    active: Boolean(r.active),
    notes: toOptStr(r.notes),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function mapDebtToRow(d: Debt, userId: string): Record<string, unknown> {
  return {
    id: toDeterministicUuid(d.id, 'debts', userId),
    user_id: userId,
    name: d.name,
    creditor: d.creditor,
    type: d.type,
    original_amount: Math.max(0, d.originalAmount),
    current_balance: Math.max(0, d.currentBalance),
    nominal_interest_rate_monthly: d.nominalInterestRateMonthly,
    cet_annual: d.cetAnnual ?? null,
    amortization_system: d.amortizationSystem,
    total_installments: Math.max(0, d.totalInstallments),
    paid_installments: Math.max(0, d.paidInstallments),
    installment_amount: d.installmentAmount ?? null,
    start_date: d.startDate,
    first_due_date: d.firstDueDate,
    status: d.status,
    linked_account_id: d.linkedAccountId
      ? toDeterministicUuid(d.linkedAccountId, 'accounts', userId)
      : null,
    notes: d.notes ?? null,
    created_at: d.createdAt,
    updated_at: d.updatedAt,
    deleted_at: null,
  };
}

export function mapDebtFromRow(r: Record<string, unknown>): Debt {
  return {
    id: String(r.id),
    userId: toOptStr(r.user_id),
    name: String(r.name),
    creditor: String(r.creditor),
    type: r.type as Debt['type'],
    originalAmount: toNum(r.original_amount),
    currentBalance: toNum(r.current_balance),
    nominalInterestRateMonthly: toNum(r.nominal_interest_rate_monthly),
    cetAnnual: toOptNum(r.cet_annual),
    amortizationSystem: r.amortization_system as Debt['amortizationSystem'],
    totalInstallments: toNum(r.total_installments),
    paidInstallments: toNum(r.paid_installments),
    installmentAmount: toOptNum(r.installment_amount),
    startDate: String(r.start_date),
    firstDueDate: String(r.first_due_date),
    status: r.status as Debt['status'],
    linkedAccountId: toOptStr(r.linked_account_id),
    notes: toOptStr(r.notes),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function mapTransactionToRow(
  t: Transaction,
  userId: string,
  validRefs?: {
    accountIds?: Set<string>;
    cardIds?: Set<string>;
    categoryIds?: Set<string>;
    recurrenceIds?: Set<string>;
  },
): Record<string, unknown> {
  const destId = t.destinationAccountId
    ? toDeterministicUuid(t.destinationAccountId, 'accounts', userId)
    : null;
  const cardId = t.creditCardId
    ? toDeterministicUuid(t.creditCardId, 'credit_cards', userId)
    : null;
  const catId = t.categoryId
    ? toDeterministicUuid(t.categoryId, 'categories', userId)
    : null;
  const recId = t.recurrenceId
    ? toDeterministicUuid(t.recurrenceId, 'recurrences', userId)
    : null;

  return {
    id: toDeterministicUuid(t.id, 'transactions', userId),
    user_id: userId,
    description: t.description,
    type: t.type,
    status: t.status,
    amount: t.amount,
    gross_amount: t.grossAmount ?? null,
    tax_amount: t.taxAmount ?? null,
    provision_amount: t.provisionAmount ?? null,
    date: t.date,
    due_date: toOptDate(t.dueDate),
    paid_at: toOptDate(t.paidAt),
    account_id: toDeterministicUuid(t.accountId, 'accounts', userId),
    destination_account_id:
      destId && (!validRefs?.accountIds || validRefs.accountIds.has(destId)) ? destId : null,
    credit_card_id:
      cardId && (!validRefs?.cardIds || validRefs.cardIds.has(cardId)) ? cardId : null,
    invoice_month: toOptMonth(t.invoiceMonth),
    category_id:
      catId && (!validRefs?.categoryIds || validRefs.categoryIds.has(catId)) ? catId : null,
    recurrence_id:
      recId && (!validRefs?.recurrenceIds || validRefs.recurrenceIds.has(recId)) ? recId : null,
    debt_installment_id: t.debtInstallmentId
      ? toDeterministicUuid(t.debtInstallmentId, 'debt_installments', userId)
      : null,
    competence_month: toOptMonth(t.competenceMonth),
    import_hash: t.importHash?.trim() || null,
    tags: t.tags ?? [],
    notes: t.notes ?? null,
    created_at: t.createdAt,
    updated_at: t.updatedAt,
    deleted_at: null,
  };
}

export function mapTransactionFromRow(r: Record<string, unknown>): Transaction {
  return {
    id: String(r.id),
    userId: toOptStr(r.user_id),
    description: String(r.description),
    type: r.type as Transaction['type'],
    status: r.status as Transaction['status'],
    amount: toNum(r.amount),
    grossAmount: toOptNum(r.gross_amount),
    taxAmount: toOptNum(r.tax_amount),
    provisionAmount: toOptNum(r.provision_amount),
    date: String(r.date),
    dueDate: toOptStr(r.due_date),
    paidAt: toOptStr(r.paid_at),
    accountId: String(r.account_id),
    destinationAccountId: toOptStr(r.destination_account_id),
    creditCardId: toOptStr(r.credit_card_id),
    invoiceMonth: toOptStr(r.invoice_month),
    categoryId: toOptStr(r.category_id),
    recurrenceId: toOptStr(r.recurrence_id),
    debtInstallmentId: toOptStr(r.debt_installment_id),
    competenceMonth: toOptStr(r.competence_month),
    importHash: toOptStr(r.import_hash),
    tags: Array.isArray(r.tags) ? r.tags.map(String) : undefined,
    notes: toOptStr(r.notes),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function mapDebtInstallmentToRow(
  i: DebtInstallment,
  userId: string,
  validTxIds?: Set<string>,
): Record<string, unknown> {
  const txId = i.transactionId
    ? toDeterministicUuid(i.transactionId, 'transactions', userId)
    : null;
  return {
    id: toDeterministicUuid(i.id, 'debt_installments', userId),
    user_id: userId,
    debt_id: toDeterministicUuid(i.debtId, 'debts', userId),
    installment_number: Math.max(1, i.installmentNumber),
    due_date: i.dueDate,
    paid_at: toOptDate(i.paidAt),
    principal_amount: i.principalAmount,
    interest_amount: i.interestAmount,
    fee_amount: i.feeAmount,
    total_amount: i.totalAmount,
    remaining_balance_after: i.remainingBalanceAfter,
    status: i.status,
    is_extraordinary: i.isExtraordinary,
    transaction_id: txId && (!validTxIds || validTxIds.has(txId)) ? txId : null,
    created_at: i.createdAt,
    updated_at: i.updatedAt,
    deleted_at: null,
  };
}

export function mapDebtInstallmentFromRow(r: Record<string, unknown>): DebtInstallment {
  return {
    id: String(r.id),
    userId: toOptStr(r.user_id),
    debtId: String(r.debt_id),
    installmentNumber: toNum(r.installment_number, 1),
    dueDate: String(r.due_date),
    paidAt: toOptStr(r.paid_at),
    principalAmount: toNum(r.principal_amount),
    interestAmount: toNum(r.interest_amount),
    feeAmount: toNum(r.fee_amount),
    totalAmount: toNum(r.total_amount),
    remainingBalanceAfter: toNum(r.remaining_balance_after),
    status: r.status as DebtInstallment['status'],
    isExtraordinary: Boolean(r.is_extraordinary),
    transactionId: toOptStr(r.transaction_id),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function mapInvestmentToRow(
  inv: Investment,
  userId: string,
  validAccountIds?: Set<string>,
): Record<string, unknown> {
  const accountId = inv.accountId
    ? toDeterministicUuid(inv.accountId, 'accounts', userId)
    : null;
  return {
    id: toDeterministicUuid(inv.id, 'investments', userId),
    user_id: userId,
    name: inv.name,
    ticker: inv.ticker ?? null,
    asset_class: inv.assetClass,
    purpose: inv.purpose,
    institution: inv.institution ?? null,
    account_id:
      accountId && (!validAccountIds || validAccountIds.has(accountId)) ? accountId : null,
    liquidity: inv.liquidity,
    indexer: inv.indexer ?? null,
    contracted_rate: inv.contractedRate ?? null,
    maturity_date: toOptDate(inv.maturityDate),
    quantity: Math.max(0, inv.quantity),
    average_cost: Math.max(0, inv.averageCost),
    current_market_value: Math.max(0, inv.currentMarketValue),
    total_contributed: Math.max(0, inv.totalContributed),
    total_redeemed: Math.max(0, inv.totalRedeemed),
    total_dividends_received: Math.max(0, inv.totalDividendsReceived),
    price_updated_at: toOptIso(inv.priceUpdatedAt),
    notes: inv.notes ?? null,
    created_at: inv.createdAt,
    updated_at: inv.updatedAt,
    deleted_at: null,
  };
}

export function mapInvestmentFromRow(r: Record<string, unknown>): Investment {
  return {
    id: String(r.id),
    userId: toOptStr(r.user_id),
    name: String(r.name),
    ticker: toOptStr(r.ticker),
    assetClass: r.asset_class as Investment['assetClass'],
    purpose: r.purpose as Investment['purpose'],
    institution: toOptStr(r.institution),
    accountId: toOptStr(r.account_id),
    liquidity: r.liquidity as Investment['liquidity'],
    indexer: toOptStr(r.indexer),
    contractedRate: toOptNum(r.contracted_rate),
    maturityDate: toOptStr(r.maturity_date),
    quantity: toNum(r.quantity),
    averageCost: toNum(r.average_cost),
    currentMarketValue: toNum(r.current_market_value),
    totalContributed: toNum(r.total_contributed),
    totalRedeemed: toNum(r.total_redeemed),
    totalDividendsReceived: toNum(r.total_dividends_received),
    priceUpdatedAt: toOptStr(r.price_updated_at),
    notes: toOptStr(r.notes),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function mapInvestmentMovementToRow(
  m: InvestmentMovement,
  userId: string,
  validAccountIds?: Set<string>,
  validTxIds?: Set<string>,
): Record<string, unknown> {
  const accId = m.linkedAccountId
    ? toDeterministicUuid(m.linkedAccountId, 'accounts', userId)
    : null;
  const txId = m.linkedTransactionId
    ? toDeterministicUuid(m.linkedTransactionId, 'transactions', userId)
    : null;
  return {
    id: toDeterministicUuid(m.id, 'investment_movements', userId),
    user_id: userId,
    investment_id: toDeterministicUuid(m.investmentId, 'investments', userId),
    type: m.type,
    date: m.date,
    quantity: m.quantity ?? null,
    unit_price: m.unitPrice ?? null,
    gross_amount: m.grossAmount,
    fee_amount: m.feeAmount,
    tax_amount: m.taxAmount,
    net_amount: m.netAmount,
    linked_account_id:
      accId && (!validAccountIds || validAccountIds.has(accId)) ? accId : null,
    linked_transaction_id: txId && (!validTxIds || validTxIds.has(txId)) ? txId : null,
    notes: m.notes ?? null,
    created_at: m.createdAt,
    updated_at: m.updatedAt,
    deleted_at: null,
  };
}

export function mapInvestmentMovementFromRow(r: Record<string, unknown>): InvestmentMovement {
  return {
    id: String(r.id),
    userId: toOptStr(r.user_id),
    investmentId: String(r.investment_id),
    type: r.type as InvestmentMovement['type'],
    date: String(r.date),
    quantity: toOptNum(r.quantity),
    unitPrice: toOptNum(r.unit_price),
    grossAmount: toNum(r.gross_amount),
    feeAmount: toNum(r.fee_amount),
    taxAmount: toNum(r.tax_amount),
    netAmount: toNum(r.net_amount),
    linkedAccountId: toOptStr(r.linked_account_id),
    linkedTransactionId: toOptStr(r.linked_transaction_id),
    notes: toOptStr(r.notes),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function mapMilestoneToRow(m: Milestone, userId: string): Record<string, unknown> {
  return {
    id: toDeterministicUuid(m.id, 'milestones', userId),
    user_id: userId,
    title: m.title,
    type: m.type,
    target_amount: m.targetAmount,
    current_amount_override: m.currentAmountOverride ?? null,
    target_date: toOptDate(m.targetDate),
    purpose: m.purpose ?? null,
    is_system: m.isSystem,
    achieved_at: toOptIso(m.achievedAt),
    notes: m.notes ?? null,
    created_at: m.createdAt,
    updated_at: m.updatedAt,
    deleted_at: null,
  };
}

export function mapMilestoneFromRow(r: Record<string, unknown>): Milestone {
  return {
    id: String(r.id),
    userId: toOptStr(r.user_id),
    title: String(r.title),
    type: r.type as Milestone['type'],
    targetAmount: toNum(r.target_amount),
    currentAmountOverride: toOptNum(r.current_amount_override),
    targetDate: toOptStr(r.target_date),
    purpose: toOptStr(r.purpose) as Milestone['purpose'],
    isSystem: Boolean(r.is_system),
    achievedAt: toOptStr(r.achieved_at),
    notes: toOptStr(r.notes),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function mapScenarioToRow(s: SimulationScenario, userId: string): Record<string, unknown> {
  return {
    id: toDeterministicUuid(s.id, 'simulation_scenarios', userId),
    user_id: userId,
    tool: s.tool,
    name: s.name,
    description: s.description ?? null,
    parameters: s.parameters ?? {},
    results: s.results ?? {},
    is_baseline: s.isBaseline,
    created_at: s.createdAt,
    updated_at: s.updatedAt,
    deleted_at: null,
  };
}

export function mapScenarioFromRow(r: Record<string, unknown>): SimulationScenario {
  return {
    id: String(r.id),
    userId: toOptStr(r.user_id),
    tool: r.tool as SimulationScenario['tool'],
    name: String(r.name),
    description: toOptStr(r.description),
    parameters: (r.parameters as Record<string, unknown>) ?? {},
    results: (r.results as Record<string, unknown>) ?? {},
    isBaseline: Boolean(r.is_baseline),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function mapSnapshotToRow(ms: MonthlySnapshot, userId: string): Record<string, unknown> {
  return {
    id: toDeterministicUuid(ms.month, 'monthly_snapshots', userId),
    user_id: userId,
    month: ms.month,
    operational_balance: ms.operationalBalance,
    emergency_reserve_total: ms.emergencyReserveTotal,
    retirement_invested_total: ms.retirementInvestedTotal,
    goal_invested_total: ms.goalInvestedTotal,
    invested_total: ms.investedTotal,
    total_debt_balance: ms.totalDebtBalance,
    net_worth: ms.netWorth,
    gross_income: ms.grossIncome,
    taxes_and_provisions: ms.taxesAndProvisions,
    net_income: ms.netIncome,
    essential_expenses: ms.essentialExpenses,
    total_expenses: ms.totalExpenses,
    passive_income: ms.passiveIncome,
    sustainable_passive_income: ms.sustainablePassiveIncome,
    is_manual_override: ms.isManualOverride,
    notes: ms.notes ?? null,
    created_at: ms.createdAt,
    updated_at: ms.updatedAt,
    deleted_at: null,
  };
}

export function mapSnapshotFromRow(r: Record<string, unknown>): MonthlySnapshot {
  return {
    id: String(r.id),
    userId: toOptStr(r.user_id),
    month: String(r.month),
    operationalBalance: toNum(r.operational_balance),
    emergencyReserveTotal: toNum(r.emergency_reserve_total),
    retirementInvestedTotal: toNum(r.retirement_invested_total),
    goalInvestedTotal: toNum(r.goal_invested_total),
    investedTotal: toNum(r.invested_total),
    totalDebtBalance: toNum(r.total_debt_balance),
    netWorth: toNum(r.net_worth),
    grossIncome: toNum(r.gross_income),
    taxesAndProvisions: toNum(r.taxes_and_provisions),
    netIncome: toNum(r.net_income),
    essentialExpenses: toNum(r.essential_expenses),
    totalExpenses: toNum(r.total_expenses),
    passiveIncome: toNum(r.passive_income),
    sustainablePassiveIncome: toNum(r.sustainable_passive_income),
    isManualOverride: Boolean(r.is_manual_override),
    notes: toOptStr(r.notes),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

// =============================================================================
// Error helpers
// =============================================================================

function formatSupabaseError(error: { code?: string; message?: string }, table: string): Error {
  const code = error.code ?? '';
  const msg = error.message ?? '';
  if (
    code === '42P01' ||
    code === 'PGRST205' ||
    /does not exist|Could not find the table/i.test(msg)
  ) {
    return new Error(
      `As tabelas ainda não foram criadas no Supabase (faltando "${table}"). Execute o arquivo supabase/setup_completo.sql no SQL Editor do painel Supabase e tente novamente.`,
    );
  }
  return new Error(`Erro ao sincronizar "${table}": ${msg || code || 'falha desconhecida'}`);
}

const UPSERT_BATCH_SIZE = 200;

/**
 * Remove linhas com a mesma chave de conflito dentro de um mesmo batch de upsert,
 * evitando o erro PostgreSQL 21000 ("ON CONFLICT DO UPDATE command cannot affect row a second time").
 * Mantém o registro com `updated_at` mais recente (preferindo datas reais sobre DEFAULT_TIMESTAMP).
 */
export function dedupeRowsByConflictKeys(
  rows: Record<string, unknown>[],
  onConflict: string,
): Record<string, unknown>[] {
  if (rows.length <= 1) return rows;
  const keys = onConflict
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);
  if (keys.length === 0) return rows;

  const byKey = new Map<string, Record<string, unknown>>();
  for (const row of rows) {
    const compositeKey = keys.map((k) => String(row[k] ?? '')).join('|');
    const existing = byKey.get(compositeKey);
    if (!existing) {
      byKey.set(compositeKey, row);
      continue;
    }
    const existingTs = typeof existing.updated_at === 'string' ? existing.updated_at : '';
    const candidateTs = typeof row.updated_at === 'string' ? row.updated_at : '';
    const existingIsDefault = !existingTs || existingTs === DEFAULT_TIMESTAMP;
    const candidateIsDefault = !candidateTs || candidateTs === DEFAULT_TIMESTAMP;
    if (existingIsDefault && !candidateIsDefault) {
      byKey.set(compositeKey, row);
    } else if (!existingIsDefault && candidateIsDefault) {
      // mantém existing com timestamp real
    } else if (parseIsoMs(candidateTs) >= parseIsoMs(existingTs)) {
      byKey.set(compositeKey, row);
    }
  }
  return Array.from(byKey.values());
}

async function upsertInBatches(
  table: string,
  rows: Record<string, unknown>[],
  onConflict = 'id',
): Promise<void> {
  if (rows.length === 0) return;
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase não configurado neste ambiente.');
  const deduped = dedupeRowsByConflictKeys(rows, onConflict);
  for (let i = 0; i < deduped.length; i += UPSERT_BATCH_SIZE) {
    const chunk = deduped.slice(i, i + UPSERT_BATCH_SIZE);
    const { error } = await client.from(table).upsert(chunk, { onConflict });
    if (error) {
      throw formatSupabaseError(error, table);
    }
  }
}

async function fetchActiveRows(table: string, userId: string): Promise<Record<string, unknown>[]> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase não configurado neste ambiente.');
  const { data, error } = await client
    .from(table)
    .select('*')
    .eq('user_id', userId)
    .is('deleted_at', null);

  if (error) {
    // Caso a migration SaaS (deleted_at) ainda não tenha sido aplicada, tenta sem filtro deleted_at
    if (error.code === '42703' || /deleted_at/i.test(error.message ?? '')) {
      const retry = await client.from(table).select('*').eq('user_id', userId);
      if (retry.error) throw formatSupabaseError(retry.error, table);
      return (retry.data as Record<string, unknown>[]) ?? [];
    }
    throw formatSupabaseError(error, table);
  }
  return (data as Record<string, unknown>[]) ?? [];
}

export interface PendingCloudDelete {
  table: string;
  namespace: string;
  rawId: string;
  deletedAt: string;
}

export interface RemoteTombstones {
  accounts: Map<string, string>;
  creditCards: Map<string, string>;
  categories: Map<string, string>;
  recurrences: Map<string, string>;
  debts: Map<string, string>;
  transactions: Map<string, string>;
  debtInstallments: Map<string, string>;
  investments: Map<string, string>;
  investmentMovements: Map<string, string>;
  milestones: Map<string, string>;
  simulationScenarios: Map<string, string>;
  monthlySnapshots: Map<string, string>;
}

async function fetchDeletedTombstones(table: string, userId: string): Promise<Map<string, string>> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase não configurado neste ambiente.');

  const { data, error } = await client
    .from(table)
    .select('id, deleted_at')
    .eq('user_id', userId)
    .not('deleted_at', 'is', null);

  const map = new Map<string, string>();
  if (error) {
    if (error.code === '42703' || /deleted_at/i.test(error.message ?? '')) {
      return map;
    }
    throw formatSupabaseError(error, table);
  }
  for (const row of ((data as Array<{ id: string; deleted_at: string | null }> | null) ?? [])) {
    if (row.id && row.deleted_at) {
      map.set(String(row.id), String(row.deleted_at));
    }
  }
  return map;
}

async function applyExplicitSoftDeletes(
  table: string,
  userId: string,
  idsToDelete: string[],
  deletedAt: string,
): Promise<void> {
  if (idsToDelete.length === 0) return;
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase não configurado neste ambiente.');

  const uniqueIds = Array.from(new Set(idsToDelete));
  for (let i = 0; i < uniqueIds.length; i += UPSERT_BATCH_SIZE) {
    const chunk = uniqueIds.slice(i, i + UPSERT_BATCH_SIZE);
    const { error } = await client
      .from(table)
      .update({ deleted_at: deletedAt, updated_at: deletedAt })
      .eq('user_id', userId)
      .in('id', chunk);

    if (error) {
      if (error.code === '42703' || /deleted_at/i.test(error.message ?? '')) {
        return;
      }
      throw formatSupabaseError(error, table);
    }
  }
}

export async function countSoftDeletedCloudRecords(userId: string): Promise<number> {
  const client = getSupabaseClient();
  if (!client) return 0;

  const coreTables = [
    SUPABASE_TABLES.accounts,
    SUPABASE_TABLES.creditCards,
    SUPABASE_TABLES.recurrences,
    SUPABASE_TABLES.debts,
    SUPABASE_TABLES.transactions,
    SUPABASE_TABLES.investments,
  ];

  const maps = await Promise.all(coreTables.map((t) => fetchDeletedTombstones(t, userId)));
  return maps.reduce((acc, m) => acc + m.size, 0);
}

export async function restoreSoftDeletedCloudRecords(
  userId: string,
): Promise<{ restoredTotal: number }> {
  if (!isSupabaseConfigured() || !getSupabaseClient()) {
    throw new Error('Supabase não configurado neste ambiente.');
  }
  const client = getSupabaseClient()!;

  // Ordem estrita pai -> filho para manter integridade referencial
  const tablesInOrder = [
    SUPABASE_TABLES.accounts,
    SUPABASE_TABLES.categories,
    SUPABASE_TABLES.creditCards,
    SUPABASE_TABLES.recurrences,
    SUPABASE_TABLES.debts,
    SUPABASE_TABLES.transactions,
    SUPABASE_TABLES.debtInstallments,
    SUPABASE_TABLES.investments,
    SUPABASE_TABLES.investmentMovements,
    SUPABASE_TABLES.milestones,
    SUPABASE_TABLES.simulationScenarios,
    SUPABASE_TABLES.monthlySnapshots,
  ];

  let restoredTotal = 0;
  for (const table of tablesInOrder) {
    const { data: rows, error } = await client
      .from(table)
      .update({ deleted_at: null })
      .eq('user_id', userId)
      .not('deleted_at', 'is', null)
      .select('id');

    if (error) {
      if (error.code === '42703' || /deleted_at/i.test(error.message ?? '')) {
        continue;
      }
      throw formatSupabaseError(error, table);
    }
    restoredTotal += Array.isArray(rows) ? rows.length : 0;
  }

  // Também garante que user_settings esteja ativo e avança revisão do servidor
  await client
    .from(SUPABASE_TABLES.userSettings)
    .update({ deleted_at: null, updated_at: new Date().toISOString() })
    .eq('user_id', userId);

  return { restoredTotal };
}

// =============================================================================
// Helpers puros de decisão de sincronização automática
// =============================================================================

export type AutoSyncDecision = 'push' | 'pull' | 'noop';

function parseIsoMs(iso: string | null | undefined): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

export function hasMeaningfulWorkspaceData(data: WorkspaceData): boolean {
  return (
    data.accounts.length > 0 ||
    data.transactions.length > 0 ||
    data.debts.length > 0 ||
    data.investments.length > 0 ||
    data.recurrences.length > 0 ||
    data.creditCards.length > 0 ||
    data.simulationScenarios.length > 0 ||
    (Boolean(data.settings.updatedAt) && data.settings.updatedAt !== DEFAULT_TIMESTAMP)
  );
}

export function computeWorkspaceLatestTimestamp(data: WorkspaceData): string | null {
  let latestIso: string | null = null;
  let latestMs = 0;

  const consider = (ts: string | undefined | null) => {
    if (!ts || ts === DEFAULT_TIMESTAMP) return;
    const ms = parseIsoMs(ts);
    if (ms > latestMs) {
      latestMs = ms;
      latestIso = ts;
    }
  };

  consider(data.settings.updatedAt);

  const collections: Array<Array<{ updatedAt?: string }>> = [
    data.accounts,
    data.creditCards,
    data.categories,
    data.transactions,
    data.recurrences,
    data.debts,
    data.debtInstallments,
    data.investments,
    data.investmentMovements,
    data.milestones,
    data.simulationScenarios,
    data.monthlySnapshots,
  ];

  for (const list of collections) {
    for (const item of list) {
      consider(item.updatedAt);
    }
  }

  return latestIso;
}

function hasFinancialRecords(data: WorkspaceData): boolean {
  return (
    data.accounts.length > 0 ||
    data.transactions.length > 0 ||
    data.debts.length > 0 ||
    data.investments.length > 0 ||
    data.recurrences.length > 0 ||
    data.creditCards.length > 0
  );
}

function pickNewerItem<T extends { updatedAt: string }>(local: T, remote: T): { item: T; winner: 'local' | 'remote' } {
  const localDefault = !local.updatedAt || local.updatedAt === DEFAULT_TIMESTAMP;
  const remoteDefault = !remote.updatedAt || remote.updatedAt === DEFAULT_TIMESTAMP;
  if (localDefault && !remoteDefault) return { item: remote, winner: 'remote' };
  if (!localDefault && remoteDefault) return { item: local, winner: 'local' };
  const localMs = parseIsoMs(local.updatedAt);
  const remoteMs = parseIsoMs(remote.updatedAt);
  if (localMs > remoteMs) return { item: local, winner: 'local' };
  return { item: remote, winner: 'remote' };
}

/**
 * Mesclagem NÃO-DESTRUTIVA entre dados locais e remotos.
 * - NUNCA descarta registros locais a menos que exista um tombstone explícito no remoto
 *   com `deleted_at` mais recente que o `updatedAt` local.
 * - NUNCA descarta registros remotos a menos que estejam na fila explícita `pendingDeletes`.
 * - Unifica IDs locais/UUID preservando integridade referencial de todas as FKs.
 */
export function mergeWorkspaceData(params: {
  localData: WorkspaceData;
  remoteData: WorkspaceData;
  userId: string;
  remoteTombstones?: Partial<RemoteTombstones>;
  pendingDeletes?: PendingCloudDelete[];
}): { merged: WorkspaceData; localHadChangesToPush: boolean } {
  const { localData, remoteData, userId } = params;
  const tombstones = params.remoteTombstones ?? {};
  const pendingDeletes = params.pendingDeletes ?? [];
  let localHadChangesToPush = pendingDeletes.length > 0;

  const pendingDeleteKeys = new Set<string>();
  for (const pd of pendingDeletes) {
    const syncKey =
      pd.namespace === 'monthly_snapshots'
        ? pd.rawId
        : toDeterministicUuid(pd.rawId, pd.namespace, userId);
    pendingDeleteKeys.add(`${pd.namespace}:${syncKey}`);
  }

  const isPendingDeleted = (namespace: string, syncKey: string) =>
    pendingDeleteKeys.has(`${namespace}:${syncKey}`);

  const isTombstoned = (col: keyof RemoteTombstones, syncKey: string, localUpdatedAt: string) => {
    const map = tombstones[col];
    if (!map) return false;
    const deletedAt = map.get(syncKey);
    if (!deletedAt) return false;
    return parseIsoMs(deletedAt) > parseIsoMs(localUpdatedAt);
  };

  function mergeCollection<T extends { id: string; updatedAt: string }>(opts: {
    col: keyof RemoteTombstones;
    namespace: string;
    localItems: T[];
    remoteItems: T[];
    keyOf?: (item: T) => string;
    preferCanonicalId?: (item: T) => string | null;
  }): { items: T[]; idMap: Map<string, string> } {
    const keyOf = opts.keyOf ?? ((item: T) => toDeterministicUuid(item.id, opts.namespace, userId));
    const localByKey = new Map<string, T>();
    const remoteByKey = new Map<string, T>();
    for (const item of opts.localItems) localByKey.set(keyOf(item), item);
    for (const item of opts.remoteItems) remoteByKey.set(keyOf(item), item);

    const allKeys = new Set<string>([...localByKey.keys(), ...remoteByKey.keys()]);
    const items: T[] = [];
    const idMap = new Map<string, string>();

    for (const syncKey of allKeys) {
      const localItem = localByKey.get(syncKey);
      const remoteItem = remoteByKey.get(syncKey);

      if (localItem && remoteItem) {
        if (isPendingDeleted(opts.namespace, syncKey)) continue;
        const { item, winner } = pickNewerItem(localItem, remoteItem);
        const canonical = opts.preferCanonicalId?.(item);
        const chosenId = canonical ?? remoteItem.id;
        idMap.set(localItem.id, chosenId);
        idMap.set(remoteItem.id, chosenId);
        items.push({ ...item, id: chosenId });
        if (winner === 'local') localHadChangesToPush = true;
      } else if (localItem) {
        if (isTombstoned(opts.col, syncKey, localItem.updatedAt)) continue;
        if (isPendingDeleted(opts.namespace, syncKey)) continue;
        const chosenId = opts.preferCanonicalId?.(localItem) ?? localItem.id;
        idMap.set(localItem.id, chosenId);
        items.push({ ...localItem, id: chosenId });
        localHadChangesToPush = true;
      } else if (remoteItem) {
        if (isPendingDeleted(opts.namespace, syncKey)) continue;
        const chosenId = opts.preferCanonicalId?.(remoteItem) ?? remoteItem.id;
        idMap.set(remoteItem.id, chosenId);
        items.push({ ...remoteItem, id: chosenId });
      }
    }

    return { items, idMap };
  }

  const systemCategoryCanonicalByUuid = new Map<string, string>();
  for (const c of DEFAULT_CATEGORIES) {
    systemCategoryCanonicalByUuid.set(toDeterministicUuid(c.id, 'categories', userId), c.id);
  }
  const systemMilestoneCanonicalByUuid = new Map<string, string>();
  for (const m of DEFAULT_MILESTONES) {
    systemMilestoneCanonicalByUuid.set(toDeterministicUuid(m.id, 'milestones', userId), m.id);
  }

  const accountsRes = mergeCollection({
    col: 'accounts',
    namespace: 'accounts',
    localItems: localData.accounts,
    remoteItems: remoteData.accounts,
  });

  const categoriesRes = mergeCollection({
    col: 'categories',
    namespace: 'categories',
    localItems: localData.categories,
    remoteItems: remoteData.categories,
    preferCanonicalId: (c) =>
      systemCategoryCanonicalByUuid.get(toDeterministicUuid(c.id, 'categories', userId)) ?? null,
  });

  const cardsRes = mergeCollection({
    col: 'creditCards',
    namespace: 'credit_cards',
    localItems: localData.creditCards,
    remoteItems: remoteData.creditCards,
  });

  const recurrencesRes = mergeCollection({
    col: 'recurrences',
    namespace: 'recurrences',
    localItems: localData.recurrences,
    remoteItems: remoteData.recurrences,
  });

  const debtsRes = mergeCollection({
    col: 'debts',
    namespace: 'debts',
    localItems: localData.debts,
    remoteItems: remoteData.debts,
  });

  const transactionsRes = mergeCollection({
    col: 'transactions',
    namespace: 'transactions',
    localItems: localData.transactions,
    remoteItems: remoteData.transactions,
  });

  const installmentsRes = mergeCollection({
    col: 'debtInstallments',
    namespace: 'debt_installments',
    localItems: localData.debtInstallments,
    remoteItems: remoteData.debtInstallments,
  });

  const investmentsRes = mergeCollection({
    col: 'investments',
    namespace: 'investments',
    localItems: localData.investments,
    remoteItems: remoteData.investments,
  });

  const invMovementsRes = mergeCollection({
    col: 'investmentMovements',
    namespace: 'investment_movements',
    localItems: localData.investmentMovements,
    remoteItems: remoteData.investmentMovements,
  });

  const milestonesRes = mergeCollection({
    col: 'milestones',
    namespace: 'milestones',
    localItems: localData.milestones,
    remoteItems: remoteData.milestones,
    preferCanonicalId: (m) =>
      systemMilestoneCanonicalByUuid.get(toDeterministicUuid(m.id, 'milestones', userId)) ?? null,
  });

  const scenariosRes = mergeCollection({
    col: 'simulationScenarios',
    namespace: 'simulation_scenarios',
    localItems: localData.simulationScenarios,
    remoteItems: remoteData.simulationScenarios,
  });

  const snapshotsRes = mergeCollection({
    col: 'monthlySnapshots',
    namespace: 'monthly_snapshots',
    localItems: localData.monthlySnapshots,
    remoteItems: remoteData.monthlySnapshots,
    keyOf: (ms) => ms.month,
  });

  const mapRef = (id: string | undefined, map: Map<string, string>) =>
    id ? (map.get(id) ?? id) : id;

  // Settings
  const localSettingsDefault =
    !localData.settings.updatedAt || localData.settings.updatedAt === DEFAULT_TIMESTAMP;
  const remoteSettingsDefault =
    !remoteData.settings.updatedAt || remoteData.settings.updatedAt === DEFAULT_TIMESTAMP;
  let mergedSettings: UserSettings;
  if (localSettingsDefault && !remoteSettingsDefault) {
    mergedSettings = { ...remoteData.settings, id: DEFAULT_USER_SETTINGS.id };
  } else if (!localSettingsDefault && remoteSettingsDefault) {
    mergedSettings = { ...localData.settings, id: DEFAULT_USER_SETTINGS.id };
    localHadChangesToPush = true;
  } else {
    const picked = pickNewerItem(localData.settings, remoteData.settings);
    mergedSettings = { ...picked.item, id: DEFAULT_USER_SETTINGS.id };
    if (picked.winner === 'local' && localData.settings.updatedAt !== remoteData.settings.updatedAt) {
      localHadChangesToPush = true;
    }
  }

  return {
    merged: {
      settings: mergedSettings,
      accounts: accountsRes.items,
      categories: categoriesRes.items,
      creditCards: cardsRes.items.map((c) => ({
        ...c,
        paymentAccountId: cardsRes.idMap.has(c.id)
          ? (accountsRes.idMap.get(c.paymentAccountId) ?? c.paymentAccountId)
          : c.paymentAccountId,
      })),
      recurrences: recurrencesRes.items.map((r) => ({
        ...r,
        accountId: accountsRes.idMap.get(r.accountId) ?? r.accountId,
        categoryId: categoriesRes.idMap.get(r.categoryId) ?? r.categoryId,
      })),
      debts: debtsRes.items.map((d) => ({
        ...d,
        linkedAccountId: mapRef(d.linkedAccountId, accountsRes.idMap),
      })),
      transactions: transactionsRes.items
        .map((t) => ({
          ...t,
          accountId: accountsRes.idMap.get(t.accountId) ?? t.accountId,
          destinationAccountId: mapRef(t.destinationAccountId, accountsRes.idMap),
          creditCardId: mapRef(t.creditCardId, cardsRes.idMap),
          categoryId: mapRef(t.categoryId, categoriesRes.idMap),
          recurrenceId: mapRef(t.recurrenceId, recurrencesRes.idMap),
          debtInstallmentId: mapRef(t.debtInstallmentId, installmentsRes.idMap),
        }))
        .sort((a, b) => b.date.localeCompare(a.date)),
      debtInstallments: installmentsRes.items.map((i) => ({
        ...i,
        debtId: debtsRes.idMap.get(i.debtId) ?? i.debtId,
        transactionId: mapRef(i.transactionId, transactionsRes.idMap),
      })),
      investments: investmentsRes.items.map((inv) => ({
        ...inv,
        accountId: mapRef(inv.accountId, accountsRes.idMap),
      })),
      investmentMovements: invMovementsRes.items.map((m) => ({
        ...m,
        investmentId: investmentsRes.idMap.get(m.investmentId) ?? m.investmentId,
        linkedAccountId: mapRef(m.linkedAccountId, accountsRes.idMap),
        linkedTransactionId: mapRef(m.linkedTransactionId, transactionsRes.idMap),
      })),
      milestones: milestonesRes.items,
      simulationScenarios: scenariosRes.items,
      monthlySnapshots: snapshotsRes.items.sort((a, b) => a.month.localeCompare(b.month)),
    },
    localHadChangesToPush,
  };
}

export function decideAutoSyncAction(params: {
  localData: WorkspaceData;
  remoteData: WorkspaceData | null;
  hasRemoteData: boolean;
  lastLocalMutationAt: string | null;
  lastSyncedAt: string | null;
}): AutoSyncDecision {
  const localMeaningful = hasMeaningfulWorkspaceData(params.localData);
  const localHasFinancial = hasFinancialRecords(params.localData);
  const remoteHasFinancial = params.remoteData ? hasFinancialRecords(params.remoteData) : false;

  // Trava de segurança: nunca sobrescrever dados financeiros locais com uma nuvem vazia (ex.: só user_settings)
  if (localHasFinancial && !remoteHasFinancial) {
    return 'push';
  }

  const remoteMs =
    params.hasRemoteData && params.remoteData
      ? parseIsoMs(computeWorkspaceLatestTimestamp(params.remoteData))
      : 0;
  const localDataMs = parseIsoMs(computeWorkspaceLatestTimestamp(params.localData));
  const localMutMs = parseIsoMs(params.lastLocalMutationAt);
  const localMs = Math.max(localDataMs, localMutMs);
  const lastSyncMs = parseIsoMs(params.lastSyncedAt);
  const hasUnsyncedLocal = Boolean(params.lastLocalMutationAt);

  if (!params.hasRemoteData || !params.remoteData) {
    return localMeaningful ? 'push' : 'noop';
  }
  if (!localMeaningful) {
    return 'pull';
  }
  if (hasUnsyncedLocal) {
    if (lastSyncMs > 0 && remoteMs === lastSyncMs) {
      return 'push';
    }
    return localMs >= remoteMs ? 'push' : 'pull';
  }
  if (lastSyncMs > 0) {
    return remoteMs > 0 && remoteMs !== lastSyncMs ? 'pull' : 'noop';
  }
  if (localMs > remoteMs) {
    return 'push';
  }
  return 'pull';
}

// =============================================================================
// Operações públicas de sincronização
// =============================================================================

export interface SchemaReadinessResult {
  configured: boolean;
  ready: boolean;
  message: string;
}

export async function fetchRemoteSyncRevision(userId: string): Promise<string | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data, error } = await client
    .from(SUPABASE_TABLES.userSettings)
    .select('updated_at')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) return null;
  return data && typeof data.updated_at === 'string' ? data.updated_at : null;
}

export async function checkSupabaseSchemaReady(): Promise<SchemaReadinessResult> {
  if (!isSupabaseConfigured()) {
    return {
      configured: false,
      ready: false,
      message: 'Supabase não configurado (modo local ativo).',
    };
  }
  const client = getSupabaseClient();
  if (!client) {
    return { configured: false, ready: false, message: 'Cliente Supabase indisponível.' };
  }
  const { error } = await client.from(SUPABASE_TABLES.userSettings).select('id').limit(1);
  if (error) {
    const formatted = formatSupabaseError(error, SUPABASE_TABLES.userSettings);
    return { configured: true, ready: false, message: formatted.message };
  }
  return { configured: true, ready: true, message: 'Banco remoto pronto para sincronização.' };
}

/**
 * Envia o workspace local completo (somente modo 'real' — validado na store)
 * para o Supabase respeitando estritamente a ordem das chaves estrangeiras (FKs).
 */
export async function pushWorkspaceToSupabase(
  data: WorkspaceData,
  userId: string,
  pendingDeletes: PendingCloudDelete[] = [],
): Promise<{ syncedAt: string; counts: Record<string, number> }> {
  if (!isSupabaseConfigured() || !getSupabaseClient()) {
    throw new Error('Supabase não configurado neste ambiente.');
  }

  const syncedAt = new Date().toISOString();

  const accountIds = new Set(data.accounts.map((a) => toDeterministicUuid(a.id, 'accounts', userId)));
  const cardIds = new Set(
    data.creditCards.map((c) => toDeterministicUuid(c.id, 'credit_cards', userId)),
  );
  const categoryIds = new Set(
    data.categories.map((c) => toDeterministicUuid(c.id, 'categories', userId)),
  );
  const recurrenceIds = new Set(
    data.recurrences.map((r) => toDeterministicUuid(r.id, 'recurrences', userId)),
  );
  const debtIds = new Set(data.debts.map((d) => toDeterministicUuid(d.id, 'debts', userId)));
  const invIds = new Set(
    data.investments.map((inv) => toDeterministicUuid(inv.id, 'investments', userId)),
  );

  // Filtra registros órfãos opcionais para garantir integridade referencial no push
  const validCards = data.creditCards.filter((c) =>
    accountIds.has(toDeterministicUuid(c.paymentAccountId, 'accounts', userId)),
  );
  const validCardIds = new Set(
    validCards.map((c) => toDeterministicUuid(c.id, 'credit_cards', userId)),
  );
  const validRecurrences = data.recurrences.filter(
    (r) =>
      r.amount > 0 &&
      accountIds.has(toDeterministicUuid(r.accountId, 'accounts', userId)) &&
      categoryIds.has(toDeterministicUuid(r.categoryId, 'categories', userId)),
  );
  const validRecurrenceIds = new Set(
    validRecurrences.map((r) => toDeterministicUuid(r.id, 'recurrences', userId)),
  );
  const validTxs = data.transactions.filter((t) => {
    const accUuid = toDeterministicUuid(t.accountId, 'accounts', userId);
    if (t.amount <= 0 || !accountIds.has(accUuid)) return false;
    if (t.type === 'transfer') {
      if (!t.destinationAccountId) return false;
      const destUuid = toDeterministicUuid(t.destinationAccountId, 'accounts', userId);
      if (destUuid === accUuid || !accountIds.has(destUuid)) return false;
    }
    return true;
  });
  const txIds = new Set(validTxs.map((t) => toDeterministicUuid(t.id, 'transactions', userId)));
  const validInstallments = data.debtInstallments.filter((i) =>
    debtIds.has(toDeterministicUuid(i.debtId, 'debts', userId)),
  );
  const installmentIds = new Set(
    validInstallments.map((i) => toDeterministicUuid(i.id, 'debt_installments', userId)),
  );
  const validInvMovements = data.investmentMovements.filter((m) =>
    invIds.has(toDeterministicUuid(m.investmentId, 'investments', userId)),
  );
  const invMovementIds = new Set(
    validInvMovements.map((m) => toDeterministicUuid(m.id, 'investment_movements', userId)),
  );
  const validMilestones = data.milestones.filter((m) => m.targetAmount > 0);
  const milestoneIds = new Set(
    validMilestones.map((m) => toDeterministicUuid(m.id, 'milestones', userId)),
  );
  const scenarioIds = new Set(
    data.simulationScenarios.map((s) =>
      toDeterministicUuid(s.id, 'simulation_scenarios', userId),
    ),
  );
  const snapshotIds = new Set(
    data.monthlySnapshots.map((ms) => toDeterministicUuid(ms.month, 'monthly_snapshots', userId)),
  );

  // Ordem estrita de dependência de FKs
  await upsertInBatches(
    SUPABASE_TABLES.userSettings,
    [{ ...mapSettingsToRow(data.settings, userId), updated_at: syncedAt }],
    'user_id',
  );
  await upsertInBatches(
    SUPABASE_TABLES.accounts,
    data.accounts.map((a) => mapAccountToRow(a, userId)),
  );
  await upsertInBatches(
    SUPABASE_TABLES.categories,
    data.categories.map((c) => mapCategoryToRow(c, userId)),
  );
  await upsertInBatches(
    SUPABASE_TABLES.creditCards,
    validCards.map((c) => mapCreditCardToRow(c, userId)),
  );
  await upsertInBatches(
    SUPABASE_TABLES.recurrences,
    validRecurrences.map((r) => mapRecurrenceToRow(r, userId)),
  );
  await upsertInBatches(
    SUPABASE_TABLES.debts,
    data.debts.map((d) => mapDebtToRow(d, userId)),
  );
  await upsertInBatches(
    SUPABASE_TABLES.transactions,
    validTxs.map((t) =>
      mapTransactionToRow(t, userId, { accountIds, cardIds, categoryIds, recurrenceIds }),
    ),
  );
  await upsertInBatches(
    SUPABASE_TABLES.debtInstallments,
    validInstallments.map((i) => mapDebtInstallmentToRow(i, userId, txIds)),
  );
  await upsertInBatches(
    SUPABASE_TABLES.investments,
    data.investments.map((inv) => mapInvestmentToRow(inv, userId, accountIds)),
  );
  await upsertInBatches(
    SUPABASE_TABLES.investmentMovements,
    validInvMovements.map((m) => mapInvestmentMovementToRow(m, userId, accountIds, txIds)),
  );
  await upsertInBatches(
    SUPABASE_TABLES.milestones,
    validMilestones.map((m) => mapMilestoneToRow(m, userId)),
  );
  await upsertInBatches(
    SUPABASE_TABLES.simulationScenarios,
    data.simulationScenarios.map((s) => mapScenarioToRow(s, userId)),
  );
  await upsertInBatches(
    SUPABASE_TABLES.monthlySnapshots,
    data.monthlySnapshots.map((ms) => mapSnapshotToRow(ms, userId)),
    'user_id,month',
  );

  // Soft-delete EXCLUSIVAMENTE de exclusões explícitas feitas pelo usuário neste dispositivo.
  // NUNCA apaga registros da nuvem que simplesmente não existem localmente (protege contra perda de dados!).
  if (pendingDeletes.length > 0) {
    const activeByTable: Record<string, Set<string>> = {
      [SUPABASE_TABLES.monthlySnapshots]: snapshotIds,
      [SUPABASE_TABLES.simulationScenarios]: scenarioIds,
      [SUPABASE_TABLES.milestones]: milestoneIds,
      [SUPABASE_TABLES.investmentMovements]: invMovementIds,
      [SUPABASE_TABLES.investments]: invIds,
      [SUPABASE_TABLES.debtInstallments]: installmentIds,
      [SUPABASE_TABLES.transactions]: txIds,
      [SUPABASE_TABLES.debts]: debtIds,
      [SUPABASE_TABLES.recurrences]: validRecurrenceIds,
      [SUPABASE_TABLES.creditCards]: validCardIds,
      [SUPABASE_TABLES.categories]: categoryIds,
      [SUPABASE_TABLES.accounts]: accountIds,
    };

    const groupedDeletes = new Map<string, string[]>();
    for (const pd of pendingDeletes) {
      const targetId = toDeterministicUuid(pd.rawId, pd.namespace, userId);
      // Não exclui se o item foi recriado/ativo localmente
      if (activeByTable[pd.table]?.has(targetId)) continue;
      const list = groupedDeletes.get(pd.table) ?? [];
      list.push(targetId);
      groupedDeletes.set(pd.table, list);
    }

    const deleteOrder = [
      SUPABASE_TABLES.monthlySnapshots,
      SUPABASE_TABLES.simulationScenarios,
      SUPABASE_TABLES.milestones,
      SUPABASE_TABLES.investmentMovements,
      SUPABASE_TABLES.investments,
      SUPABASE_TABLES.debtInstallments,
      SUPABASE_TABLES.transactions,
      SUPABASE_TABLES.debts,
      SUPABASE_TABLES.recurrences,
      SUPABASE_TABLES.creditCards,
      SUPABASE_TABLES.categories,
      SUPABASE_TABLES.accounts,
    ];
    for (const table of deleteOrder) {
      const ids = groupedDeletes.get(table);
      if (ids && ids.length > 0) {
        await applyExplicitSoftDeletes(table, userId, ids, syncedAt);
      }
    }
  }

  // Grava o carimbo final usando o relógio do servidor (Postgres trigger NOW()),
  // evitando divergência de fuso/relógio entre celular e computador.
  const client = getSupabaseClient()!;
  const { data: stampedRow } = await client
    .from(SUPABASE_TABLES.userSettings)
    .update({ updated_at: new Date().toISOString() })
    .eq('user_id', userId)
    .select('updated_at')
    .maybeSingle();
  const serverSyncedAt =
    stampedRow && typeof stampedRow.updated_at === 'string'
      ? stampedRow.updated_at
      : syncedAt;

  return {
    syncedAt: serverSyncedAt,
    counts: {
      accounts: data.accounts.length,
      categories: data.categories.length,
      creditCards: validCards.length,
      recurrences: validRecurrences.length,
      debts: data.debts.length,
      transactions: validTxs.length,
      debtInstallments: validInstallments.length,
      investments: data.investments.length,
      investmentMovements: validInvMovements.length,
      milestones: validMilestones.length,
      simulationScenarios: data.simulationScenarios.length,
      monthlySnapshots: data.monthlySnapshots.length,
    },
  };
}

/**
 * Baixa todos os dados ativos (não excluídos) do usuário autenticado via RLS.
 */
export async function pullWorkspaceFromSupabase(userId: string): Promise<{
  data: WorkspaceData;
  syncedAt: string;
  hasRemoteData: boolean;
  tombstones: RemoteTombstones;
  deletedCount: number;
}> {
  if (!isSupabaseConfigured() || !getSupabaseClient()) {
    throw new Error('Supabase não configurado neste ambiente.');
  }

  const [
    settingsRows,
    accountRows,
    categoryRows,
    cardRows,
    recurrenceRows,
    debtRows,
    txRows,
    installmentRows,
    investmentRows,
    movementRows,
    milestoneRows,
    scenarioRows,
    snapshotRows,
    tombAccounts,
    tombCategories,
    tombCards,
    tombRecurrences,
    tombDebts,
    tombTxs,
    tombInstallments,
    tombInvestments,
    tombMovements,
    tombMilestones,
    tombScenarios,
    tombSnapshots,
  ] = await Promise.all([
    fetchActiveRows(SUPABASE_TABLES.userSettings, userId),
    fetchActiveRows(SUPABASE_TABLES.accounts, userId),
    fetchActiveRows(SUPABASE_TABLES.categories, userId),
    fetchActiveRows(SUPABASE_TABLES.creditCards, userId),
    fetchActiveRows(SUPABASE_TABLES.recurrences, userId),
    fetchActiveRows(SUPABASE_TABLES.debts, userId),
    fetchActiveRows(SUPABASE_TABLES.transactions, userId),
    fetchActiveRows(SUPABASE_TABLES.debtInstallments, userId),
    fetchActiveRows(SUPABASE_TABLES.investments, userId),
    fetchActiveRows(SUPABASE_TABLES.investmentMovements, userId),
    fetchActiveRows(SUPABASE_TABLES.milestones, userId),
    fetchActiveRows(SUPABASE_TABLES.simulationScenarios, userId),
    fetchActiveRows(SUPABASE_TABLES.monthlySnapshots, userId),
    fetchDeletedTombstones(SUPABASE_TABLES.accounts, userId),
    fetchDeletedTombstones(SUPABASE_TABLES.categories, userId),
    fetchDeletedTombstones(SUPABASE_TABLES.creditCards, userId),
    fetchDeletedTombstones(SUPABASE_TABLES.recurrences, userId),
    fetchDeletedTombstones(SUPABASE_TABLES.debts, userId),
    fetchDeletedTombstones(SUPABASE_TABLES.transactions, userId),
    fetchDeletedTombstones(SUPABASE_TABLES.debtInstallments, userId),
    fetchDeletedTombstones(SUPABASE_TABLES.investments, userId),
    fetchDeletedTombstones(SUPABASE_TABLES.investmentMovements, userId),
    fetchDeletedTombstones(SUPABASE_TABLES.milestones, userId),
    fetchDeletedTombstones(SUPABASE_TABLES.simulationScenarios, userId),
    fetchDeletedTombstones(SUPABASE_TABLES.monthlySnapshots, userId),
  ]);

  const settings = settingsRows[0]
    ? mapSettingsFromRow(settingsRows[0])
    : { ...DEFAULT_USER_SETTINGS, userId };

  const hasRemoteData =
    settingsRows.length > 0 ||
    accountRows.length > 0 ||
    categoryRows.length > 0 ||
    cardRows.length > 0 ||
    recurrenceRows.length > 0 ||
    txRows.length > 0 ||
    investmentRows.length > 0 ||
    debtRows.length > 0;

  const tombstones: RemoteTombstones = {
    accounts: tombAccounts,
    categories: tombCategories,
    creditCards: tombCards,
    recurrences: tombRecurrences,
    debts: tombDebts,
    transactions: tombTxs,
    debtInstallments: tombInstallments,
    investments: tombInvestments,
    investmentMovements: tombMovements,
    milestones: tombMilestones,
    simulationScenarios: tombScenarios,
    monthlySnapshots: tombSnapshots,
  };

  const deletedCount =
    tombAccounts.size +
    tombCards.size +
    tombRecurrences.size +
    tombDebts.size +
    tombTxs.size +
    tombInvestments.size;

  const canonicalCategoryIdByUuid = new Map<string, string>();
  for (const c of DEFAULT_CATEGORIES) {
    canonicalCategoryIdByUuid.set(toDeterministicUuid(c.id, 'categories', userId), c.id);
  }
  const canonicalMilestoneIdByUuid = new Map<string, string>();
  for (const m of DEFAULT_MILESTONES) {
    canonicalMilestoneIdByUuid.set(toDeterministicUuid(m.id, 'milestones', userId), m.id);
  }

  return {
    data: {
      settings,
      accounts: accountRows.map(mapAccountFromRow),
      categories: categoryRows.map((row) => {
        const mapped = mapCategoryFromRow(row);
        return {
          ...mapped,
          id: canonicalCategoryIdByUuid.get(mapped.id) ?? mapped.id,
        };
      }),
      creditCards: cardRows.map(mapCreditCardFromRow),
      recurrences: recurrenceRows.map((row) => {
        const mapped = mapRecurrenceFromRow(row);
        return {
          ...mapped,
          categoryId: canonicalCategoryIdByUuid.get(mapped.categoryId) ?? mapped.categoryId,
        };
      }),
      debts: debtRows.map(mapDebtFromRow),
      transactions: txRows.map((row) => {
        const mapped = mapTransactionFromRow(row);
        return {
          ...mapped,
          categoryId: mapped.categoryId
            ? (canonicalCategoryIdByUuid.get(mapped.categoryId) ?? mapped.categoryId)
            : mapped.categoryId,
        };
      }),
      debtInstallments: installmentRows.map(mapDebtInstallmentFromRow),
      investments: investmentRows.map(mapInvestmentFromRow),
      investmentMovements: movementRows.map(mapInvestmentMovementFromRow),
      milestones: milestoneRows.map((row) => {
        const mapped = mapMilestoneFromRow(row);
        return {
          ...mapped,
          id: canonicalMilestoneIdByUuid.get(mapped.id) ?? mapped.id,
        };
      }),
      simulationScenarios: scenarioRows.map(mapScenarioFromRow),
      monthlySnapshots: snapshotRows.map(mapSnapshotFromRow),
    },
    syncedAt: new Date().toISOString(),
    hasRemoteData,
    tombstones,
    deletedCount,
  };
}
