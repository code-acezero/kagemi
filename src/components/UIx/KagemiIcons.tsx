'use client';

import React from 'react';

export type KagemiIconName =
  | 'home'
  | 'manga'
  | 'explore'
  | 'social'
  | 'schedule'
  | 'shorts'
  | 'cinema'
  | 'bell'
  | 'search'
  | 'close'
  | 'check'
  | 'check-all'
  | 'trash'
  | 'gift'
  | 'arrow-up-right'
  | 'user'
  | 'bookmark'
  | 'settings'
  | 'shield'
  | 'log-out'
  | 'log-in'
  | 'pet'
  | 'tv'
  | 'message'
  | 'alert'
  | 'play'
  | 'pause'
  | 'plus'
  | 'sliders'
  | 'flame'
  | 'star'
  | 'clock'
  | 'calendar'
  | 'tag'
  | 'volume'
  | 'volume-off'
  | 'palette'
  | 'bolt'
  | 'fingerprint'
  | 'layers'
  | 'smartphone'
  | 'mic'
  | 'paw'
  | 'globe'
  | 'storage'
  | 'guide'
  | 'menu'
  | 'sidebar-close'
  | 'sidebar-open'
  | 'moon'
  | 'sun'
  | 'refresh'
  | 'download'
  | 'upload'
  | 'key'
  | 'chevron-up'
  | 'chevron-left'
  | 'chevron-down'
  | 'minus'
  | 'badge-check'
  | 'sort-az'
  | 'scan'
  | 'dice'
  | 'crop'
  | 'arrow-right'
  | 'chevron-right'
  | 'activity'
  | 'grid'
  | 'rotate-ccw'
  | 'camera'
  | 'cc'
  | 'pip'
  | 'fullscreen'
  | 'exit-fullscreen'
  | 'heart'
  | 'repeat'
  | 'send'
  | 'anime'
  | 'lock'
  | 'watch-party'
  | 'coin'
  | 'crown'
  | 'compose'
  | 'all-items'
  | 'continue-play'
  | 'status-watching'
  | 'more-dots'
  | 'status-completed'
  | 'status-paused'
  | 'status-dropped'
  | 'gamepad'
  | 'game';

export interface KagemiIconProps {
  name: KagemiIconName;
  size?: number;
  active?: boolean;
  /** Color used for negative-space cutouts when `active` is true */
  cutoutColor?: string;
  className?: string;
  strokeWidth?: number;
}

/**
 * Kagemi Custom Puffed Rounded Icon Pack (iOS / One UI 8 plush geometry).
 *
 * - Inactive: soft rounded strokes with a gentle translucent cushion fill.
 * - Active: solid plump silhouette with crisp negative-space cutouts.
 * - Strictly zero sparkle icons; every distinct UI action has a unique glyph.
 */
