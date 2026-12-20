import { DEFAULT_CATEGORIES, DEFAULT_MILESTONES, DEFAULT_USER_SETTINGS } from '@/domain/defaults';
import type {
  Account,
  CreditCard,
  Debt,
  DebtInstallment,
  Investment,
  InvestmentMovement,
  MonthlySnapshot,
  Recurrence,
  Transaction,
  WorkspaceData,
} from '@/domain/types';
import {
  generateAmortizationSchedule,
  getCurrentMonth,
  roundMoney,
  shiftMonth,
} from '@/engine';

/**
 * Gera um conjunto de demonstração realista de 12 meses (relativo ao mês atual)
 * para ser carregado EXCLUSIVAMENTE no banco isolado `pfi_demo_v1`.
 */
export function buildDemoWorkspaceData(referenceMonth: string = getCurrentMonth()): WorkspaceData {
  const now = new Date().toISOString();

  const settings = {
    ...DEFAULT_USER_SETTINGS,
    displayName: 'Carlos Eduardo (Demo)',
    currentAge: 34,
    targetIndependenceAge: 52,
    desiredRetirementMonthlyIncome: 12000,
    expectedAnnualNominalReturn: 0.105,
    expectedAnnualInflation: 0.045,
    safeWithdrawalRateAnnual: 0.04,
    emergencyReserveMonths: 6 as const,
    updatedAt: now,
  };

  const accounts: Account[] = [
    {
      id: 'demo-acc-checking',
      name: 'Conta Principal',
      institution: 'Banco Digital',
      type: 'checking',
      purpose: 'operational',
      initialBalance: 8400,
      color: '#3B82F6',
      archived: false,
      notes: 'Conta do dia a dia para recebimento líquido e pagamento de despesas.',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo-acc-reserve',
      name: 'Reserva Selic D+0',
      institution: 'Tesouro / Corretora',
      type: 'savings',
      purpose: 'emergency_reserve',
      initialBalance: 0,
      color: '#06B6D4',
      archived: false,
      notes: 'Segregada da aposentadoria — caixa não alocado da reserva.',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo-acc-retirement',
      name: 'Corretora Aposentadoria',
      institution: 'Corretora LP',
      type: 'brokerage',
      purpose: 'retirement',
      initialBalance: 0,
      color: '#10B981',
      archived: false,
      notes: 'Caixa de corretora focado em liberdade financeira.',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo-acc-goal',
      name: 'Objetivo Imóvel / Viagem',
      institution: 'Banco Digital',
      type: 'digital_wallet',
      purpose: 'goal',
      initialBalance: 0,
      color: '#8B5CF6',
      archived: false,
      notes: 'Separado da reserva e da aposentadoria.',
      createdAt: now,
      updatedAt: now,
    },
  ];

  const transactions: Transaction[] = [];
  const monthlySnapshots: MonthlySnapshot[] = [];

  // Série de 12 meses: do mais antigo (-11) até o mês atual (0)
  let runningOpBalance = 8400;
  let runningReserve = 24500;
  let runningRetirement = 96000;
  let runningGoal = 14000;
  let runningDebt = 38500;

  const passiveSeriesBase = [
    480, 515, 540, 590, 625, 670, 710, 765, 815, 860, 910, 985,
  ];

  for (let i = 11; i >= 0; i -= 1) {
    const idx = 11 - i;
    const month = shiftMonth(referenceMonth, -i);
    const isCurrentMonth = i === 0;

    // Receita principal com renda bruta, impostos e provisões explícitos
    const grossSalary = 15000;
    const taxSalary = 2950;
    const provSalary = 850; // provisão 13º / tributos
    const netSalary = grossSalary - taxSalary - provSalary; // 11.200

    const serviceGross = idx % 3 === 0 ? 2800 : 1200;
    const serviceTax = roundMoney(serviceGross * 0.06);
    const serviceNet = roundMoney(serviceGross - serviceTax);

    const passiveIncome = passiveSeriesBase[idx];

    transactions.push(
      {
        id: `demo-tx-${month}-salary`,
        description: 'Pró-labore / Salário líquido',
        type: 'income',
        status: 'paid',
        amount: netSalary,
        grossAmount: grossSalary,
        taxAmount: taxSalary,
        provisionAmount: provSalary,
        date: `${month}-05`,
        paidAt: `${month}-05`,
        accountId: 'demo-acc-checking',
        categoryId: 'cat-inc-prolabore',
        competenceMonth: month,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: `demo-tx-${month}-service`,
        description: 'Consultoria técnica',
        type: 'income',
        status: 'paid',
        amount: serviceNet,
        grossAmount: serviceGross,
        taxAmount: serviceTax,
        provisionAmount: 0,
        date: `${month}-15`,
        paidAt: `${month}-15`,
        accountId: 'demo-acc-checking',
        categoryId: 'cat-inc-service',
        competenceMonth: month,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: `demo-tx-${month}-yield`,
        description: 'Dividendos e rendimentos (FIIs / Tesouro)',
        type: 'income',
        status: 'paid',
        amount: passiveIncome,
        date: `${month}-18`,
        paidAt: `${month}-18`,
        accountId: 'demo-acc-retirement',
        categoryId: 'cat-inc-yield',
        competenceMonth: month,
        createdAt: now,
        updatedAt: now,
      },
    );

    // Despesas essenciais
    const housing = 2950;
    const food = 1480 + (idx % 4) * 90;
    const transport = 620 + (idx % 3) * 45;
    const health = 680;
    const education = 420;
    const loans = 1150;

    // Despesas não essenciais
    const leisure = 540 + (idx % 5) * 110;
    const subscriptions = 195;

    transactions.push(
      {
        id: `demo-tx-${month}-housing`,
        description: 'Aluguel e condomínio',
        type: 'expense',
        status: 'paid',
        amount: housing,
        date: `${month}-06`,
        paidAt: `${month}-06`,
        accountId: 'demo-acc-checking',
        categoryId: 'cat-exp-housing',
        competenceMonth: month,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: `demo-tx-${month}-food`,
        description: 'Supermercado e alimentação',
        type: 'expense',
        status: 'paid',
        amount: food,
        date: `${month}-10`,
        paidAt: `${month}-10`,
        accountId: 'demo-acc-checking',
        categoryId: 'cat-exp-food',
        competenceMonth: month,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: `demo-tx-${month}-transport`,
        description: 'Combustível e manutenção',
        type: 'expense',
        status: 'paid',
        amount: transport,
        date: `${month}-12`,
        paidAt: `${month}-12`,
        accountId: 'demo-acc-checking',
        categoryId: 'cat-exp-transport',
        competenceMonth: month,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: `demo-tx-${month}-health`,
        description: 'Plano de saúde e farmácia',
        type: 'expense',
        status: 'paid',
        amount: health,
        date: `${month}-14`,
        paidAt: `${month}-14`,
        accountId: 'demo-acc-checking',
        categoryId: 'cat-exp-health',
        competenceMonth: month,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: `demo-tx-${month}-education`,
        description: 'Cursos e livros técnicos',
        type: 'expense',
        status: 'paid',
        amount: education,
        date: `${month}-16`,
        paidAt: `${month}-16`,
        accountId: 'demo-acc-checking',
        categoryId: 'cat-exp-education',
        competenceMonth: month,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: `demo-tx-${month}-loans`,
        description: 'Parcela financiamento veículo',
        type: 'expense',
        status: 'paid',
        amount: loans,
        date: `${month}-20`,
        paidAt: `${month}-20`,
        accountId: 'demo-acc-checking',
        categoryId: 'cat-exp-loans',
        competenceMonth: month,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: `demo-tx-${month}-leisure`,
        description: 'Restaurantes e lazer',
        type: 'expense',
        status: 'paid',
        amount: leisure,
        date: `${month}-22`,
        paidAt: `${month}-22`,
        accountId: 'demo-acc-checking',
        categoryId: 'cat-exp-leisure',
        competenceMonth: month,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: `demo-tx-${month}-subs`,
        description: 'Assinaturas e nuvem',
        type: 'expense',
        status: 'paid',
        amount: subscriptions,
        date: `${month}-08`,
        paidAt: `${month}-08`,
        accountId: 'demo-acc-checking',
        categoryId: 'cat-exp-subscriptions',
        competenceMonth: month,
        createdAt: now,
        updatedAt: now,
      },
    );

    // Transferências internas (NÃO devem entrar como receita ou despesa)
    const investTransfer = 2800;
    const reserveTransfer = 600;
    const goalTransfer = 500;

    transactions.push(
      {
        id: `demo-tx-${month}-tr-ret`,
        description: 'Aporte mensal — Aposentadoria',
        type: 'transfer',
        status: 'paid',
        amount: investTransfer,
        date: `${month}-07`,
        paidAt: `${month}-07`,
        accountId: 'demo-acc-checking',
        destinationAccountId: 'demo-acc-retirement',
        competenceMonth: month,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: `demo-tx-${month}-tr-res`,
        description: 'Reforço Reserva de Emergência',
        type: 'transfer',
        status: 'paid',
        amount: reserveTransfer,
        date: `${month}-07`,
        paidAt: `${month}-07`,
        accountId: 'demo-acc-checking',
        destinationAccountId: 'demo-acc-reserve',
        competenceMonth: month,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: `demo-tx-${month}-tr-goal`,
        description: 'Aporte Objetivo Imóvel / Viagem',
        type: 'transfer',
        status: 'paid',
        amount: goalTransfer,
        date: `${month}-09`,
        paidAt: `${month}-09`,
        accountId: 'demo-acc-checking',
        destinationAccountId: 'demo-acc-goal',
        competenceMonth: month,
        createdAt: now,
        updatedAt: now,
      },
    );

    // Pendências no mês atual (Contas a pagar e receber)
    if (isCurrentMonth) {
      transactions.push(
        {
          id: `demo-tx-${month}-pending-exp`,
          description: 'Seguro residencial (parcela)',
          type: 'expense',
          status: 'pending',
          amount: 420,
          date: `${month}-26`,
          dueDate: `${month}-26`,
          accountId: 'demo-acc-checking',
          categoryId: 'cat-exp-housing',
          competenceMonth: month,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: `demo-tx-${month}-scheduled-exp`,
          description: 'IPTU mensal (provisão)',
          type: 'expense',
          status: 'scheduled',
          amount: 310,
          date: `${month}-28`,
          dueDate: `${month}-28`,
          accountId: 'demo-acc-checking',
          categoryId: 'cat-exp-taxes',
          competenceMonth: month,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: `demo-tx-${month}-pending-inc`,
          description: 'Reembolso de projeto extra',
          type: 'income',
          status: 'pending',
          amount: 1450,
          date: `${month}-27`,
          dueDate: `${month}-27`,
          accountId: 'demo-acc-checking',
          categoryId: 'cat-inc-extra',
          competenceMonth: month,
          createdAt: now,
          updatedAt: now,
        },
      );
    }

    const grossInc = roundMoney(grossSalary + serviceGross + passiveIncome);
    const taxesAndProv = roundMoney(taxSalary + provSalary + serviceTax);
    const netInc = roundMoney(netSalary + serviceNet + passiveIncome);
    const essentialExp = roundMoney(housing + food + transport + health + education + loans);
    const totalExp = roundMoney(essentialExp + leisure + subscriptions);

    // Evolução patrimonial consistente com os lançamentos reais
    runningOpBalance = roundMoney(
      runningOpBalance + netSalary + serviceNet - totalExp - investTransfer - reserveTransfer - goalTransfer,
    );
    runningReserve = roundMoney(runningReserve + reserveTransfer);
    runningRetirement = roundMoney(runningRetirement + investTransfer + passiveIncome);
    runningGoal = roundMoney(runningGoal + goalTransfer);
    runningDebt = Math.max(0, roundMoney(runningDebt - 960));

    const investedTotal = roundMoney(runningReserve + runningRetirement + runningGoal);
    const netWorth = roundMoney(runningOpBalance + investedTotal - runningDebt);

    monthlySnapshots.push({
      id: `demo-snap-${month}`,
      month,
      operationalBalance: runningOpBalance,
      emergencyReserveTotal: runningReserve,
      retirementInvestedTotal: runningRetirement,
      goalInvestedTotal: runningGoal,
      investedTotal,
      totalDebtBalance: runningDebt,
      netWorth,
      grossIncome: grossInc,
      taxesAndProvisions: taxesAndProv,
      netIncome: netInc,
      essentialExpenses: essentialExp,
      totalExpenses: totalExp,
      passiveIncome,
      sustainablePassiveIncome: roundMoney(
        passiveSeriesBase.slice(0, idx + 1).reduce((a, b) => a + b, 0) / (idx + 1),
      ),
      isManualOverride: false,
      createdAt: now,
      updatedAt: now,
    });
  }

  const recurrences: Recurrence[] = [
    {
      id: 'demo-rec-salary',
      description: 'Pró-labore / Salário líquido',
      type: 'income',
      amount: 11200,
      grossAmount: 15000,
      taxAmount: 2950,
      provisionAmount: 850,
      frequency: 'monthly',
      dayOfMonth: 5,
      accountId: 'demo-acc-checking',
      categoryId: 'cat-inc-prolabore',
      startDate: `${shiftMonth(referenceMonth, -11)}-05`,
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo-rec-housing',
      description: 'Aluguel e condomínio',
      type: 'expense',
      amount: 2950,
      frequency: 'monthly',
      dayOfMonth: 6,
      accountId: 'demo-acc-checking',
      categoryId: 'cat-exp-housing',
      startDate: `${shiftMonth(referenceMonth, -11)}-06`,
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo-rec-health',
      description: 'Plano de saúde e farmácia',
      type: 'expense',
      amount: 680,
      frequency: 'monthly',
      dayOfMonth: 14,
      accountId: 'demo-acc-checking',
      categoryId: 'cat-exp-health',
      startDate: `${shiftMonth(referenceMonth, -11)}-14`,
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo-rec-subs',
      description: 'Assinaturas e nuvem',
      type: 'expense',
      amount: 195,
      frequency: 'monthly',
      dayOfMonth: 8,
      accountId: 'demo-acc-checking',
      categoryId: 'cat-exp-subscriptions',
      startDate: `${shiftMonth(referenceMonth, -11)}-08`,
      active: true,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const creditCards: CreditCard[] = [
    {
      id: 'demo-card-main',
      name: 'Cartão Principal Black',
      brand: 'Mastercard',
      paymentAccountId: 'demo-acc-checking',
      limitAmount: 15000,
      closingDay: 20,
      dueDay: 28,
      color: '#6366F1',
      archived: false,
      createdAt: now,
      updatedAt: now,
    },
  ];

  // Compras abertas na fatura do mês atual (não debitam conta corrente até pagar fatura)
  transactions.push(
    {
      id: `demo-tx-${referenceMonth}-card-1`,
      description: 'Passagem aérea (1/3)',
      type: 'expense',
      status: 'paid',
      amount: 640,
      date: `${referenceMonth}-04`,
      accountId: 'demo-acc-checking',
      creditCardId: 'demo-card-main',
      invoiceMonth: referenceMonth,
      categoryId: 'cat-exp-leisure',
      competenceMonth: referenceMonth,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: `demo-tx-${referenceMonth}-card-2`,
      description: 'Farmácia e vitaminas',
      type: 'expense',
      status: 'paid',
      amount: 215.4,
      date: `${referenceMonth}-11`,
      accountId: 'demo-acc-checking',
      creditCardId: 'demo-card-main',
      invoiceMonth: referenceMonth,
      categoryId: 'cat-exp-health',
      competenceMonth: referenceMonth,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: `demo-tx-${referenceMonth}-card-3`,
      description: 'Livros e certificação',
      type: 'expense',
      status: 'paid',
      amount: 349.9,
      date: `${referenceMonth}-13`,
      accountId: 'demo-acc-checking',
      creditCardId: 'demo-card-main',
      invoiceMonth: referenceMonth,
      categoryId: 'cat-exp-education',
      competenceMonth: referenceMonth,
      createdAt: now,
      updatedAt: now,
    },
  );

  // 2 dívidas ativas realistas para demonstrar PRICE/SAC, amortização extra e Avalanche vs Bola de Neve
  const vehicleFirstDue = `${shiftMonth(referenceMonth, 1)}-15`;
  const loanFirstDue = `${shiftMonth(referenceMonth, 1)}-10`;

  const vehicleSchedule = generateAmortizationSchedule({
    principal: 22400,
    monthlyRate: 0.0119,
    totalInstallments: 24,
    system: 'SAC',
    firstDueDate: vehicleFirstDue,
  });

  const loanSchedule = generateAmortizationSchedule({
    principal: 6800,
    monthlyRate: 0.0235,
    totalInstallments: 12,
    system: 'PRICE',
    firstDueDate: loanFirstDue,
  });

  const debts: Debt[] = [
    {
      id: 'demo-debt-vehicle',
      name: 'Financiamento Veículo',
      creditor: 'Banco Financiador',
      type: 'financing',
      originalAmount: 36000,
      currentBalance: 22400,
      nominalInterestRateMonthly: 0.0119,
      cetAnnual: 0.168,
      amortizationSystem: 'SAC',
      totalInstallments: 24,
      paidInstallments: 0,
      installmentAmount: vehicleSchedule.firstInstallment,
      startDate: `${shiftMonth(referenceMonth, -12)}-15`,
      firstDueDate: vehicleFirstDue,
      status: 'active',
      linkedAccountId: 'demo-acc-checking',
      notes: 'Taxa menor — ideal para comparar com o empréstimo pessoal no método Avalanche.',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo-debt-personal',
      name: 'Empréstimo Pessoal',
      creditor: 'Banco Digital',
      type: 'loan',
      originalAmount: 9500,
      currentBalance: 6800,
      nominalInterestRateMonthly: 0.0235,
      cetAnnual: 0.342,
      amortizationSystem: 'PRICE',
      totalInstallments: 12,
      paidInstallments: 0,
      installmentAmount: loanSchedule.firstInstallment,
      startDate: `${shiftMonth(referenceMonth, -4)}-10`,
      firstDueDate: loanFirstDue,
      status: 'active',
      linkedAccountId: 'demo-acc-checking',
      notes: 'Juros mais altos — prioridade tanto no Avalanche quanto na Bola de Neve.',
      createdAt: now,
      updatedAt: now,
    },
  ];

  const debtInstallments: DebtInstallment[] = [
    ...vehicleSchedule.rows.map((r) => ({
      id: `demo-inst-veh-${r.installmentNumber}`,
      debtId: 'demo-debt-vehicle',
      ...r,
      status: 'pending' as const,
      isExtraordinary: false,
      createdAt: now,
      updatedAt: now,
    })),
    ...loanSchedule.rows.map((r) => ({
      id: `demo-inst-loan-${r.installmentNumber}`,
      debtId: 'demo-debt-personal',
      ...r,
      status: 'pending' as const,
      isExtraordinary: false,
      createdAt: now,
      updatedAt: now,
    })),
  ];

  const oneYearAgo = `${shiftMonth(referenceMonth, -11)}-05`;
  const sixMonthsAgo = `${shiftMonth(referenceMonth, -6)}-10`;
  const oldPriceDate = `${shiftMonth(referenceMonth, -2)}-01T12:00:00.000Z`;

  const investments: Investment[] = [
    // Reserva de Emergência (liquidez diária)
    {
      id: 'demo-inv-selic',
      name: 'Tesouro Selic 2029',
      ticker: 'LFT-2029',
      assetClass: 'tesouro_direto',
      purpose: 'emergency_reserve',
      institution: 'Tesouro Direto',
      accountId: 'demo-acc-reserve',
      liquidity: 'daily',
      indexer: 'SELIC',
      contractedRate: 0.11,
      maturityDate: '2029-03-01',
      quantity: 1,
      averageCost: 14000,
      currentMarketValue: 15450,
      totalContributed: 14000,
      totalRedeemed: 0,
      totalDividendsReceived: 0,
      priceUpdatedAt: now,
      createdAt: oneYearAgo + 'T00:00:00.000Z',
      updatedAt: now,
    },
    {
      id: 'demo-inv-cdb-res',
      name: 'CDB Liquidez Diária 100% CDI',
      assetClass: 'cdb',
      purpose: 'emergency_reserve',
      institution: 'Banco Digital',
      accountId: 'demo-acc-reserve',
      liquidity: 'daily',
      indexer: '100% CDI',
      maturityDate: `${shiftMonth(referenceMonth, 14)}-15`,
      quantity: 1,
      averageCost: 9000,
      currentMarketValue: 9680,
      totalContributed: 9000,
      totalRedeemed: 0,
      totalDividendsReceived: 0,
      priceUpdatedAt: now,
      createdAt: oneYearAgo + 'T00:00:00.000Z',
      updatedAt: now,
    },
    // Aposentadoria / Independência Financeira
    {
      id: 'demo-inv-ipca',
      name: 'Tesouro IPCA+ 2045',
      ticker: 'NTNB-2045',
      assetClass: 'tesouro_direto',
      purpose: 'retirement',
      institution: 'Tesouro Direto',
      accountId: 'demo-acc-retirement',
      liquidity: 'd1',
      indexer: 'IPCA + 6,2%',
      contractedRate: 0.062,
      maturityDate: '2045-05-15',
      quantity: 1,
      averageCost: 26000,
      currentMarketValue: 29400,
      totalContributed: 26000,
      totalRedeemed: 0,
      totalDividendsReceived: 0,
      priceUpdatedAt: now,
      createdAt: oneYearAgo + 'T00:00:00.000Z',
      updatedAt: now,
    },
    {
      id: 'demo-inv-ivvb',
      name: 'ETF S&P 500 (IVVB11)',
      ticker: 'IVVB11',
      assetClass: 'etf',
      purpose: 'retirement',
      institution: 'Corretora LP',
      accountId: 'demo-acc-retirement',
      liquidity: 'd1',
      quantity: 70,
      averageCost: 280,
      currentMarketValue: 23800,
      totalContributed: 19600,
      totalRedeemed: 0,
      totalDividendsReceived: 0,
      priceUpdatedAt: now,
      createdAt: oneYearAgo + 'T00:00:00.000Z',
      updatedAt: now,
    },
    {
      id: 'demo-inv-hglg',
      name: 'CSHG Logística (HGLG11)',
      ticker: 'HGLG11',
      assetClass: 'fii',
      purpose: 'retirement',
      institution: 'Corretora LP',
      accountId: 'demo-acc-retirement',
      liquidity: 'd1',
      quantity: 120,
      averageCost: 158,
      currentMarketValue: 19680,
      totalContributed: 18960,
      totalRedeemed: 0,
      totalDividendsReceived: 1584,
      priceUpdatedAt: now,
      createdAt: oneYearAgo + 'T00:00:00.000Z',
      updatedAt: now,
    },
    {
      id: 'demo-inv-mxrf',
      name: 'Maxi Renda (MXRF11)',
      ticker: 'MXRF11',
      assetClass: 'fii',
      purpose: 'retirement',
      institution: 'Corretora LP',
      accountId: 'demo-acc-retirement',
      liquidity: 'd1',
      quantity: 1100,
      averageCost: 10.1,
      currentMarketValue: 11220,
      totalContributed: 11110,
      totalRedeemed: 0,
      totalDividendsReceived: 1320,
      priceUpdatedAt: oldPriceDate,
      notes: 'Exemplo de ativo com atualização manual pendente há mais de 30 dias.',
      createdAt: oneYearAgo + 'T00:00:00.000Z',
      updatedAt: oldPriceDate,
    },
    {
      id: 'demo-inv-itub',
      name: 'Itaú Unibanco PN',
      ticker: 'ITUB4',
      assetClass: 'stock',
      purpose: 'retirement',
      institution: 'Corretora LP',
      accountId: 'demo-acc-retirement',
      liquidity: 'd1',
      quantity: 350,
      averageCost: 29.5,
      currentMarketValue: 11900,
      totalContributed: 10325,
      totalRedeemed: 0,
      totalDividendsReceived: 840,
      priceUpdatedAt: now,
      createdAt: oneYearAgo + 'T00:00:00.000Z',
      updatedAt: now,
    },
    // Outros Objetivos
    {
      id: 'demo-inv-lci-goal',
      name: 'LCI Isenta IR 94% CDI',
      assetClass: 'lci',
      purpose: 'goal',
      institution: 'Banco Digital',
      accountId: 'demo-acc-goal',
      liquidity: 'maturity',
      indexer: '94% CDI',
      maturityDate: `${shiftMonth(referenceMonth, 9)}-20`,
      quantity: 1,
      averageCost: 13500,
      currentMarketValue: 14580,
      totalContributed: 13500,
      totalRedeemed: 0,
      totalDividendsReceived: 0,
      priceUpdatedAt: now,
      createdAt: sixMonthsAgo + 'T00:00:00.000Z',
      updatedAt: now,
    },
  ];

  const investmentMovements: InvestmentMovement[] = [
    {
      id: 'demo-mov-selic-1',
      investmentId: 'demo-inv-selic',
      type: 'contribution',
      date: oneYearAgo,
      grossAmount: 14000,
      feeAmount: 0,
      taxAmount: 0,
      netAmount: 14000,
      notes: 'Aplicação inicial reserva de emergência',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo-mov-cdb-1',
      investmentId: 'demo-inv-cdb-res',
      type: 'contribution',
      date: oneYearAgo,
      grossAmount: 9000,
      feeAmount: 0,
      taxAmount: 0,
      netAmount: 9000,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo-mov-ipca-1',
      investmentId: 'demo-inv-ipca',
      type: 'contribution',
      date: oneYearAgo,
      grossAmount: 26000,
      feeAmount: 0,
      taxAmount: 0,
      netAmount: 26000,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo-mov-ivvb-1',
      investmentId: 'demo-inv-ivvb',
      type: 'contribution',
      date: oneYearAgo,
      quantity: 70,
      unitPrice: 280,
      grossAmount: 19600,
      feeAmount: 0,
      taxAmount: 0,
      netAmount: 19600,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo-mov-hglg-1',
      investmentId: 'demo-inv-hglg',
      type: 'contribution',
      date: oneYearAgo,
      quantity: 120,
      unitPrice: 158,
      grossAmount: 18960,
      feeAmount: 0,
      taxAmount: 0,
      netAmount: 18960,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo-mov-mxrf-1',
      investmentId: 'demo-inv-mxrf',
      type: 'contribution',
      date: oneYearAgo,
      quantity: 1100,
      unitPrice: 10.1,
      grossAmount: 11110,
      feeAmount: 0,
      taxAmount: 0,
      netAmount: 11110,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo-mov-itub-1',
      investmentId: 'demo-inv-itub',
      type: 'contribution',
      date: oneYearAgo,
      quantity: 350,
      unitPrice: 29.5,
      grossAmount: 10325,
      feeAmount: 0,
      taxAmount: 0,
      netAmount: 10325,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo-mov-lci-1',
      investmentId: 'demo-inv-lci-goal',
      type: 'contribution',
      date: sixMonthsAgo,
      grossAmount: 13500,
      feeAmount: 0,
      taxAmount: 0,
      netAmount: 13500,
      createdAt: now,
      updatedAt: now,
    },
  ];

  // Série de 12 meses de proventos de HGLG11, MXRF11 e ITUB4 para o gráfico
  for (let i = 11; i >= 0; i -= 1) {
    const m = shiftMonth(referenceMonth, -i);
    investmentMovements.push(
      {
        id: `demo-mov-div-hglg-${m}`,
        investmentId: 'demo-inv-hglg',
        type: 'dividend',
        date: `${m}-14`,
        grossAmount: 132,
        feeAmount: 0,
        taxAmount: 0,
        netAmount: 132,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: `demo-mov-div-mxrf-${m}`,
        investmentId: 'demo-inv-mxrf',
        type: 'dividend',
        date: `${m}-15`,
        grossAmount: 110,
        feeAmount: 0,
        taxAmount: 0,
        netAmount: 110,
        createdAt: now,
        updatedAt: now,
      },
    );
    if (i % 3 === 0) {
      investmentMovements.push({
        id: `demo-mov-jcp-itub-${m}`,
        investmentId: 'demo-inv-itub',
        type: 'jcp',
        date: `${m}-22`,
        grossAmount: 247,
        feeAmount: 0,
        taxAmount: 37,
        netAmount: 210,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  return {
    settings,
    accounts,
    creditCards,
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    transactions,
    recurrences,
    debts,
    debtInstallments,
    investments,
    investmentMovements,
    milestones: DEFAULT_MILESTONES.map((m) => ({ ...m })),
    simulationScenarios: [],
    monthlySnapshots,
  };
}
