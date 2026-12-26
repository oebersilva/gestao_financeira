import {
  DEFAULT_CATEGORIES,
  DEFAULT_MILESTONES,
  DEFAULT_TIMESTAMP,
  DEFAULT_USER_SETTINGS,
} from '@/domain/defaults';
import { workspaceBackupSchema } from '@/domain/schemas';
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
import {
  addMoney,
  buildMonthlySnapshotForMonth,
  generateAmortizationSchedule,
  getCurrentMonth,
  roundMoney,
  subMoney,
} from '@/engine';
import { getWorkspaceDb, type PersonalFinanceDB } from '../db/dexieDb';
import { buildDemoWorkspaceData } from '../seed/demoData';
import type { FinanceRepository } from './types';

export const BACKUP_SCHEMA_VERSION = 1;

export class DexieFinanceRepository implements FinanceRepository {
  readonly mode: WorkspaceMode;
  private db: PersonalFinanceDB;

  constructor(mode: WorkspaceMode) {
    this.mode = mode;
    this.db = getWorkspaceDb(mode);
  }

  async initialize(): Promise<void> {
    const existingSettings = await this.db.settings.get(DEFAULT_USER_SETTINGS.id);

    if (this.mode === 'demo') {
      const accountsCount = await this.db.accounts.count();
      if (!existingSettings || accountsCount === 0) {
        await this.seedDemo();
      }
      return;
    }

    // Modo REAL: inicia limpo e autocorrige eventuais IDs UUID herdados de syncs antigos
    await this.db.transaction(
      'rw',
      [
        this.db.settings,
        this.db.categories,
        this.db.milestones,
        this.db.transactions,
        this.db.recurrences,
      ],
      async () => {
        // Autocorreção de settings: unifica qualquer linha com id diferente de 'default-settings'
        const allSettings = await this.db.settings.toArray();
        if (allSettings.length === 0) {
          await this.db.settings.put({ ...DEFAULT_USER_SETTINGS });
        } else if (allSettings.some((s) => s.id !== DEFAULT_USER_SETTINGS.id)) {
          const sorted = [...allSettings].sort((a, b) => {
            const aDef = !a.updatedAt || a.updatedAt === DEFAULT_TIMESTAMP;
            const bDef = !b.updatedAt || b.updatedAt === DEFAULT_TIMESTAMP;
            if (aDef !== bDef) return aDef ? 1 : -1;
            return (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0);
          });
          const best = { ...sorted[0], id: DEFAULT_USER_SETTINGS.id };
          await this.db.settings.put(best);
          for (const extra of allSettings) {
            if (extra.id !== DEFAULT_USER_SETTINGS.id) {
              await this.db.settings.delete(extra.id);
            }
          }
        }

        const existingCats = await this.db.categories.toArray();
        if (existingCats.length === 0) {
          await this.db.categories.bulkPut(DEFAULT_CATEGORIES.map((c) => ({ ...c })));
        } else {
          const catById = new Map(existingCats.map((c) => [c.id, c]));
          for (const cat of DEFAULT_CATEGORIES) {
            const canonical = catById.get(cat.id);
            const duplicates = existingCats.filter(
              (c) => c.id !== cat.id && c.isSystem && c.type === cat.type && c.name === cat.name,
            );
            if (duplicates.length > 0) {
              if (!canonical) {
                const chosen = { ...duplicates[0], id: cat.id };
                await this.db.categories.put(chosen);
                catById.set(cat.id, chosen);
              }
              for (const dup of duplicates) {
                const txs = await this.db.transactions.where('categoryId').equals(dup.id).toArray();
                for (const tx of txs) {
                  await this.db.transactions.put({ ...tx, categoryId: cat.id });
                }
                const recs = await this.db.recurrences.where('categoryId').equals(dup.id).toArray();
                for (const rec of recs) {
                  await this.db.recurrences.put({ ...rec, categoryId: cat.id });
                }
                await this.db.categories.delete(dup.id);
              }
            } else if (!canonical) {
              await this.db.categories.put({ ...cat });
            }
          }
        }

        const milestonesCount = await this.db.milestones.count();
        if (milestonesCount === 0) {
          await this.db.milestones.bulkPut(DEFAULT_MILESTONES.map((m) => ({ ...m })));
        }
      },
    );
  }

