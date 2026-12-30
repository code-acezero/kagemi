'use client';

import React, { useId, memo } from 'react';
import { cn } from '@/lib/utils';

export interface AscendingOmniPlayerLoaderProps {
  /** Optional custom status text; defaults to "Loading stream..." */
  text?: string;
  className?: string;
  /** When true, renders a translucent backdrop suitable for live buffering */
  transparent?: boolean;
  /** Optional accent color override (still morphs smoothly crimson → rose → purple → crimson) */
  accentColor?: string;
}

/**
 * KagemiPlayerLoader (exported as AscendingOmniPlayerLoader for full compatibility)
 *   - Restores the frosted jewel Yin-Yang logo from ShadowLogo (specular dome, rim bevel, glossy dots)
 *   - Logo stays steady in scale (does NOT pulse/beat itself)
 *   - Slow → fast → slow rotation cycle (7.2s master = 3 × 2.4s beats, 120° per beat)
 *   - Subtle low-radius water-ripple energy emission fires on every fast rotation surge
 *   - Seamless smooth accent color fusion across logo & ripples (Crimson → Magenta-Rose → Royal Purple)
 *   - Pure GPU-composited transforms & opacity (zero Canvas 2D / zero CSS blur filters)
 */
export const AscendingOmniPlayerLoader = memo(({
  text = 'Loading stream...',
  className,
  transparent = false,
}: AscendingOmniPlayerLoaderProps) => {
  const rawId = useId();
  const id = rawId.replace(/:/g, '_');

  return (
    <div
      className={cn(
        'relative flex h-full w-full flex-col items-center justify-center overflow-hidden select-none font-sans',
        transparent ? 'bg-transparent' : 'bg-[#070709]/[0.92]',
        className
      )}
    >
      <style>{`
        /*
         * Master 7.2s cycle (3 beats × 2.4s each):
         *   Each beat runs slow → fast → slow across 120°:
         *     0%–26% of beat: slow wind-up   (+12°)
         *    26%–54% of beat: fast surge     (+96°)  <-- triggers subtle ripple emission
         *    54%–100% of beat: slow settle   (+12°)
         */
        @keyframes kagemi-yy-surge {
          0%     { transform: rotate(0deg); }
          8.6%   { transform: rotate(12deg); }
          18%    { transform: rotate(108deg); }
          33.33% { transform: rotate(120deg); }
          42%    { transform: rotate(132deg); }
          51.33% { transform: rotate(228deg); }
          66.67% { transform: rotate(240deg); }
          75.33% { transform: rotate(252deg); }
          84.67% { transform: rotate(348deg); }
          100%   { transform: rotate(360deg); }
        }
        /* Subtle low-radius water-ripple energy emission synced to each 2.4s fast surge */
        @keyframes kagemi-ripple-subtle {
          0% {
            transform: scale(0.38);
            opacity: 0;
          }
          18% {
            opacity: 0.42;
          }
          58% {
            opacity: 0.16;
          }
          100% {
            transform: scale(1.22);
            opacity: 0;
          }
        }
        @keyframes kagemi-ripple-echo {
          0% {
            transform: scale(0.36);
            opacity: 0;
          }
          22% {
            opacity: 0.24;
          }
          65% {
            opacity: 0.09;
          }
          100% {
            transform: scale(1.12);
            opacity: 0;
          }
        }
        /* Seamless smooth 7.2s accent color fusion: Crimson → Rose-Magenta → Royal Purple → Crimson */
        @keyframes kagemi-fuse-crimson {
          0%   { opacity: 1; }
          35%  { opacity: 0; }
          68%  { opacity: 0; }
          100% { opacity: 1; }
        }
        @keyframes kagemi-fuse-rose {
          0%   { opacity: 0; }
          35%  { opacity: 1; }
          68%  { opacity: 0; }
          100% { opacity: 0; }
        }
        @keyframes kagemi-fuse-purple {
          0%   { opacity: 0; }
          35%  { opacity: 0; }
          68%  { opacity: 1; }
          100% { opacity: 0; }
        }
        .kagemi-ripple-wrap {
          position: absolute;
          inset: 0;
          border-radius: 9999px;
          pointer-events: none;
          will-change: transform, opacity;
        }
        .kagemi-ripple-layer {
          position: absolute;
          inset: 0;
          border-radius: 9999px;
          will-change: opacity;
        }
        @media (prefers-reduced-motion: reduce) {
          .kagemi-yy-surge,
          .kagemi-ripple-wrap,
          .kagemi-ripple-layer,
          .kagemi-aura-layer {
            animation: none !important;
          }
          .kagemi-ripple-wrap {
            opacity: 0.18 !important;
          }
        }
      `}</style>

      {/* Frosted Jewel SVG Gradients (matching ShadowLogo.tsx) */}
      <svg className="pointer-events-none absolute h-0 w-0" aria-hidden="true">
        <defs>
          <linearGradient id={`kagemi_white_${id}`} x1="12%" y1="4%" x2="88%" y2="96%">
            <stop offset="0%" stopColor="#fffaf0" stopOpacity="0.98" />
            <stop offset="48%" stopColor="#f3e6cc" stopOpacity="0.94" />
            <stop offset="100%" stopColor="#e2cfa8" stopOpacity="0.9">
              <animate
                attributeName="stop-color"
                values="#e2cfa8;#ccfbf1;#e7dcbf;#e2cfa8"
                keyTimes="0;0.35;0.68;1"
                dur="7.2s"
                repeatCount="indefinite"
              />
            </stop>
          </linearGradient>

          <linearGradient id={`kagemi_accent_${id}`} x1="8%" y1="0%" x2="92%" y2="100%">
            <stop offset="0%" stopColor="#5eead4">
              <animate
                attributeName="stop-color"
                values="#5eead4;#2dd4bf;#6ee7b7;#5eead4"
                keyTimes="0;0.35;0.68;1"
                dur="7.2s"
                repeatCount="indefinite"
              />
            </stop>
            <stop offset="48%" stopColor="#14b8a6">
              <animate
                attributeName="stop-color"
                values="#14b8a6;#0d9488;#10b981;#14b8a6"
                keyTimes="0;0.35;0.68;1"
                dur="7.2s"
                repeatCount="indefinite"
              />
            </stop>
            <stop offset="100%" stopColor="#115e59">
              <animate
                attributeName="stop-color"
                values="#115e59;#134e4a;#0f766e;#115e59"
                keyTimes="0;0.35;0.68;1"
                dur="7.2s"
                repeatCount="indefinite"
              />
            </stop>
          </linearGradient>

          <radialGradient id={`kagemi_inner_${id}`} cx="36%" cy="28%" r="72%">
            <stop offset="0%" stopColor="#fffaf0" stopOpacity="0.32" />
            <stop offset="45%" stopColor="#f3e6cc" stopOpacity="0.09" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>

          <linearGradient id={`kagemi_spec_${id}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#fffaf0" stopOpacity="0.54" />
            <stop offset="48%" stopColor="#f3e6cc" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>

          <linearGradient id={`kagemi_rim_${id}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fffaf0" stopOpacity="0.96" />
            <stop offset="50%" stopColor="#2dd4bf" stopOpacity="0.9">
              <animate
                attributeName="stop-color"
                values="#2dd4bf;#14b8a6;#5eead4;#2dd4bf"
                keyTimes="0;0.35;0.68;1"
                dur="7.2s"
                repeatCount="indefinite"
              />
            </stop>
            <stop offset="100%" stopColor="#f3e6cc" stopOpacity="0.78" />
          </linearGradient>
        </defs>
      </svg>

      {/* Soft seamless ambient color fusion behind the stage */}
      {!transparent && (
        <div aria-hidden="true" className="pointer-events-none absolute h-[340px] w-[340px]">
          <div
            className="kagemi-aura-layer absolute inset-0 rounded-full will-change-[opacity]"
            style={{
              background:
                'radial-gradient(circle, rgba(45,212,191,0.2) 0%, rgba(15,118,110,0.08) 42%, rgba(0,0,0,0) 72%)',
              animation: 'kagemi-fuse-crimson 7.2s ease-in-out infinite',
            }}
          />
          <div
            className="kagemi-aura-layer absolute inset-0 rounded-full will-change-[opacity]"
            style={{
              background:
                'radial-gradient(circle, rgba(20,184,166,0.2) 0%, rgba(17,94,89,0.08) 42%, rgba(0,0,0,0) 72%)',
              animation: 'kagemi-fuse-rose 7.2s ease-in-out infinite',
            }}
          />
          <div
            className="kagemi-aura-layer absolute inset-0 rounded-full will-change-[opacity]"
            style={{
              background:
                'radial-gradient(circle, rgba(243,230,204,0.18) 0%, rgba(94,234,212,0.09) 42%, rgba(0,0,0,0) 72%)',
              animation: 'kagemi-fuse-purple 7.2s ease-in-out infinite',
            }}
          />
        </div>
      )}

      {/* Compact Stage: Subtle Low-Radius Water Ripples + Steady Frosted Jewel Yin-Yang */}
      <div className="relative z-10 flex flex-col items-center justify-center">
        <div className="relative flex h-[156px] w-[156px] items-center justify-center">
          {/* Primary subtle ripple — emits right as the fast rotation surge hits (0.62s) */}
          <div
            aria-hidden="true"
            className="kagemi-ripple-wrap"
            style={{
              animation:
                'kagemi-ripple-subtle 2.4s cubic-bezier(0.22, 0.61, 0.36, 1) 0.62s infinite both',
            }}
          >
            <div
              className="kagemi-ripple-layer"
              style={{
                background:
                  'radial-gradient(circle, rgba(45,212,191,0) 40%, rgba(45,212,191,0.14) 58%, rgba(94,234,212,0.34) 68%, rgba(255,250,240,0.16) 72%, rgba(15,118,110,0.08) 79%, rgba(0,0,0,0) 90%)',
                animation: 'kagemi-fuse-crimson 7.2s ease-in-out infinite',
              }}
            />
            <div
              className="kagemi-ripple-layer"
              style={{
                background:
                  'radial-gradient(circle, rgba(20,184,166,0) 40%, rgba(20,184,166,0.14) 58%, rgba(45,212,191,0.32) 68%, rgba(243,230,204,0.14) 72%, rgba(17,94,89,0.08) 79%, rgba(0,0,0,0) 90%)',
                animation: 'kagemi-fuse-rose 7.2s ease-in-out infinite',
              }}
            />
            <div
              className="kagemi-ripple-layer"
              style={{
                background:
                  'radial-gradient(circle, rgba(110,231,183,0) 40%, rgba(110,231,183,0.12) 58%, rgba(243,230,204,0.28) 68%, rgba(255,250,240,0.14) 72%, rgba(20,184,166,0.08) 79%, rgba(0,0,0,0) 90%)',
                animation: 'kagemi-fuse-purple 7.2s ease-in-out infinite',
              }}
            />
          </div>

          {/* Soft echo ripple — trails delicately behind the primary wave */}
          <div
            aria-hidden="true"
            className="kagemi-ripple-wrap"
            style={{
              animation:
                'kagemi-ripple-echo 2.4s cubic-bezier(0.22, 0.61, 0.36, 1) 0.9s infinite both',
            }}
          >
            <div
              className="kagemi-ripple-layer"
              style={{
                background:
                  'radial-gradient(circle, rgba(45,212,191,0) 42%, rgba(94,234,212,0.2) 68%, rgba(15,118,110,0.06) 78%, rgba(0,0,0,0) 90%)',
                animation: 'kagemi-fuse-crimson 7.2s ease-in-out infinite',
              }}
            />
            <div
              className="kagemi-ripple-layer"
              style={{
                background:
                  'radial-gradient(circle, rgba(20,184,166,0) 42%, rgba(45,212,191,0.2) 68%, rgba(17,94,89,0.06) 78%, rgba(0,0,0,0) 90%)',
                animation: 'kagemi-fuse-rose 7.2s ease-in-out infinite',
              }}
            />
            <div
              className="kagemi-ripple-layer"
              style={{
                background:
                  'radial-gradient(circle, rgba(243,230,204,0) 42%, rgba(110,231,183,0.2) 68%, rgba(20,184,166,0.06) 78%, rgba(0,0,0,0) 90%)',
                animation: 'kagemi-fuse-purple 7.2s ease-in-out infinite',
              }}
            />
          </div>

          {/* Steady Frosted Jewel Yin-Yang (rotates slow → fast → slow, NO self-scaling beat) */}
          <div className="relative z-10 flex h-[60px] w-[60px] items-center justify-center">
            <div
              className="kagemi-yy-surge h-full w-full transform-gpu will-change-transform"
              style={{ animation: 'kagemi-yy-surge 7.2s ease-in-out infinite' }}
            >
              <svg viewBox="0 0 32 32" className="h-full w-full overflow-visible">
                <path
                  d="M16 30 C23.732 30 30 23.732 30 16 S23.732 2 16 2 C12.134 2 8.634 3.567 6.1 6.1 A13.96 13.96 0 0 0 2 16 c0 7.732 6.268 14 14 14 Z"
                  fill={`url(#kagemi_white_${id})`}
                />
                <path
                  d="M16 2 A14 14 0 0 0 16 30 A7 7 0 0 1 16 16 A7 7 0 0 0 16 2 Z"
                  fill={`url(#kagemi_accent_${id})`}
                />
                <circle cx="16" cy="16" r="13.8" fill={`url(#kagemi_inner_${id})`} pointerEvents="none" />
                <circle cx="16" cy="9" r="2.45" fill={`url(#kagemi_white_${id})`} />
                <circle cx="15.15" cy="8.15" r="0.8" fill="#ffffff" />
                <circle cx="16" cy="23" r="2.45" fill={`url(#kagemi_accent_${id})`} />
                <circle cx="15.15" cy="22.15" r="0.8" fill="#ffffff" opacity="0.72" />
                <ellipse cx="16" cy="10.2" rx="9.8" ry="5.4" fill={`url(#kagemi_spec_${id})`} pointerEvents="none" />
                <circle cx="16" cy="16" r="13.1" fill="none" stroke="#ffffff" strokeOpacity="0.28" strokeWidth="0.75" />
                <circle cx="16" cy="16" r="14" fill="none" stroke={`url(#kagemi_rim_${id})`} strokeWidth="1.25" />
              </svg>
            </div>
          </div>
        </div>

        {/* Clean rounded Fredoka status label */}
        <span
          className={cn(
            'relative z-10 mt-1 text-[14px] sm:text-[15px] font-semibold leading-none tracking-tight text-white/95',
            transparent && 'rounded-full bg-black/[0.45] px-4 py-1.5 backdrop-blur-xl'
          )}
        >
          {text}
        </span>
      </div>
    </div>
  );
});

AscendingOmniPlayerLoader.displayName = 'AscendingOmniPlayerLoader';

export const KagemiPlayerLoader = AscendingOmniPlayerLoader;
export default AscendingOmniPlayerLoader;
