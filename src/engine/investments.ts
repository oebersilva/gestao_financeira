import type {
  AssetClass,
  Investment,
  InvestmentMovement,
  LiquidityType,
  WealthPurpose,
} from '@/domain/types';
import {
  Decimal,
  addMoney,
  divMoney,
  roundMoney,
  subMoney,
  toDecimal,
} from './money';
import { getCurrentIsoDate, getCurrentMonth, monthOfDate, shiftMonth } from './accounting';
import { calculateRealRate } from './rates';

export interface AssetMetrics {
  investmentId: string;
  netContributed: number;
  capitalGain: number;
  totalFeesAndTaxes: number;
  totalReturnValue: number;
  nominalReturnPct: number;
  holdingYears: number;
  accumulatedInflationPct: number;
  realReturnPct: number;
  yieldOnCostPct: number;
  daysSincePriceUpdate: number | null;
  isPriceStale: boolean;
}

export interface PortfolioAllocationItem<T extends string = string> {
  key: T;
  amount: number;
  percentage: number;
  count: number;
}

export interface UpcomingMaturityItem {
  investmentId: string;
  name: string;
  ticker?: string;
  assetClass: AssetClass;
  purpose: WealthPurpose;
  maturityDate: string;
  daysRemaining: number;
  currentMarketValue: number;
}

export interface PortfolioSummary {
  totalMarketValue: number;
  totalContributed: number;
  totalRedeemed: number;
  netContributed: number;
  totalDividendsReceived: number;
  totalFeesAndTaxes: number;
  capitalGain: number;
  totalReturnValue: number;
  nominalReturnPct: number;
  realReturnPct: number;
  accumulatedInflationPct: number;
  staleValuationCount: number;
  byPurpose: Record<WealthPurpose, { amount: number; percentage: number; count: number }>;
  byAssetClass: PortfolioAllocationItem<AssetClass>[];
  byLiquidity: PortfolioAllocationItem<LiquidityType>[];
  upcomingMaturities: UpcomingMaturityItem[];
  assetMetrics: Record<string, AssetMetrics>;
}

function daysBetweenIso(startIso: string, endIso: string): number {
  const s = new Date(startIso.slice(0, 10) + 'T00:00:00Z').getTime();
  const e = new Date(endIso.slice(0, 10) + 'T00:00:00Z').getTime();
  if (Number.isNaN(s) || Number.isNaN(e)) return 0;
  return Math.round((e - s) / 86400000);
}

/**
 * Calcula rentabilidade nominal, real (Equação de Fisher), ganho de capital e Yield on Cost
 * para um ativo individual. Trata custo zero e prazo zero sem divisão por zero ou NaN.
 */
