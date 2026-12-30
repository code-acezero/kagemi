'use client';

import { useEffect } from 'react';

const PERMIT_KEYS = ['guild_audio_permit', 'shadow_audio_permitted'] as const;

function unlockGlobalAudio() {
  if (typeof window === 'undefined') return;

  // 1. Persist permanent audio permission across visits
  try {
    for (const key of PERMIT_KEYS) {
      window.localStorage.setItem(key, 'true');
    }

    // Initialize default voice settings only if none exist (respects user mute choices)
    const rawSettings = window.localStorage.getItem('shadow_voice_settings');
    if (!rawSettings) {
      window.localStorage.setItem(
        'shadow_voice_settings',
        JSON.stringify({ pack: 'Alpha', language: 'en', enabled: true })
      );
    }
  } catch {
    // Ignore storage quota or private-mode errors
  }

  // 2. Unlock Web Audio API context silently (iOS Safari / Chrome / Firefox)
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      // 1-sample silent buffer ensures hardware audio channel stays unlocked
      const buffer = ctx.createBuffer(1, 1, 22050);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
    }
  } catch {
    // Non-fatal
  }

  // 3. Notify any listening audio/voice controllers
  try {
    window.dispatchEvent(new CustomEvent('kagemi-audio-unlocked'));
  } catch {
    // Non-fatal
  }
}

/**
 * Invisible global first-click audio permission unlocker.
 * Replaces the legacy blocking "Guild Needs Access to Play Audio" modal.
 */
export default function WelcomeModal() {
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const alreadyGranted = (() => {
      try {
        return PERMIT_KEYS.every((k) => window.localStorage.getItem(k) === 'true');
      } catch {
        return false;
      }
    })();

    // Ensure Web Audio still gets resumed on first gesture per tab (browser autoplay policy)
    let unlockedThisTab = false;

    const cleanup = () => {
      window.removeEventListener('pointerdown', handleGesture, { capture: true });
      window.removeEventListener('touchstart', handleGesture, { capture: true });
      window.removeEventListener('keydown', handleGesture, { capture: true });
    };

    const handleGesture = () => {
      if (unlockedThisTab) return;
      unlockedThisTab = true;
      unlockGlobalAudio();
      cleanup();
    };

    if (alreadyGranted) {
      // Quietly resume Web Audio on first interaction without blocking UI
      window.addEventListener('pointerdown', handleGesture, { capture: true, passive: true });
      window.addEventListener('touchstart', handleGesture, { capture: true, passive: true });
      window.addEventListener('keydown', handleGesture, { capture: true, passive: true });
      return cleanup;
    }

    window.addEventListener('pointerdown', handleGesture, { capture: true, passive: true });
    window.addEventListener('touchstart', handleGesture, { capture: true, passive: true });
    window.addEventListener('keydown', handleGesture, { capture: true, passive: true });
    return cleanup;
  }, []);

  return null;
}
