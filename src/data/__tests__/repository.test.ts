import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { DexieFinanceRepository } from '@/data/repositories/dexieRepository';
import { closeWorkspaceDb, getWorkspaceDb } from '@/data/db/dexieDb';

describe('data/DexieFinanceRepository', () => {
  beforeEach(async () => {
    closeWorkspaceDb('real');
    closeWorkspaceDb('demo');
    await getWorkspaceDb('real').delete();
    await getWorkspaceDb('demo').delete();
    closeWorkspaceDb('real');
    closeWorkspaceDb('demo');
  });

  it('isola fisicamente os bancos de Dados Reais e Demonstração', async () => {
    const realRepo = new DexieFinanceRepository('real');
    const demoRepo = new DexieFinanceRepository('demo');

    await realRepo.initialize();
    await demoRepo.initialize();

    const realData = await realRepo.loadAll();
    const demoData = await demoRepo.loadAll();

    // Real começa limpo (apenas categorias do sistema e marcos)
    expect(realData.accounts).toHaveLength(0);
    expect(realData.transactions).toHaveLength(0);
    expect(realData.categories.length).toBeGreaterThan(10);

    // Demo possui 12 meses populados
    expect(demoData.accounts.length).toBe(4);
    expect(demoData.monthlySnapshots.length).toBe(12);
    expect(demoData.transactions.length).toBeGreaterThan(100);
  });

  it('persiste contas, transações e sincroniza o snapshot mensal automaticamente', async () => {
    const repo = new DexieFinanceRepository('real');
    await repo.initialize();

    const now = new Date().toISOString();
    const today = now.slice(0, 10);
    const currentMonth = today.slice(0, 7);

    await repo.upsertAccount({
      id: 'acc-1',
      name: 'Conta Principal',
      type: 'checking',
      purpose: 'operational',
      initialBalance: 500,
      color: '#3B82F6',
      archived: false,
      createdAt: now,
      updatedAt: now,
    });

    await repo.upsertTransaction({
      id: 'tx-1',
      description: 'Salário Teste',
      type: 'income',
      status: 'paid',
      amount: 4000,
      grossAmount: 5000,
      taxAmount: 1000,
      date: today,
      paidAt: today,
      accountId: 'acc-1',
      categoryId: 'cat-inc-salary',
      createdAt: now,
      updatedAt: now,
    });

    const loaded = await repo.loadAll();
    const snap = loaded.monthlySnapshots.find((s) => s.month === currentMonth);
    expect(snap).toBeDefined();
    expect(snap?.netIncome).toBe(4000);
    expect(snap?.grossIncome).toBe(5000);
    expect(snap?.netWorth).toBe(4500);
  });

  it('realiza exportação e reimportação completa de backup JSON com integridade', async () => {
    const sourceRepo = new DexieFinanceRepository('demo');
    await sourceRepo.initialize();
    const backup = await sourceRepo.exportBackup();

    const targetRepo = new DexieFinanceRepository('real');
    await targetRepo.initialize();
    await targetRepo.importBackup(backup);

    const restored = await targetRepo.loadAll();
    expect(restored.accounts).toHaveLength(backup.data.accounts.length);
    expect(restored.transactions).toHaveLength(backup.data.transactions.length);
    expect(restored.monthlySnapshots).toHaveLength(backup.data.monthlySnapshots.length);
  });

  it('impede exclusão de conta com movimentações vinculadas e de categorias do sistema', async () => {
    const demoRepo = new DexieFinanceRepository('demo');
    await demoRepo.initialize();

    await expect(demoRepo.deleteAccount('demo-acc-checking')).rejects.toThrow(/vinculada/);
    await expect(demoRepo.deleteCategory('cat-inc-salary')).rejects.toThrow(/sistema/);
  });

  it('ignora duplicidades por importHash ao inserir transações em lote', async () => {
    const repo = new DexieFinanceRepository('real');
    await repo.initialize();
    const now = new Date().toISOString();

    await repo.upsertAccount({
      id: 'acc-imp',
      name: 'Conta Import',
      type: 'checking',
      purpose: 'operational',
      initialBalance: 0,
      color: '#3B82F6',
      archived: false,
      createdAt: now,
      updatedAt: now,
    });

    const tx = {
      id: 'imp-1',
      description: 'Padaria',
      type: 'expense' as const,
      status: 'paid' as const,
      amount: 42.5,
      date: '2026-06-15',
      accountId: 'acc-imp',
      categoryId: 'cat-exp-food',
      importHash: 'hash_abc123',
      createdAt: now,
      updatedAt: now,
    };

    const first = await repo.bulkAddTransactions([tx]);
    const second = await repo.bulkAddTransactions([{ ...tx, id: 'imp-2' }]);

    expect(first).toBe(1);
    expect(second).toBe(0);
  });

  it('registra pagamento de parcela e amortização extraordinária reduzindo o saldo da dívida', async () => {
    const demoRepo = new DexieFinanceRepository('demo');
    await demoRepo.initialize();

    const before = await demoRepo.loadAll();
    const loan = before.debts.find((d) => d.id === 'demo-debt-personal')!;
    const firstInst = before.debtInstallments
      .filter((i) => i.debtId === loan.id && i.status === 'pending')
      .sort((a, b) => a.installmentNumber - b.installmentNumber)[0];

    await demoRepo.markDebtInstallmentPaid({
      installmentId: firstInst.id,
      paidAt: '2026-06-15',
      accountId: 'demo-acc-checking',
    });

    const afterPay = await demoRepo.loadAll();
    const loanAfterPay = afterPay.debts.find((d) => d.id === loan.id)!;
    expect(loanAfterPay.currentBalance).toBeLessThan(loan.currentBalance);
    expect(loanAfterPay.paidInstallments).toBe(1);

    await demoRepo.applyExtraordinaryDebtPayment({
      debtId: loan.id,
      extraAmount: 1000,
      paidAt: '2026-06-16',
      mode: 'reduce_term',
      accountId: 'demo-acc-checking',
    });

    const afterExtra = await demoRepo.loadAll();
    const loanAfterExtra = afterExtra.debts.find((d) => d.id === loan.id)!;
    expect(loanAfterExtra.currentBalance).toBeLessThan(loanAfterPay.currentBalance);
  });

  it('gerencia investimentos, atualização manual de valor e proventos vinculados à renda passiva', async () => {
    const repo = new DexieFinanceRepository('real');
    await repo.initialize();
    const now = new Date().toISOString();
    const today = now.slice(0, 10);

    await repo.upsertAccount({
      id: 'acc-b',
      name: 'Corretora',
      type: 'brokerage',
      purpose: 'retirement',
      initialBalance: 10000,
      color: '#10B981',
      archived: false,
      createdAt: now,
      updatedAt: now,
    });

    await repo.upsertInvestment({
      id: 'inv-fii',
      name: 'HGLG11',
      ticker: 'HGLG11',
      assetClass: 'fii',
      purpose: 'retirement',
      accountId: 'acc-b',
      liquidity: 'd1',
      quantity: 50,
      averageCost: 160,
      currentMarketValue: 8000,
      totalContributed: 8000,
      totalRedeemed: 0,
      totalDividendsReceived: 0,
      createdAt: now,
      updatedAt: now,
    });

    await repo.updateInvestmentMarketValue('inv-fii', 8400, now);

    await repo.recordInvestmentMovement(
      {
        id: 'mov-div-1',
        investmentId: 'inv-fii',
        type: 'dividend',
        date: today,
        grossAmount: 55,
        feeAmount: 0,
        taxAmount: 0,
        netAmount: 55,
        linkedAccountId: 'acc-b',
        createdAt: now,
        updatedAt: now,
      },
      { createPassiveIncomeTx: true },
    );

    const loaded = await repo.loadAll();
    const inv = loaded.investments.find((i) => i.id === 'inv-fii')!;
    expect(inv.currentMarketValue).toBe(8400);
    expect(inv.priceUpdatedAt).toBe(now);
    expect(inv.totalDividendsReceived).toBe(55);
    expect(loaded.transactions.some((t) => t.categoryId === 'cat-inc-yield' && t.amount === 55)).toBe(true);

    // Exclusão em cascata remove movimentações e receita vinculada
    await repo.deleteInvestment('inv-fii');
    const afterDel = await repo.loadAll();
    expect(afterDel.investments).toHaveLength(0);
    expect(afterDel.investmentMovements).toHaveLength(0);
    expect(afterDel.transactions.some((t) => t.id === 'tx-div-mov-div-1')).toBe(false);
  });

  it('persiste e remove cenários salvos de simulação financeira', async () => {
    const repo = new DexieFinanceRepository('real');
    await repo.initialize();
    const now = new Date().toISOString();

    await repo.upsertSimulationScenario({
      id: 'scen-1',
      tool: 'investment_simulator',
      name: 'Cenário Base',
      parameters: { ratePct: 10 },
      results: { netFutureValue: 500000 },
      isBaseline: true,
      createdAt: now,
      updatedAt: now,
    });

    const loaded = await repo.loadAll();
    expect(loaded.simulationScenarios).toHaveLength(1);
    expect(loaded.simulationScenarios[0].name).toBe('Cenário Base');

    await repo.deleteSimulationScenario('scen-1');
    const after = await repo.loadAll();
    expect(after.simulationScenarios).toHaveLength(0);
  });

  it('persiste marcos personalizados e protege marcos padrão do sistema contra exclusão', async () => {
    const repo = new DexieFinanceRepository('real');
    await repo.initialize();
    const now = new Date().toISOString();

    await expect(repo.deleteMilestone('ms-100k')).rejects.toThrow(/sistema/);

    await repo.upsertMilestone({
      id: 'ms-custom-1',
      title: 'Casa Quitada',
      type: 'custom',
      targetAmount: 450000,
      purpose: 'goal',
      isSystem: false,
      createdAt: now,
      updatedAt: now,
    });

    const loaded = await repo.loadAll();
    expect(loaded.milestones.some((m) => m.id === 'ms-custom-1')).toBe(true);

    await repo.deleteMilestone('ms-custom-1');
    const after = await repo.loadAll();
    expect(after.milestones.some((m) => m.id === 'ms-custom-1')).toBe(false);
  });

  it('normaliza settings.id UUID ao importar backup e autocorrige categorias de sistema duplicadas', async () => {
    const repo = new DexieFinanceRepository('real');
    await repo.initialize();
    const now = new Date().toISOString();
    const base = await repo.exportBackup();

    // Simula backup vindo de pull antigo onde settings e categorias de sistema vieram com UUID
    const uuidSettingsId = '99999999-9999-4999-8999-999999999999';
    const uuidSalaryCatId = '88888888-8888-4888-8888-888888888888';
    const importedData = {
      ...base.data,
      settings: {
        ...base.data.settings,
        id: uuidSettingsId,
        displayName: 'Eber',
        currentAge: 40,
        desiredRetirementMonthlyIncome: 12000,
        updatedAt: now,
      },
      accounts: [
        {
          id: 'acc-heal',
          name: 'Conta Teste',
          type: 'checking' as const,
          purpose: 'operational' as const,
          initialBalance: 500,
          color: '#3B82F6',
          archived: false,
          createdAt: now,
          updatedAt: now,
        },
      ],
      categories: [
        ...base.data.categories.map((c) =>
          c.id === 'cat-inc-salary' ? { ...c, id: uuidSalaryCatId } : c,
        ),
      ],
      transactions: [
        {
          id: 'tx-heal',
          description: 'Salário',
          type: 'income' as const,
          status: 'paid' as const,
          amount: 5000,
          date: '2026-12-05',
          accountId: 'acc-heal',
          categoryId: uuidSalaryCatId,
          competenceMonth: '2026-12',
          createdAt: now,
          updatedAt: now,
        },
      ],
    };

    await repo.importBackup({
      ...base,
      data: importedData,
    });

    // Ao inicializar novamente, deve deduplicar a categoria UUID e manter o settings normalizado
    await repo.initialize();
    const healed = await repo.loadAll();
    expect(healed.settings.id).toBe('default-settings');
    expect(healed.settings.displayName).toBe('Eber');
    expect(healed.settings.currentAge).toBe(40);
    expect(healed.settings.desiredRetirementMonthlyIncome).toBe(12000);
    expect(healed.categories.filter((c) => c.name === 'Salários' && c.type === 'income')).toHaveLength(1);
    expect(healed.categories.some((c) => c.id === 'cat-inc-salary')).toBe(true);
    expect(healed.categories.some((c) => c.id === uuidSalaryCatId)).toBe(false);
    expect(healed.transactions.find((t) => t.id === 'tx-heal')?.categoryId).toBe('cat-inc-salary');
  });
});
