import { z } from 'zod';

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;
const isoMonthRegex = /^\d{4}-\d{2}$/;

export const isoDateSchema = z
  .string()
  .regex(isoDateRegex, 'Data inválida. Use o formato AAAA-MM-DD.');

export const isoMonthSchema = z
  .string()
  .regex(isoMonthRegex, 'Mês inválido. Use o formato AAAA-MM.');

export const accountPurposeSchema = z.enum([
  'operational',
  'emergency_reserve',
  'retirement',
  'goal',
]);

export const wealthPurposeSchema = z.enum(['emergency_reserve', 'retirement', 'goal']);

export const accountInputSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome da conta.').max(80),
  institution: z.string().trim().max(80).optional(),
  type: z.enum(['checking', 'savings', 'brokerage', 'cash', 'digital_wallet', 'other']),
  purpose: accountPurposeSchema,
  initialBalance: z.number().finite('Saldo inicial inválido.'),
  color: z.string().trim().min(4).max(20).default('#3B82F6'),
  archived: z.boolean().default(false),
  notes: z.string().trim().max(400).optional(),
});

export type AccountInput = z.infer<typeof accountInputSchema>;

export const categoryInputSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome da categoria.').max(60),
  type: z.enum(['income', 'expense']),
  incomeSubtype: z
    .enum(['salary', 'pro_labore', 'service', 'extra', 'yield', 'other'])
    .optional(),
  isEssential: z.boolean().default(false),
  isTax: z.boolean().default(false),
  isProvision: z.boolean().default(false),
  color: z.string().trim().min(4).max(20).default('#64748B'),
  icon: z.string().trim().min(1).max(40).default('Tag'),
});

export type CategoryInput = z.infer<typeof categoryInputSchema>;

export const transactionInputSchema = z
  .object({
    description: z.string().trim().min(2, 'Informe uma descrição.').max(140),
    type: z.enum(['income', 'expense', 'transfer', 'card_payment']),
    status: z.enum(['paid', 'pending', 'scheduled', 'cancelled']).default('paid'),
    amount: z.number().finite().positive('O valor deve ser maior que zero.'),
    grossAmount: z.number().finite().nonnegative('Valor bruto não pode ser negativo.').optional(),
    taxAmount: z.number().finite().nonnegative('Imposto não pode ser negativo.').optional(),
    provisionAmount: z.number().finite().nonnegative('Provisão não pode ser negativa.').optional(),
    date: isoDateSchema,
    dueDate: isoDateSchema.optional(),
    paidAt: isoDateSchema.optional(),
    accountId: z.string().min(1, 'Selecione uma conta.'),
    destinationAccountId: z.string().optional(),
    creditCardId: z.string().optional(),
    invoiceMonth: isoMonthSchema.optional(),
    categoryId: z.string().optional(),
    recurrenceId: z.string().optional(),
    competenceMonth: isoMonthSchema.optional(),
    tags: z.array(z.string()).optional(),
    notes: z.string().trim().max(500).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.type === 'transfer') {
      if (!val.destinationAccountId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['destinationAccountId'],
          message: 'Selecione a conta de destino para a transferência.',
        });
      } else if (val.destinationAccountId === val.accountId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['destinationAccountId'],
          message: 'A conta de destino deve ser diferente da conta de origem.',
        });
      }
    }

    if ((val.type === 'income' || val.type === 'expense') && !val.categoryId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['categoryId'],
        message: 'Selecione uma categoria.',
      });
    }

    if (val.type === 'income' && val.grossAmount !== undefined && val.grossAmount > 0) {
      const deductions = (val.taxAmount ?? 0) + (val.provisionAmount ?? 0);
      if (deductions > val.grossAmount + 0.01) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['taxAmount'],
          message: 'A soma de impostos e provisões não pode superar a renda bruta.',
        });
      }
    }
  });

export type TransactionInput = z.infer<typeof transactionInputSchema>;

