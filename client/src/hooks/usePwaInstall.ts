import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const mq = typeof window.matchMedia === 'function' ? window.matchMedia('(display-mode: standalone)') : null;
  const iosStandalone = Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
  return Boolean(mq?.matches || iosStandalone);
}

function detectIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIPhonePadPod = /iPhone|iPad|iPod/i.test(ua);
  const isIpadOs = navigator.platform === 'MacIntel' && (navigator.maxTouchPoints ?? 0) > 1;
  return isIPhonePadPod || isIpadOs;
}

// Module-level store so beforeinstallprompt is captured even before login/AppShell mounts
let cachedPrompt: BeforeInstallPromptEvent | null = null;
let cachedInstalled = detectStandalone();
const listeners = new Set<() => void>();
let initialized = false;

function notify() {
  for (const fn of listeners) fn();
}

export function initPwaInstallListener(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  cachedInstalled = detectStandalone();

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    cachedPrompt = e as BeforeInstallPromptEvent;
    notify();
  });

  window.addEventListener('appinstalled', () => {
    cachedInstalled = true;
    cachedPrompt = null;
    notify();
  });
}

initPwaInstallListener();

export function usePwaInstall() {
  const [, setTick] = useState(0);
  const [isIos] = useState<boolean>(detectIos);

  useEffect(() => {
    initPwaInstallListener();
    const bump = () => setTick((t) => t + 1);
    listeners.add(bump);
    return () => {
      listeners.delete(bump);
    };
  }, []);

  const promptInstall = async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    if (!cachedPrompt) return 'unavailable';
    try {
      await cachedPrompt.prompt();
      const choice = await cachedPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        cachedInstalled = true;
      }
      cachedPrompt = null;
      notify();
      return choice.outcome;
    } catch {
      return 'unavailable';
    }
  };

  return {
    isInstalled: cachedInstalled,
    canNativePrompt: Boolean(cachedPrompt),
    isIos,
    promptInstall
  };
}
