import { useState } from 'react';
import { ArrowRight, ArrowLeft, Sparkles, ShieldCheck, Wallet, PiggyBank } from 'lucide-react';
import { useAppStore } from '@/stores/useAppStore';
import { Modal } from '@/components/ui/Modal';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { formatBRL, roundMoney } from '@/engine';
import { cn } from '@/utils/id';

interface QuickOnboardingModalProps {
  open: boolean;
  onClose: () => void;
}

export function QuickOnboardingModal({ open, onClose }: QuickOnboardingModalProps) {
  const completeQuickOnboarding = useAppStore((s) => s.completeQuickOnboarding);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [displayName, setDisplayName] = useState('');
  const [currentAge, setCurrentAge] = useState(32);
  const [targetIndependenceAge, setTargetIndependenceAge] = useState(55);
  const [operationalBalance, setOperationalBalance] = useState(0);
  const [emergencyReserveBalance, setEmergencyReserveBalance] = useState(0);
  const [monthlyNetIncome, setMonthlyNetIncome] = useState(0);
  const [incomeAlreadyReceivedThisMonth, setIncomeAlreadyReceivedThisMonth] = useState(true);
  const [knowsEssentialExpenses, setKnowsEssentialExpenses] = useState(false);
  const [monthlyEssentialExpenses, setMonthlyEssentialExpenses] = useState(0);
  const [monthlyReserveGoal, setMonthlyReserveGoal] = useState(100);
  const [emergencyReserveMonths, setEmergencyReserveMonths] = useState<3 | 6 | 12>(6);
  const [desiredRetirementMonthlyIncome, setDesiredRetirementMonthlyIncome] = useState(8000);
  const [saving, setSaving] = useState(false);

  const handleFinish = async () => {
    setSaving(true);
    try {
      await completeQuickOnboarding({
        displayName: displayName.trim() || 'Você',
        currentAge,
        targetIndependenceAge: Math.max(currentAge + 1, targetIndependenceAge),
        operationalBalance,
        emergencyReserveBalance,
        monthlyNetIncome,
        incomeAlreadyReceivedThisMonth,
        knowsEssentialExpenses,
        monthlyEssentialExpenses: knowsEssentialExpenses ? monthlyEssentialExpenses : 0,
        monthlyReserveGoal,
        emergencyReserveMonths,
        desiredRetirementMonthlyIncome,
      });
      setStep(1);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const reserveTarget =
    knowsEssentialExpenses && monthlyEssentialExpenses > 0
      ? monthlyEssentialExpenses * emergencyReserveMonths
      : Math.max(1000, roundMoney(monthlyReserveGoal * 6));

  const tenPercentIncome = monthlyNetIncome > 0 ? Math.max(50, roundMoney(monthlyNetIncome * 0.1)) : 0;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Configuração rápida (1 minuto)"
      subtitle={`Passo ${step} de 3 — tudo pode ser ajustado depois sem perder nada.`}
      size="md"
      footer={
        <div className="flex w-full items-center justify-between">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
              className="inline-flex items-center gap-1.5 rounded-xl border border-app-border px-3.5 py-2 text-[12.5px] font-medium text-app-text-muted hover:bg-app-surface-hover"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Voltar
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="text-[12.5px] text-app-text-subtle hover:text-app-text"
            >
              Configurar manualmente depois
            </button>
          )}

          {step < 3 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-[13px] font-semibold text-white hover:bg-emerald-500"
            >
              Continuar
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleFinish()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-[13px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" />
              {saving ? 'Preparando...' : 'Começar agora'}
            </button>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        {/* Progress bar */}
        <div className="grid grid-cols-3 gap-1.5">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className={`h-1.5 rounded-full transition-colors ${
                idx <= step ? 'bg-emerald-500' : 'bg-app-surface-hover'
              }`}
            />
          ))}
        </div>

        {step === 1 && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3">
              <Wallet className="h-5 w-5 shrink-0 text-emerald-500 mt-0.5" />
              <p className="text-[12.5px] leading-relaxed text-app-text-muted">
                Vamos criar suas contas principais automaticamente para separar o dinheiro do dia a dia da sua reserva — mesmo que você esteja começando no negativo.
              </p>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-app-text-muted mb-1">
                Como podemos te chamar?
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Ex.: Ana, Carlos..."
                className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-app-text-muted mb-1">
                  Sua idade atual
                </label>
                <input
                  type="number"
                  min={14}
                  max={100}
                  value={currentAge}
                  onChange={(e) => setCurrentAge(Math.max(14, Math.min(100, Number(e.target.value) || 0)))}
                  className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-app-text-muted mb-1">
                  Idade alvo p/ liberdade
                </label>
                <input
                  type="number"
                  min={Math.max(18, currentAge + 1)}
                  max={110}
                  value={targetIndependenceAge}
                  onChange={(e) => setTargetIndependenceAge(Number(e.target.value) || 55)}
                  className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] tabular-nums"
                />
              </div>
            </div>
            <p className="-mt-2 text-[11px] text-app-text-subtle">
              Usamos sua idade para calcular quanto tempo você tem até a aposentadoria e simular retiradas futuras.
            </p>

            <div className="space-y-1.5">
              <label className="block text-[12px] font-medium text-app-text-muted">
                Qual é o saldo da sua conta do dia a dia hoje?
              </label>
              <div className="grid grid-cols-2 gap-1.5 mb-1.5">
                <button
                  type="button"
                  onClick={() => setOperationalBalance(Math.abs(operationalBalance))}
                  className={cn(
                    'rounded-lg border py-1.5 text-[11.5px] font-semibold transition-colors',
                    operationalBalance >= 0
                      ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-600 dark:text-emerald-300'
                      : 'border-app-border text-app-text-muted hover:bg-app-surface-hover',
                  )}
                >
                  Positivo (+)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setOperationalBalance(
                      operationalBalance === 0 ? -0 : -Math.abs(operationalBalance),
                    )
                  }
                  className={cn(
                    'rounded-lg border py-1.5 text-[11.5px] font-semibold transition-colors',
                    operationalBalance < 0
                      ? 'border-rose-500/45 bg-rose-500/12 text-rose-500'
                      : 'border-app-border text-app-text-muted hover:bg-app-surface-hover',
                  )}
                >
                  No vermelho (−)
                </button>
              </div>
              <CurrencyInput
                value={operationalBalance}
                onChange={setOperationalBalance}
                allowNegative
                placeholder="Ex.: 500,00 ou toque em − para negativo"
              />
              {operationalBalance < 0 && (
                <p className="text-[11.5px] font-medium text-rose-500">
                  Saldo negativo de {formatBRL(operationalBalance)} — sem problema, vamos organizar a partir daqui.
                </p>
              )}
            </div>

            <div>
              <label className="block text-[12px] font-medium text-app-text-muted mb-1">
                Quanto já tem guardado para emergências / poupança? (pode deixar zero)
              </label>
              <CurrencyInput
                value={emergencyReserveBalance}
                onChange={setEmergencyReserveBalance}
              />
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <p className="text-[12.5px] leading-relaxed text-app-text-muted">
              Sua renda já vai aparecer no painel deste mês. E se você ainda não sabe quanto gasta por mês, não tem problema!
            </p>
            <div>
              <label className="block text-[12px] font-medium text-app-text-muted mb-1">
                Quanto entra líquido na sua conta por mês (em média)?
              </label>
              <CurrencyInput value={monthlyNetIncome} onChange={setMonthlyNetIncome} />
            </div>

            {monthlyNetIncome > 0 && (
              <div className="space-y-1.5">
                <span className="block text-[11.5px] font-medium text-app-text-muted">
                  Você já recebeu sua renda deste mês?
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setIncomeAlreadyReceivedThisMonth(true)}
                    className={cn(
                      'rounded-xl border px-3 py-2 text-[12px] font-semibold transition-colors',
                      incomeAlreadyReceivedThisMonth
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                        : 'border-app-border text-app-text-muted hover:bg-app-surface-hover',
                    )}
                  >
                    Sim, já recebi
                  </button>
                  <button
                    type="button"
                    onClick={() => setIncomeAlreadyReceivedThisMonth(false)}
                    className={cn(
                      'rounded-xl border px-3 py-2 text-[12px] font-semibold transition-colors',
                      !incomeAlreadyReceivedThisMonth
                        ? 'border-sky-500 bg-sky-500/15 text-sky-600 dark:text-sky-300'
                        : 'border-app-border text-app-text-muted hover:bg-app-surface-hover',
                    )}
                  >
                    Ainda vou receber
                  </button>
                </div>
                <p className="text-[11px] text-app-text-subtle">
                  {incomeAlreadyReceivedThisMonth
                    ? 'A renda entra no painel deste mês mantendo exatamente o saldo atual que você informou.'
                    : 'A renda fica registrada em "A Receber" para você confirmar com 1 clique quando cair na conta.'}
                </p>
              </div>
            )}

            <div className="rounded-xl border border-app-border bg-app-surface-2 p-3.5 space-y-3">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={!knowsEssentialExpenses}
                  onChange={(e) => setKnowsEssentialExpenses(!e.target.checked)}
                  className="mt-0.5 rounded accent-emerald-600"
                />
                <span className="text-[12.5px] leading-snug text-app-text">
                  <strong>Ainda não sei meu custo fixo</strong> — quero descobrir anotando meus gastos do dia a dia.
                </span>
              </label>

              {knowsEssentialExpenses ? (
                <div>
                  <label className="block text-[12px] font-medium text-app-text-muted mb-1">
                    Quanto você estima gastar com contas básicas todo mês?
                  </label>
                  <CurrencyInput
                    value={monthlyEssentialExpenses}
                    onChange={setMonthlyEssentialExpenses}
                  />
                  <p className="mt-1 text-[11px] text-app-text-subtle">
                    Ex.: moradia, mercado, transporte, saúde e contas fixas essenciais.
                  </p>
                </div>
              ) : (
                <p className="text-[11.5px] text-app-text-muted">
                  Perfeito! Não vamos inventar nenhum gasto. Conforme você registrar suas despesas no botão <strong>+ Registrar Gasto</strong>, o app calcula seu custo real sozinho.
                </p>
              )}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-xl border border-cyan-500/25 bg-cyan-500/8 p-3">
              <PiggyBank className="h-5 w-5 shrink-0 text-cyan-500 mt-0.5" />
              <div className="text-[12.5px] leading-relaxed text-app-text-muted">
                Começar pela <strong>Poupança</strong> já cria o hábito e protege emergências!
                Quando souber seus gastos fixos, você pode ajustar ou migrar para Tesouro Selic / CDB.
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-app-text-muted mb-1.5">
                Quanto você quer tentar guardar por mês na Reserva?
              </label>
              <CurrencyInput value={monthlyReserveGoal} onChange={setMonthlyReserveGoal} />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {[50, 100, 200].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setMonthlyReserveGoal(v)}
                    className={cn(
                      'rounded-lg border px-2.5 py-1 text-[11.5px] font-semibold transition-colors',
                      monthlyReserveGoal === v
                        ? 'border-cyan-500 bg-cyan-500/15 text-cyan-600 dark:text-cyan-300'
                        : 'border-app-border text-app-text-muted hover:bg-app-surface-hover',
                    )}
                  >
                    R$ {v}
                  </button>
                ))}
                {tenPercentIncome > 0 && (
                  <button
                    type="button"
                    onClick={() => setMonthlyReserveGoal(tenPercentIncome)}
                    className={cn(
                      'rounded-lg border px-2.5 py-1 text-[11.5px] font-semibold transition-colors',
                      monthlyReserveGoal === tenPercentIncome
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                        : 'border-app-border text-app-text-muted hover:bg-app-surface-hover',
                    )}
                  >
                    10% da renda ({formatBRL(tenPercentIncome, false)})
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3">
              <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-500 mt-0.5" />
              <div className="text-[12px] leading-relaxed text-app-text-muted">
                {knowsEssentialExpenses && monthlyEssentialExpenses > 0 ? (
                  <>
                    Meta da sua reserva:{' '}
                    <strong className="text-app-text tabular-nums">{formatBRL(reserveTarget)}</strong>{' '}
                    ({emergencyReserveMonths} meses de contas básicas).
                  </>
                ) : (
                  <>
                    Meta inicial de partida:{' '}
                    <strong className="text-app-text tabular-nums">{formatBRL(reserveTarget)}</strong>{' '}
                    (se ajusta automaticamente conforme você anotar seus gastos).
                  </>
                )}
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-app-text-muted mb-1.5">
                Quantos meses de tranquilidade você quer na Reserva?
              </label>
              <div className="grid grid-cols-3 gap-2">
                {([3, 6, 12] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setEmergencyReserveMonths(m)}
                    className={`rounded-xl border px-3 py-2.5 text-[12.5px] font-semibold transition-colors ${
                      emergencyReserveMonths === m
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                        : 'border-app-border hover:bg-app-surface-hover'
                    }`}
                  >
                    {m} meses
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-app-text-muted mb-1">
                Qual renda mensal você sonha ter no futuro sem depender do salário?
              </label>
              <CurrencyInput
                value={desiredRetirementMonthlyIncome}
                onChange={setDesiredRetirementMonthlyIncome}
              />
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
