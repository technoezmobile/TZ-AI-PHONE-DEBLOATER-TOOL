import React, { useEffect, useRef, useState } from 'react';
// @ts-expect-error Bundled JS WebGL2 liquid-glass engine ported from TZ Automation Studio
import { mountLiquidGlassEngine } from '../fx/public-liquid-glass.js';

interface LiquidGlassLoaderProps {
  theme: 'dark' | 'light';
  reduceMotion: boolean;
}

/**
 * Cloned WebGL2 Liquid-Glass TZ monogram intro loader from TZ Automation Studio,
 * re-tinted to TZ AI Debloater Tool's Liquid Teal + Cyan + Obsidian Graphite palette.
 * Strictly pointer-events: none and capped with a hard dismiss timer so it never blocks UI.
 */
export const LiquidGlassLoader: React.FC<LiquidGlassLoaderProps> = ({ theme, reduceMotion }) => {
  const overlayRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [phase, setPhase] = useState<'visible' | 'fading' | 'gone'>(() => {
    if (typeof window === 'undefined') return 'gone';
    if (reduceMotion) return 'gone';
    const sysReduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    return sysReduce ? 'gone' : 'visible';
  });

  useEffect(() => {
    if (phase !== 'visible') return;
    const overlay = overlayRef.current;
    const canvas = canvasRef.current;
    if (!overlay || !canvas) {
      setPhase('gone');
      return;
    }

    let cancelled = false;
    let engine: { dispose?: () => void } | null = null;
    let fadeTimer = 0;

    const dismiss = () => {
      if (cancelled) return;
      setPhase('fading');
      fadeTimer = window.setTimeout(() => {
        if (!cancelled) setPhase('gone');
      }, 340);
    };

    const hardTimer = window.setTimeout(dismiss, 1450);

    try {
      engine = mountLiquidGlassEngine(overlay, canvas, {
        look: theme === 'light' ? 'light' : 'dark',
        speed: 3.1,
        alwaysVisible: true,
        settleHoldMs: 90,
        onFirstFrame: () => {
          overlay.setAttribute('data-ready', 'true');
        },
        onComplete: () => {
          window.clearTimeout(hardTimer);
          dismiss();
        },
        onFailure: () => {
          window.clearTimeout(hardTimer);
          dismiss();
        },
      });
    } catch {
      window.clearTimeout(hardTimer);
      dismiss();
    }

    return () => {
      cancelled = true;
      window.clearTimeout(hardTimer);
      window.clearTimeout(fadeTimer);
      engine?.dispose?.();
    };
  }, [phase, theme]);

  if (phase === 'gone') return null;

  return (
    <div
      ref={overlayRef}
      className={`tzd-lg-loader ${phase === 'fading' ? 'is-fading' : ''}`}
      aria-hidden="true"
    >
      <div className="tzd-lg-loader-mark">
        <svg viewBox="0 0 96 96" width="84" height="84" aria-hidden="true">
          <path fill="currentColor" d="M18 24H64L56 34H45V51L34 60V34H18Z" />
          <path fill="#2dd4bf" d="M53 41H78V50L56 70H78V80H39V71L62 51H45Z" />
        </svg>
      </div>
      <canvas ref={canvasRef} className="tzd-lg-loader-canvas" />
    </div>
  );
};
