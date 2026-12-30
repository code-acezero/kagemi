---
name: nholm-ui
description: Kagemi's Nholm UI design system (Pure Monochrome + Subtle Mint, Material You / iOS 26 liquid glass, Fredoka rounded typography, custom puffed icons, edge feathers, and heavy-weighted iOS glide scrolling). Use whenever designing, building, or auditing any page, component, nav, modal, icon, card, or animation in this repository.
---

# Nholm UI — Kagemi Design System Skill

Follow these mandatory standards across every page, component, modal, navigation bar, and interaction in Kagemi.

---

## 1. Color System — Pure Monochrome + Deep Crimson Red → Royal Purple & Cream
- **Carbon surfaces (dark mode default)**: `#09090b` (canvas), `#121215` (surface), `#1c1c21` / `#1e1e22` (container), `#27272e` (elevated).
- **Primary interactive pills**: stark `#ffffff` background with `#09090b` carbon ink (invert cleanly in light mode: `#09090b` background with `#ffffff` ink).
- **Main Living Accent — Deep Crimson Red (`#c8102e` / `#9b0b22` / `#560516`) → Royal Purple (`#9333ea` / `#6d28d9`)**: used for `ShadowLogo` frosted jewel morphing/arcs, selection tint (`rgba(185,28,28,0.38)`), XP/progress highlights, and active subtle indicators (avoid warm `#ef4444` orange-leaning red under frosted white glares — prefer blue-leaning crimson `#c8102e`).
- **Warm Cream / Champagne Accent (`#f3e6cc`)**: reserved for currency, rewards, crowns, checklists, and store CTAs.
- **No `ring-*` or `border-*` wireframe strokes** on active cards/tiles — show active state via soft tonal surface elevation (`bg-white/[0.08]`) or stark monochrome pill inversion (`bg-white text-[#09090b]`).
- **Media-Adaptive Monet**: allow media posters/backdrops/players to softly tint their immediate surrounding ambient glow (`--spot-surface` / `.m3-poster-glow`), while keeping global navigation chrome Pure Monochrome.

---

## 2. Typography — Rounded Puffed Font First
- **`Fredoka` (`var(--font-m3-display)`) is the primary font everywhere**: headings, body UI, navigation, pills, buttons, level badges, numbers, and toasts (`var(--font-m3-display), var(--font-m3-body), ui-rounded, sans-serif`).
- Give display headings generous line-height (`leading-[1.15]`–`leading-[1.2]`) and slight bottom padding (`pb-1` / `pb-1.5`) so descenders (`g`, `y`, `p`, `j`) never clip.
- Avoid harsh condensed, monospace, or shouting uppercase styles (`font-lemon`, `font-black uppercase tracking-[0.2em]`).

---

## 3. Borderless, Strokeless Surfaces & Breathing Space
- **Zero wireframe boxes**: avoid nested `border border-white/...` rectangles and boxed pills. Separate elements with soft tonal surface elevation (`rgba(255,255,255,0.04–0.08)`), frosted glass blur, and generous whitespace.
- **Plump rounded geometry**:
  - Outer containers/panels: `rounded-[32px]`–`rounded-[38px]`
  - Grouped inset lists/cards: `rounded-[24px]`–`rounded-[30px]`
  - Inputs/selects: borderless `48px` tall `rounded-[22px]` tonal wells
  - Buttons, pills, switches, badges: `rounded-full`
- **Generous scale & air**: comfortable body sizes (`14–16.5px`), roomy icons (`20–24px` in `36–44px` circular tiles), and airy padding (`p-6`–`p-11`, `gap-6`–`gap-10`).

---

## 4. Custom Puffed Rounded Icon Pack
- Use **`KagemiIcon`** (`src/components/UIx/KagemiIcons.tsx`) everywhere — add new icons in the same plush style whenever one is missing.
- Inactive state: soft rounded stroke + gentle cushion fill (`fillOpacity: 0.14–0.22`).
- Active state: solid plump silhouette with crisp negative-space cutouts.
- **NEVER** use `Sparkles` / `Sparkle` icons, duplicate icons for different options in the same menu, pulsing/breathing dots (`animate-pulse`, `animate-ping`), or decorative colored status dots.

---

## 5. Edge Feathers & Scrollable Panel Blending
- **Top & Bottom Viewport Edge Feathers (`ViewportFeathers.tsx`)**: every primary page uses feathered transparent blur edges at BOTH the top (`92px`, `blur(16px)`, `rounded-b-[28px]`) and bottom (`108px`, `blur(18px)`, `rounded-t-[32px]`) so scrolling content dissolves smoothly beneath the Top Nav and floating `LiquidDock`.
- **Internal Scroll Regions (e.g., Sidebars)**: keep header controls (`Back`, `Collapse`) pinned (`shrink-0`) outside the scroll area, and apply progressive top/bottom CSS mask feathers (`mask-image: linear-gradient(to bottom, transparent 0px, black 24px, black calc(100% - 28px), transparent 100%)`) on the scrollable list.
- **Overlay Blur Layering**: full-page blur backdrops (search, notifications, avatar modals) portal to `document.body` at `z-[99990]`, strictly **below** Bottom Nav (`z-[99999]`) and Top Nav (`z-[100000]`), so both navigation bars stay sharp and focused while content blurs.
- **Full-Width Alignment**: all page content matches `TopNav` (`w-full px-3 sm:px-5`), never trapped in artificial narrow `max-w-6xl` / `max-w-7xl` gutters.