  private async seedDemo(): Promise<void> {
    const demo = buildDemoWorkspaceData();
    const tables = [
      this.db.settings,
      this.db.accounts,
      this.db.creditCards,
      this.db.categories,
      this.db.transactions,
      this.db.recurrences,
      this.db.debts,
      this.db.debtInstallments,
      this.db.investments,
      this.db.investmentMovements,
      this.db.milestones,
      this.db.simulationScenarios,
      this.db.monthlySnapshots,
    ];

    await this.db.transaction('rw', tables, async () => {
      for (const table of tables) {
        await table.clear();
      }
      await this.db.settings.put(demo.settings);
      await this.db.accounts.bulkPut(demo.accounts);
      if (demo.creditCards.length) await this.db.creditCards.bulkPut(demo.creditCards);
      await this.db.categories.bulkPut(demo.categories);
      await this.db.transactions.bulkPut(demo.transactions);
      await this.db.recurrences.bulkPut(demo.recurrences);
      if (demo.debts.length) await this.db.debts.bulkPut(demo.debts);
      if (demo.debtInstallments.length) await this.db.debtInstallments.bulkPut(demo.debtInstallments);
      if (demo.investments.length) await this.db.investments.bulkPut(demo.investments);
      if (demo.investmentMovements.length) {
        await this.db.investmentMovements.bulkPut(demo.investmentMovements);
      }
      await this.db.milestones.bulkPut(demo.milestones);
      await this.db.monthlySnapshots.bulkPut(demo.monthlySnapshots);
    });
  }

  async loadAll(): Promise<WorkspaceData> {
    const [
      settings,
      accounts,
      creditCards,
      categories,
      transactions,
      recurrences,
      debts,
      debtInstallments,
      investments,
      investmentMovements,
      milestones,
      simulationScenarios,
      monthlySnapshots,
    ] = await Promise.all([
      this.db.settings.get(DEFAULT_USER_SETTINGS.id),
      this.db.accounts.toArray(),
      this.db.creditCards.toArray(),
      this.db.categories.toArray(),
      this.db.transactions.toArray(),
      this.db.recurrences.toArray(),
      this.db.debts.toArray(),
      this.db.debtInstallments.toArray(),
      this.db.investments.toArray(),
      this.db.investmentMovements.toArray(),
      this.db.milestones.toArray(),
      this.db.simulationScenarios.toArray(),
      this.db.monthlySnapshots.toArray(),
    ]);

    const fallbackSettings = settings ?? (await this.db.settings.toCollection().first());

    return {
      settings: fallbackSettings ?? { ...DEFAULT_USER_SETTINGS },
      accounts,
      creditCards,
      categories,
      transactions: transactions.sort((a, b) => b.date.localeCompare(a.date)),
      recurrences,
      debts,
      debtInstallments,
      investments,
      investmentMovements,
      milestones,
      simulationScenarios,
      monthlySnapshots: monthlySnapshots.sort((a, b) => a.month.localeCompare(b.month)),
    };
  }

  async updateSettings(patch: Partial<UserSettings>): Promise<UserSettings> {
    const current = (await this.db.settings.get(DEFAULT_USER_SETTINGS.id)) ?? {
      ...DEFAULT_USER_SETTINGS,
    };
    const next: UserSettings = {
      ...current,
      ...patch,
      id: DEFAULT_USER_SETTINGS.id,
      updatedAt: new Date().toISOString(),
    };
    await this.db.settings.put(next);
    return next;
  }

  async upsertAccount(account: Account): Promise<Account> {
    await this.db.accounts.put(account);
    await this.syncCurrentMonthSnapshot();
    return account;
  }

