import { useState } from 'react';
import { ArrowRight, ArrowLeft, Sparkles, ShieldCheck, Wallet } from 'lucide-react';
import { useAppStore } from '@/stores/useAppStore';
import { Modal } from '@/components/ui/Modal';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { formatBRL } from '@/engine';

interface QuickOnboardingModalProps {
  open: boolean;
  onClose: () => void;
}

export function QuickOnboardingModal({ open, onClose }: QuickOnboardingModalProps) {
  const completeQuickOnboarding = useAppStore((s) => s.completeQuickOnboarding);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [displayName, setDisplayName] = useState('');
  const [operationalBalance, setOperationalBalance] = useState(0);
  const [emergencyReserveBalance, setEmergencyReserveBalance] = useState(0);
  const [monthlyNetIncome, setMonthlyNetIncome] = useState(0);
  const [monthlyEssentialExpenses, setMonthlyEssentialExpenses] = useState(0);
  const [emergencyReserveMonths, setEmergencyReserveMonths] = useState<3 | 6 | 12>(6);
  const [desiredRetirementMonthlyIncome, setDesiredRetirementMonthlyIncome] = useState(8000);
  const [saving, setSaving] = useState(false);

  const handleFinish = async () => {
    setSaving(true);
    try {
      await completeQuickOnboarding({
        displayName: displayName.trim() || 'Você',
        operationalBalance,
        emergencyReserveBalance,
        monthlyNetIncome,
        monthlyEssentialExpenses,
        emergencyReserveMonths,
        desiredRetirementMonthlyIncome,
      });
      setStep(1);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const reserveTarget = monthlyEssentialExpenses * emergencyReserveMonths;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Configuração rápida (1 minuto)"
      subtitle={`Passo ${step} de 3 — tudo pode ser alterado depois sem perder nada.`}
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
                Vamos criar suas contas principais automaticamente para separar o dinheiro do dia a dia da sua segurança.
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
            <div>
              <label className="block text-[12px] font-medium text-app-text-muted mb-1">
                Quanto você tem disponível hoje na conta do dia a dia?
              </label>
              <CurrencyInput value={operationalBalance} onChange={setOperationalBalance} />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-app-text-muted mb-1">
                Quanto já tem guardado para emergências? (pode deixar zero)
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
              Com esses dois valores aproximados já conseguimos calcular sua reserva ideal e projetar os próximos meses automaticamente.
            </p>
            <div>
              <label className="block text-[12px] font-medium text-app-text-muted mb-1">
                Quanto entra líquido na sua conta por mês (em média)?
              </label>
              <CurrencyInput value={monthlyNetIncome} onChange={setMonthlyNetIncome} />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-app-text-muted mb-1">
                Quanto você precisa para pagar suas contas básicas todo mês?
              </label>
              <CurrencyInput
                value={monthlyEssentialExpenses}
                onChange={setMonthlyEssentialExpenses}
              />
              <p className="mt-1 text-[11px] text-app-text-subtle">
                Ex.: moradia, mercado, transporte, saúde e contas fixas essenciais.
              </p>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-xl border border-cyan-500/20 bg-cyan-500/5 p-3">
              <ShieldCheck className="h-5 w-5 shrink-0 text-cyan-500 mt-0.5" />
              <div className="text-[12.5px] leading-relaxed text-app-text-muted">
                Sua meta de reserva de emergência será{' '}
                <strong className="text-app-text tabular-nums">{formatBRL(reserveTarget)}</strong>{' '}
                (guardada separada do dinheiro de longo prazo).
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