export function KagemiIcon({
  name,
  size = 22,
  active = false,
  cutoutColor = '#ffffff',
  className,
  strokeWidth,
}: KagemiIconProps) {
  const fillSoft = 'currentColor';
  const softOpacity = active ? 1 : 0.16;
  const sw = active ? 0 : strokeWidth ?? 2.15;

  const common = {
    width: size,
    height: size,
    viewBox: '0 0 28 28',
    fill: 'none' as const,
    className,
    'aria-hidden': true as const,
  };

  switch (name) {
    case 'home':
      return (
        <svg {...common}>
          <path
            d="M5.2 12.6C4.4 13.3 4.9 14.6 6 14.6H6.5V20.8C6.5 22.8 8.1 24.4 10.1 24.4H17.9C19.9 24.4 21.5 22.8 21.5 20.8V14.6H22C23.1 14.6 23.6 13.3 22.8 12.6L15.8 6C14.8 5.1 13.2 5.1 12.2 6L5.2 12.6Z"
            fill={fillSoft}
            fillOpacity={softOpacity}
            stroke="currentColor"
            strokeWidth={sw}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {active && (
            <rect x="11.6" y="16.4" width="4.8" height="8" rx="2.4" fill={cutoutColor} />
          )}
        </svg>
      );

    case 'manga':
      return (
        <svg {...common}>
          {active ? (
            /* Solid plump open book with TRUE transparent spine cutout */
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M4.2 8.2C4.2 6.8 5.3 5.7 6.7 5.8C9.2 5.9 11.7 6.7 13.4 8C13.8 8.3 14.2 8.3 14.6 8C16.3 6.7 18.8 5.9 21.3 5.8C22.7 5.7 23.8 6.8 23.8 8.2V19.6C23.8 21 22.7 22.1 21.3 22.1C18.9 22.2 16.5 22.8 14.7 23.9C14.3 24.2 13.7 24.2 13.3 23.9C11.5 22.8 9.1 22.2 6.7 22.1C5.3 22.1 4.2 21 4.2 19.6V8.2ZM13 9.4A1 1 0 0 1 15 9.4V20.6A1 1 0 0 1 13 20.6V9.4Z"
              fill="currentColor"
            />
          ) : (
            <>
              <path
                d="M4.2 8.2C4.2 6.8 5.3 5.7 6.7 5.8C9.2 5.9 11.7 6.7 13.4 8C13.8 8.3 14.2 8.3 14.6 8C16.3 6.7 18.8 5.9 21.3 5.8C22.7 5.7 23.8 6.8 23.8 8.2V19.6C23.8 21 22.7 22.1 21.3 22.1C18.9 22.2 16.5 22.8 14.7 23.9C14.3 24.2 13.7 24.2 13.3 23.9C11.5 22.8 9.1 22.2 6.7 22.1C5.3 22.1 4.2 21 4.2 19.6V8.2Z"
                fill={fillSoft}
                fillOpacity={softOpacity}
                stroke="currentColor"
                strokeWidth={sw}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              <path d="M14 8.5V22.5" stroke="currentColor" strokeWidth="2.0" strokeLinecap="round" />
            </>
          )}
        </svg>
      );

    case 'explore':
    case 'search':
      return (
        <svg {...common}>
          {active ? (
            <>
              <path
                fillRule="evenodd"
                clipRule="evenodd"
                d="M12.8 4.4A8.4 8.4 0 1 1 12.8 21.2A8.4 8.4 0 1 1 12.8 4.4ZM12.8 8.3A4.5 4.5 0 1 0 12.8 17.3A4.5 4.5 0 1 0 12.8 8.3Z"
                fill="currentColor"
              />
              <path
                d="M18.9 18.9L23.2 23.2"
                stroke="currentColor"
                strokeWidth="3.6"
                strokeLinecap="round"
              />
            </>
          ) : (
            <>
              <circle
                cx="12.8"
                cy="12.8"
                r="7.6"
                fill={fillSoft}
                fillOpacity={softOpacity}
                stroke="currentColor"
                strokeWidth={sw}
              />
              <path
                d="M18.6 18.6L23 23"
                stroke="currentColor"
                strokeWidth={strokeWidth ?? 2.8}
                strokeLinecap="round"
              />
            </>
          )}
        </svg>
      );

    case 'social':
    case 'message':
      return (
        <svg {...common}>
          {active ? (
            /* Solid plump speech bubble with 3 true transparent dot cutouts */
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M14 4.6C8.0 4.6 3.6 8.6 3.6 13.7C3.6 16.3 4.9 18.6 7.0 20.2L6.2 23.6C6.0 24.4 6.8 25.1 7.6 24.7L11.6 22.6C12.4 22.8 13.2 22.9 14 22.9C20.0 22.9 24.4 18.8 24.4 13.7C24.4 8.6 20.0 4.6 14 4.6ZM9.5 12.1A1.65 1.65 0 1 0 9.5 15.4A1.65 1.65 0 1 0 9.5 12.1ZM14 12.1A1.65 1.65 0 1 0 14 15.4A1.65 1.65 0 1 0 14 12.1ZM18.5 12.1A1.65 1.65 0 1 0 18.5 15.4A1.65 1.65 0 1 0 18.5 12.1Z"
              fill="currentColor"
            />
          ) : (
            <>
              <path
                d="M14 4.8C8.1 4.8 3.6 8.8 3.6 13.8C3.6 16.4 4.9 18.7 7 20.3L6.2 23.6C6 24.4 6.8 25.1 7.6 24.7L11.6 22.6C12.4 22.8 13.2 22.9 14 22.9C19.9 22.9 24.4 18.9 24.4 13.8C24.4 8.8 19.9 4.8 14 4.8Z"
                fill={fillSoft}
                fillOpacity={softOpacity}
                stroke="currentColor"
                strokeWidth={sw}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              <circle cx="10" cy="13.9" r="1.3" fill="currentColor" />
              <circle cx="14" cy="13.9" r="1.3" fill="currentColor" />
              <circle cx="18" cy="13.9" r="1.3" fill="currentColor" />
            </>
          )}
        </svg>
      );

    case 'schedule':
    case 'calendar':
      return (
        <svg {...common}>
          {/* Twin subtle binding rings */}
          <path d="M9.5 4.2V7.2M18.5 4.2V7.2" stroke="currentColor" strokeWidth={active ? 2.5 : 2.1} strokeLinecap="round" />
          {active ? (
            /* Solid rounded calendar page with TRUE transparent even-odd cutouts */
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M8 6.4H20A4.2 4.2 0 0 1 24.2 10.6V20A4.2 4.2 0 0 1 20 24.2H8A4.2 4.2 0 0 1 3.8 20V10.6A4.2 4.2 0 0 1 8 6.4ZM7.1 10.7H20.9A0.9 0.9 0 0 1 21.8 11.6A0.9 0.9 0 0 1 20.9 12.5H7.1A0.9 0.9 0 0 1 6.2 11.6A0.9 0.9 0 0 1 7.1 10.7ZM7.8 14.6H9A1 1 0 0 1 10 15.6V16.3A1 1 0 0 1 9 17.3H7.8A1 1 0 0 1 6.8 16.3V15.6A1 1 0 0 1 7.8 14.6ZM13.4 14.6H14.6A1 1 0 0 1 15.6 15.6V16.3A1 1 0 0 1 14.6 17.3H13.4A1 1 0 0 1 12.4 16.3V15.6A1 1 0 0 1 13.4 14.6ZM19 14.6H20.2A1 1 0 0 1 21.2 15.6V16.3A1 1 0 0 1 20.2 17.3H19A1 1 0 0 1 18 16.3V15.6A1 1 0 0 1 19 14.6ZM7.8 19.1H9A1 1 0 0 1 10 20.1V20.8A1 1 0 0 1 9 21.8H7.8A1 1 0 0 1 6.8 20.8V20.1A1 1 0 0 1 7.8 19.1ZM13.4 19.1H14.6A1 1 0 0 1 15.6 20.1V20.8A1 1 0 0 1 14.6 21.8H13.4A1 1 0 0 1 12.4 20.8V20.1A1 1 0 0 1 13.4 19.1ZM19 19.1H20.2A1 1 0 0 1 21.2 20.1V20.8A1 1 0 0 1 20.2 21.8H19A1 1 0 0 1 18 20.8V20.1A1 1 0 0 1 19 19.1Z"
              fill="currentColor"
            />
          ) : (
            <>
              <rect
                x="3.8"
                y="6.4"
                width="20.4"
                height="17.8"
                rx="4.2"
                fill={fillSoft}
                fillOpacity={softOpacity}
                stroke="currentColor"
                strokeWidth={sw}
              />
              <path d="M4.6 11.4H23.4" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" />
              <rect x="7.2" y="14.5" width="2.8" height="2.5" rx="0.85" fill="currentColor" />
              <rect x="12.6" y="14.5" width="2.8" height="2.5" rx="0.85" fill="currentColor" />
              <rect x="18.0" y="14.5" width="2.8" height="2.5" rx="0.85" fill="currentColor" />
              <rect x="7.2" y="18.9" width="2.8" height="2.5" rx="0.85" fill="currentColor" />
              <rect x="12.6" y="18.9" width="2.8" height="2.5" rx="0.85" fill="currentColor" />
              <rect x="18.0" y="18.9" width="2.8" height="2.5" rx="0.85" fill="currentColor" fillOpacity="0.45" />
            </>
          )}
        </svg>
      );

    case 'shorts':
    case 'flame':
      return (
        <svg {...common}>
          {active ? (
            /* Solid plump flame silhouette (no inner cutout) */
            <path
              d="M15.4 4.2C15.9 3.4 17.2 3.8 17.1 4.8C16.8 7.6 18.2 9.4 19.8 11.2C21.5 13.2 22.6 15.1 22.6 17.6C22.6 22.1 18.8 24.8 14 24.8C9.2 24.8 5.4 22.1 5.4 17.4C5.4 13.8 7.6 11.4 9.5 9.8C10.1 9.3 11 9.8 10.9 10.6C10.8 11.5 11.3 12.1 11.9 12.2C12.3 9.2 13.8 6.4 15.4 4.2Z"
              fill="currentColor"
            />
          ) : (
            <path
              d="M15.4 4.2C15.9 3.4 17.2 3.8 17.1 4.8C16.8 7.6 18.2 9.4 19.8 11.2C21.5 13.2 22.6 15.1 22.6 17.6C22.6 22.1 18.8 24.8 14 24.8C9.2 24.8 5.4 22.1 5.4 17.4C5.4 13.8 7.6 11.4 9.5 9.8C10.1 9.3 11 9.8 10.9 10.6C10.8 11.5 11.3 12.1 11.9 12.2C12.3 9.2 13.8 6.4 15.4 4.2Z"
              fill={fillSoft}
              fillOpacity={softOpacity}
              stroke="currentColor"
              strokeWidth={sw}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}
        </svg>
      );

    case 'cinema':
    case 'tv':
      return (
        <svg {...common}>
          {active ? (
            /* Solid plump TV screen with TRUE transparent play triangle cutout */
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M9.2 6H18.8A5.4 5.4 0 0 1 24.2 11.4V16.6A5.4 5.4 0 0 1 18.8 22H9.2A5.4 5.4 0 0 1 3.8 16.6V11.4A5.4 5.4 0 0 1 9.2 6ZM11.6 10.6C11.6 9.7 12.6 9.1 13.4 9.6L18.4 12.8C19.1 13.3 19.1 14.5 18.4 15L13.4 18.2C12.6 18.7 11.6 18.1 11.6 17.2V10.6Z"
              fill="currentColor"
            />
          ) : (
            <>
              <rect
                x="3.8"
                y="6.2"
                width="20.4"
                height="15.6"
                rx="5.4"
                fill={fillSoft}
                fillOpacity={softOpacity}
                stroke="currentColor"
                strokeWidth={sw}
              />
              <path
                d="M11.6 11.1C11.6 10.2 12.6 9.6 13.4 10.1L18.1 12.9C18.9 13.4 18.9 14.6 18.1 15.1L13.4 17.9C12.6 18.4 11.6 17.8 11.6 16.9V11.1Z"
                fill="currentColor"
              />
            </>
          )}
        </svg>
      );

    case 'bell':
      return (
        <svg {...common}>
          <path
            d="M14 4.2C9.8 4.2 6.8 7.5 6.8 11.6V15.4L5 18.4C4.5 19.2 5.1 20.3 6.1 20.3H21.9C22.9 20.3 23.5 19.2 23 18.4L21.2 15.4V11.6C21.2 7.5 18.2 4.2 14 4.2Z"
            fill={fillSoft}
            fillOpacity={softOpacity}
            stroke="currentColor"
            strokeWidth={sw}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <path
            d="M11.2 22.1C11.6 23.6 12.7 24.4 14 24.4C15.3 24.4 16.4 23.6 16.8 22.1"
            stroke="currentColor"
            strokeWidth={active ? 2.6 : strokeWidth ?? 2.25}
            strokeLinecap="round"
          />
          {active && (
            <rect x="12.7" y="9.5" width="2.6" height="5.4" rx="1.3" fill={cutoutColor} />
          )}
        </svg>
      );

    case 'close':
      return (
        <svg {...common}>
          <path
            d="M8.4 8.4L19.6 19.6M19.6 8.4L8.4 19.6"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 3.1}
            strokeLinecap="round"
          />
        </svg>
      );

    case 'check':
      return (
        <svg {...common}>
          <path
            d="M6.8 14.5L11.8 19.5L21.2 9.2"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 3.1}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'check-all':
      return (
        <svg {...common}>
          <path
            d="M4.2 14.8L8.4 19L16.8 9.8M11.6 18.8L13.2 20.4L23.2 9.8"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'trash':
      return (
        <svg {...common}>
          <path
            d="M7.2 9.2H20.8L19.8 20.6C19.6 22.6 17.9 24.1 15.9 24.1H12.1C10.1 24.1 8.4 22.6 8.2 20.6L7.2 9.2Z"
            fill={fillSoft}
            fillOpacity={softOpacity}
            stroke="currentColor"
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <path
            d="M5.2 9.2H22.8M11 5.6H17"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.5}
            strokeLinecap="round"
          />
          {active && (
            <>
              <rect x="11.4" y="13" width="1.9" height="6.8" rx="0.95" fill={cutoutColor} />
              <rect x="14.7" y="13" width="1.9" height="6.8" rx="0.95" fill={cutoutColor} />
            </>
          )}
        </svg>
      );

    case 'gift':
      return (
        <svg {...common}>
          <rect
            x="4.5"
            y="10.2"
            width="19"
            height="4.4"
            rx="2.1"
            fill={fillSoft}
            fillOpacity={active ? 1 : 0.22}
            stroke="currentColor"
            strokeWidth={sw}
          />
          <rect
            x="6.2"
            y="14.6"
            width="15.6"
            height="9.2"
            rx="3.4"
            fill={fillSoft}
            fillOpacity={softOpacity}
            stroke="currentColor"
            strokeWidth={sw}
          />
          <path
            d="M14 10.2C13 6.2 9.2 4.6 8.3 6.8C7.6 8.5 10.4 10.2 14 10.2ZM14 10.2C15 6.2 18.8 4.6 19.7 6.8C20.4 8.5 17.6 10.2 14 10.2Z"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.1}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M14 10.4V23.6" stroke={active ? cutoutColor : 'currentColor'} strokeWidth="2.1" strokeLinecap="round" />
        </svg>
      );

    case 'arrow-up-right':
      return (
        <svg {...common}>
          <path
            d="M9 19L19 9M10.4 9H19V17.6"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'user':
      return (
        <svg {...common}>
          <circle
            cx="14"
            cy="9.2"
            r="4.6"
            fill={fillSoft}
            fillOpacity={softOpacity}
            stroke="currentColor"
            strokeWidth={sw}
          />
          <path
            d="M5.6 21.8C5.6 18.2 9.4 15.8 14 15.8C18.6 15.8 22.4 18.2 22.4 21.8C22.4 23.1 21.3 24.1 20 24.1H8C6.7 24.1 5.6 23.1 5.6 21.8Z"
            fill={fillSoft}
            fillOpacity={softOpacity}
            stroke="currentColor"
            strokeWidth={sw}
          />
        </svg>
      );

    case 'bookmark':
      return (
        <svg {...common}>
          {active ? (
            /* Clean iconic puffed ribbon bookmark with TRUE hollow inner frame cutout (never looks like a face!) */
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M7 7.6C7 5.28 8.88 3.4 11.2 3.4H16.8C19.12 3.4 21 5.28 21 7.6V22.85C21 24.05 19.6 24.7 18.7 23.9L14 19.7L9.3 23.9C8.4 24.7 7 24.05 7 22.85V7.6ZM11.2 6.8C10.76 6.8 10.4 7.16 10.4 7.6V18.35L14 15.15L17.6 18.35V7.6C17.6 7.16 17.24 6.8 16.8 6.8H11.2Z"
              fill="currentColor"
            />
          ) : (
            <path
              d="M7.2 7.4C7.2 5.4 8.8 3.8 10.8 3.8H17.2C19.2 3.8 20.8 5.4 20.8 7.4V22.8C20.8 23.9 19.5 24.5 18.7 23.8L14 19.6L9.3 23.8C8.5 24.5 7.2 23.9 7.2 22.8V7.4Z"
              fill={fillSoft}
              fillOpacity={softOpacity}
              stroke="currentColor"
              strokeWidth={sw}
              strokeLinejoin="round"
            />
          )}
        </svg>
      );

    case 'settings':
      return (
        <svg {...common}>
          <circle
            cx="14"
            cy="14"
            r="9"
            fill={fillSoft}
            fillOpacity={softOpacity}
            stroke="currentColor"
            strokeWidth={sw}
            strokeDasharray={active ? undefined : '4.5 2.5'}
          />
          <circle
            cx="14"
            cy="14"
            r={active ? 3.8 : 3.2}
            fill={active ? cutoutColor : 'none'}
            stroke={active ? 'none' : 'currentColor'}
            strokeWidth={2.2}
          />
        </svg>
      );

    case 'shield':
      return (
        <svg {...common}>
          {active ? (
            /* Solid puffed shield with TRUE transparent even-odd checkmark cutout */
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M14 3.6L22.2 6.9V13.4C22.2 18.6 18.8 22.6 14 24.4C9.2 22.6 5.8 18.6 5.8 13.4V6.9L14 3.6ZM10.1 13.5C9.65 13.05 9.65 12.32 10.1 11.87C10.55 11.42 11.28 11.42 11.73 11.87L13.2 13.34L16.57 9.97C17.02 9.52 17.75 9.52 18.2 9.97C18.65 10.42 18.65 11.15 18.2 11.6L14.02 15.78C13.57 16.23 12.84 16.23 12.39 15.78L10.1 13.5Z"
              fill="currentColor"
            />
          ) : (
            <path
              d="M14 4L22.2 7.2V13.4C22.2 18.4 18.8 22.3 14 24.1C9.2 22.3 5.8 18.4 5.8 13.4V7.2L14 4Z"
              fill={fillSoft}
              fillOpacity={softOpacity}
              stroke="currentColor"
              strokeWidth={sw}
              strokeLinejoin="round"
            />
          )}
        </svg>
      );

    case 'log-out':
      return (
        <svg {...common}>
          <path
            d="M13 5.6H8.8C6.9 5.6 5.4 7.1 5.4 9V19C5.4 20.9 6.9 22.4 8.8 22.4H13"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.4}
            strokeLinecap="round"
          />
          <path
            d="M12.2 14H22.2M18.4 9.8L22.6 14L18.4 18.2"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'log-in':
      return (
        <svg {...common}>
          <path
            d="M15 5.6H19.2C21.1 5.6 22.6 7.1 22.6 9V19C22.6 20.9 21.1 22.4 19.2 22.4H15"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.4}
            strokeLinecap="round"
          />
          <path
            d="M5.4 14H15.8M12 9.8L16.2 14L12 18.2"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'pet':
      return (
        <svg {...common}>
          <path
            d="M6.8 9.2L7.4 5.2C7.6 4.2 8.8 3.9 9.5 4.6L11.8 7C12.5 6.8 13.2 6.7 14 6.7C14.8 6.7 15.5 6.8 16.2 7L18.5 4.6C19.2 3.9 20.4 4.2 20.6 5.2L21.2 9.2C22.6 10.9 23.4 13.1 23.4 15.4C23.4 20.2 19.2 23.8 14 23.8C8.8 23.8 4.6 20.2 4.6 15.4C4.6 13.1 5.4 10.9 6.8 9.2Z"
            fill={fillSoft}
            fillOpacity={softOpacity}
            stroke="currentColor"
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <circle cx="10.8" cy="15.2" r="1.5" fill={active ? cutoutColor : 'currentColor'} />
          <circle cx="17.2" cy="15.2" r="1.5" fill={active ? cutoutColor : 'currentColor'} />
        </svg>
      );

    case 'alert':
      return (
        <svg {...common}>
          <path
            d="M12.1 5.4C13 3.9 15 3.9 15.9 5.4L23.4 18.6C24.3 20.1 23.2 22 21.5 22H6.5C4.8 22 3.7 20.1 4.6 18.6L12.1 5.4Z"
            fill={fillSoft}
            fillOpacity={softOpacity}
            stroke="currentColor"
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <rect x="12.9" y="10.2" width="2.2" height="5.4" rx="1.1" fill={active ? cutoutColor : 'currentColor'} />
          <circle cx="14" cy="18.2" r="1.25" fill={active ? cutoutColor : 'currentColor'} />
        </svg>
      );

    case 'play':
      return (
        <svg {...common}>
          <path
            d="M9.4 6.8C9.4 5.4 11 4.5 12.2 5.2L22.2 11.4C23.4 12.1 23.4 13.9 22.2 14.6L12.2 20.8C11 21.5 9.4 20.6 9.4 19.2V6.8Z"
            fill="currentColor"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'plus':
      return (
        <svg {...common}>
          <path
            d="M14 6.8V21.2M6.8 14H21.2"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 3}
            strokeLinecap="round"
          />
        </svg>
      );

    case 'sliders':
      return (
        <svg {...common}>
          <path d="M5.5 9H22.5M5.5 19H22.5" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" />
          <circle cx="10.2" cy="9" r="3.1" fill={active ? 'currentColor' : cutoutColor} stroke="currentColor" strokeWidth="2.2" />
          <circle cx="17.8" cy="19" r="3.1" fill={active ? 'currentColor' : cutoutColor} stroke="currentColor" strokeWidth="2.2" />
        </svg>
      );

    case 'star':
      return (
        <svg {...common}>
          <path
            d="M14 4.2L17 10.3L23.7 11.2L18.8 15.9L20 22.6L14 19.4L8 22.6L9.2 15.9L4.3 11.2L11 10.3L14 4.2Z"
            fill={fillSoft}
            fillOpacity={softOpacity}
            stroke="currentColor"
            strokeWidth={sw}
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'clock':
      return (
        <svg {...common}>
          <circle
            cx="14"
            cy="14"
            r="9.4"
            fill={fillSoft}
            fillOpacity={softOpacity}
            stroke="currentColor"
            strokeWidth={sw}
          />
          <path
            d="M14 8.8V14.2L17.8 16.4"
            stroke={active ? cutoutColor : 'currentColor'}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'tag':
      return (
        <svg {...common}>
          <path
            d="M5.4 8.2C5.4 6.6 6.6 5.4 8.2 5.4H13.6C14.4 5.4 15.1 5.7 15.7 6.3L22.2 12.8C23.3 13.9 23.3 15.7 22.2 16.8L16.8 22.2C15.7 23.3 13.9 23.3 12.8 22.2L6.3 15.7C5.7 15.1 5.4 14.4 5.4 13.6V8.2Z"
            fill={fillSoft}
            fillOpacity={softOpacity}
            stroke="currentColor"
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <circle cx="10.4" cy="10.4" r="1.6" fill={active ? cutoutColor : 'currentColor'} />
        </svg>
      );

    case 'volume':
      return (
        <svg {...common}>
          <path
            d="M5.6 10.6H9.2L14.4 6.2C15.2 5.5 16.4 6.1 16.4 7.2V20.8C16.4 21.9 15.2 22.5 14.4 21.8L9.2 17.4H5.6C4.7 17.4 4 16.7 4 15.8V12.2C4 11.3 4.7 10.6 5.6 10.6Z"
            fill={fillSoft}
            fillOpacity={active ? 1 : 0.25}
            stroke="currentColor"
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <path d="M19.8 10.4C21.6 12.4 21.6 15.6 19.8 17.6M22.4 7.8C25.2 11.2 25.2 16.8 22.4 20.2" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );

    case 'volume-off':
      return (
        <svg {...common}>
          <path
            d="M5.6 10.6H9.2L14.4 6.2C15.2 5.5 16.4 6.1 16.4 7.2V20.8C16.4 21.9 15.2 22.5 14.4 21.8L9.2 17.4H5.6C4.7 17.4 4 16.7 4 15.8V12.2C4 11.3 4.7 10.6 5.6 10.6Z"
            fill={fillSoft}
            fillOpacity={active ? 1 : 0.25}
            stroke="currentColor"
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <path d="M19.4 11.4L24.2 16.2M24.2 11.4L19.4 16.2" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );

    case 'palette':
      return (
        <svg {...common}>
          {active ? (
            /* Solid plump palette with TRUE transparent even-odd paint-well cutouts */
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M14 4.2C8.3 4.2 3.8 8.6 3.8 14C3.8 19.4 8.3 23.8 14 23.8C15.8 23.8 17.2 22.4 17.2 20.8C17.2 20 16.9 19.3 16.4 18.8C15.9 18.2 16.3 17.2 17.2 17.2H19.4C22 17.2 24.2 15.1 24.2 12.6C24.2 7.8 19.6 4.2 14 4.2ZM9.4 10.6A1.65 1.65 0 1 0 9.4 13.9A1.65 1.65 0 1 0 9.4 10.6ZM14 7.4A1.65 1.65 0 1 0 14 10.7A1.65 1.65 0 1 0 14 7.4ZM18.8 10.1A1.65 1.65 0 1 0 18.8 13.4A1.65 1.65 0 1 0 18.8 10.1ZM10.2 16A1.65 1.65 0 1 0 10.2 19.3A1.65 1.65 0 1 0 10.2 16Z"
              fill="currentColor"
            />
          ) : (
            <>
              <path
                d="M14 4.2C8.3 4.2 3.8 8.6 3.8 14C3.8 19.4 8.3 23.8 14 23.8C15.8 23.8 17.2 22.4 17.2 20.8C17.2 20 16.9 19.3 16.4 18.8C15.9 18.2 16.3 17.2 17.2 17.2H19.4C22 17.2 24.2 15.1 24.2 12.6C24.2 7.8 19.6 4.2 14 4.2Z"
                fill={fillSoft}
                fillOpacity={softOpacity}
                stroke="currentColor"
                strokeWidth={sw}
              />
              <circle cx="9.4" cy="12.25" r="1.45" fill="currentColor" />
              <circle cx="14" cy="9.05" r="1.45" fill="currentColor" />
              <circle cx="18.8" cy="11.75" r="1.45" fill="currentColor" />
              <circle cx="10.2" cy="17.65" r="1.45" fill="currentColor" />
            </>
          )}
        </svg>
      );

    case 'bolt':
      return (
        <svg {...common}>
          <path
            d="M15.4 3.4C16.2 2.4 17.8 3.1 17.6 4.4L16.3 11.4H21.2C22.4 11.4 23.1 12.8 22.3 13.8L12.6 24.6C11.8 25.6 10.2 24.9 10.4 23.6L11.7 16.6H6.8C5.6 16.6 4.9 15.2 5.7 14.2L15.4 3.4Z"
            fill={fillSoft}
            fillOpacity={active ? 1 : 0.25}
            stroke={active ? 'none' : 'currentColor'}
            strokeWidth={active ? 0 : sw}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'fingerprint':
      return (
        <svg {...common}>
          {/* Crisp symmetrical rounded puffed fingerprint arches (no cluttered blob) */}
          {active && (
            <rect
              x="4.6"
              y="3.8"
              width="18.8"
              height="20.4"
              rx="9.4"
              fill="currentColor"
              fillOpacity="0.16"
            />
          )}
          <path
            d="M7.1 11.4C7.7 7.6 10.5 5 14 5C17.5 5 20.3 7.6 20.9 11.4"
            stroke="currentColor"
            strokeWidth={active ? 2.4 : 2.15}
            strokeLinecap="round"
          />
          <path
            d="M6.4 15.2C6.8 18.2 8.2 20.6 10.2 22.3"
            stroke="currentColor"
            strokeWidth={active ? 2.4 : 2.15}
            strokeLinecap="round"
          />
          <path
            d="M21.6 14.8C21.2 17.8 20.2 20.2 18.6 22"
            stroke="currentColor"
            strokeWidth={active ? 2.4 : 2.15}
            strokeLinecap="round"
          />
          <path
            d="M10.1 12.6C10.1 9.9 11.8 8.2 14 8.2C16.2 8.2 17.9 9.9 17.9 12.6C17.9 16 16.9 19.3 15.1 22.2"
            stroke="currentColor"
            strokeWidth={active ? 2.5 : 2.2}
            strokeLinecap="round"
          />
          <path
            d="M13.7 11.8C14.3 11.8 14.6 12.5 14.6 13.7C14.6 16.3 13.8 18.8 12.2 21.1"
            stroke="currentColor"
            strokeWidth={active ? 2.5 : 2.2}
            strokeLinecap="round"
          />
          <path
            d="M10 16.2C10 17.8 9.6 19.2 8.8 20.4"
            stroke="currentColor"
            strokeWidth={active ? 2.4 : 2.15}
            strokeLinecap="round"
          />
        </svg>
      );

    case 'layers':
      return (
        <svg {...common}>
          <path
            d="M14 4.6L23.2 9.4L14 14.2L4.8 9.4L14 4.6Z"
            fill={fillSoft}
            fillOpacity={active ? 1 : 0.22}
            stroke="currentColor"
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <path
            d="M5.4 14.2L14 18.7L22.6 14.2"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.35}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M5.4 18.8L14 23.3L22.6 18.8"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.35}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'smartphone':
      return (
        <svg {...common}>
          {active ? (
            /* Solid plump phone with TRUE transparent speaker pill + home bar cutouts */
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M11.8 3.8H16.2A4.2 4.2 0 0 1 20.4 8V20A4.2 4.2 0 0 1 16.2 24.2H11.8A4.2 4.2 0 0 1 7.6 20V8A4.2 4.2 0 0 1 11.8 3.8ZM12.5 6.8H15.5A1 1 0 0 1 15.5 8.8H12.5A1 1 0 0 1 12.5 6.8ZM11.8 19.2H16.2A1 1 0 0 1 16.2 21.2H11.8A1 1 0 0 1 11.8 19.2Z"
              fill="currentColor"
            />
          ) : (
            <>
              <rect
                x="7.6"
                y="3.8"
                width="12.8"
                height="20.4"
                rx="4.2"
                fill={fillSoft}
                fillOpacity={softOpacity}
                stroke="currentColor"
                strokeWidth={sw}
              />
              <rect x="11.6" y="19.2" width="4.8" height="2" rx="1" fill="currentColor" />
            </>
          )}
        </svg>
      );

    case 'mic':
      return (
        <svg {...common}>
          <rect
            x="10.2"
            y="4"
            width="7.6"
            height="12.4"
            rx="3.8"
            fill={fillSoft}
            fillOpacity={active ? 1 : 0.22}
            stroke="currentColor"
            strokeWidth={sw}
          />
          <path
            d="M6.8 13.6C6.8 17.6 10 20.4 14 20.4C18 20.4 21.2 17.6 21.2 13.6M14 20.6V24M10.4 24H17.6"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.3}
            strokeLinecap="round"
          />
        </svg>
      );

    case 'paw':
      return (
        <svg {...common}>
          <circle cx="8.2" cy="10.2" r="2.6" fill="currentColor" fillOpacity={active ? 1 : 0.85} />
          <circle cx="12.6" cy="7.2" r="2.5" fill="currentColor" fillOpacity={active ? 1 : 0.85} />
          <circle cx="17.6" cy="7.6" r="2.5" fill="currentColor" fillOpacity={active ? 1 : 0.85} />
          <circle cx="21.4" cy="11.4" r="2.4" fill="currentColor" fillOpacity={active ? 1 : 0.85} />
          <path
            d="M14.2 13.2C10.8 13.2 7.8 16.2 7.8 19.6C7.8 22 9.8 23.6 12.1 23.4C13.2 23.3 13.8 22.8 14.5 22.8C15.2 22.8 15.9 23.4 17.1 23.5C19.3 23.6 21.2 21.9 21.1 19.4C20.9 16.1 17.7 13.2 14.2 13.2Z"
            fill={fillSoft}
            fillOpacity={softOpacity}
            stroke="currentColor"
            strokeWidth={sw}
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'globe':
      return (
        <svg {...common}>
          {active ? (
            /* Solid plump globe with TRUE transparent meridian + equator cutouts */
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M14 4.6A9.4 9.4 0 1 1 13.999 4.6ZM13.1 6.7C10.5 7.2 8.7 10 8.5 13.1H13.1V6.7ZM14.9 6.7V13.1H19.5C19.3 10 17.5 7.2 14.9 6.7ZM8.5 14.9C8.7 18 10.5 20.8 13.1 21.3V14.9H8.5ZM14.9 14.9V21.3C17.5 20.8 19.3 18 19.5 14.9H14.9Z"
              fill="currentColor"
            />
          ) : (
            <>
              <circle
                cx="14"
                cy="14"
                r="9.4"
                fill={fillSoft}
                fillOpacity={softOpacity}
                stroke="currentColor"
                strokeWidth={sw}
              />
              <ellipse cx="14" cy="14" rx="4.2" ry="9.2" stroke="currentColor" strokeWidth="2.0" />
              <path d="M5.2 14H22.8" stroke="currentColor" strokeWidth="2.0" strokeLinecap="round" />
            </>
          )}
        </svg>
      );

    case 'storage':
      return (
        <svg {...common}>
          <rect
            x="4.6"
            y="6.4"
            width="18.8"
            height="15.2"
            rx="4.6"
            fill={fillSoft}
            fillOpacity={softOpacity}
            stroke="currentColor"
            strokeWidth={sw}
          />
          <path
            d="M5.8 14.6H22.2"
            stroke={active ? cutoutColor : 'currentColor'}
            strokeWidth="2.0"
            strokeLinecap="round"
          />
          <circle cx="9.6" cy="18.1" r="1.4" fill={active ? cutoutColor : 'currentColor'} />
          <circle cx="14" cy="18.1" r="1.4" fill={active ? cutoutColor : 'currentColor'} />
        </svg>
      );

    case 'guide':
      return (
        <svg {...common}>
          <rect
            x="5.6"
            y="4"
            width="16.8"
            height="20"
            rx="4.4"
            fill={fillSoft}
            fillOpacity={softOpacity}
            stroke="currentColor"
            strokeWidth={sw}
          />
          <path
            d="M10.2 10.6H17.8M10.2 15H16.2"
            stroke={active ? cutoutColor : 'currentColor'}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M10.2 19.2H13.8"
            stroke={active ? cutoutColor : 'currentColor'}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'menu':
      return (
        <svg {...common}>
          <path
            d="M6.2 9.2H21.8M6.2 14H17.6M6.2 18.8H21.8"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.8}
            strokeLinecap="round"
          />
        </svg>
      );

    case 'sidebar-close':
      return (
        <svg {...common}>
          <rect
            x="4.2"
            y="5.6"
            width="19.6"
            height="16.8"
            rx="4.6"
            fill={fillSoft}
            fillOpacity={softOpacity}
            stroke="currentColor"
            strokeWidth={sw}
          />
          <path
            d="M10.6 6.4V21.6"
            stroke={active ? cutoutColor : 'currentColor'}
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <path
            d="M17.2 11.2L14.2 14L17.2 16.8"
            stroke={active ? cutoutColor : 'currentColor'}
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'sidebar-open':
      return (
        <svg {...common}>
          <rect
            x="4.2"
            y="5.6"
            width="19.6"
            height="16.8"
            rx="4.6"
            fill={fillSoft}
            fillOpacity={softOpacity}
            stroke="currentColor"
            strokeWidth={sw}
          />
          <path
            d="M10.6 6.4V21.6"
            stroke={active ? cutoutColor : 'currentColor'}
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <path
            d="M14.6 11.2L17.6 14L14.6 16.8"
            stroke={active ? cutoutColor : 'currentColor'}
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'moon':
      return (
        <svg {...common}>
          <path
            d="M19.8 18.2C18.5 18.8 17 19.1 15.5 19.1C10.5 19.1 6.5 15.1 6.5 10.1C6.5 8.1 7.2 6.2 8.3 4.7C5.4 6.2 3.5 9.3 3.5 12.9C3.5 18.2 7.8 22.5 13.1 22.5C16.1 22.5 18.7 21.1 20.4 18.9C20.7 18.5 20.3 18 19.8 18.2Z"
            fill={fillSoft}
            fillOpacity={active ? 1 : 0.25}
            stroke="currentColor"
            strokeWidth={sw}
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'sun':
      return (
        <svg {...common}>
          <circle
            cx="14"
            cy="14"
            r="5.2"
            fill={fillSoft}
            fillOpacity={active ? 1 : 0.28}
            stroke="currentColor"
            strokeWidth={sw}
          />
          <path
            d="M14 4.2V6.4M14 21.6V23.8M4.2 14H6.4M21.6 14H23.8M7.1 7.1L8.6 8.6M19.4 19.4L20.9 20.9M20.9 7.1L19.4 8.6M8.6 19.4L7.1 20.9"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'refresh':
      return (
        <svg {...common}>
          <path
            d="M21.8 12.8C21.2 8.8 17.8 5.8 13.8 5.8C10.5 5.8 7.6 7.8 6.4 10.8M6.2 15.2C6.8 19.2 10.2 22.2 14.2 22.2C17.5 22.2 20.4 20.2 21.6 17.2"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.4}
            strokeLinecap="round"
          />
          <path
            d="M18.6 5.2L22 8.4L18.4 10.6M9.4 22.8L6 19.6L9.6 17.4"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'download':
      return (
        <svg {...common}>
          <path
            d="M14 5.4V17.4M9.4 13.2L14 17.8L18.6 13.2"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M5.8 18.8C5.8 20.8 7.4 22.4 9.4 22.4H18.6C20.6 22.4 22.2 20.8 22.2 18.8"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.5}
            strokeLinecap="round"
          />
        </svg>
      );

    case 'upload':
      return (
        <svg {...common}>
          <path
            d="M14 17.8V5.8M9.4 10L14 5.4L18.6 10"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M5.8 18.8C5.8 20.8 7.4 22.4 9.4 22.4H18.6C20.6 22.4 22.2 20.8 22.2 18.8"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.5}
            strokeLinecap="round"
          />
        </svg>
      );

    case 'key':
      return (
        <svg {...common}>
          <circle
            cx="9.8"
            cy="14"
            r="4.8"
            fill={fillSoft}
            fillOpacity={softOpacity}
            stroke="currentColor"
            strokeWidth={sw}
          />
          <path
            d="M14.6 14H23.2M20 14V17.8M22.8 14V16.6"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.5}
            strokeLinecap="round"
          />
          {active && <circle cx="9.8" cy="14" r="1.8" fill={cutoutColor} />}
        </svg>
      );

    case 'chevron-up':
      return (
        <svg {...common}>
          <path
            d="M7.6 17.2L14 10.6L20.4 17.2"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 3.0}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'chevron-left':
      return (
        <svg {...common}>
          <path
            d="M17.2 7.6L10.6 14L17.2 20.4"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 3.0}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'chevron-down':
      return (
        <svg {...common}>
          <path
            d="M7.6 10.8L14 17.4L20.4 10.8"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 3.0}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'minus':
      return (
        <svg {...common}>
          <path
            d="M7 14H21"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 3.0}
            strokeLinecap="round"
          />
        </svg>
      );

    case 'badge-check':
      return (
        <svg {...common}>
          <path
            d="M14 3.8C15.4 3.8 16.5 4.8 17.6 5.2C18.7 5.6 20.2 5.4 21.1 6.3C22 7.2 21.8 8.7 22.2 9.8C22.6 10.9 23.6 12 23.6 13.4C23.6 14.8 22.6 15.9 22.2 17C21.8 18.1 22 19.6 21.1 20.5C20.2 21.4 18.7 21.2 17.6 21.6C16.5 22 15.4 23 14 23C12.6 23 11.5 22 10.4 21.6C9.3 21.2 7.8 21.4 6.9 20.5C6 19.6 6.2 18.1 5.8 17C5.4 15.9 4.4 14.8 4.4 13.4C4.4 12 5.4 10.9 5.8 9.8C6.2 8.7 6 7.2 6.9 6.3C7.8 5.4 9.3 5.6 10.4 5.2C11.5 4.8 12.6 3.8 14 3.8Z"
            fill={fillSoft}
            fillOpacity={softOpacity}
            stroke="currentColor"
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <path
            d="M10.2 13.6L12.8 16.2L17.9 10.8"
            stroke={active ? cutoutColor : 'currentColor'}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'sort-az':
      return (
        <svg {...common}>
          <path
            d="M8.6 6.4V21.2M5.2 17.6L8.6 21.2L12 17.6"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M15.8 12.4L18.6 6.4L21.4 12.4M16.7 10.4H20.5"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M16 16.2H21.2L16 21.4H21.2"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'scan':
      return (
        <svg {...common}>
          <path
            d="M4.8 10V7.4C4.8 5.9 6 4.8 7.5 4.8H10.2M17.8 4.8H20.5C22 4.8 23.2 5.9 23.2 7.4V10M23.2 18V20.6C23.2 22.1 22 23.2 20.5 23.2H17.8M10.2 23.2H7.5C6 23.2 4.8 22.1 4.8 20.6V18"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.5}
            strokeLinecap="round"
          />
          <circle
            cx="14"
            cy="14"
            r="3.8"
            fill={fillSoft}
            fillOpacity={active ? 1 : 0.25}
            stroke="currentColor"
            strokeWidth={sw}
          />
        </svg>
      );

    case 'dice':
      return (
        <svg {...common}>
          <rect
            x="4.6"
            y="4.6"
            width="18.8"
            height="18.8"
            rx="5.4"
            fill={fillSoft}
            fillOpacity={softOpacity}
            stroke="currentColor"
            strokeWidth={sw}
          />
          <circle cx="9.8" cy="9.8" r="1.55" fill={active ? cutoutColor : 'currentColor'} />
          <circle cx="18.2" cy="9.8" r="1.55" fill={active ? cutoutColor : 'currentColor'} />
          <circle cx="14" cy="14" r="1.55" fill={active ? cutoutColor : 'currentColor'} />
          <circle cx="9.8" cy="18.2" r="1.55" fill={active ? cutoutColor : 'currentColor'} />
          <circle cx="18.2" cy="18.2" r="1.55" fill={active ? cutoutColor : 'currentColor'} />
        </svg>
      );

    case 'crop':
      return (
        <svg {...common}>
          <path
            d="M8.8 4.4V17.4C8.8 18.6 9.8 19.6 11 19.6H23.6"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.5}
            strokeLinecap="round"
          />
          <path
            d="M4.4 8.8H17.4C18.6 8.8 19.6 9.8 19.6 11V23.6"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.5}
            strokeLinecap="round"
          />
        </svg>
      );

    case 'arrow-right':
      return (
        <svg {...common}>
          <path
            d="M5.6 14H21.6M16.2 8.2L22 14L16.2 19.8"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.7}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'chevron-right':
      return (
        <svg {...common}>
          <path
            d="M10.8 7.6L17.4 14L10.8 20.4"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 3.0}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'activity':
      return (
        <svg {...common}>
          <path
            d="M4.2 14.2H8.4L11.2 7.2L15.6 20.8L18.8 14.2H23.8"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'grid':
      return (
        <svg {...common}>
          <rect x="4.6" y="4.6" width="8" height="8" rx="3" fill={fillSoft} fillOpacity={softOpacity} stroke="currentColor" strokeWidth={sw} />
          <rect x="15.4" y="4.6" width="8" height="8" rx="3" fill={fillSoft} fillOpacity={softOpacity} stroke="currentColor" strokeWidth={sw} />
          <rect x="4.6" y="15.4" width="8" height="8" rx="3" fill={fillSoft} fillOpacity={softOpacity} stroke="currentColor" strokeWidth={sw} />
          <rect x="15.4" y="15.4" width="8" height="8" rx="3" fill={fillSoft} fillOpacity={softOpacity} stroke="currentColor" strokeWidth={sw} />
        </svg>
      );

    case 'rotate-ccw':
      return (
        <svg {...common}>
          <path
            d="M6.4 10.6C7.8 7.1 11 4.8 14.6 4.8C19.5 4.8 23.4 8.8 23.4 13.8C23.4 18.8 19.5 22.8 14.6 22.8C10.8 22.8 7.5 20.4 6.2 16.9"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.5}
            strokeLinecap="round"
          />
          <path
            d="M4.6 6.8L6.2 11.4L10.8 9.8"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'camera':
      return (
        <svg {...common}>
          {active ? (
            /* Solid plump camera with TRUE transparent lens & flash cutouts */
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M9.6 6.4C10.1 5.4 11.1 4.8 12.2 4.8H15.8C16.9 4.8 17.9 5.4 18.4 6.4L19.4 8.2H20.8C22.8 8.2 24.4 9.8 24.4 11.8V19.6C24.4 21.6 22.8 23.2 20.8 23.2H7.2C5.2 23.2 3.6 21.6 3.6 19.6V11.8C3.6 9.8 5.2 8.2 7.2 8.2H8.6L9.6 6.4ZM14 11.1A4.2 4.2 0 1 0 14 19.5A4.2 4.2 0 1 0 14 11.1ZM19.9 10.6A1.25 1.25 0 1 0 19.9 13.1A1.25 1.25 0 1 0 19.9 10.6Z"
              fill="currentColor"
            />
          ) : (
            <>
              <path
                d="M9.6 6.4C10.1 5.4 11.1 4.8 12.2 4.8H15.8C16.9 4.8 17.9 5.4 18.4 6.4L19.4 8.2H20.8C22.8 8.2 24.4 9.8 24.4 11.8V19.6C24.4 21.6 22.8 23.2 20.8 23.2H7.2C5.2 23.2 3.6 21.6 3.6 19.6V11.8C3.6 9.8 5.2 8.2 7.2 8.2H8.6L9.6 6.4Z"
                fill={fillSoft}
                fillOpacity={softOpacity}
                stroke="currentColor"
                strokeWidth={sw}
                strokeLinejoin="round"
              />
              <circle
                cx="14"
                cy="15.4"
                r="4"
                fill="currentColor"
                fillOpacity={0.14}
                stroke="currentColor"
                strokeWidth={2.1}
              />
              <circle cx="19.8" cy="11.8" r="1.15" fill="currentColor" />
            </>
          )}
        </svg>
      );

    case 'cc':
      return (
        <svg {...common}>
          <rect
            x="3.6"
            y="6.2"
            width="20.8"
            height="15.6"
            rx="4.8"
            fill={fillSoft}
            fillOpacity={softOpacity}
            stroke="currentColor"
            strokeWidth={sw}
          />
          <path
            d="M12.4 11.4C11.8 10.7 10.9 10.4 9.9 10.4C8.1 10.4 6.8 11.9 6.8 14C6.8 16.1 8.1 17.6 9.9 17.6C10.9 17.6 11.8 17.2 12.4 16.5"
            stroke={active ? cutoutColor : 'currentColor'}
            strokeWidth="2.15"
            strokeLinecap="round"
          />
          <path
            d="M21 11.4C20.4 10.7 19.5 10.4 18.5 10.4C16.7 10.4 15.4 11.9 15.4 14C15.4 16.1 16.7 17.6 18.5 17.6C19.5 17.6 20.4 17.2 21 16.5"
            stroke={active ? cutoutColor : 'currentColor'}
            strokeWidth="2.15"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'anime':
      return (
        <svg {...common}>
          {/* Tiny angled antennas with cute round bobble tips */}
          <path
            d="M10.4 8.2L7.4 4.6M17.6 8.2L20.6 4.6"
            stroke="currentColor"
            strokeWidth={active ? 2.4 : strokeWidth ?? 2.3}
            strokeLinecap="round"
          />
          <circle cx="7.2" cy="4.4" r="1.55" fill="currentColor" />
          <circle cx="20.8" cy="4.4" r="1.55" fill="currentColor" />
          {/* Cute little rounded feet */}
          <path
            d="M8.6 22.8L7.6 24.4M19.4 22.8L20.4 24.4"
            stroke="currentColor"
            strokeWidth={active ? 2.5 : strokeWidth ?? 2.3}
            strokeLinecap="round"
          />
          {active ? (
            /* Solid plump TV body with TRUE transparent kawaii eyes & smile cutouts */
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M9.8 8H18.2A6.2 6.2 0 0 1 24.4 14.2V16.4A6.2 6.2 0 0 1 18.2 22.6H9.8A6.2 6.2 0 0 1 3.6 16.4V14.2A6.2 6.2 0 0 1 9.8 8ZM10.4 12.4A1.7 1.7 0 1 1 10.399 12.4ZM17.6 12.4A1.7 1.7 0 1 1 17.599 12.4ZM10.9 17.1A1 1 0 0 1 12.4 16.9C12.9 17.6 13.4 17.9 14 17.9C14.6 17.9 15.1 17.6 15.6 16.9A1 1 0 0 1 17.1 17.1C16.4 18.8 15.3 19.8 14 19.8C12.7 19.8 11.6 18.8 10.9 17.1Z"
              fill="currentColor"
            />
          ) : (
            <>
              <rect
                x="3.6"
                y="8"
                width="20.8"
                height="14.6"
                rx="6.2"
                fill={fillSoft}
                fillOpacity={softOpacity}
                stroke="currentColor"
                strokeWidth={sw}
              />
              <circle cx="10.4" cy="14.2" r="1.45" fill="currentColor" />
              <circle cx="17.6" cy="14.2" r="1.45" fill="currentColor" />
              <path
                d="M11.6 17.6C12.3 18.6 13.1 19.1 14 19.1C14.9 19.1 15.7 18.6 16.4 17.6"
                stroke="currentColor"
                strokeWidth="2.0"
                strokeLinecap="round"
              />
            </>
          )}
        </svg>
      );

    case 'pause':
      return (
        <svg {...common}>
          <rect
            x="7"
            y="5.2"
            width="5.2"
            height="17.6"
            rx="2.6"
            fill={fillSoft}
            fillOpacity={active ? 1 : 0.9}
          />
          <rect
            x="15.8"
            y="5.2"
            width="5.2"
            height="17.6"
            rx="2.6"
            fill={fillSoft}
            fillOpacity={active ? 1 : 0.9}
          />
        </svg>
      );

    case 'pip':
      return (
        <svg {...common}>
          <rect
            x="3.6"
            y="5.6"
            width="20.8"
            height="16.8"
            rx="4.8"
            fill={fillSoft}
            fillOpacity={softOpacity}
            stroke="currentColor"
            strokeWidth={sw}
          />
          <rect
            x="12.6"
            y="12.8"
            width="8.4"
            height="6.4"
            rx="2.1"
            fill={active ? cutoutColor : 'currentColor'}
          />
        </svg>
      );

    case 'fullscreen':
      return (
        <svg {...common}>
          <path
            d="M5.2 10.6V7.8C5.2 6.3 6.3 5.2 7.8 5.2H10.6M17.4 5.2H20.2C21.7 5.2 22.8 6.3 22.8 7.8V10.6M22.8 17.4V20.2C22.8 21.7 21.7 22.8 20.2 22.8H17.4M10.6 22.8H7.8C6.3 22.8 5.2 21.7 5.2 20.2V17.4"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.35}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'exit-fullscreen':
      return (
        <svg {...common}>
          <path
            d="M10.2 5.4V8.2C10.2 9.4 9.4 10.2 8.2 10.2H5.4M17.8 5.4V8.2C17.8 9.4 18.6 10.2 19.8 10.2H22.6M22.6 17.8H19.8C18.6 17.8 17.8 18.6 17.8 19.8V22.6M5.4 17.8H8.2C9.4 17.8 10.2 18.6 10.2 19.8V22.6"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.35}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'heart':
      return (
        <svg {...common}>
          {active ? (
            /* Solid plump heart with TRUE transparent inner sheen/core cutout */
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M14 23.2C13.3 23.2 4.8 17.8 4.8 10.9C4.8 7.6 7.3 5.2 10.4 5.2C12 5.2 13.3 6 14 7.1C14.7 6 16 5.2 17.6 5.2C20.7 5.2 23.2 7.6 23.2 10.9C23.2 17.8 14.7 23.2 14 23.2ZM14 18.2C14.4 18.2 18.5 15.5 18.5 12.1C18.5 10.5 17.3 9.4 15.8 9.4C15 9.4 14.3 9.8 14 10.3C13.7 9.8 13 9.4 12.2 9.4C10.7 9.4 9.5 10.5 9.5 12.1C9.5 15.5 13.6 18.2 14 18.2Z"
              fill="currentColor"
            />
          ) : (
            <path
              d="M14 23.2C13.3 23.2 4.8 17.8 4.8 10.9C4.8 7.6 7.3 5.2 10.4 5.2C12 5.2 13.3 6 14 7.1C14.7 6 16 5.2 17.6 5.2C20.7 5.2 23.2 7.6 23.2 10.9C23.2 17.8 14.7 23.2 14 23.2Z"
              fill={fillSoft}
              fillOpacity={softOpacity}
              stroke="currentColor"
              strokeWidth={sw}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
        </svg>
      );

    case 'repeat':
      return (
        <svg {...common}>
          <path
            d="M6.4 12.6V10.6C6.4 8.6 8 7 10 7H20.6M20.6 7L17.4 4M20.6 7L17.4 10"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.3}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M21.6 15.4V17.4C21.6 19.4 20 21 18 21H7.4M7.4 21L10.6 24M7.4 21L10.6 18"
            stroke="currentColor"
            strokeWidth={strokeWidth ?? 2.3}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'send':
      return (
        <svg {...common}>
          <path
            d="M23.1 6.1C23.4 5.1 22.5 4.2 21.5 4.5L5.2 10.1C4 10.5 4.1 12.2 5.3 12.5L11.8 14.1C12.3 14.2 12.7 14.6 12.8 15.1L14.4 21.6C14.7 22.8 16.4 22.9 16.8 21.7L23.1 6.1Z"
            fill={fillSoft}
            fillOpacity={active ? 1 : softOpacity}
            stroke="currentColor"
            strokeWidth={sw}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M12.4 14.6L16.4 10.6"
            stroke={active ? cutoutColor : 'currentColor'}
            strokeWidth={active ? 2.1 : 1.9}
            strokeLinecap="round"
          />
        </svg>
      );

    case 'lock':
      return (
        <svg {...common}>
          <path
            d="M9.2 12.4V9.4C9.2 6.75 11.35 4.6 14 4.6C16.65 4.6 18.8 6.75 18.8 9.4V12.4"
            stroke="currentColor"
            strokeWidth={sw}
            strokeLinecap="round"
          />
          <rect
            x="5.6"
            y="12.2"
            width="16.8"
            height="12"
            rx="4.2"
            fill={fillSoft}
            fillOpacity={active ? 1 : softOpacity}
            stroke="currentColor"
            strokeWidth={sw}
          />
          <circle
            cx="14"
            cy="18.2"
            r="1.9"
            fill={active ? cutoutColor : 'currentColor'}
          />
        </svg>
      );

    case 'watch-party':
      return (
        <svg {...common}>
          {/* Screen with true even-odd play triangle cutout from center */}
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M8 5.6H20C22.43 5.6 24.4 7.57 24.4 10V15.4C24.4 17.83 22.43 19.8 20 19.8H8C5.57 19.8 3.6 17.83 3.6 15.4V10C3.6 7.57 5.57 5.6 8 5.6ZM11.7 9.6C11.7 9.12 12.23 8.83 12.64 9.08L17.44 12.08C17.82 12.32 17.82 12.88 17.44 13.12L12.64 16.12C12.23 16.37 11.7 16.08 11.7 15.6V9.6Z"
            fill={active ? 'currentColor' : fillSoft}
            fillOpacity={active ? 1 : softOpacity}
            stroke={active ? 'none' : 'currentColor'}
            strokeWidth={active ? 0 : sw}
            strokeLinejoin="round"
          />
          <circle cx="9.2" cy="23.2" r="2" fill={active ? 'currentColor' : fillSoft} fillOpacity={active ? 1 : softOpacity} stroke={active ? 'none' : 'currentColor'} strokeWidth={active ? 0 : 1.9} />
          <circle cx="14" cy="22.8" r="2.2" fill={active ? 'currentColor' : fillSoft} fillOpacity={active ? 1 : softOpacity} stroke={active ? 'none' : 'currentColor'} strokeWidth={active ? 0 : 1.9} />
          <circle cx="18.8" cy="23.2" r="2" fill={active ? 'currentColor' : fillSoft} fillOpacity={active ? 1 : softOpacity} stroke={active ? 'none' : 'currentColor'} strokeWidth={active ? 0 : 1.9} />
        </svg>
      );

    case 'coin':
      return (
        <svg {...common}>
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M14 3.4C19.85 3.4 24.6 8.15 24.6 14C24.6 19.85 19.85 24.6 14 24.6C8.15 24.6 3.4 19.85 3.4 14C3.4 8.15 8.15 3.4 14 3.4ZM14 6.6C9.91 6.6 6.6 9.91 6.6 14C6.6 18.09 9.91 21.4 14 21.4C18.09 21.4 21.4 18.09 21.4 14C21.4 9.91 18.09 6.6 14 6.6ZM14 8.4C17.09 8.4 19.6 10.91 19.6 14C19.6 17.09 17.09 19.6 14 19.6C10.91 19.6 8.4 17.09 8.4 14C8.4 10.91 10.91 8.4 14 8.4ZM14 10.2L17.4 14L14 17.8L10.6 14L14 10.2Z"
            fill={active ? 'currentColor' : fillSoft}
            fillOpacity={active ? 1 : 0.85}
            stroke={active ? 'none' : 'currentColor'}
            strokeWidth={active ? 0 : 1.1}
          />
        </svg>
      );

    case 'crown':
      return (
        <svg {...common}>
          {/* Puffed rounded crown with true even-odd diamond jewel cutout */}
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M12.55 5.6C13.18 4.45 14.82 4.45 15.45 5.6L18.2 10.65C18.42 11.06 18.95 11.18 19.33 10.9L21.98 8.92C23.02 8.15 24.48 9.02 24.28 10.3L22.92 18.9C22.74 20.02 21.77 20.85 20.64 20.85H7.36C6.23 20.85 5.26 20.02 5.08 18.9L3.72 10.3C3.52 9.02 4.98 8.15 6.02 8.92L8.67 10.9C9.05 11.18 9.58 11.06 9.8 10.65L12.55 5.6ZM14 11.3L16.35 14.2L14 17.1L11.65 14.2L14 11.3Z"
            fill={active ? 'currentColor' : fillSoft}
            fillOpacity={active ? 1 : softOpacity}
            stroke={active ? 'none' : 'currentColor'}
            strokeWidth={active ? 0 : sw}
            strokeLinejoin="round"
          />
          <rect
            x="6.4"
            y="22.1"
            width="15.2"
            height="2.5"
            rx="1.25"
            fill={active ? 'currentColor' : fillSoft}
            fillOpacity={active ? 0.92 : softOpacity}
            stroke={active ? 'none' : 'currentColor'}
            strokeWidth={active ? 0 : Math.max(0, sw - 0.5)}
          />
        </svg>
      );

    case 'compose':
      return (
        <svg {...common}>
          {/* Plump rounded note tile with TRUE transparent cross/plus cutout */}
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M9.4 4.2H18.6A5.2 5.2 0 0 1 23.8 9.4V18.6A5.2 5.2 0 0 1 18.6 23.8H9.4A5.2 5.2 0 0 1 4.2 18.6V9.4A5.2 5.2 0 0 1 9.4 4.2ZM12.8 9.6A1.2 1.2 0 0 1 15.2 9.6V12.8H18.4A1.2 1.2 0 0 1 18.4 15.2H15.2V18.4A1.2 1.2 0 0 1 12.8 18.4V15.2H9.6A1.2 1.2 0 0 1 9.6 12.8H12.8V9.6Z"
            fill={active ? 'currentColor' : fillSoft}
            fillOpacity={active ? 1 : softOpacity}
            stroke={active ? 'none' : 'currentColor'}
            strokeWidth={active ? 0 : sw}
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'all-items':
      return (
        <svg {...common}>
          {/* Plump rounded square with TRUE 2x2 squircle cutouts */}
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M9 3.6H19A5.4 5.4 0 0 1 24.4 9V19A5.4 5.4 0 0 1 19 24.4H9A5.4 5.4 0 0 1 3.6 19V9A5.4 5.4 0 0 1 9 3.6ZM9.6 8.2H11.4A1.4 1.4 0 0 1 12.8 9.6V11.4A1.4 1.4 0 0 1 11.4 12.8H9.6A1.4 1.4 0 0 1 8.2 11.4V9.6A1.4 1.4 0 0 1 9.6 8.2ZM16.6 8.2H18.4A1.4 1.4 0 0 1 19.8 9.6V11.4A1.4 1.4 0 0 1 18.4 12.8H16.6A1.4 1.4 0 0 1 15.2 11.4V9.6A1.4 1.4 0 0 1 16.6 8.2ZM9.6 15.2H11.4A1.4 1.4 0 0 1 12.8 16.6V18.4A1.4 1.4 0 0 1 11.4 19.8H9.6A1.4 1.4 0 0 1 8.2 18.4V16.6A1.4 1.4 0 0 1 9.6 15.2ZM16.6 15.2H18.4A1.4 1.4 0 0 1 19.8 16.6V18.4A1.4 1.4 0 0 1 18.4 19.8H16.6A1.4 1.4 0 0 1 15.2 18.4V16.6A1.4 1.4 0 0 1 16.6 15.2Z"
            fill={active ? 'currentColor' : fillSoft}
            fillOpacity={active ? 1 : softOpacity}
            stroke={active ? 'none' : 'currentColor'}
            strokeWidth={active ? 0 : sw}
          />
        </svg>
      );

    case 'continue-play':
      return (
        <svg {...common}>
          {/* Plump circular medallion with TRUE play triangle cutout */}
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M14 3.4A10.6 10.6 0 1 1 14 24.6A10.6 10.6 0 1 1 14 3.4ZM11.5 9.6C11.5 8.85 12.35 8.4 13 8.8L19.1 12.7C19.7 13.1 19.7 13.9 19.1 14.3L13 18.2C12.35 18.6 11.5 18.15 11.5 17.4V9.6Z"
            fill={active ? 'currentColor' : fillSoft}
            fillOpacity={active ? 1 : softOpacity}
            stroke={active ? 'none' : 'currentColor'}
            strokeWidth={active ? 0 : sw}
          />
        </svg>
      );

    case 'status-watching':
      return (
        <svg {...common}>
          {/* Plump rounded eye with TRUE hollow iris/pupil cutout */}
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M14 6.2C8.4 6.2 4.1 10.4 2.7 13.3C2.43 13.75 2.43 14.25 2.7 14.7C4.1 17.6 8.4 21.8 14 21.8C19.6 21.8 23.9 17.6 25.3 14.7C25.57 14.25 25.57 13.75 25.3 13.3C23.9 10.4 19.6 6.2 14 6.2ZM14 9.7A4.3 4.3 0 1 0 14 18.3A4.3 4.3 0 1 0 14 9.7Z"
            fill={active ? 'currentColor' : fillSoft}
            fillOpacity={active ? 1 : softOpacity}
            stroke={active ? 'none' : 'currentColor'}
            strokeWidth={active ? 0 : sw}
          />
          <circle cx="14" cy="14" r="1.9" fill="currentColor" fillOpacity={active ? 1 : 0.85} />
        </svg>
      );

    case 'more-dots':
      return (
        <svg {...common}>
          {/* Plump rounded pill capsule with 3 TRUE transparent dot cutouts */}
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M8.6 8.2H19.4A5.8 5.8 0 0 1 25.2 14A5.8 5.8 0 0 1 19.4 19.8H8.6A5.8 5.8 0 0 1 2.8 14A5.8 5.8 0 0 1 8.6 8.2ZM8.8 12.2A1.8 1.8 0 1 0 8.8 15.8A1.8 1.8 0 1 0 8.8 12.2ZM14 12.2A1.8 1.8 0 1 0 14 15.8A1.8 1.8 0 1 0 14 12.2ZM19.2 12.2A1.8 1.8 0 1 0 19.2 15.8A1.8 1.8 0 1 0 19.2 12.2Z"
            fill={active ? 'currentColor' : fillSoft}
            fillOpacity={active ? 1 : softOpacity}
            stroke={active ? 'none' : 'currentColor'}
            strokeWidth={active ? 0 : sw}
          />
        </svg>
      );

    case 'status-completed':
      return (
        <svg {...common}>
          {/* Plump circle with TRUE transparent rounded checkmark cutout */}
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M14 3.4A10.6 10.6 0 1 1 14 24.6A10.6 10.6 0 1 1 14 3.4ZM9.7 13.7C9.2 13.2 9.2 12.4 9.7 11.9C10.2 11.4 11 11.4 11.5 11.9L13.1 13.5L16.7 9.9C17.2 9.4 18 9.4 18.5 9.9C19 10.4 19 11.2 18.5 11.7L14 16.2C13.5 16.7 12.7 16.7 12.2 16.2L9.7 13.7Z"
            fill={active ? 'currentColor' : fillSoft}
            fillOpacity={active ? 1 : softOpacity}
            stroke={active ? 'none' : 'currentColor'}
            strokeWidth={active ? 0 : sw}
          />
        </svg>
      );

    case 'status-paused':
      return (
        <svg {...common}>
          {/* Plump rounded squircle with TRUE dual pause-bar cutouts */}
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M9 3.6H19A5.4 5.4 0 0 1 24.4 9V19A5.4 5.4 0 0 1 19 24.4H9A5.4 5.4 0 0 1 3.6 19V9A5.4 5.4 0 0 1 9 3.6ZM10.4 9.2A1.4 1.4 0 0 1 13.2 9.2V18.8A1.4 1.4 0 0 1 10.4 18.8V9.2ZM14.8 9.2A1.4 1.4 0 0 1 17.6 9.2V18.8A1.4 1.4 0 0 1 14.8 18.8V9.2Z"
            fill={active ? 'currentColor' : fillSoft}
            fillOpacity={active ? 1 : softOpacity}
            stroke={active ? 'none' : 'currentColor'}
            strokeWidth={active ? 0 : sw}
          />
        </svg>
      );

    case 'status-dropped':
      return (
        <svg {...common}>
          {/* Plump circle with TRUE rounded X cutout */}
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M14 3.4A10.6 10.6 0 1 1 14 24.6A10.6 10.6 0 1 1 14 3.4ZM10.3 10.3C10.8 9.8 11.6 9.8 12.1 10.3L14 12.2L15.9 10.3C16.4 9.8 17.2 9.8 17.7 10.3C18.2 10.8 18.2 11.6 17.7 12.1L15.8 14L17.7 15.9C18.2 16.4 18.2 17.2 17.7 17.7C17.2 18.2 16.4 18.2 15.9 17.7L14 15.8L12.1 17.7C11.6 18.2 10.8 18.2 10.3 17.7C9.8 17.2 9.8 16.4 10.3 15.9L12.2 14L10.3 12.1C9.8 11.6 9.8 10.8 10.3 10.3Z"
            fill={active ? 'currentColor' : fillSoft}
            fillOpacity={active ? 1 : softOpacity}
            stroke={active ? 'none' : 'currentColor'}
            strokeWidth={active ? 0 : sw}
          />
        </svg>
      );

    case 'gamepad':
    case 'game':
      return (
        <svg {...common}>
          {active ? (
            /* Solid plump rounded controller with TRUE transparent D-pad + action dot cutouts */
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M9.4 7.8H18.6C21.9 7.8 24.4 10.1 24.9 13.3L25.6 18.1C26 20.6 24.1 22.8 21.6 22.8C20.2 22.8 19 22.1 18.3 20.9L17.3 19.3C16.9 18.7 16.3 18.4 15.6 18.4H12.4C11.7 18.4 11.1 18.7 10.7 19.3L9.7 20.9C9 22.1 7.8 22.8 6.4 22.8C3.9 22.8 2 20.6 2.4 18.1L3.1 13.3C3.6 10.1 6.1 7.8 9.4 7.8ZM8.9 11.2A1 1 0 0 1 10.9 11.2V12.5H12.2A1 1 0 0 1 12.2 14.5H10.9V15.8A1 1 0 0 1 8.9 15.8V14.5H7.6A1 1 0 0 1 7.6 12.5H8.9V11.2ZM17.6 12.4A1.35 1.35 0 1 1 17.599 12.4ZM20.2 14.9A1.35 1.35 0 1 1 20.199 14.9Z"
              fill="currentColor"
            />
          ) : (
            <>
              <path
                d="M9.4 7.8H18.6C21.9 7.8 24.4 10.1 24.9 13.3L25.6 18.1C26 20.6 24.1 22.8 21.6 22.8C20.2 22.8 19 22.1 18.3 20.9L17.3 19.3C16.9 18.7 16.3 18.4 15.6 18.4H12.4C11.7 18.4 11.1 18.7 10.7 19.3L9.7 20.9C9 22.1 7.8 22.8 6.4 22.8C3.9 22.8 2 20.6 2.4 18.1L3.1 13.3C3.6 10.1 6.1 7.8 9.4 7.8Z"
                fill={fillSoft}
                fillOpacity={softOpacity}
                stroke="currentColor"
                strokeWidth={sw}
                strokeLinejoin="round"
              />
              <path
                d="M9.9 11.5V15.5M7.9 13.5H11.9"
                stroke="currentColor"
                strokeWidth="2.0"
                strokeLinecap="round"
              />
              <circle cx="17.8" cy="12.3" r="1.25" fill="currentColor" />
              <circle cx="20.1" cy="14.7" r="1.25" fill="currentColor" />
            </>
          )}
        </svg>
      );
  }
}

export default KagemiIcon;