  async deleteAccount(id: string): Promise<void> {
    const linkedTxCount = await this.db.transactions
      .where('accountId')
      .equals(id)
      .or('destinationAccountId')
      .equals(id)
      .count();

    if (linkedTxCount > 0) {
      throw new Error(
        `Esta conta possui ${linkedTxCount} movimentação(ões) vinculada(s). Arquive a conta ou remova os lançamentos primeiro.`,
      );
    }

    const linkedCardCount = await this.db.creditCards
      .where('paymentAccountId')
      .equals(id)
      .count();

    if (linkedCardCount > 0) {
      throw new Error(
        `Esta conta está vinculada como pagadora de ${linkedCardCount} cartão(ões) de crédito.`,
      );
    }

    await this.db.accounts.delete(id);
    await this.syncCurrentMonthSnapshot();
  }

  async upsertCreditCard(card: CreditCard): Promise<CreditCard> {
    await this.db.creditCards.put(card);
    await this.syncCurrentMonthSnapshot();
    return card;
  }

  async deleteCreditCard(id: string): Promise<void> {
    const linkedTxCount = await this.db.transactions
      .where('creditCardId')
      .equals(id)
      .count();

    if (linkedTxCount > 0) {
      throw new Error(
        `Este cartão possui ${linkedTxCount} compra(s)/pagamento(s) vinculado(s). Arquive o cartão em vez de excluí-lo.`,
      );
    }

    await this.db.creditCards.delete(id);
    await this.syncCurrentMonthSnapshot();
  }

  async upsertCategory(category: Category): Promise<Category> {
    await this.db.categories.put(category);
    return category;
  }

  async deleteCategory(id: string): Promise<void> {
    const cat = await this.db.categories.get(id);
    if (!cat) return;
    if (cat.isSystem) {
      throw new Error('Categorias padrão do sistema não podem ser excluídas.');
    }
    const usedCount = await this.db.transactions.where('categoryId').equals(id).count();
    if (usedCount > 0) {
      throw new Error(
        `Esta categoria está em uso por ${usedCount} movimentação(ões) e não pode ser excluída.`,
      );
    }
    await this.db.categories.delete(id);
  }

  async upsertTransaction(tx: Transaction): Promise<Transaction> {
    await this.db.transactions.put(tx);
    await this.syncCurrentMonthSnapshot(tx.date.slice(0, 7));
    const currentMonth = getCurrentMonth();
    if (tx.date.slice(0, 7) !== currentMonth) {
      await this.syncCurrentMonthSnapshot(currentMonth);
    }
    return tx;
  }

  async bulkAddTransactions(txs: Transaction[]): Promise<number> {
    if (txs.length === 0) return 0;

    // Defesa em profundidade: ignora qualquer registro cujo importHash já exista no banco
    const existingHashes = new Set<string>();
    const withHash = txs.some((t) => Boolean(t.importHash));
    if (withHash) {
      const all = await this.db.transactions.toArray();
      for (const existing of all) {
        if (existing.importHash) existingHashes.add(existing.importHash);
      }
    }

    const toInsert: Transaction[] = [];
    for (const tx of txs) {
      if (tx.importHash && existingHashes.has(tx.importHash)) {
        continue;
      }
      if (tx.importHash) existingHashes.add(tx.importHash);
      toInsert.push(tx);
    }

    if (toInsert.length === 0) return 0;

    await this.db.transactions.bulkPut(toInsert);
    const affectedMonths = new Set<string>(toInsert.map((t) => t.date.slice(0, 7)));
    affectedMonths.add(getCurrentMonth());
    for (const m of affectedMonths) {
      await this.syncCurrentMonthSnapshot(m);
    }
    return toInsert.length;
  }

