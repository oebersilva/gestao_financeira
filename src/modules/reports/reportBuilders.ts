import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  AMORTIZATION_SYSTEM_LABELS,
  ASSET_CLASS_LABELS,
  DEBT_TYPE_LABELS,
  TRANSACTION_STATUS_LABELS,
  TRANSACTION_TYPE_LABELS,
  WEALTH_PURPOSE_LABELS,
} from '@/domain/defaults';
import type { DateRange, WorkspaceData, WorkspaceMode } from '@/domain/types';
import {
  buildHistoricalSeries,
  compareDebtStrategies,
  computeDashboardMetrics,
  computePortfolioSummary,
  computeProjectedCashFlow,
  computeRetirementPlan,
  computeWealthBuckets,
  formatBRL,
  formatMonthLabel,
  formatPercent,
  runStressTests,
  simulateWithdrawalPhase,
} from '@/engine';

export type ReportId =
  | 'cash_flow'
  | 'income_expense'
  | 'debts'
  | 'investments'
  | 'net_worth'
  | 'returns'
  | 'passive_income'
  | 'financial_independence'
  | 'retirement_projection';

export interface ReportMeta {
  id: ReportId;
  title: string;
  description: string;
  sheetName: string;
}

export const REPORT_CATALOG: ReportMeta[] = [
  { id: 'cash_flow', title: 'Fluxo de Caixa', description: 'Projeção mensal de entradas, saídas, cartões, dívidas e saldo acumulado.', sheetName: 'Fluxo de Caixa' },
  { id: 'income_expense', title: 'Receitas e Despesas', description: 'Lançamentos do período com diferenciação de bruta, impostos e provisões.', sheetName: 'Receitas e Despesas' },
  { id: 'debts', title: 'Dívidas e Estratégias', description: 'Saldo devedor, juros, CET e comparativo Avalanche vs. Bola de Neve.', sheetName: 'Dívidas' },
  { id: 'investments', title: 'Investimentos', description: 'Posições da carteira separadas por finalidade patrimonial e liquidez.', sheetName: 'Investimentos' },
  { id: 'net_worth', title: 'Patrimônio Líquido', description: 'Série histórica consolidada de ativos, investidos, dívidas e PL.', sheetName: 'Patrimônio Líquido' },
  { id: 'returns', title: 'Rentabilidade', description: 'Retorno nominal, inflação acumulada e retorno real por ativo.', sheetName: 'Rentabilidade' },
  { id: 'passive_income', title: 'Renda Passiva', description: 'Rendimentos mensais comparados às despesas essenciais e ILF.', sheetName: 'Renda Passiva' },
  { id: 'financial_independence', title: 'Independência Financeira', description: 'ILF sustentável, meta patrimonial e 7 testes de estresse.', sheetName: 'Independência Fin' },
  { id: 'retirement_projection', title: 'Projeção de Aposentadoria', description: 'Evolução nominal vs. poder de compra real até a idade alvo.', sheetName: 'Aposentadoria' },
];

export interface ReportDataset {
  id: ReportId;
  title: string;
  subtitle: string;
  sheetName: string;
  disclaimer?: string;
  summaryPairs: Array<{ label: string; value: string }>;
  columns: string[];
  rows: Array<Array<string | number>>;
}

