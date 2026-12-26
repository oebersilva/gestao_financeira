import { describe, expect, it } from 'vitest';
import {
  computeWorkspaceLatestTimestamp,
  decideAutoSyncAction,
  dedupeRowsByConflictKeys,
  hasMeaningfulWorkspaceData,
  mapAccountFromRow,
  mapAccountToRow,
  mapDebtFromRow,
  mapDebtToRow,
  mapInvestmentFromRow,
  mapInvestmentToRow,
  mapSettingsFromRow,
  mapSnapshotFromRow,
  mapSnapshotToRow,
  mapTransactionFromRow,
  mapTransactionToRow,
  mergeWorkspaceData,
  SUPABASE_TABLES,
  toDeterministicUuid,
} from '../repositories/supabaseSync';
import { DEFAULT_TIMESTAMP, DEFAULT_USER_SETTINGS } from '@/domain/defaults';
import type {
  Account,
  Debt,
  Investment,
  MonthlySnapshot,
  Transaction,
  WorkspaceData,
} from '@/domain/types';

const UUID_V4_OR_VALID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const NOW = '2026-12-20T12:00:00.000Z';

describe('SUPABASE_TABLES', () => {
  it('usa prefixo descritivo gestao_fin_ em todas as 13 tabelas', () => {
    const tableNames = Object.values(SUPABASE_TABLES);
    expect(tableNames).toHaveLength(13);
    for (const name of tableNames) {
      expect(name.startsWith('gestao_fin_')).toBe(true);
      expect(name.length).toBeLessThanOrEqual(63);
    }
  });
});

describe('toDeterministicUuid', () => {
  it('gera UUID válido e determinístico para o mesmo ID e namespace', () => {
    const a = toDeterministicUuid('cat-inc-salary', 'categories', USER_A);
    const b = toDeterministicUuid('cat-inc-salary', 'categories', USER_A);
    expect(a).toMatch(UUID_V4_OR_VALID);
    expect(a).toBe(b);
  });

  it('preserva UUIDs válidos existentes em lowercase', () => {
    const existing = 'AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE';
    expect(toDeterministicUuid(existing, 'accounts', USER_A)).toBe(existing.toLowerCase());
  });

  it('isola namespaces e usuários (evita colisão multi-tenant de IDs padrão)', () => {
    const acc = toDeterministicUuid('shared-id', 'accounts', USER_A);
    const cat = toDeterministicUuid('shared-id', 'categories', USER_A);
    const otherUser = toDeterministicUuid('shared-id', 'accounts', USER_B);
    expect(acc).not.toBe(cat);
    expect(acc).not.toBe(otherUser);
  });
});