  async deleteTransaction(id: string): Promise<void> {
    const existing = await this.db.transactions.get(id);
    await this.db.transactions.delete(id);
    if (existing) {
      await this.syncCurrentMonthSnapshot(existing.date.slice(0, 7));
    }
    await this.syncCurrentMonthSnapshot(getCurrentMonth());
  }

  async upsertRecurrence(rec: Recurrence): Promise<Recurrence> {
    await this.db.recurrences.put(rec);
    return rec;
  }

  async deleteRecurrence(id: string): Promise<void> {
    await this.db.recurrences.delete(id);
  }

  async upsertDebt(debt: Debt): Promise<Debt> {
    await this.db.debts.put(debt);
    await this.syncCurrentMonthSnapshot();
    return debt;
  }

  async deleteDebt(id: string): Promise<void> {
    await this.db.transaction('rw', [this.db.debts, this.db.debtInstallments], async () => {
      await this.db.debtInstallments.where('debtId').equals(id).delete();
      await this.db.debts.delete(id);
    });
    await this.syncCurrentMonthSnapshot();
  }

  async replaceDebtInstallments(debtId: string, installments: DebtInstallment[]): Promise<void> {
    await this.db.transaction('rw', [this.db.debtInstallments], async () => {
      await this.db.debtInstallments.where('debtId').equals(debtId).delete();
      if (installments.length > 0) {
        await this.db.debtInstallments.bulkPut(installments);
      }
    });
  }

  async markDebtInstallmentPaid(params: {
    installmentId: string;
    paidAt: string;
    accountId?: string;
    categoryId?: string;
  }): Promise<void> {
    const inst = await this.db.debtInstallments.get(params.installmentId);
    if (!inst || inst.status === 'paid') return;
    const debt = await this.db.debts.get(inst.debtId);
    if (!debt) return;

    const now = new Date().toISOString();
    let linkedTransactionId: string | undefined;

    if (params.accountId) {
      linkedTransactionId = `tx-debt-${inst.id}`;
      await this.db.transactions.put({
        id: linkedTransactionId,
        description: `${debt.name} — Parcela ${inst.installmentNumber}/${debt.totalInstallments}`,
        type: 'expense',
        status: 'paid',
        amount: inst.totalAmount,
        date: params.paidAt,
        dueDate: inst.dueDate,
        paidAt: params.paidAt,
        accountId: params.accountId,
        categoryId: params.categoryId ?? 'cat-exp-loans',
        debtInstallmentId: inst.id,
        competenceMonth: params.paidAt.slice(0, 7),
        createdAt: now,
        updatedAt: now,
      });
    }

    await this.db.debtInstallments.put({
      ...inst,
      status: 'paid',
      paidAt: params.paidAt,
      transactionId: linkedTransactionId ?? inst.transactionId,
      updatedAt: now,
    });

    const nextBalance = Math.max(0, roundMoney(subMoney(debt.currentBalance, inst.principalAmount)));
    await this.db.debts.put({
      ...debt,
      currentBalance: nextBalance,
      paidInstallments: Math.min(debt.totalInstallments, debt.paidInstallments + 1),
      status: nextBalance <= 0.01 ? 'paid_off' : debt.status,
      updatedAt: now,
    });

    await this.syncCurrentMonthSnapshot(params.paidAt.slice(0, 7));
    await this.syncCurrentMonthSnapshot(getCurrentMonth());
  }