export const recurrenceInputSchema = z.object({
  description: z.string().trim().min(2, 'Informe uma descrição.').max(120),
  type: z.enum(['income', 'expense']),
  amount: z.number().finite().positive('O valor deve ser maior que zero.'),
  grossAmount: z.number().finite().nonnegative().optional(),
  taxAmount: z.number().finite().nonnegative().optional(),
  provisionAmount: z.number().finite().nonnegative().optional(),
  frequency: z.enum(['weekly', 'monthly', 'quarterly', 'semiannual', 'annual']),
  dayOfMonth: z.number().int().min(1).max(31),
  accountId: z.string().min(1, 'Selecione uma conta.'),
  categoryId: z.string().min(1, 'Selecione uma categoria.'),
  startDate: isoDateSchema,
  endDate: isoDateSchema.optional(),
  active: z.boolean().default(true),
  notes: z.string().trim().max(400).optional(),
});

export type RecurrenceInput = z.infer<typeof recurrenceInputSchema>;

export const userSettingsUpdateSchema = z.object({
  displayName: z.string().trim().min(1, 'Informe seu nome.').max(80),
  currentAge: z.number().int().min(14).max(110),
  targetIndependenceAge: z.number().int().min(18).max(110),
  lifeExpectancyAge: z.number().int().min(50).max(120),
  desiredRetirementMonthlyIncome: z.number().finite().nonnegative(),
  estimatedSocialSecurityMonthly: z.number().finite().nonnegative(),
  expectedAnnualNominalReturn: z.number().finite().min(-0.5).max(1.0),
  expectedAnnualInflation: z.number().finite().min(-0.2).max(1.0),
  safeWithdrawalRateAnnual: z.number().finite().min(0.01).max(0.15),
  emergencyReserveMonths: z.union([z.literal(3), z.literal(6), z.literal(12)]),
  theme: z.enum(['dark', 'light']),
});

export type UserSettingsUpdate = z.infer<typeof userSettingsUpdateSchema>;

export const monthlySnapshotInputSchema = z.object({
  month: isoMonthSchema,
  operationalBalance: z.number().finite(),
  emergencyReserveTotal: z.number().finite().nonnegative(),
  retirementInvestedTotal: z.number().finite().nonnegative(),
  goalInvestedTotal: z.number().finite().nonnegative(),
  totalDebtBalance: z.number().finite().nonnegative(),
  grossIncome: z.number().finite().nonnegative(),
  taxesAndProvisions: z.number().finite().nonnegative(),
  netIncome: z.number().finite().nonnegative(),
  essentialExpenses: z.number().finite().nonnegative(),
  totalExpenses: z.number().finite().nonnegative(),
  passiveIncome: z.number().finite().nonnegative(),
  notes: z.string().trim().max(400).optional(),
});

export type MonthlySnapshotInput = z.infer<typeof monthlySnapshotInputSchema>;

export const workspaceBackupSchema = z.object({
  schemaVersion: z.number().int().positive(),
  exportedAt: z.string(),
  workspaceMode: z.enum(['real', 'demo']),
  data: z.object({
    settings: z.record(z.unknown()),
    accounts: z.array(z.record(z.unknown())),
    creditCards: z.array(z.record(z.unknown())).default([]),
    categories: z.array(z.record(z.unknown())),
    transactions: z.array(z.record(z.unknown())),
    recurrences: z.array(z.record(z.unknown())).default([]),
    debts: z.array(z.record(z.unknown())).default([]),
    debtInstallments: z.array(z.record(z.unknown())).default([]),
    investments: z.array(z.record(z.unknown())).default([]),
    investmentMovements: z.array(z.record(z.unknown())).default([]),
    milestones: z.array(z.record(z.unknown())).default([]),
    simulationScenarios: z.array(z.record(z.unknown())).default([]),
    monthlySnapshots: z.array(z.record(z.unknown())).default([]),
  }),
});

export const creditCardInputSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome do cartão.').max(60),
  brand: z.string().trim().max(40).optional(),
  paymentAccountId: z.string().min(1, 'Selecione a conta que paga a fatura.'),
  limitAmount: z.number().finite().nonnegative('O limite não pode ser negativo.'),
  closingDay: z.number().int().min(1).max(31),
  dueDay: z.number().int().min(1).max(31),
  color: z.string().trim().min(4).max(20).default('#6366F1'),
  archived: z.boolean().default(false),
});