describe('supabaseSync roundtrip mappers (camelCase <-> snake_case)', () => {
  it('preserva campos de Account', () => {
    const acc: Account = {
      id: 'acc-main',
      name: 'Conta Corrente',
      institution: 'Banco Exemplo',
      type: 'checking',
      purpose: 'operational',
      initialBalance: 1250.75,
      color: '#3B82F6',
      archived: false,
      notes: 'Principal',
      createdAt: NOW,
      updatedAt: NOW,
    };
    const row = mapAccountToRow(acc, USER_A);
    expect(row.user_id).toBe(USER_A);
    expect(row.initial_balance).toBe(1250.75);
    const back = mapAccountFromRow(row);
    expect(back.name).toBe(acc.name);
    expect(back.institution).toBe(acc.institution);
    expect(back.type).toBe(acc.type);
    expect(back.purpose).toBe(acc.purpose);
    expect(back.initialBalance).toBe(acc.initialBalance);
    expect(back.notes).toBe(acc.notes);
  });

  it('preserva campos de Transaction incluindo transfer e impostos', () => {
    const tx: Transaction = {
      id: 'tx-1',
      description: 'Salário líquido',
      type: 'income',
      status: 'paid',
      amount: 8500,
      grossAmount: 10000,
      taxAmount: 1000,
      provisionAmount: 500,
      date: '2026-12-05',
      paidAt: '2026-12-05',
      accountId: 'acc-main',
      categoryId: 'cat-inc-salary',
      competenceMonth: '2026-12',
      tags: ['trabalho', 'fixo'],
      createdAt: NOW,
      updatedAt: NOW,
    };
    const row = mapTransactionToRow(tx, USER_A);
    expect(row.gross_amount).toBe(10000);
    expect(row.tax_amount).toBe(1000);
    expect(row.provision_amount).toBe(500);
    const back = mapTransactionFromRow(row);
    expect(back.description).toBe(tx.description);
    expect(back.amount).toBe(8500);
    expect(back.grossAmount).toBe(10000);
    expect(back.taxAmount).toBe(1000);
    expect(back.provisionAmount).toBe(500);
    expect(back.tags).toEqual(['trabalho', 'fixo']);
    expect(back.accountId).toBe(toDeterministicUuid('acc-main', 'accounts', USER_A));
    expect(back.categoryId).toBe(toDeterministicUuid('cat-inc-salary', 'categories', USER_A));
  });

  it('preserva campos de Debt', () => {
    const debt: Debt = {
      id: 'debt-1',
      name: 'Financiamento Imóvel',
      creditor: 'Caixa',
      type: 'financing',
      originalAmount: 300000,
      currentBalance: 245000.5,
      nominalInterestRateMonthly: 0.0082,
      cetAnnual: 0.105,
      amortizationSystem: 'SAC',
      totalInstallments: 360,
      paidInstallments: 36,
      installmentAmount: 2850,
      startDate: '2023-12-01',
      firstDueDate: '2024-01-10',
      status: 'active',
      linkedAccountId: 'acc-main',
      createdAt: NOW,
      updatedAt: NOW,
    };
    const row = mapDebtToRow(debt, USER_A);
    const back = mapDebtFromRow(row);
    expect(back.name).toBe(debt.name);
    expect(back.currentBalance).toBe(debt.currentBalance);
    expect(back.nominalInterestRateMonthly).toBe(debt.nominalInterestRateMonthly);
    expect(back.cetAnnual).toBe(debt.cetAnnual);
    expect(back.amortizationSystem).toBe('SAC');
    expect(back.totalInstallments).toBe(360);
    expect(back.paidInstallments).toBe(36);
  });

  it('preserva campos de Investment (incluindo strings numéricas do PostgREST)', () => {
    const inv: Investment = {
      id: 'inv-1',
      name: 'Tesouro IPCA+ 2035',
      ticker: 'IPCA+2035',
      assetClass: 'tesouro_direto',
      purpose: 'retirement',
      institution: 'Tesouro',
      accountId: 'acc-broker',
      liquidity: 'maturity',
      indexer: 'IPCA+',
      contractedRate: 0.062,
      maturityDate: '2035-05-15',
      quantity: 12.5,
      averageCost: 2200,
      currentMarketValue: 31250.45,
      totalContributed: 27500,
      totalRedeemed: 0,
      totalDividendsReceived: 0,
      priceUpdatedAt: NOW,
      createdAt: NOW,
      updatedAt: NOW,
    };
    const row = mapInvestmentToRow(inv, USER_A);
    // Simula retorno NUMERIC como string pelo PostgREST
    row.current_market_value = '31250.45';
    row.contracted_rate = '0.06200000';
    const back = mapInvestmentFromRow(row);
    expect(back.name).toBe(inv.name);
    expect(back.currentMarketValue).toBe(31250.45);
    expect(back.contractedRate).toBe(0.062);
    expect(back.purpose).toBe('retirement');
  });

  it('preserva campos de MonthlySnapshot', () => {
    const snap: MonthlySnapshot = {
      id: 'snap-2026-12',
      month: '2026-12',
      operationalBalance: 5000,
      emergencyReserveTotal: 30000,
      retirementInvestedTotal: 150000,
      goalInvestedTotal: 20000,
      investedTotal: 200000,
      totalDebtBalance: 45000,
      netWorth: 160000,
      grossIncome: 12000,
      taxesAndProvisions: 2000,
      netIncome: 10000,
      essentialExpenses: 5000,
      totalExpenses: 6500,
      passiveIncome: 1200,
      sustainablePassiveIncome: 1100,
      isManualOverride: true,
      notes: 'Fechamento anual',
      createdAt: NOW,
      updatedAt: NOW,
    };
    const row = mapSnapshotToRow(snap, USER_A);
    const back = mapSnapshotFromRow(row);
    expect(back.month).toBe('2026-12');
    expect(back.netWorth).toBe(160000);
    expect(back.emergencyReserveTotal).toBe(30000);
    expect(back.retirementInvestedTotal).toBe(150000);
    expect(back.sustainablePassiveIncome).toBe(1100);
    expect(back.isManualOverride).toBe(true);
    expect(back.notes).toBe('Fechamento anual');
  });
});

function makeEmptyWorkspace(overrides?: Partial<WorkspaceData>): WorkspaceData {
  return {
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
    ...overrides,
  };
}

