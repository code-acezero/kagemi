import { ImageResponse } from 'next/og';

export const runtime = 'edge';
export const alt = 'Kagemi — Every Story, One Home';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#09090b',
          position: 'relative',
          overflow: 'hidden',
          fontFamily: 'ui-rounded, system-ui, -apple-system, sans-serif',
        }}
      >
        {/* Soft Orange Ambient Radial Wash (top-left) */}
        <div
          style={{
            position: 'absolute',
            top: '-180px',
            left: '-140px',
            width: '680px',
            height: '680px',
            borderRadius: '9999px',
            background:
              'radial-gradient(circle, rgba(249,115,22,0.34) 0%, rgba(234,88,12,0.12) 45%, rgba(9,9,11,0) 72%)',
          }}
        />

        {/* Soft Pure White Ambient Radial Wash (bottom-right) */}
        <div
          style={{
            position: 'absolute',
            bottom: '-220px',
            right: '-140px',
            width: '640px',
            height: '640px',
            borderRadius: '9999px',
            background:
              'radial-gradient(circle, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0.04) 48%, rgba(9,9,11,0) 72%)',
          }}
        />

        {/* Center Frosted Rounded Carbon Card */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            width: '1040px',
            height: '490px',
            borderRadius: '44px',
            background: 'rgba(18, 18, 22, 0.86)',
            boxShadow: '0 40px 100px rgba(0, 0, 0, 0.72), inset 0 1px 0 rgba(255, 255, 255, 0.14)',
            padding: '56px 64px',
            position: 'relative',
          }}
        >
          {/* Kagemi White, Black & Orange Yin-Yang Mark */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '88px',
              height: '88px',
              borderRadius: '9999px',
              boxShadow: '0 12px 36px rgba(249, 115, 22, 0.42)',
              marginBottom: '26px',
            }}
          >
            <svg width="88" height="88" viewBox="0 0 24 24">
              <defs>
                <linearGradient id="og_orange" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#fb923c" />
                  <stop offset="52%" stopColor="#f97316" />
                  <stop offset="100%" stopColor="#9a3412" />
                </linearGradient>
                <linearGradient id="og_white" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#ffffff" />
                  <stop offset="100%" stopColor="#e4e4e7" />
                </linearGradient>
              </defs>
              <circle cx="12" cy="12" r="10.5" fill="url(#og_white)" stroke="#18181b" strokeWidth="0.9" />
              <path fill="url(#og_orange)" d="M12 1.5a10.5 10.5 0 0 1 0 21 5.25 5.25 0 0 1 0-10.5 5.25 5.25 0 0 0 0-10.5z" />
              <circle cx="12" cy="6.75" r="1.75" fill="url(#og_orange)" />
              <circle cx="12" cy="17.25" r="1.75" fill="#ffffff" />
            </svg>
          </div>

          {/* Bold Rounded Headline */}
          <div
            style={{
              display: 'flex',
              fontSize: '74px',
              fontWeight: 800,
              letterSpacing: '-0.03em',
              lineHeight: 1.05,
              color: '#ffffff',
              marginBottom: '14px',
            }}
          >
            Kagemi
          </div>

          <div
            style={{
              display: 'flex',
              fontSize: '28px',
              fontWeight: 600,
              color: 'rgba(255, 255, 255, 0.58)',
              letterSpacing: '-0.01em',
              marginBottom: '38px',
            }}
          >
            Every story, one home.
          </div>

          {/* Clean Borderless Realm Pills */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
            }}
          >
            {['Anime', 'Flixverse', 'Mangvels', 'Shorts', 'KagePlay'].map((label, idx) => (
              <div
                key={label}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '11px 24px',
                  borderRadius: '9999px',
                  fontSize: '19px',
                  fontWeight: 700,
                  backgroundColor:
                    idx === 0 ? '#ffffff' : idx === 4 ? '#f97316' : 'rgba(255, 255, 255, 0.09)',
                  color: idx === 0 ? '#09090b' : idx === 4 ? '#09090b' : 'rgba(255, 255, 255, 0.88)',
                }}
              >
                {label}
              </div>
            ))}
          </div>

          {/* Subtle domain footer */}
          <div
            style={{
              position: 'absolute',
              bottom: '22px',
              display: 'flex',
              fontSize: '16px',
              fontWeight: 600,
              color: 'rgba(255, 255, 255, 0.36)',
              letterSpacing: '0.02em',
            }}
          >
            kagemi.site
          </div>
        </div>
      </div>
    ),
    { ...size }
  );
}