export function computeAssetMetrics(
  investment: Investment,
  movements: ReadonlyArray<InvestmentMovement>,
  annualInflation: number,
  referenceDate: string = getCurrentIsoDate(),
): AssetMetrics {
  const assetMovs = movements.filter((m) => m.investmentId === investment.id);

  let totalFeesAndTaxes = new Decimal(0);
  let earliestDate: string | null = null;

  for (const m of assetMovs) {
    if (m.type === 'fee' || m.type === 'tax') {
      totalFeesAndTaxes = addMoney(totalFeesAndTaxes, m.grossAmount);
    } else {
      totalFeesAndTaxes = addMoney(totalFeesAndTaxes, addMoney(m.feeAmount, m.taxAmount));
    }
    if (m.type === 'contribution') {
      if (!earliestDate || m.date < earliestDate) earliestDate = m.date;
    }
  }

  const contributed = toDecimal(investment.totalContributed);
  const redeemed = toDecimal(investment.totalRedeemed);
  const current = toDecimal(investment.currentMarketValue);
  const dividends = toDecimal(investment.totalDividendsReceived);

  const netContributed = Decimal.max(0, subMoney(contributed, redeemed));
  const capitalGain = subMoney(addMoney(current, redeemed), contributed);
  const totalReturnValue = subMoney(addMoney(capitalGain, dividends), totalFeesAndTaxes);

  const nominalReturnDecimal = contributed.gt(0)
    ? divMoney(totalReturnValue, contributed)
    : new Decimal(0);

  const baseDate = earliestDate ?? investment.createdAt.slice(0, 10);
  const rawDays = Math.max(0, daysBetweenIso(baseDate, referenceDate));
  const holdingYears = rawDays / 365;

  const safeInflation = annualInflation > -1 ? annualInflation : 0;
  const accumulatedInflationDecimal =
    holdingYears > 0 && safeInflation !== 0
      ? new Decimal(1).plus(safeInflation).pow(holdingYears).minus(1)
      : new Decimal(0);

  const realReturnDecimal =
    contributed.gt(0) && nominalReturnDecimal.gt(-1) && accumulatedInflationDecimal.gt(-1)
      ? calculateRealRate(nominalReturnDecimal, accumulatedInflationDecimal)
      : new Decimal(0);

  const yieldOnCostPct = contributed.gt(0)
    ? roundMoney(divMoney(dividends, contributed).times(100))
    : 0;

  const daysSincePriceUpdate = investment.priceUpdatedAt
    ? Math.max(0, daysBetweenIso(investment.priceUpdatedAt, referenceDate))
    : null;

  return {
    investmentId: investment.id,
    netContributed: roundMoney(netContributed),
    capitalGain: roundMoney(capitalGain),
    totalFeesAndTaxes: roundMoney(totalFeesAndTaxes),
    totalReturnValue: roundMoney(totalReturnValue),
    nominalReturnPct: roundMoney(nominalReturnDecimal.times(100)),
    holdingYears: Number(holdingYears.toFixed(2)),
    accumulatedInflationPct: roundMoney(accumulatedInflationDecimal.times(100)),
    realReturnPct: roundMoney(realReturnDecimal.times(100)),
    yieldOnCostPct,
    daysSincePriceUpdate,
    isPriceStale: daysSincePriceUpdate === null || daysSincePriceUpdate > 30,
  };
}

/**
 * Consolida a carteira patrimonial inteira com alocação por finalidade,
 * classe de ativo, liquidez e agenda de vencimentos.
 */