function makeAccount(updatedAt: string): Account {
  return {
    id: 'acc-1',
    name: 'Conta Corrente',
    type: 'checking',
    purpose: 'operational',
    initialBalance: 1000,
    color: '#3B82F6',
    archived: false,
    createdAt: updatedAt,
    updatedAt,
  };
}

describe('auto-sync helpers (decideAutoSyncAction & timestamps)', () => {
  it('hasMeaningfulWorkspaceData identifica corretamente workspace vazio vs preenchido', () => {
    expect(hasMeaningfulWorkspaceData(makeEmptyWorkspace())).toBe(false);
    expect(
      hasMeaningfulWorkspaceData(makeEmptyWorkspace({ accounts: [makeAccount('2026-12-20T10:00:00.000Z')] })),
    ).toBe(true);
    expect(
      hasMeaningfulWorkspaceData(
        makeEmptyWorkspace({
          settings: { ...DEFAULT_USER_SETTINGS, updatedAt: '2026-12-20T10:05:00.000Z' },
        }),
      ),
    ).toBe(true);
  });

  it('computeWorkspaceLatestTimestamp ignora DEFAULT_TIMESTAMP e retorna o maior updatedAt real', () => {
    const ws = makeEmptyWorkspace({
      categories: [
        {
          id: 'cat-default',
          name: 'Salário',
          type: 'income',
          isEssential: false,
          isTax: false,
          isProvision: false,
          color: '#10B981',
          icon: 'Briefcase',
          isSystem: true,
          archived: false,
          createdAt: DEFAULT_TIMESTAMP,
          updatedAt: DEFAULT_TIMESTAMP,
        },
      ],
    });
    expect(computeWorkspaceLatestTimestamp(ws)).toBeNull();

    const wsWithEdits = makeEmptyWorkspace({
      accounts: [makeAccount('2026-12-20T10:00:00.000Z')],
      settings: { ...DEFAULT_USER_SETTINGS, updatedAt: '2026-12-20T12:30:00.000Z' },
    });
    expect(computeWorkspaceLatestTimestamp(wsWithEdits)).toBe('2026-12-20T12:30:00.000Z');
  });

  it('decideAutoSyncAction escolhe push/pull/noop corretamente em todos os cenários', () => {
    const empty = makeEmptyWorkspace();
    const t1 = '2026-12-20T10:00:00.000Z';
    const t2 = '2026-12-20T11:00:00.000Z';
    const t3 = '2026-12-20T12:00:00.000Z';

    const localT1 = makeEmptyWorkspace({ accounts: [makeAccount(t1)] });
    const remoteT2 = makeEmptyWorkspace({ accounts: [makeAccount(t2)] });

    // Local com dados e nuvem vazia -> push
    expect(
      decideAutoSyncAction({
        localData: localT1,
        remoteData: empty,
        hasRemoteData: false,
        lastLocalMutationAt: null,
        lastSyncedAt: null,
      }),
    ).toBe('push');

    // Local vazio e nuvem com dados -> pull
    expect(
      decideAutoSyncAction({
        localData: empty,
        remoteData: remoteT2,
        hasRemoteData: true,
        lastLocalMutationAt: null,
        lastSyncedAt: null,
      }),
    ).toBe('pull');

    // Ambos vazios -> noop
    expect(
      decideAutoSyncAction({
        localData: empty,
        remoteData: empty,
        hasRemoteData: false,
        lastLocalMutationAt: null,
        lastSyncedAt: null,
      }),
    ).toBe('noop');

    // Já sincronizado em t1, mas nuvem tem alteração em t2 -> pull
    expect(
      decideAutoSyncAction({
        localData: localT1,
        remoteData: remoteT2,
        hasRemoteData: true,
        lastLocalMutationAt: null,
        lastSyncedAt: t1,
      }),
    ).toBe('pull');

    // Já sincronizado em t1, local teve edição/exclusão em t3 -> push
    expect(
      decideAutoSyncAction({
        localData: localT1,
        remoteData: remoteT2,
        hasRemoteData: true,
        lastLocalMutationAt: t3,
        lastSyncedAt: t1,
      }),
    ).toBe('push');

    // Já sincronizado em t2, sem mutações locais e nuvem <= t2 -> noop
    expect(
      decideAutoSyncAction({
        localData: localT1,
        remoteData: remoteT2,
        hasRemoteData: true,
        lastLocalMutationAt: null,
        lastSyncedAt: t2,
      }),
    ).toBe('noop');

    // Clock skew: relógio local estava à frente (t3) mas nuvem tem revisão diferente (t2) e sem edição local -> pull
    expect(
      decideAutoSyncAction({
        localData: localT1,
        remoteData: remoteT2,
        hasRemoteData: true,
        lastLocalMutationAt: null,
        lastSyncedAt: t3,
      }),
    ).toBe('pull');

    // Clock skew: edição local pendente com relógio atrasado (t1 < servidor t2), mas nuvem não mudou -> push
    expect(
      decideAutoSyncAction({
        localData: localT1,
        remoteData: remoteT2,
        hasRemoteData: true,
        lastLocalMutationAt: t1,
        lastSyncedAt: t2,
      }),
    ).toBe('push');
  });

  it('dedupeRowsByConflictKeys remove duplicatas mantendo o updated_at mais recente', () => {
    const dupId = toDeterministicUuid('cat-inc-salary', 'categories', USER_A);
    const deduped = dedupeRowsByConflictKeys(
      [
        { id: dupId, name: 'Salários antigo', updated_at: DEFAULT_TIMESTAMP },
        { id: dupId, name: 'Salários atualizado', updated_at: NOW },
        { id: 'other-id', name: 'Outra', updated_at: NOW },
      ],
      'id',
    );
    expect(deduped).toHaveLength(2);
    expect(deduped.find((r) => r.id === dupId)?.name).toBe('Salários atualizado');
  });

  it('mapSettingsFromRow normaliza sempre id para DEFAULT_USER_SETTINGS.id', () => {
    const mapped = mapSettingsFromRow({
      id: USER_A,
      user_id: USER_A,
      display_name: 'Maria',
      current_age: 38,
      target_independence_age: 58,
      life_expectancy_age: 100,
      desired_retirement_monthly_income: 8000,
      estimated_social_security_monthly: 0,
      expected_annual_nominal_return: 0.1,
      expected_annual_inflation: 0.045,
      safe_withdrawal_rate_annual: 0.04,
      emergency_reserve_months: 6,
      theme: 'dark',
      created_at: NOW,
      updated_at: NOW,
    });
    expect(mapped.id).toBe(DEFAULT_USER_SETTINGS.id);
    expect(mapped.displayName).toBe('Maria');
    expect(mapped.currentAge).toBe(38);
  });

  it('mapSnapshotToRow gera o mesmo UUID determinístico para o mesmo mês independente do id local', () => {
    const base: MonthlySnapshot = {
      id: 'snap-local-a',
      month: '2026-12',
      operationalBalance: 0,
      emergencyReserveTotal: 0,
      retirementInvestedTotal: 0,
      goalInvestedTotal: 0,
      investedTotal: 0,
      totalDebtBalance: 0,
      netWorth: 0,
      grossIncome: 0,
      taxesAndProvisions: 0,
      netIncome: 0,
      essentialExpenses: 0,
      totalExpenses: 0,
      passiveIncome: 0,
      sustainablePassiveIncome: 0,
      isManualOverride: false,
      createdAt: NOW,
      updatedAt: NOW,
    };
    const rowA = mapSnapshotToRow(base, USER_A);
    const rowB = mapSnapshotToRow({ ...base, id: 'snap-local-b' }, USER_A);
    expect(rowA.id).toBe(rowB.id);
  });

  it('mergeWorkspaceData preserva dados locais quando a nuvem só tem settings (não-destrutivo)', () => {
    const t1 = '2026-12-20T10:00:00.000Z';
    const t2 = '2026-12-20T11:00:00.000Z';
    const local = makeEmptyWorkspace({
      accounts: [makeAccount(t1)],
      transactions: [
        {
          id: 'tx-local-1',
          description: 'Salário',
          type: 'income',
          status: 'paid',
          amount: 5000,
          date: '2026-12-05',
          accountId: 'acc-1',
          competenceMonth: '2026-12',
          createdAt: t1,
          updatedAt: t1,
        },
      ],
    });
    const remote = makeEmptyWorkspace({
      settings: { ...DEFAULT_USER_SETTINGS, updatedAt: t2, displayName: 'Eber' },
    });

    const { merged, localHadChangesToPush } = mergeWorkspaceData({
      localData: local,
      remoteData: remote,
      userId: USER_A,
    });
    expect(merged.accounts).toHaveLength(1);
    expect(merged.transactions).toHaveLength(1);
    expect(merged.settings.displayName).toBe('Eber');
    expect(localHadChangesToPush).toBe(true);
  });

  it('mergeWorkspaceData mescla lançamentos offline dos dois lados, deduplica contas e respeita tombstones', () => {
    const t1 = '2026-12-20T10:00:00.000Z';
    const t2 = '2026-12-20T11:00:00.000Z';
    const accUuid = toDeterministicUuid('acc-1', 'accounts', USER_A);
    const local = makeEmptyWorkspace({
      accounts: [makeAccount(t1)],
      transactions: [
        {
          id: 'tx-local',
          description: 'Mercado local',
          type: 'expense',
          status: 'paid',
          amount: 200,
          date: '2026-12-10',
          accountId: 'acc-1',
          competenceMonth: '2026-12',
          createdAt: t1,
          updatedAt: t1,
        },
        {
          id: 'tx-deleted-remote',
          description: 'Apagado no celular',
          type: 'expense',
          status: 'paid',
          amount: 50,
          date: '2026-12-09',
          accountId: 'acc-1',
          competenceMonth: '2026-12',
          createdAt: t1,
          updatedAt: t1,
        },
      ],
    });
    const remote = makeEmptyWorkspace({
      accounts: [{ ...makeAccount(t2), id: accUuid, name: 'Conta Unificada' }],
      transactions: [
        {
          id: 'tx-remote-uuid',
          description: 'Restaurante celular',
          type: 'expense',
          status: 'paid',
          amount: 120,
          date: '2026-12-11',
          accountId: accUuid,
          competenceMonth: '2026-12',
          createdAt: t2,
          updatedAt: t2,
        },
      ],
    });

    const tombTxs = new Map<string, string>([
      [toDeterministicUuid('tx-deleted-remote', 'transactions', USER_A), t2],
    ]);

    const { merged, localHadChangesToPush } = mergeWorkspaceData({
      localData: local,
      remoteData: remote,
      userId: USER_A,
      remoteTombstones: { transactions: tombTxs },
    });

    expect(merged.accounts).toHaveLength(1);
    expect(merged.accounts[0].id).toBe(accUuid);
    expect(merged.accounts[0].name).toBe('Conta Unificada');
    expect(merged.transactions.map((t) => t.description).sort()).toEqual([
      'Mercado local',
      'Restaurante celular',
    ]);
    expect(merged.transactions.every((t) => t.accountId === accUuid)).toBe(true);
    expect(localHadChangesToPush).toBe(true);
  });

  it('decideAutoSyncAction nunca faz pull de nuvem vazia (só settings) sobre dados financeiros locais', () => {
    const t1 = '2026-12-20T10:00:00.000Z';
    const t2 = '2026-12-20T11:00:00.000Z';
    const localWithAcc = makeEmptyWorkspace({ accounts: [makeAccount(t1)] });
    const remoteOnlySettings = makeEmptyWorkspace({
      settings: { ...DEFAULT_USER_SETTINGS, updatedAt: t2 },
    });
    expect(
      decideAutoSyncAction({
        localData: localWithAcc,
        remoteData: remoteOnlySettings,
        hasRemoteData: true,
        lastLocalMutationAt: null,
        lastSyncedAt: t1,
      }),
    ).toBe('push');
  });

  it('converte strings vazias em campos opcionais de data/mês/timestamp para null', () => {
    const txRow = mapTransactionToRow(
      {
        id: 'tx-empty-dates',
        description: 'Teste',
        type: 'expense',
        status: 'paid',
        amount: 100,
        date: '2026-12-10',
        dueDate: '',
        paidAt: '',
        invoiceMonth: '',
        competenceMonth: '',
        accountId: 'acc-1',
        createdAt: NOW,
        updatedAt: NOW,
      },
      USER_A,
    );
    expect(txRow.due_date).toBeNull();
    expect(txRow.paid_at).toBeNull();
    expect(txRow.invoice_month).toBeNull();
    expect(txRow.competence_month).toBeNull();

    const invRow = mapInvestmentToRow(
      {
        id: 'inv-empty-dates',
        name: 'CDB',
        assetClass: 'cdb',
        purpose: 'retirement',
        liquidity: 'daily',
        maturityDate: '',
        priceUpdatedAt: '',
        quantity: 1,
        averageCost: 1000,
        currentMarketValue: 1000,
        totalContributed: 1000,
        totalRedeemed: 0,
        totalDividendsReceived: 0,
        createdAt: NOW,
        updatedAt: NOW,
      },
      USER_A,
    );
    expect(invRow.maturity_date).toBeNull();
    expect(invRow.price_updated_at).toBeNull();
  });
});