  async applyExtraordinaryDebtPayment(params: {
    debtId: string;
    extraAmount: number;
    paidAt: string;
    mode: 'reduce_term' | 'reduce_installment';
    accountId?: string;
    categoryId?: string;
    notes?: string;
  }): Promise<void> {
    const debt = await this.db.debts.get(params.debtId);
    if (!debt) throw new Error('Dívida não encontrada.');

    const effectiveExtra = Math.min(debt.currentBalance, Math.max(0, roundMoney(params.extraAmount)));
    if (effectiveExtra <= 0) return;

    const now = new Date().toISOString();
    const newBalance = Math.max(0, roundMoney(subMoney(debt.currentBalance, effectiveExtra)));
    const allInst = await this.db.debtInstallments.where('debtId').equals(debt.id).toArray();
    const paidRows = allInst.filter((i) => i.status === 'paid');
    const pendingRows = allInst
      .filter((i) => i.status !== 'paid')
      .sort((a, b) => a.installmentNumber - b.installmentNumber);

    const extraInstId = `inst-extra-${debt.id}-${Date.now()}`;
    let linkedTransactionId: string | undefined;

    if (params.accountId) {
      linkedTransactionId = `tx-extra-${extraInstId}`;
      await this.db.transactions.put({
        id: linkedTransactionId,
        description: `Amortização extra — ${debt.name}`,
        type: 'expense',
        status: 'paid',
        amount: effectiveExtra,
        date: params.paidAt,
        paidAt: params.paidAt,
        accountId: params.accountId,
        categoryId: params.categoryId ?? 'cat-exp-loans',
        debtInstallmentId: extraInstId,
        competenceMonth: params.paidAt.slice(0, 7),
        notes: params.notes,
        createdAt: now,
        updatedAt: now,
      });
    }

    const extraRecord: DebtInstallment = {
      id: extraInstId,
      debtId: debt.id,
      installmentNumber: paidRows.length + 1,
      dueDate: params.paidAt,
      paidAt: params.paidAt,
      principalAmount: effectiveExtra,
      interestAmount: 0,
      feeAmount: 0,
      totalAmount: effectiveExtra,
      remainingBalanceAfter: newBalance,
      status: 'paid',
      isExtraordinary: true,
      transactionId: linkedTransactionId,
      createdAt: now,
      updatedAt: now,
    };

    const nextPending: DebtInstallment[] = [];
    if (newBalance > 0.01 && pendingRows.length > 0) {
      const nextDueDate = pendingRows[0].dueDate;
      const schedule = generateAmortizationSchedule({
        principal: newBalance,
        monthlyRate: debt.nominalInterestRateMonthly,
        totalInstallments: pendingRows.length,
        system: debt.amortizationSystem,
        firstDueDate: nextDueDate,
        customInstallment:
          params.mode === 'reduce_term' && debt.installmentAmount
            ? debt.installmentAmount
            : undefined,
      });
      const baseNum = paidRows.length + 2;
      schedule.rows.forEach((row, idx) => {
        nextPending.push({
          id: `inst-${debt.id}-${Date.now()}-${idx}`,
          debtId: debt.id,
          installmentNumber: baseNum + idx,
          dueDate: row.dueDate,
          principalAmount: row.principalAmount,
          interestAmount: row.interestAmount,
          feeAmount: row.feeAmount,
          totalAmount: row.totalAmount,
          remainingBalanceAfter: row.remainingBalanceAfter,
          status: 'pending',
          isExtraordinary: false,
          createdAt: now,
          updatedAt: now,
        });
      });
    }

    await this.db.transaction('rw', [this.db.debtInstallments, this.db.debts], async () => {
      for (const old of pendingRows) {
        await this.db.debtInstallments.delete(old.id);
      }
      await this.db.debtInstallments.put(extraRecord);
      if (nextPending.length > 0) {
        await this.db.debtInstallments.bulkPut(nextPending);
      }
      await this.db.debts.put({
        ...debt,
        currentBalance: newBalance,
        installmentAmount: nextPending[0]?.totalAmount ?? debt.installmentAmount,
        status: newBalance <= 0.01 ? 'paid_off' : debt.status,
        updatedAt: now,
      });
    });

    await this.syncCurrentMonthSnapshot(params.paidAt.slice(0, 7));
    await this.syncCurrentMonthSnapshot(getCurrentMonth());
  }

  async upsertInvestment(investment: Investment): Promise<Investment> {
    await this.db.investments.put(investment);
    await this.syncCurrentMonthSnapshot();
    return investment;
  }