export type CreditCardInput = z.infer<typeof creditCardInputSchema>;

export const debtInputSchema = z.object({
  name: z.string().trim().min(2, 'Informe um nome para a dívida.').max(80),
  creditor: z.string().trim().min(2, 'Informe o credor ou banco.').max(80),
  type: z.enum(['loan', 'financing', 'personal', 'installment', 'credit_card', 'other']),
  originalAmount: z.number().finite().positive('O valor original deve ser maior que zero.'),
  currentBalance: z.number().finite().nonnegative('O saldo devedor não pode ser negativo.'),
  nominalInterestRateMonthly: z
    .number()
    .finite()
    .min(0, 'A taxa de juros não pode ser negativa.')
    .max(1, 'Informe a taxa em decimal (ex.: 0,02 para 2% a.m.).'),
  cetAnnual: z.number().finite().min(0).max(50).optional(),
  amortizationSystem: z.enum(['PRICE', 'SAC', 'SAM', 'CUSTOM']),
  totalInstallments: z.number().int().min(1, 'Informe ao menos 1 parcela.').max(600),
  paidInstallments: z.number().int().min(0).max(600).default(0),
  installmentAmount: z.number().finite().nonnegative().optional(),
  startDate: isoDateSchema,
  firstDueDate: isoDateSchema,
  status: z.enum(['active', 'paid_off', 'renegotiated']).default('active'),
  linkedAccountId: z.string().optional(),
  notes: z.string().trim().max(400).optional(),
});

export type DebtInput = z.infer<typeof debtInputSchema>;

export const investmentInputSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome do investimento.').max(90),
  ticker: z.string().trim().max(24).optional(),
  assetClass: z.enum([
    'tesouro_direto',
    'cdb',
    'lci',
    'lca',
    'fund',
    'stock',
    'etf',
    'fii',
    'crypto',
    'other',
  ]),
  purpose: wealthPurposeSchema,
  institution: z.string().trim().max(80).optional(),
  accountId: z.string().optional(),
  liquidity: z.enum(['daily', 'd1', 'd30', 'maturity', 'low']).default('daily'),
  indexer: z.string().trim().max(40).optional(),
  contractedRate: z.number().finite().min(-1).max(10).optional(),
  maturityDate: isoDateSchema.optional(),
  quantity: z.number().finite().nonnegative('Quantidade não pode ser negativa.').default(1),
  averageCost: z.number().finite().nonnegative('Custo médio não pode ser negativo.').default(0),
  currentMarketValue: z.number().finite().nonnegative('Valor atual não pode ser negativo.'),
  totalContributed: z.number().finite().nonnegative('Valor aplicado não pode ser negativo.'),
  totalRedeemed: z.number().finite().nonnegative().default(0),
  totalDividendsReceived: z.number().finite().nonnegative().default(0),
  priceUpdatedAt: z.string().optional(),
  notes: z.string().trim().max(400).optional(),
});

export type InvestmentInput = z.infer<typeof investmentInputSchema>;

export const investmentMovementInputSchema = z.object({
  investmentId: z.string().min(1, 'Selecione o ativo.'),
  type: z.enum([
    'contribution',
    'redemption',
    'dividend',
    'jcp',
    'interest',
    'fee',
    'tax',
    'split',
    'adjustment',
  ]),
  date: isoDateSchema,
  quantity: z.number().finite().nonnegative().optional(),
  unitPrice: z.number().finite().nonnegative().optional(),
  grossAmount: z.number().finite().positive('O valor deve ser maior que zero.'),
  feeAmount: z.number().finite().nonnegative('A taxa não pode ser negativa.').default(0),
  taxAmount: z.number().finite().nonnegative('O imposto não pode ser negativo.').default(0),
  linkedAccountId: z.string().optional(),
  notes: z.string().trim().max(400).optional(),
});

export type InvestmentMovementInput = z.infer<typeof investmentMovementInputSchema>;

export const investmentValuationUpdateSchema = z.object({
  investmentId: z.string().min(1),
  currentMarketValue: z.number().finite().nonnegative('O valor atual não pode ser negativo.'),
});