export function buildReportDataset(
  reportId: ReportId,
  data: WorkspaceData,
  range: DateRange,
): ReportDataset {
  const periodLabel = `${range.startDate.split('-').reverse().join('/')} a ${range.endDate.split('-').reverse().join('/')}`;
  const metrics = computeDashboardMetrics(data, range);
  const buckets = computeWealthBuckets(data);
  const series = buildHistoricalSeries(data, range);
  const portfolio = computePortfolioSummary(
    data.investments,
    data.investmentMovements,
    data.settings.expectedAnnualInflation,
  );
  const retirementPlan = computeRetirementPlan({
    initialRetirementWealth: buckets.retirementInvestedTotal,
    monthlyContribution: Math.max(0, metrics.monthlyInvestmentCapacity),
    expectedAnnualNominalReturn: data.settings.expectedAnnualNominalReturn,
    expectedAnnualInflation: data.settings.expectedAnnualInflation,
    currentAge: data.settings.currentAge,
    targetRetirementAge: Math.max(data.settings.currentAge + 1, data.settings.targetIndependenceAge),
    desiredMonthlyIncomeToday: data.settings.desiredRetirementMonthlyIncome,
    estimatedSocialSecurityToday: data.settings.estimatedSocialSecurityMonthly,
    safeWithdrawalRateAnnual: data.settings.safeWithdrawalRateAnnual,
  });

  switch (reportId) {
    case 'cash_flow': {
      const projection = computeProjectedCashFlow(data, 12);
      return {
        id: reportId,
        title: 'Relatório de Fluxo de Caixa Projetado',
        subtitle: 'Projeção de 12 meses para contas operacionais',
        sheetName: 'Fluxo de Caixa',
        summaryPairs: [
          { label: 'Saldo Disponível Hoje', value: formatBRL(metrics.availableBalance) },
          { label: 'Compromissos Futuros', value: formatBRL(metrics.futureCommitments) },
          { label: 'Meses em Déficit', value: String(projection.filter((p) => p.hasDeficit).length) },
        ],
        columns: ['Mês', 'Saldo Inicial', 'Entradas', 'Saídas Totais', 'Cartão', 'Dívidas', 'Saldo Final'],
        rows: projection.map((p) => [
          formatMonthLabel(p.month),
          formatBRL(p.openingBalance),
          formatBRL(p.inflows),
          formatBRL(p.outflows),
          formatBRL(p.cardInvoicesOutflow),
          formatBRL(p.debtInstallmentsOutflow),
          formatBRL(p.closingBalance),
        ]),
      };
    }

    case 'income_expense': {
      const catMap = new Map(data.categories.map((c) => [c.id, c.name]));
      const accMap = new Map(data.accounts.map((a) => [a.id, a.name]));
      const filtered = data.transactions
        .filter((t) => t.date >= range.startDate && t.date <= range.endDate && t.status !== 'cancelled')
        .sort((a, b) => b.date.localeCompare(a.date));
      return {
        id: reportId,
        title: 'Relatório de Receitas e Despesas',
        subtitle: `Período: ${periodLabel}`,
        sheetName: 'Receitas e Despesas',
        summaryPairs: [
          { label: 'Renda Bruta', value: formatBRL(metrics.monthlyGrossIncome) },
          { label: 'Renda Líquida', value: formatBRL(metrics.monthlyNetIncome) },
          { label: 'Despesas', value: formatBRL(metrics.monthlyExpenses) },
          { label: 'Capacidade de Invest.', value: formatBRL(metrics.monthlyInvestmentCapacity) },
        ],
        columns: ['Data', 'Descrição', 'Tipo', 'Categoria', 'Conta', 'Status', 'Valor'],
        rows: filtered.map((t) => [
          t.date.split('-').reverse().join('/'),
          t.description,
          TRANSACTION_TYPE_LABELS[t.type],
          t.categoryId ? catMap.get(t.categoryId) ?? '—' : '—',
          accMap.get(t.accountId) ?? '—',
          TRANSACTION_STATUS_LABELS[t.status],
          formatBRL(t.amount),
        ]),
      };
    }

    case 'debts': {
      const active = data.debts.filter((d) => d.status === 'active');
      const cmp = compareDebtStrategies(active, 500);
      return {
        id: reportId,
        title: 'Relatório de Dívidas e Empréstimos',
        subtitle: `Posição consolidada · Comparativo com extra de R$ 500/mês`,
        sheetName: 'Dívidas',
        summaryPairs: [
          { label: 'Saldo Devedor Total', value: formatBRL(metrics.totalDebts) },
          { label: 'Dívidas Ativas', value: String(active.length) },
          { label: 'Avalanche (juros)', value: formatBRL(cmp.avalanche.totalInterest) },
          { label: 'Bola de Neve (juros)', value: formatBRL(cmp.snowball.totalInterest) },
        ],
        columns: ['Dívida', 'Credor', 'Tipo', 'Sistema', 'Juros a.m.', 'CET a.a.', 'Saldo Devedor'],
        rows: data.debts.map((d) => [
          d.name,
          d.creditor,
          DEBT_TYPE_LABELS[d.type],
          AMORTIZATION_SYSTEM_LABELS[d.amortizationSystem],
          formatPercent(d.nominalInterestRateMonthly * 100, 2),
          d.cetAnnual !== undefined ? formatPercent(d.cetAnnual * 100, 1) : '—',
          formatBRL(d.currentBalance),
        ]),
      };
    }

    case 'investments': {
      return {
        id: reportId,
        title: 'Relatório de Carteira de Investimentos',
        subtitle: 'Segregado por finalidade patrimonial (valores atualizados manualmente)',
        sheetName: 'Investimentos',
        summaryPairs: [
          { label: 'Total Investido', value: formatBRL(portfolio.totalMarketValue) },
          { label: 'Aposentadoria', value: formatBRL(portfolio.byPurpose.retirement.amount) },
          { label: 'Reserva Emergência', value: formatBRL(portfolio.byPurpose.emergency_reserve.amount) },
          { label: 'Outros Objetivos', value: formatBRL(portfolio.byPurpose.goal.amount) },
        ],
        columns: ['Ativo', 'Ticker', 'Classe', 'Finalidade', 'Aplicado', 'Valor Atual', 'Vencimento'],
        rows: data.investments.map((i) => [
          i.name,
          i.ticker ?? '—',
          ASSET_CLASS_LABELS[i.assetClass],
          WEALTH_PURPOSE_LABELS[i.purpose],
          formatBRL(i.totalContributed),
          formatBRL(i.currentMarketValue),
          i.maturityDate ? i.maturityDate.split('-').reverse().join('/') : '—',
        ]),
      };
    }

    case 'net_worth': {
      return {
        id: reportId,
        title: 'Relatório de Evolução do Patrimônio Líquido',
        subtitle: `Período: ${periodLabel}`,
        sheetName: 'Patrimônio Líquido',
        summaryPairs: [
          { label: 'Patrimônio Líquido Atual', value: formatBRL(metrics.netWorth) },
          { label: 'Patrimônio Investido', value: formatBRL(metrics.investedTotal) },
          { label: 'Total de Dívidas', value: formatBRL(metrics.totalDebts) },
        ],
        columns: ['Mês', 'Aposentadoria', 'Reserva', 'Objetivos', 'Total Invest.', 'Dívidas', 'Patrimônio Líq.'],
        rows: series.map((p) => [
          p.label,
          formatBRL(p.retirementInvestedTotal),
          formatBRL(p.emergencyReserveTotal),
          formatBRL(p.goalInvestedTotal),
          formatBRL(p.investedTotal),
          formatBRL(p.totalDebtBalance),
          formatBRL(p.netWorth),
        ]),
      };
    }

    case 'returns': {
      return {
        id: reportId,
        title: 'Relatório de Rentabilidade Nominal e Real',
        subtitle: `Inflação de referência: ${formatPercent(data.settings.expectedAnnualInflation * 100, 1)} a.a. (Equação de Fisher)`,
        sheetName: 'Rentabilidade',
        disclaimer: 'Valores atualizados manualmente. Rentabilidades passadas não garantem resultados futuros.',
        summaryPairs: [
          { label: 'Retorno Nominal Carteira', value: formatPercent(portfolio.nominalReturnPct, 2) },
          { label: 'Retorno Real Carteira', value: formatPercent(portfolio.realReturnPct, 2) },
          { label: 'Resultado Total (R$)', value: formatBRL(portfolio.totalReturnValue) },
        ],
        columns: ['Ativo', 'Aplicado', 'Valor Atual', 'Proventos', 'Taxas/IR', 'Nom. %', 'Real %'],
        rows: data.investments.map((i) => {
          const m = portfolio.assetMetrics[i.id];
          return [
            i.name,
            formatBRL(i.totalContributed),
            formatBRL(i.currentMarketValue),
            formatBRL(i.totalDividendsReceived),
            formatBRL(m?.totalFeesAndTaxes ?? 0),
            formatPercent(m?.nominalReturnPct ?? 0, 2),
            formatPercent(m?.realReturnPct ?? 0, 2),
          ];
        }),
      };
    }

    case 'passive_income': {
      return {
        id: reportId,
        title: 'Relatório de Renda Passiva Sustentável',
        subtitle: `Período: ${periodLabel}`,
        sheetName: 'Renda Passiva',
        summaryPairs: [
          { label: 'Renda Passiva no Período', value: formatBRL(metrics.passiveIncome) },
          { label: 'Sustentável (média)', value: formatBRL(metrics.sustainablePassiveIncome) },
          { label: 'ILF Atual', value: formatPercent(metrics.financialIndependencePct, 1) },
        ],
        columns: ['Mês', 'Renda Passiva', 'Sustentável (12m)', 'Desp. Essenciais', 'Cobertura %'],
        rows: series.map((p) => [
          p.label,
          formatBRL(p.passiveIncome),
          formatBRL(p.sustainablePassiveIncome),
          formatBRL(p.essentialExpenses),
          p.essentialExpenses > 0
            ? formatPercent((p.sustainablePassiveIncome / p.essentialExpenses) * 100, 1)
            : '0,0%',
        ]),
      };
    }

    case 'financial_independence': {
      const stresses = runStressTests({
        initialRetirementWealth: buckets.retirementInvestedTotal,
        monthlyContribution: Math.max(0, metrics.monthlyInvestmentCapacity),
        expectedAnnualNominalReturn: data.settings.expectedAnnualNominalReturn,
        expectedAnnualInflation: data.settings.expectedAnnualInflation,
        currentAge: data.settings.currentAge,
        targetRetirementAge: Math.max(data.settings.currentAge + 1, data.settings.targetIndependenceAge),
        desiredMonthlyIncomeToday: data.settings.desiredRetirementMonthlyIncome,
        estimatedSocialSecurityToday: data.settings.estimatedSocialSecurityMonthly,
        safeWithdrawalRateAnnual: data.settings.safeWithdrawalRateAnnual,
      });
      return {
        id: reportId,
        title: 'Relatório de Independência Financeira e Estresse',
        subtitle: 'Cenários adversos e sustentabilidade do plano (Reserva mantida separada)',
        sheetName: 'Independência Fin',
        disclaimer: 'Projeções matemáticas não constituem garantia de rentabilidade futura.',
        summaryPairs: [
          { label: 'ILF Sustentável', value: formatPercent(metrics.financialIndependencePct, 1) },
          { label: 'Meta (valores de hoje)', value: formatBRL(retirementPlan.requiredWealthToday) },
          { label: 'Idade Estimada IF', value: retirementPlan.estimatedIndependenceAge ? `${retirementPlan.estimatedIndependenceAge} anos` : 'Ajustar aporte' },
        ],
        columns: ['Cenário de Estresse', 'Patrimônio Real', 'Variação vs. Base', 'Impacto'],
        rows: stresses.map((s) => [
          s.title,
          formatBRL(s.projectedRealWealth),
          formatBRL(s.deltaRealWealth),
          s.impactSummary,
        ]),
      };
    }

    case 'retirement_projection': {
      const withdrawal = simulateWithdrawalPhase({
        startingWealth: retirementPlan.projectedRealWealth,
        expectedAnnualNominalReturn: data.settings.expectedAnnualNominalReturn,
        expectedAnnualInflation: data.settings.expectedAnnualInflation,
        monthlyWithdrawalToday: data.settings.desiredRetirementMonthlyIncome,
        percentageAnnualRate: data.settings.safeWithdrawalRateAnnual,
        retirementStartAge: Math.max(data.settings.currentAge + 1, data.settings.targetIndependenceAge),
        horizonAge: 100,
      });
      return {
        id: reportId,
        title: 'Relatório de Projeção de Aposentadoria',
        subtitle: `De ${data.settings.currentAge} até ${data.settings.targetIndependenceAge} anos + usufruto até 100 anos`,
        sheetName: 'Aposentadoria',
        disclaimer: `Projeção com retorno nominal de ${formatPercent(data.settings.expectedAnnualNominalReturn * 100, 1)} e inflação de ${formatPercent(data.settings.expectedAnnualInflation * 100, 1)} a.a. Não é garantia de resultado.`,
        summaryPairs: [
          { label: 'Patrimônio Real (hoje)', value: formatBRL(retirementPlan.projectedRealWealth) },
          { label: 'Patrimônio Nominal', value: formatBRL(retirementPlan.projectedNominalWealth) },
          { label: 'Aporte Necessário', value: formatBRL(retirementPlan.requiredMonthlyContribution) },
          { label: 'Usufruto (Inflação)', value: withdrawal.inflationAdjusted.depletionAge ? `Esgota aos ${withdrawal.inflationAdjusted.depletionAge}a` : 'Sustentável até 100a' },
        ],
        columns: ['Idade', 'Total Aportado', 'Nominal Futuro', 'Poder de Compra (Hoje)', 'Meta (Hoje)'],
        rows: retirementPlan.timeline.map((t) => [
          `${t.age} anos`,
          formatBRL(t.totalContributed),
          formatBRL(t.nominalBalance),
          formatBRL(t.realBalance),
          formatBRL(t.requiredWealthToday),
        ]),
      };
    }
  }
}