  async deleteInvestment(id: string): Promise<void> {
    const movs = await this.db.investmentMovements.where('investmentId').equals(id).toArray();
    const linkedTxIds = movs
      .map((m) => m.linkedTransactionId)
      .filter((txId): txId is string => Boolean(txId));

    await this.db.transaction(
      'rw',
      [this.db.investments, this.db.investmentMovements, this.db.transactions],
      async () => {
        for (const txId of linkedTxIds) {
          await this.db.transactions.delete(txId);
        }
        await this.db.investmentMovements.where('investmentId').equals(id).delete();
        await this.db.investments.delete(id);
      },
    );
    await this.syncCurrentMonthSnapshot();
  }

  async updateInvestmentMarketValue(
    investmentId: string,
    newMarketValue: number,
    updatedAt: string = new Date().toISOString(),
  ): Promise<void> {
    const inv = await this.db.investments.get(investmentId);
    if (!inv) throw new Error('Investimento não encontrado.');
    await this.db.investments.put({
      ...inv,
      currentMarketValue: Math.max(0, roundMoney(newMarketValue)),
      priceUpdatedAt: updatedAt,
      updatedAt,
    });
    await this.syncCurrentMonthSnapshot();
  }

  async recordInvestmentMovement(
    movement: InvestmentMovement,
    options?: { createPassiveIncomeTx?: boolean },
  ): Promise<InvestmentMovement> {
    const inv = await this.db.investments.get(movement.investmentId);
    if (!inv) throw new Error('Investimento não encontrado.');

    const now = new Date().toISOString();
    let finalMovement: InvestmentMovement = { ...movement };

    const isPassiveIncome =
      movement.type === 'dividend' ||
      movement.type === 'jcp' ||
      movement.type === 'interest';

    // Proventos podem criar automaticamente uma receita na categoria Rendimentos (cat-inc-yield)
    if (isPassiveIncome && options?.createPassiveIncomeTx && movement.linkedAccountId) {
      const txId = `tx-div-${movement.id}`;
      await this.db.transactions.put({
        id: txId,
        description: `Provento — ${inv.ticker ?? inv.name}`,
        type: 'income',
        status: 'paid',
        amount: movement.netAmount,
        grossAmount: movement.grossAmount,
        taxAmount: movement.taxAmount,
        date: movement.date,
        paidAt: movement.date,
        accountId: movement.linkedAccountId,
        categoryId: 'cat-inc-yield',
        competenceMonth: movement.date.slice(0, 7),
        notes: movement.notes,
        createdAt: now,
        updatedAt: now,
      });
      finalMovement = { ...finalMovement, linkedTransactionId: txId };
    }

    await this.db.investmentMovements.put(finalMovement);

    let nextTotalContributed = inv.totalContributed;
    let nextTotalRedeemed = inv.totalRedeemed;
    let nextTotalDividends = inv.totalDividendsReceived;
    let nextQty = inv.quantity;
    let nextMarketValue = inv.currentMarketValue;

    if (movement.type === 'contribution') {
      nextTotalContributed = roundMoney(
        addMoney(inv.totalContributed, addMoney(movement.grossAmount, movement.feeAmount)),
      );
      nextMarketValue = roundMoney(addMoney(inv.currentMarketValue, movement.grossAmount));
      if (movement.quantity && movement.quantity > 0) {
        nextQty = Number((inv.quantity + movement.quantity).toFixed(8));
      }
    } else if (movement.type === 'redemption') {
      nextTotalRedeemed = roundMoney(addMoney(inv.totalRedeemed, movement.netAmount));
      nextMarketValue = Math.max(0, roundMoney(subMoney(inv.currentMarketValue, movement.grossAmount)));
      if (movement.quantity && movement.quantity > 0) {
        nextQty = Math.max(0, Number((inv.quantity - movement.quantity).toFixed(8)));
      }
    } else if (isPassiveIncome) {
      nextTotalDividends = roundMoney(addMoney(inv.totalDividendsReceived, movement.netAmount));
    }

    const netCost = Math.max(0, roundMoney(subMoney(nextTotalContributed, nextTotalRedeemed)));
    const nextAvgCost = nextQty > 0 ? Number((netCost / nextQty).toFixed(8)) : 0;

    await this.db.investments.put({
      ...inv,
      totalContributed: nextTotalContributed,
      totalRedeemed: nextTotalRedeemed,
      totalDividendsReceived: nextTotalDividends,
      quantity: nextQty,
      averageCost: nextAvgCost,
      currentMarketValue: nextMarketValue,
      updatedAt: now,
    });

    await this.syncCurrentMonthSnapshot(movement.date.slice(0, 7));
    await this.syncCurrentMonthSnapshot(getCurrentMonth());
    return finalMovement;
  }