---

## 6. Heavy-Weighted iOS Glide Scroll & Motion (Mandatory Everywhere)
- **Global Heavy Inertia Scroll (`IosScrollGlide.tsx`)**: mounted globally in `src/app/layout.tsx`. Uses frame-rate independent exponential damping (`DAMPING = 0.075`) on fine-pointer desktop wheel events driving native `window.scrollY` (`behavior: 'instant'`), so every page scroll glides heavily and settles smoothly like a luxury weighted object at 60/120/144Hz.
- Keep `html { scroll-behavior: auto; }` so CSS smooth scroll never fights wheel inertia ticks (use explicit `behavior: 'smooth'` only on button actions like `Back to top` and anchor pills).
- Always bypass inner scrollable panels, modals, inputs, and touch/mobile devices (where iOS/Android provide native momentum).
- Combine with native GPU scroll-driven section reveals (`.ios-scroll-glide`) and respect `prefers-reduced-motion: reduce`.
- **iOS spring & glide curves**: `[0.32, 0.72, 0, 1]` for sheets, drawers, sidebar shrink/expand (`duration: 0.34`), and transitions; damped springs (`stiffness: 420–520, damping: 26–32`) for liquid dock lens dragging and tactile toggles (`.ios-tap`).
- **True horizontal centering**: center floating Top Nav bars/search islands via `sm:fixed sm:left-1/2 sm:-translate-x-1/2` so they match centered suggestion sheets pixel-for-pixel regardless of left label width.

---

## 7. Interactive Details
- **Pets**: keep original high-res colored sprite pets (default **`Kage`**, ordered `Kage → Bao → Kitsune`), softly tuned with theme-matching finishes (`Noir Mint` default) and subtle mint boop aura — never flat B&W or sloppy pixel/vector replacements.
- **Profile Level Badges**: gaming-style rounded hex-shield crests (`UserLevelBadge`) with `Fredoka` numerals and Monochrome → Electric Mint tier progression.
- **Toasts**: delivered inside the Top Nav Dynamic Whisper Island with no pet name and clean rounded copy.

---

## 8. Symmetrical Lockups, True Cutouts & Swiss-Grid Alignment (Mandatory)
- **True `fillRule="evenodd"` Icon Cutouts**: every solid `active` `KagemiIcon` (`shield`, `calendar`, `palette`, `crown`, `bookmark`, `tv`, `explore`, `message`, `heart`, `camera`, `compose`, `watch-party`, `coin`) MUST cut internal details out via a single compound path with `fillRule="evenodd" clipRule="evenodd"` — never paint white inner strokes/shapes that disappear on white/light icons.
- **Symmetrical Header Lockups (Icon Height = Title + Subtext Height)**:
  - Pair container-less puffed icons (`38px–46px`) beside `flex flex-col justify-center` title + compact subtext (`leading-[1.08]` on title, `leading-none mt-1` on subtext) so the icon's top/bottom edges align symmetrically with the combined text stack.
  - Keep subtexts crisp and short (3–6 words) so lockups never feel tall or lopsided.
- **Zero Orphan Gaps & Full-Width Expansion**:
  - Expand tile collections to fill the full edge-to-edge width (`flex flex-wrap justify-center gap-3.5 sm:gap-4` with `flex-1 basis-[185px] max-w-[260px]`) so full rows stretch cleanly and any final partial row stays centered symmetrically.
- **Swiss-Grid 2-Band Hero Headers**:
  - **Band 1**: only the avatar overlaps the cover banner (`relative z-20 -mt-16`); place the tight 2-line identity lockup (`Name (Title)` + `@handle`) and right-side action pills (`h-11`) in a horizontally centered row below the banner edge.
  - **Band 2**: bio and quiet context/social row span full-width beneath the avatar, flush with the exact left edge of the Avatar, Stats Dock, and Tab Pill Dock. Never nest bio inside the narrow avatar column.
- **Custom Frosted Dropdowns**: never use raw native `<select>` elements inside Nholm UI headers — global `<select>` styling introduces double arrows and misaligned text. Use borderless frosted `AnimatePresence` floating pill menus (`rounded-[24px] bg-[#141419]/95 backdrop-blur-2xl`) with rotating `chevron-down`, active check mark, click-outside close, and `Escape` close.
- **Right-Aligned Header Toolbars**: keep section titles on the left and filters/search/CTA buttons strictly right-aligned on the same row (`md:flex-row md:items-center md:justify-between` + `md:ml-auto md:flex-nowrap`).
- **Frame & Modal Performance**: always pass `previewMode` to `<FantasyFrame />` tiles inside grids so only the hovered card animates; reserve `animate="always"` + `parallax` exclusively for full-size preview modals (`showLevelTag={false}`, arrows aligned inside the same flex row as the frame stage).
- **Persistent Tab State**: persist active profile/section tabs via URL query (`?tab=...`) + `sessionStorage` so page reloads stay on the current view.