export function exportReportToExcel(dataset: ReportDataset, mode: WorkspaceMode): void {
  const wb = XLSX.utils.book_new();
  const sheetRows: Array<Array<string | number>> = [
    [dataset.title],
    [dataset.subtitle],
    [`Ambiente: ${mode === 'demo' ? 'Demonstração' : 'Dados Reais'}`, `Gerado em: ${new Date().toLocaleDateString('pt-BR')}`],
    [],
    ...dataset.summaryPairs.map((p) => [p.label, p.value]),
    [],
    dataset.columns,
    ...dataset.rows,
  ];
  if (dataset.disclaimer) {
    sheetRows.push([], [dataset.disclaimer]);
  }
  const ws = XLSX.utils.aoa_to_sheet(sheetRows);
  XLSX.utils.book_append_sheet(wb, ws, dataset.sheetName.slice(0, 31));
  XLSX.writeFile(wb, `pfi-${dataset.id}-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportAllReportsWorkbook(
  data: WorkspaceData,
  range: DateRange,
  mode: WorkspaceMode,
): void {
  const wb = XLSX.utils.book_new();
  for (const meta of REPORT_CATALOG) {
    const ds = buildReportDataset(meta.id, data, range);
    const sheetRows: Array<Array<string | number>> = [
      [ds.title],
      [ds.subtitle],
      [`Ambiente: ${mode === 'demo' ? 'Demonstração' : 'Dados Reais'}`],
      [],
      ...ds.summaryPairs.map((p) => [p.label, p.value]),
      [],
      ds.columns,
      ...ds.rows,
    ];
    if (ds.disclaimer) sheetRows.push([], [ds.disclaimer]);
    const ws = XLSX.utils.aoa_to_sheet(sheetRows);
    XLSX.utils.book_append_sheet(wb, ws, ds.sheetName.slice(0, 31));
  }
  XLSX.writeFile(wb, `pfi-relatorio-completo-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportReportToPdf(dataset: ReportDataset, mode: WorkspaceMode): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header navy banner
  doc.setFillColor(15, 22, 36);
  doc.rect(0, 0, pageWidth, 68, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text(dataset.title, 36, 32);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(148, 163, 184);
  doc.text(
    `${dataset.subtitle}  |  Ambiente: ${mode === 'demo' ? 'Demonstração' : 'Dados Reais'}  |  ${new Date().toLocaleDateString('pt-BR')}`,
    36,
    50,
  );

  // Summary strip
  let y = 92;
  const colW = (pageWidth - 72) / Math.max(1, dataset.summaryPairs.length);
  dataset.summaryPairs.forEach((pair, idx) => {
    const x = 36 + idx * colW;
    doc.setFillColor(241, 245, 249);
    doc.roundedRect(x, y - 14, colW - 8, 38, 4, 4, 'F');
    doc.setTextColor(71, 85, 105);
    doc.setFontSize(8);
    doc.text(pair.label, x + 8, y);
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text(pair.value, x + 8, y + 16);
    doc.setFont('helvetica', 'normal');
  });

  autoTable(doc, {
    startY: y + 38,
    head: [dataset.columns],
    body: dataset.rows.map((r) => r.map((cell) => String(cell))),
    theme: 'striped',
    styles: { fontSize: 8.5, cellPadding: 5, textColor: [15, 23, 42] },
    headStyles: { fillColor: [16, 185, 129], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 36, right: 36, bottom: 48 },
    didDrawPage: (hookData) => {
      const pageHeight = doc.internal.pageSize.getHeight();
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      const footerText = dataset.disclaimer
        ? `${dataset.disclaimer}  |  Página ${hookData.pageNumber}`
        : `Personal Finance Intelligence — CFO Pessoal  |  Página ${hookData.pageNumber}`;
      doc.text(footerText, 36, pageHeight - 20);
    },
  });

  doc.save(`pfi-${dataset.id}-${new Date().toISOString().slice(0, 10)}.pdf`);
}