  async deleteInvestmentMovement(id: string): Promise<void> {
    const mov = await this.db.investmentMovements.get(id);
    if (!mov) return;

    await this.db.transaction(
      'rw',
      [this.db.investmentMovements, this.db.transactions],
      async () => {
        if (mov.linkedTransactionId) {
          await this.db.transactions.delete(mov.linkedTransactionId);
        }
        await this.db.investmentMovements.delete(id);
      },
    );

    const inv = await this.db.investments.get(mov.investmentId);
    if (inv) {
      let nextTotalContributed = inv.totalContributed;
      let nextTotalRedeemed = inv.totalRedeemed;
      let nextTotalDividends = inv.totalDividendsReceived;
      let nextQty = inv.quantity;
      let nextMarketValue = inv.currentMarketValue;

      if (mov.type === 'contribution') {
        nextTotalContributed = Math.max(
          0,
          roundMoney(subMoney(inv.totalContributed, addMoney(mov.grossAmount, mov.feeAmount))),
        );
        nextMarketValue = Math.max(0, roundMoney(subMoney(inv.currentMarketValue, mov.grossAmount)));
        if (mov.quantity && mov.quantity > 0) {
          nextQty = Math.max(0, Number((inv.quantity - mov.quantity).toFixed(8)));
        }
      } else if (mov.type === 'redemption') {
        nextTotalRedeemed = Math.max(0, roundMoney(subMoney(inv.totalRedeemed, mov.netAmount)));
        nextMarketValue = roundMoney(addMoney(inv.currentMarketValue, mov.grossAmount));
        if (mov.quantity && mov.quantity > 0) {
          nextQty = Number((inv.quantity + mov.quantity).toFixed(8));
        }
      } else if (mov.type === 'dividend' || mov.type === 'jcp' || mov.type === 'interest') {
        nextTotalDividends = Math.max(
          0,
          roundMoney(subMoney(inv.totalDividendsReceived, mov.netAmount)),
        );
      }

      const netCost = Math.max(0, roundMoney(subMoney(nextTotalContributed, nextTotalRedeemed)));
      const nextAvgCost = nextQty > 0 ? Number((netCost / nextQty).toFixed(8)) : 0;

      await this.db.investments.put({
        ...inv,
        totalContributed: nextTotalContributed,
        totalRedeemed: nextTotalRedeemed,
        totalDividendsReceived: nextTotalDividends,
        quantity: nextQty,
        averageCost: nextAvgCost,
        currentMarketValue: nextMarketValue,
        updatedAt: new Date().toISOString(),
      });
    }

    await this.syncCurrentMonthSnapshot(mov.date.slice(0, 7));
    await this.syncCurrentMonthSnapshot(getCurrentMonth());
  }

  async upsertMonthlySnapshot(snapshot: MonthlySnapshot): Promise<MonthlySnapshot> {
    const existing = await this.db.monthlySnapshots.where('month').equals(snapshot.month).first();
    const record: MonthlySnapshot = {
      ...snapshot,
      id: existing?.id ?? snapshot.id,
      updatedAt: new Date().toISOString(),
    };
    await this.db.monthlySnapshots.put(record);
    return record;
  }