export function computePortfolioSummary(
  investments: ReadonlyArray<Investment>,
  movements: ReadonlyArray<InvestmentMovement>,
  annualInflation: number,
  referenceDate: string = getCurrentIsoDate(),
): PortfolioSummary {
  let totalMarketValue = new Decimal(0);
  let totalContributed = new Decimal(0);
  let totalRedeemed = new Decimal(0);
  let totalDividendsReceived = new Decimal(0);
  let totalFeesAndTaxes = new Decimal(0);
  let weightedInflationSum = new Decimal(0);
  let staleValuationCount = 0;

  const assetMetrics: Record<string, AssetMetrics> = {};
  const purposeTotals: Record<WealthPurpose, { amount: Decimal; count: number }> = {
    retirement: { amount: new Decimal(0), count: 0 },
    emergency_reserve: { amount: new Decimal(0), count: 0 },
    goal: { amount: new Decimal(0), count: 0 },
  };
  const classTotals = new Map<AssetClass, { amount: Decimal; count: number }>();
  const liquidityTotals = new Map<LiquidityType, { amount: Decimal; count: number }>();
  const upcomingMaturities: UpcomingMaturityItem[] = [];

  for (const inv of investments) {
    const m = computeAssetMetrics(inv, movements, annualInflation, referenceDate);
    assetMetrics[inv.id] = m;

    const mv = toDecimal(inv.currentMarketValue);
    const contrib = toDecimal(inv.totalContributed);

    totalMarketValue = addMoney(totalMarketValue, mv);
    totalContributed = addMoney(totalContributed, contrib);
    totalRedeemed = addMoney(totalRedeemed, inv.totalRedeemed);
    totalDividendsReceived = addMoney(totalDividendsReceived, inv.totalDividendsReceived);
    totalFeesAndTaxes = addMoney(totalFeesAndTaxes, m.totalFeesAndTaxes);
    weightedInflationSum = addMoney(
      weightedInflationSum,
      contrib.times(m.accumulatedInflationPct / 100),
    );
    if (m.isPriceStale) staleValuationCount += 1;

    purposeTotals[inv.purpose].amount = addMoney(purposeTotals[inv.purpose].amount, mv);
    purposeTotals[inv.purpose].count += 1;

    const cEntry = classTotals.get(inv.assetClass) ?? { amount: new Decimal(0), count: 0 };
    cEntry.amount = addMoney(cEntry.amount, mv);
    cEntry.count += 1;
    classTotals.set(inv.assetClass, cEntry);

    const lEntry = liquidityTotals.get(inv.liquidity) ?? { amount: new Decimal(0), count: 0 };
    lEntry.amount = addMoney(lEntry.amount, mv);
    lEntry.count += 1;
    liquidityTotals.set(inv.liquidity, lEntry);

    if (inv.maturityDate) {
      upcomingMaturities.push({
        investmentId: inv.id,
        name: inv.name,
        ticker: inv.ticker,
        assetClass: inv.assetClass,
        purpose: inv.purpose,
        maturityDate: inv.maturityDate,
        daysRemaining: daysBetweenIso(referenceDate, inv.maturityDate),
        currentMarketValue: inv.currentMarketValue,
      });
    }
  }

  const netContributed = Decimal.max(0, subMoney(totalContributed, totalRedeemed));
  const capitalGain = subMoney(addMoney(totalMarketValue, totalRedeemed), totalContributed);
  const totalReturnValue = subMoney(addMoney(capitalGain, totalDividendsReceived), totalFeesAndTaxes);

  const nominalReturnDecimal = totalContributed.gt(0)
    ? divMoney(totalReturnValue, totalContributed)
    : new Decimal(0);
  const avgInflationDecimal = totalContributed.gt(0)
    ? divMoney(weightedInflationSum, totalContributed)
    : new Decimal(0);
  const realReturnDecimal =
    totalContributed.gt(0) && nominalReturnDecimal.gt(-1) && avgInflationDecimal.gt(-1)
      ? calculateRealRate(nominalReturnDecimal, avgInflationDecimal)
      : new Decimal(0);

  const pct = (part: Decimal): number =>
    totalMarketValue.gt(0) ? roundMoney(divMoney(part, totalMarketValue).times(100)) : 0;

  const byAssetClass: PortfolioAllocationItem<AssetClass>[] = [...classTotals.entries()]
    .map(([key, v]) => ({
      key,
      amount: roundMoney(v.amount),
      percentage: pct(v.amount),
      count: v.count,
    }))
    .sort((a, b) => b.amount - a.amount);

  const byLiquidity: PortfolioAllocationItem<LiquidityType>[] = [...liquidityTotals.entries()]
    .map(([key, v]) => ({
      key,
      amount: roundMoney(v.amount),
      percentage: pct(v.amount),
      count: v.count,
    }))
    .sort((a, b) => b.amount - a.amount);

  upcomingMaturities.sort((a, b) => a.maturityDate.localeCompare(b.maturityDate));

  return {
    totalMarketValue: roundMoney(totalMarketValue),
    totalContributed: roundMoney(totalContributed),
    totalRedeemed: roundMoney(totalRedeemed),
    netContributed: roundMoney(netContributed),
    totalDividendsReceived: roundMoney(totalDividendsReceived),
    totalFeesAndTaxes: roundMoney(totalFeesAndTaxes),
    capitalGain: roundMoney(capitalGain),
    totalReturnValue: roundMoney(totalReturnValue),
    nominalReturnPct: roundMoney(nominalReturnDecimal.times(100)),
    realReturnPct: roundMoney(realReturnDecimal.times(100)),
    accumulatedInflationPct: roundMoney(avgInflationDecimal.times(100)),
    staleValuationCount,
    byPurpose: {
      retirement: {
        amount: roundMoney(purposeTotals.retirement.amount),
        percentage: pct(purposeTotals.retirement.amount),
        count: purposeTotals.retirement.count,
      },
      emergency_reserve: {
        amount: roundMoney(purposeTotals.emergency_reserve.amount),
        percentage: pct(purposeTotals.emergency_reserve.amount),
        count: purposeTotals.emergency_reserve.count,
      },
      goal: {
        amount: roundMoney(purposeTotals.goal.amount),
        percentage: pct(purposeTotals.goal.amount),
        count: purposeTotals.goal.count,
      },
    },
    byAssetClass,
    byLiquidity,
    upcomingMaturities,
    assetMetrics,
  };
}

