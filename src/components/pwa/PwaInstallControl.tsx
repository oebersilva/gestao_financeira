import { useState } from 'react';
import {
  Download,
  Share,
  PlusSquare,
  Smartphone,
  Copy,
  Check,
  AlertTriangle,
  X,
} from 'lucide-react';
import { usePwaInstall } from '@/hooks/usePwaInstall';

interface PwaInstallControlProps {
  variant: 'auth' | 'topbar' | 'drawer';
  onAction?: () => void;
}

export function PwaInstallControl({ variant, onAction }: PwaInstallControlProps) {
  const { isIOS, isIOSInApp, canNativePrompt, canShowInstall, promptNativeInstall } =
    usePwaInstall();
  const [modalOpen, setModalOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!canShowInstall) return null;

  const handleClick = async () => {
    if (canNativePrompt) {
      await promptNativeInstall();
      onAction?.();
      return;
    }
    setModalOpen(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  const handleClose = () => {
    setModalOpen(false);
    setCopied(false);
    onAction?.();
  };

  return (
    <>
      {variant === 'auth' && (
        <button
          type="button"
          onClick={() => void handleClick()}
          className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 py-2.5 text-[12.5px] font-semibold text-emerald-700 dark:text-emerald-300 transition-colors"
        >
          <Download className="h-4 w-4" />
          {isIOS ? 'Instalar no iPhone' : 'Instalar app no celular'}
        </button>
      )}

      {variant === 'topbar' && (
        <button
          type="button"
          onClick={() => void handleClick()}
          title={isIOS ? 'Instalar no iPhone' : 'Instalar aplicativo'}
          aria-label={isIOS ? 'Instalar no iPhone' : 'Instalar aplicativo'}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-2.5 text-[11.5px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition-colors"
        >
          <Download className="h-4 w-4 shrink-0" />
          <span className="hidden sm:inline">Instalar</span>
        </button>
      )}

      {variant === 'drawer' && (
        <button
          type="button"
          onClick={() => void handleClick()}
          className="w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] font-medium transition-colors border border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
        >
          <Download className="h-[18px] w-[18px] shrink-0" />
          <span>Instalar aplicativo</span>
        </button>
      )}

      {modalOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-ios-install-title"
        >
          <div
            className="absolute inset-0 bg-slate-950/75 backdrop-blur-[2px]"
            onClick={handleClose}
          />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-app-border bg-app-surface p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-500">
                  <Smartphone className="h-5 w-5" />
                </div>
                <div>
                  <h2
                    id="pwa-ios-install-title"
                    className="text-[15.5px] font-bold text-app-text"
                  >
                    Instalar aplicativo no iPhone
                  </h2>
                  <p className="text-[11.5px] text-app-text-muted">
                    A Apple exige a instalação manual pelo menu do navegador.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Fechar"
                className="rounded-lg p-1.5 text-app-text-muted hover:bg-app-surface-hover hover:text-app-text"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </div>

            {isIOSInApp && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/12 p-3.5 space-y-2.5 text-[12px] text-amber-800 dark:text-amber-200">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-500" />
                  <span>
                    Você abriu este link dentro de outro app (ex.: WhatsApp ou Instagram).
                    Esses navegadores internos não permitem instalar o aplicativo — abra
                    no <strong>Safari</strong>.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyUrl()}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 px-3 py-2 text-[12px] font-semibold text-slate-950 transition-colors"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Link copiado!' : 'Copiar link para abrir no Safari'}
                </button>
              </div>
            )}

            <ol className="space-y-3 text-[12.5px] text-app-text">
              <li className="flex items-start gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-[11.5px] font-bold text-emerald-600 dark:text-emerald-400">
                  1
                </span>
                <span className="pt-0.5">
                  Abra este site no <strong>Safari</strong> (ou Chrome no iPhone).
                </span>
              </li>
              <li className="flex items-start gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-[11.5px] font-bold text-emerald-600 dark:text-emerald-400">
                  2
                </span>
                <span className="pt-0.5">
                  Toque no botão{' '}
                  <strong className="inline-flex items-center gap-1 align-middle">
                    <Share className="h-3.5 w-3.5 text-sky-500" /> Compartilhar
                  </strong>{' '}
                  (quadrado com seta para cima na barra do navegador).
                </span>
              </li>
              <li className="flex items-start gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-[11.5px] font-bold text-emerald-600 dark:text-emerald-400">
                  3
                </span>
                <span className="pt-0.5">
                  Role para baixo e toque em{' '}
                  <strong className="inline-flex items-center gap-1 align-middle">
                    <PlusSquare className="h-3.5 w-3.5 text-emerald-500" /> Adicionar à Tela de Início
                  </strong>
                  .
                </span>
              </li>
              <li className="flex items-start gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-[11.5px] font-bold text-emerald-600 dark:text-emerald-400">
                  4
                </span>
                <span className="pt-0.5">
                  Toque em <strong>&ldquo;Adicionar&rdquo;</strong> no canto superior direito — o app
                  aparecerá na tela inicial como aplicativo nativo.
                </span>
              </li>
            </ol>

            <button
              type="button"
              onClick={handleClose}
              className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 py-2.5 text-[13px] font-semibold text-white transition-colors"
            >
              Entendi
            </button>
          </div>
        </div>
      )}
    </>
  );
}