  async deleteMonthlySnapshot(id: string): Promise<void> {
    await this.db.monthlySnapshots.delete(id);
  }

  async upsertSimulationScenario(scenario: SimulationScenario): Promise<SimulationScenario> {
    await this.db.simulationScenarios.put(scenario);
    return scenario;
  }

  async deleteSimulationScenario(id: string): Promise<void> {
    await this.db.simulationScenarios.delete(id);
  }

  async upsertMilestone(milestone: Milestone): Promise<Milestone> {
    await this.db.milestones.put(milestone);
    return milestone;
  }

  async deleteMilestone(id: string): Promise<void> {
    const existing = await this.db.milestones.get(id);
    if (!existing) return;
    if (existing.isSystem) {
      throw new Error('Marcos padrão do sistema não podem ser excluídos.');
    }
    await this.db.milestones.delete(id);
  }

  async syncCurrentMonthSnapshot(month: string = getCurrentMonth()): Promise<MonthlySnapshot> {
    const existing = await this.db.monthlySnapshots.where('month').equals(month).first();
    // Respeita edições manuais do usuário em snapshots fechados
    if (existing?.isManualOverride) {
      return existing;
    }
    const data = await this.loadAll();
    const next = buildMonthlySnapshotForMonth(data, month, existing);
    await this.db.monthlySnapshots.put(next);
    return next;
  }

  async exportBackup(): Promise<WorkspaceBackup> {
    const data = await this.loadAll();
    return {
      schemaVersion: BACKUP_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      workspaceMode: this.mode,
      data,
    };
  }

  async importBackup(backup: WorkspaceBackup): Promise<void> {
    const parsed = workspaceBackupSchema.safeParse(backup);
    if (!parsed.success) {
      throw new Error('Arquivo de backup inválido ou incompatível.');
    }

    const payload = backup.data;
    const tables = [
      this.db.settings,
      this.db.accounts,
      this.db.creditCards,
      this.db.categories,
      this.db.transactions,
      this.db.recurrences,
      this.db.debts,
      this.db.debtInstallments,
      this.db.investments,
      this.db.investmentMovements,
      this.db.milestones,
      this.db.simulationScenarios,
      this.db.monthlySnapshots,
    ];

    await this.db.transaction('rw', tables, async () => {
      for (const table of tables) {
        await table.clear();
      }
      await this.db.settings.put({ ...payload.settings, id: DEFAULT_USER_SETTINGS.id });
      if (payload.accounts.length) await this.db.accounts.bulkPut(payload.accounts);
      if (payload.creditCards?.length) await this.db.creditCards.bulkPut(payload.creditCards);
      if (payload.categories.length) await this.db.categories.bulkPut(payload.categories);
      if (payload.transactions.length) await this.db.transactions.bulkPut(payload.transactions);
      if (payload.recurrences?.length) await this.db.recurrences.bulkPut(payload.recurrences);
      if (payload.debts?.length) await this.db.debts.bulkPut(payload.debts);
      if (payload.debtInstallments?.length) {
        await this.db.debtInstallments.bulkPut(payload.debtInstallments);
      }
      if (payload.investments?.length) await this.db.investments.bulkPut(payload.investments);
      if (payload.investmentMovements?.length) {
        await this.db.investmentMovements.bulkPut(payload.investmentMovements);
      }
      if (payload.milestones?.length) await this.db.milestones.bulkPut(payload.milestones);
      if (payload.simulationScenarios?.length) {
        await this.db.simulationScenarios.bulkPut(payload.simulationScenarios);
      }
      if (payload.monthlySnapshots?.length) {
        await this.db.monthlySnapshots.bulkPut(payload.monthlySnapshots);
      }
    });
  }

  async resetDemoData(): Promise<void> {
    if (this.mode !== 'demo') {
      throw new Error('Reset de demonstração só é permitido no modo Demonstração.');
    }
    await this.seedDemo();
  }
}