export interface MonthlyDividendPoint {
  month: string;
  amount: number;
}

/**
 * Série mensal de proventos recebidos (dividendos + JCP + juros/cupons).
 */
export function computeMonthlyDividendsSeries(
  movements: ReadonlyArray<InvestmentMovement>,
  monthsCount = 12,
  referenceMonth: string = getCurrentMonth(),
): MonthlyDividendPoint[] {
  const totals = new Map<string, Decimal>();
  for (const m of movements) {
    if (m.type !== 'dividend' && m.type !== 'jcp' && m.type !== 'interest') continue;
    const month = monthOfDate(m.date);
    totals.set(month, addMoney(totals.get(month) ?? 0, m.netAmount));
  }

  const points: MonthlyDividendPoint[] = [];
  for (let i = monthsCount - 1; i >= 0; i -= 1) {
    const month = shiftMonth(referenceMonth, -i);
    points.push({
      month,
      amount: roundMoney(totals.get(month) ?? 0),
    });
  }
  return points;
}

/**
 * Recalcula totais agregados de um ativo com base no seu histórico de movimentações.
 */
export function recalculateInvestmentFromMovements(
  investment: Investment,
  movements: ReadonlyArray<InvestmentMovement>,
): Pick<
  Investment,
  'totalContributed' | 'totalRedeemed' | 'totalDividendsReceived' | 'quantity' | 'averageCost'
> {
  const relevant = movements
    .filter((m) => m.investmentId === investment.id)
    .sort((a, b) => a.date.localeCompare(b.date));

  let totalContributed = new Decimal(0);
  let totalRedeemed = new Decimal(0);
  let totalDividendsReceived = new Decimal(0);
  let quantity = new Decimal(0);
  let hasQtyMovements = false;

  for (const m of relevant) {
    if (m.type === 'contribution') {
      totalContributed = addMoney(totalContributed, addMoney(m.grossAmount, m.feeAmount));
      if (m.quantity !== undefined && m.quantity > 0) {
        quantity = addMoney(quantity, m.quantity);
        hasQtyMovements = true;
      }
    } else if (m.type === 'redemption') {
      totalRedeemed = addMoney(totalRedeemed, m.netAmount);
      if (m.quantity !== undefined && m.quantity > 0) {
        quantity = Decimal.max(0, subMoney(quantity, m.quantity));
        hasQtyMovements = true;
      }
    } else if (m.type === 'dividend' || m.type === 'jcp' || m.type === 'interest') {
      totalDividendsReceived = addMoney(totalDividendsReceived, m.netAmount);
    }
  }

  const finalQty = hasQtyMovements ? quantity.toNumber() : investment.quantity;
  const netCost = Decimal.max(0, subMoney(totalContributed, totalRedeemed));
  const averageCost =
    finalQty > 0
      ? divMoney(netCost, finalQty).toDecimalPlaces(8, Decimal.ROUND_HALF_UP).toNumber()
      : 0;

  return {
    totalContributed: roundMoney(totalContributed),
    totalRedeemed: roundMoney(totalRedeemed),
    totalDividendsReceived: roundMoney(totalDividendsReceived),
    quantity: finalQty,
    averageCost,
  };
}
