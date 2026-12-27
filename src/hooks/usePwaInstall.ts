import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface PwaPlatformInfo {
  isStandalone: boolean;
  isIOS: boolean;
  isIOSSafari: boolean;
  isIOSChrome: boolean;
  isIOSInApp: boolean;
}

export function detectPwaPlatform(
  userAgent: string,
  platform: string,
  maxTouchPoints: number,
  isStandalone: boolean,
): PwaPlatformInfo {
  const ua = userAgent || '';
  const isIOS =
    /iphone|ipad|ipod/i.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1);
  const isIOSChrome = isIOS && /crios/i.test(ua);
  const isIOSSafari =
    isIOS &&
    /safari/i.test(ua) &&
    !/crios|fxios|edgios|opios|fban|fbav|instagram|whatsapp|line|micromessenger|gsa/i.test(ua);
  const isIOSInApp = isIOS && !isIOSSafari && !isIOSChrome;

  return {
    isStandalone,
    isIOS,
    isIOSSafari,
    isIOSChrome,
    isIOSInApp,
  };
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
const promptListeners = new Set<() => void>();

function notifyPromptListeners() {
  promptListeners.forEach((listener) => listener());
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notifyPromptListeners();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    notifyPromptListeners();
  });
}

function getStandaloneState(): boolean {
  if (typeof window === 'undefined') return false;
  const mediaStandalone = window.matchMedia?.('(display-mode: standalone)').matches ?? false;
  const navigatorStandalone = Boolean(
    (window.navigator as Navigator & { standalone?: boolean }).standalone,
  );
  return mediaStandalone || navigatorStandalone;
}

export function usePwaInstall() {
  const [hasPrompt, setHasPrompt] = useState(() => Boolean(deferredPrompt));
  const [isStandalone, setIsStandalone] = useState(() => getStandaloneState());

  useEffect(() => {
    const syncPrompt = () => setHasPrompt(Boolean(deferredPrompt));
    promptListeners.add(syncPrompt);
    syncPrompt();

    const mql = window.matchMedia?.('(display-mode: standalone)');
    const syncStandalone = () => setIsStandalone(getStandaloneState());
    mql?.addEventListener?.('change', syncStandalone);

    const onInstalled = () => setIsStandalone(true);
    window.addEventListener('appinstalled', onInstalled);

    return () => {
      promptListeners.delete(syncPrompt);
      mql?.removeEventListener?.('change', syncStandalone);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const platformInfo =
    typeof navigator !== 'undefined'
      ? detectPwaPlatform(
          navigator.userAgent,
          navigator.platform,
          navigator.maxTouchPoints ?? 0,
          isStandalone,
        )
      : {
          isStandalone,
          isIOS: false,
          isIOSSafari: false,
          isIOSChrome: false,
          isIOSInApp: false,
        };

  const canNativePrompt = !isStandalone && hasPrompt;
  const canShowInstall = !isStandalone && (canNativePrompt || platformInfo.isIOS);

  const promptNativeInstall = async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    if (!deferredPrompt) return 'unavailable';
    const promptEvent = deferredPrompt;
    deferredPrompt = null;
    notifyPromptListeners();
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      return choice.outcome;
    } catch {
      return 'dismissed';
    }
  };

  return {
    ...platformInfo,
    canNativePrompt,
    canShowInstall,
    promptNativeInstall,
  };
}
