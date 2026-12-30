'use client';

import React, { useEffect, useId, useRef } from 'react';

interface Point {
    x: number;
    y: number;
}

interface BoltBranch {
    points: Point[];
    depth: number; // 0 = main leader trunk, 1 = primary fork, 2 = hairline twig
    width: number;
}

interface ActiveDischarge {
    branches: BoltBranch[];
    age: number;
    duration: number;
    restrikes: number[]; // fractional ages where bolt briefly re-flashes
    isBridge: boolean;
}

interface Spark {
    x: number;
    y: number;
    vx: number;
    vy: number;
    life: number;
    maxLife: number;
    size: number;
}

/**
 * Recursive midpoint-displacement lightning generator.
 * Produces authentic, irregular, organic electrical arcs with zero clip-art zigzags.
 */
function subdivideBolt(
    a: Point,
    b: Point,
    disp: number,
    minSegLen: number,
    out: Point[] = []
): Point[] {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= minSegLen || disp < 0.45) {
        if (out.length === 0) out.push(a);
        out.push(b);
        return out;
    }
    const nx = -dy / dist;
    const ny = dx / dist;
    const offset = (Math.random() - 0.5) * 2 * disp;
    const mid: Point = {
        x: (a.x + b.x) * 0.5 + nx * offset,
        y: (a.y + b.y) * 0.5 + ny * offset,
    };
    subdivideBolt(a, mid, disp * 0.54, minSegLen, out);
    subdivideBolt(mid, b, disp * 0.54, minSegLen, out);
    return out;
}

/**
 * Build a complete multi-fork bolt tree with tapering branch depths.
 */
function buildBoltTree(
    start: Point,
    end: Point,
    displacement: number,
    branchChance: number,
    baseWidth: number
): BoltBranch[] {
    const branches: BoltBranch[] = [];
    const mainPts = subdivideBolt(start, end, displacement, 3.2);
    branches.push({ points: mainPts, depth: 0, width: baseWidth });

    // Primary forks radiating organically forward from interior vertices
    for (let i = 2; i < mainPts.length - 2; i++) {
        if (Math.random() < branchChance) {
            const origin = mainPts[i];
            const prev = mainPts[i - 1];
            const baseAngle = Math.atan2(origin.y - prev.y, origin.x - prev.x);
            const spread = (Math.random() > 0.5 ? 1 : -1) * (0.38 + Math.random() * 0.68);
            const len = 8 + Math.random() * 16;
            const target: Point = {
                x: origin.x + Math.cos(baseAngle + spread) * len,
                y: origin.y + Math.sin(baseAngle + spread) * len,
            };
            const forkPts = subdivideBolt(origin, target, len * 0.24, 2.8);
            branches.push({ points: forkPts, depth: 1, width: baseWidth * 0.58 });

            // Hairline tertiary sub-fork
            if (Math.random() < 0.45 && forkPts.length > 3) {
                const subIdx = Math.floor(forkPts.length * (0.35 + Math.random() * 0.35));
                const subOrigin = forkPts[subIdx];
                const subAngle = baseAngle + spread + (Math.random() - 0.5) * 0.9;
                const subLen = 4 + Math.random() * 8;
                const subTarget: Point = {
                    x: subOrigin.x + Math.cos(subAngle) * subLen,
                    y: subOrigin.y + Math.sin(subAngle) * subLen,
                };
                branches.push({
                    points: subdivideBolt(subOrigin, subTarget, subLen * 0.26, 2.2),
                    depth: 2,
                    width: baseWidth * 0.32,
                });
            }
        }
    }

    return branches;
}

/**
 * Sample the live RGB color matching the sphere's 8s Crimson -> Magenta -> Royal Purple cycle.
 */
function sampleCycleRgb(tSec: number): [number, number, number] {
    const p = ((tSec % 8) + 8) % 8 / 8; // 0..1
    const c0: [number, number, number] = [210, 18, 52];   // True deep crimson (#d21234)
    const c1: [number, number, number] = [219, 39, 119];  // Velvet magenta (#db2777)
    const c2: [number, number, number] = [147, 51, 234];  // Royal purple (#9333ea)

    const lerp = (a: [number, number, number], b: [number, number, number], f: number): [number, number, number] => [
        Math.round(a[0] + (b[0] - a[0]) * f),
        Math.round(a[1] + (b[1] - a[1]) * f),
        Math.round(a[2] + (b[2] - a[2]) * f),
    ];

    if (p < 0.35) return lerp(c0, c1, p / 0.35);
    if (p < 0.68) return lerp(c1, c2, (p - 0.35) / 0.33);
    return lerp(c2, c0, (p - 0.68) / 0.32);
}

const ShadowLogo = ({
    size = 'w-8 h-8',
    spinDuration = '11s',
    bridgeToTitle = false,
}: {
    size?: string;
    spinDuration?: string;
    /** When true (TopNav lockup), fires stochastic high-voltage arcs into the Kagemi wordmark */
    bridgeToTitle?: boolean;
}) => {
    const rawId = useId();
    const id = rawId.replace(/:/g, '_');
    const canvasRef = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d', { alpha: true });
        if (!ctx) return;

        const reduced =
            typeof matchMedia !== 'undefined' &&
            matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (reduced) return;

        // Logical coordinate space (centered on the sphere rim)
        // Left margin = 22px, Sphere = 36px (center cx=40, cy=36), Right space = 130px covering full "Kagemi" wordmark
        const W = bridgeToTitle ? 172 : 80;
        const H = 72;
        const cx = 40;
        const cy = 36;
        const R = 17.5; // matches w-9 h-9 visual rim (~18px radius)

        const applyDpr = () => {
            const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
            canvas.width = Math.round(W * dpr);
            canvas.height = Math.round(H * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        };
        applyDpr();

        const discharges: ActiveDischarge[] = [];
        const sparks: Spark[] = [];

        let lastTs = performance.now();
        let nextCrawlerIn = 0.35 + Math.random() * 0.75;
        let nextBridgeIn = bridgeToTitle ? 0.8 + Math.random() * 1.1 : Infinity;
        let titleImpulse = 0; // 0..1 electrical illumination impulse sent to TopNav title DOM node
        let logoImpulse = 0;  // 0..1 recoil & corona impulse sent to the Yin-Yang sphere wrapper
        let rafId = 0;

        const spawnRimArc = () => {
            const a1 = Math.random() * Math.PI * 2;
            const span = (Math.random() > 0.5 ? 1 : -1) * (0.75 + Math.random() * 1.25);
            const a2 = a1 + span;
            const start: Point = {
                x: cx + Math.cos(a1) * (R + (Math.random() - 0.3) * 2),
                y: cy + Math.sin(a1) * (R + (Math.random() - 0.3) * 2),
            };
            const end: Point = {
                x: cx + Math.cos(a2) * (R + Math.random() * 4.5),
                y: cy + Math.sin(a2) * (R + Math.random() * 4.5),
            };
            discharges.push({
                branches: buildBoltTree(start, end, 6.2, 0.24, 0.65),
                age: 0,
                duration: 0.14 + Math.random() * 0.14,
                restrikes: Math.random() < 0.45 ? [0.35 + Math.random() * 0.2] : [],
                isBridge: false,
            });
            logoImpulse = Math.max(logoImpulse, 0.55);
            // 2-4 tiny sparks tangentially from anchor
            for (let i = 0; i < 2 + Math.floor(Math.random() * 3); i++) {
                const ang = a2 + (Math.random() - 0.5) * 0.9;
                const spd = 22 + Math.random() * 38;
                sparks.push({
                    x: end.x,
                    y: end.y,
                    vx: Math.cos(ang) * spd,
                    vy: Math.sin(ang) * spd,
                    life: 0,
                    maxLife: 0.22 + Math.random() * 0.28,
                    size: 0.4 + Math.random() * 0.5,
                });
            }
        };

        const spawnBridgeArc = () => {
            // Starts from the right rim of the Yin-Yang sphere, strikes cleanly into "Kagemi"
            const a1 = (Math.random() - 0.5) * 0.78;
            const start: Point = {
                x: cx + Math.cos(a1) * R,
                y: cy + Math.sin(a1) * R,
            };
            const strikeX = cx + R + 32 + Math.random() * 44; // hits "K", "a", "g", "e"
            const strikeY = cy + (Math.random() - 0.5) * 11;
            const end: Point = { x: strikeX, y: strikeY };

            // 1. Primary sleek high-voltage bridge filament from sphere → title
            discharges.push({
                branches: buildBoltTree(start, end, 10.5, 0.28, 0.78),
                age: 0,
                duration: 0.28 + Math.random() * 0.16,
                restrikes: [0.26 + Math.random() * 0.1, 0.6 + Math.random() * 0.12],
                isBridge: true,
            });

            // 2. Cascade razor-thin surface arc jumping across the rest of the "Kagemi" letters
            const cascadeEndX = Math.min(W - 8, strikeX + 34 + Math.random() * 28);
            const cascadeEndY = cy + (Math.random() - 0.5) * 10;
            discharges.push({
                branches: buildBoltTree(
                    end,
                    { x: cascadeEndX, y: cascadeEndY },
                    6.2,
                    0.32,
                    0.55
                ),
                age: 0,
                duration: 0.24 + Math.random() * 0.14,
                restrikes: [0.42 + Math.random() * 0.15],
                isBridge: true,
            });

            // 3. Companion hairline twin streamer from sphere rim
            if (Math.random() < 0.78) {
                const a2 = (Math.random() - 0.5) * 1.1;
                discharges.push({
                    branches: buildBoltTree(
                        { x: cx + Math.cos(a2) * R, y: cy + Math.sin(a2) * R },
                        { x: strikeX - 4 - Math.random() * 14, y: strikeY + (Math.random() - 0.5) * 12 },
                        8.0,
                        0.18,
                        0.48
                    ),
                    age: 0,
                    duration: 0.2 + Math.random() * 0.12,
                    restrikes: [],
                    isBridge: true,
                });
            }

            // Scatter tiny crisp sparks from both the sphere launch & Kagemi strike impact
            const count = 8 + Math.floor(Math.random() * 6);
            for (let i = 0; i < count; i++) {
                const originX = i < 3 ? start.x : i % 2 === 0 ? strikeX : cascadeEndX;
                const originY = i < 3 ? start.y : i % 2 === 0 ? strikeY : cascadeEndY;
                const ang = (Math.random() - 0.5) * Math.PI * 1.9;
                const spd = 28 + Math.random() * 68;
                sparks.push({
                    x: originX,
                    y: originY,
                    vx: Math.cos(ang) * spd,
                    vy: Math.sin(ang) * spd,
                    life: 0,
                    maxLife: 0.28 + Math.random() * 0.36,
                    size: 0.42 + Math.random() * 0.6,
                });
            }
            titleImpulse = 1.0;
            logoImpulse = 1.0;
        };

        const strokePath = (pts: Point[]) => {
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) {
                ctx.lineTo(pts[i].x, pts[i].y);
            }
            ctx.stroke();
        };

        const sphereRef = canvas.parentElement?.querySelector('.shadow-logo-sphere') as HTMLElement | null;

        const updateLogoAndTitleShock = (
            lImp: number,
            tImp: number,
            r: number,
            g: number,
            b: number
        ) => {
            if (sphereRef) {
                if (lImp < 0.02) {
                    sphereRef.style.transform = '';
                } else {
                    const sx = (Math.random() - 0.5) * 1.0 * lImp;
                    const sy = (Math.random() - 0.5) * 1.0 * lImp;
                    const sc = 1 + 0.045 * lImp;
                    sphereRef.style.transform = `translate3d(${sx.toFixed(2)}px, ${sy.toFixed(2)}px, 0) scale(${sc.toFixed(3)})`;
                }
            }

            if (!bridgeToTitle) return;
            const el = document.getElementById('kagemi-brand-wordmark');
            if (!el) return;
            if (tImp < 0.02) {
                el.style.textShadow = '';
                el.style.filter = '';
                el.style.transform = '';
                el.style.color = '';
                return;
            }
            const jx = (Math.random() - 0.5) * 1.6 * tImp;
            const jy = (Math.random() - 0.5) * 1.1 * tImp;
            const sc = 1 + 0.022 * tImp;
            // Subtle white -> hot charged crimson/purple tint at peak voltage
            const mix = Math.min(1, tImp * 0.52);
            const tr = Math.round(255 + (r - 255) * mix * 0.45);
            const tg = Math.round(255 + (g - 255) * mix * 0.55);
            const tb = Math.round(255 + (b - 255) * mix * 0.35);
            el.style.color = `rgb(${tr}, ${tg}, ${tb})`;
            el.style.textShadow = [
                `0 0 ${Math.round(3 + 4 * tImp)}px rgba(255,248,252,${(0.95 * tImp).toFixed(2)})`,
                `0 0 ${Math.round(8 + 10 * tImp)}px rgba(${r},${g},${b},${(0.95 * tImp).toFixed(2)})`,
                `0 0 ${Math.round(18 + 18 * tImp)}px rgba(${r},${g},${b},${(0.65 * tImp).toFixed(2)})`,
            ].join(', ');
            el.style.filter = `brightness(${(1 + 0.32 * tImp).toFixed(2)})`;
            el.style.transform = `translate3d(${jx.toFixed(2)}px, ${jy.toFixed(2)}px, 0) scale(${sc.toFixed(3)})`;
        };

        const tick = (now: number) => {
            rafId = requestAnimationFrame(tick);
            if (document.hidden) {
                lastTs = now;
                return;
            }
            const dt = Math.min(0.05, (now - lastTs) / 1000);
            lastTs = now;
            const tSec = now / 1000;
            const [r, g, b] = sampleCycleRgb(tSec);

            nextCrawlerIn -= dt;
            if (nextCrawlerIn <= 0) {
                spawnRimArc();
                nextCrawlerIn = 0.55 + Math.random() * 1.35;
            }

            if (bridgeToTitle) {
                nextBridgeIn -= dt;
                if (nextBridgeIn <= 0) {
                    spawnBridgeArc();
                    nextBridgeIn = 1.9 + Math.random() * 2.1;
                }
            }

            ctx.clearRect(0, 0, W, H);
            ctx.globalCompositeOperation = 'lighter';
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';

            // Update & draw discharges with authentic exponential decay + brief restrike jitter
            for (let i = discharges.length - 1; i >= 0; i--) {
                const d = discharges[i];
                d.age += dt;
                if (d.age >= d.duration) {
                    discharges.splice(i, 1);
                    continue;
                }

                const norm = d.age / d.duration;
                let intensity = Math.pow(1 - norm, 1.9);

                // Stepped leader restrike bursts
                for (const rs of d.restrikes) {
                    if (Math.abs(norm - rs) < 0.065) {
                        intensity = Math.max(intensity, 0.92);
                        // Subtly re-jitter vertices during restrike so it never looks frozen
                        if (Math.random() < 0.5) {
                            const br0 = d.branches[0];
                            if (br0 && br0.points.length > 2) {
                                for (let k = 1; k < br0.points.length - 1; k++) {
                                    br0.points[k].x += (Math.random() - 0.5) * 1.6;
                                    br0.points[k].y += (Math.random() - 0.5) * 1.6;
                                }
                            }
                        }
                    }
                }

                // Rapid realistic high-voltage flicker
                intensity *= 0.72 + Math.random() * 0.28;
                if (d.isBridge) {
                    titleImpulse = Math.max(titleImpulse, intensity * 0.95);
                }

                // Draw slim sleek atmospheric bloom -> tight plasma sheath -> razor hairline core
                for (const br of d.branches) {
                    const depthFade = br.depth === 0 ? 1 : br.depth === 1 ? 0.68 : 0.42;
                    const a = intensity * depthFade;

                    // Pass 1: subtle tight atmospheric glow
                    ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${(a * 0.16).toFixed(3)})`;
                    ctx.lineWidth = br.width * 3.8;
                    strokePath(br.points);

                    // Pass 2: crisp slim plasma sheath
                    ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${(a * 0.68).toFixed(3)})`;
                    ctx.lineWidth = br.width * 1.6;
                    strokePath(br.points);

                    // Pass 3: razor-fine incandescent white filament
                    ctx.strokeStyle = `rgba(255, 248, 252, ${(a * 0.96).toFixed(3)})`;
                    ctx.lineWidth = Math.max(0.32, br.width * 0.52);
                    strokePath(br.points);
                }

                // Launch & impact pinpoint flares where bridge arc leaves logo & hits Kagemi
                if (d.isBridge && d.branches[0] && d.branches[0].points.length > 1) {
                    const pts0 = d.branches[0].points;
                    const launch = pts0[0];
                    const tip = pts0[pts0.length - 1];
                    for (const pt of [launch, tip]) {
                        const rad = 6.2 * intensity + 1.5;
                        const grad = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, rad);
                        grad.addColorStop(0, `rgba(255, 250, 255, ${(intensity * 0.92).toFixed(3)})`);
                        grad.addColorStop(0.3, `rgba(${r}, ${g}, ${b}, ${(intensity * 0.5).toFixed(3)})`);
                        grad.addColorStop(1, 'rgba(0,0,0,0)');
                        ctx.fillStyle = grad;
                        ctx.beginPath();
                        ctx.arc(pt.x, pt.y, rad, 0, Math.PI * 2);
                        ctx.fill();
                    }
                }
            }

            // Update & draw physics sparks
            for (let i = sparks.length - 1; i >= 0; i--) {
                const s = sparks[i];
                s.life += dt;
                if (s.life >= s.maxLife) {
                    sparks.splice(i, 1);
                    continue;
                }
                s.x += s.vx * dt;
                s.y += s.vy * dt;
                s.vx *= 0.93;
                s.vy *= 0.93;
                s.vy += 28 * dt; // subtle gravity drift
                const a = Math.pow(1 - s.life / s.maxLife, 1.5);

                // Spark streak tail
                ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${(a * 0.85).toFixed(3)})`;
                ctx.lineWidth = s.size * 1.4;
                ctx.beginPath();
                ctx.moveTo(s.x, s.y);
                ctx.lineTo(s.x - s.vx * 0.025, s.y - s.vy * 0.025);
                ctx.stroke();

                ctx.fillStyle = `rgba(255, 250, 255, ${a.toFixed(3)})`;
                ctx.beginPath();
                ctx.arc(s.x, s.y, s.size * 0.65, 0, Math.PI * 2);
                ctx.fill();
            }

            // Smoothly cool both logo & title illumination impulses
            titleImpulse *= Math.pow(0.018, dt);
            logoImpulse *= Math.pow(0.012, dt);
            updateLogoAndTitleShock(logoImpulse, titleImpulse, r, g, b);
        };

        rafId = requestAnimationFrame(tick);
        return () => {
            cancelAnimationFrame(rafId);
            updateLogoAndTitleShock(0, 0, 0, 0, 0);
        };
    }, [bridgeToTitle]);

    return (
        <div className={`relative flex items-center justify-center ${size} shrink-0 bg-transparent select-none`}>
            <style>{`
                @keyframes shadow-logo-spin {
                    100% { transform: rotate(360deg); }
                }
                @keyframes shadow-aura-crimson-purple {
                    0%, 100% {
                        filter: drop-shadow(0 2px 8px rgba(200, 16, 46, 0.72)) drop-shadow(0 0 14px rgba(155, 11, 34, 0.4));
                    }
                    35% {
                        filter: drop-shadow(0 2px 9px rgba(219, 39, 119, 0.66)) drop-shadow(0 0 15px rgba(157, 23, 77, 0.38));
                    }
                    68% {
                        filter: drop-shadow(0 2px 10px rgba(147, 51, 234, 0.72)) drop-shadow(0 0 16px rgba(124, 58, 237, 0.42));
                    }
                }
                @media (prefers-reduced-motion: reduce) {
                    .shadow-logo-sphere { animation: none !important; }
                }
            `}</style>

            <div className="w-full h-full flex items-center justify-center relative">
                {/* SVG Frosted Jewel Gradients */}
                <svg className="absolute w-0 h-0 pointer-events-none" aria-hidden="true">
                    <defs>
                        <linearGradient id={`frosted_white_${id}`} x1="12%" y1="4%" x2="88%" y2="96%">
                            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.98" />
                            <stop offset="48%" stopColor="#f8f4ff" stopOpacity="0.92" />
                            <stop offset="100%" stopColor="#ffe4e6" stopOpacity="0.88">
                                <animate
                                    attributeName="stop-color"
                                    values="#ffe4e6;#fce7f3;#ede9fe;#ffe4e6"
                                    keyTimes="0;0.35;0.68;1"
                                    dur="8s"
                                    repeatCount="indefinite"
                                />
                            </stop>
                        </linearGradient>

                        <linearGradient id={`crimson_purple_${id}`} x1="8%" y1="0%" x2="92%" y2="100%">
                            <stop offset="0%" stopColor="#c8102e">
                                <animate
                                    attributeName="stop-color"
                                    values="#c8102e;#db2777;#9333ea;#c8102e"
                                    keyTimes="0;0.35;0.68;1"
                                    dur="8s"
                                    repeatCount="indefinite"
                                />
                            </stop>
                            <stop offset="48%" stopColor="#9b0b22">
                                <animate
                                    attributeName="stop-color"
                                    values="#9b0b22;#9d174d;#6d28d9;#9b0b22"
                                    keyTimes="0;0.35;0.68;1"
                                    dur="8s"
                                    repeatCount="indefinite"
                                />
                            </stop>
                            <stop offset="100%" stopColor="#560516">
                                <animate
                                    attributeName="stop-color"
                                    values="#560516;#500724;#3b0764;#560516"
                                    keyTimes="0;0.35;0.68;1"
                                    dur="8s"
                                    repeatCount="indefinite"
                                />
                            </stop>
                        </linearGradient>

                        <radialGradient id={`inner_frost_${id}`} cx="36%" cy="28%" r="72%">
                            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.3" />
                            <stop offset="45%" stopColor="#ffffff" stopOpacity="0.08" />
                            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
                        </radialGradient>

                        <linearGradient id={`specular_glare_${id}`} x1="0%" y1="0%" x2="0%" y2="100%">
                            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.52" />
                            <stop offset="48%" stopColor="#ffffff" stopOpacity="0.12" />
                            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
                        </linearGradient>

                        <linearGradient id={`rim_glass_${id}`} x1="0%" y1="0%" x2="100%" y2="100%">
                            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.96" />
                            <stop offset="50%" stopColor="#e11d48" stopOpacity="0.92">
                                <animate
                                    attributeName="stop-color"
                                    values="#e11d48;#ec4899;#a855f7;#e11d48"
                                    keyTimes="0;0.35;0.68;1"
                                    dur="8s"
                                    repeatCount="indefinite"
                                />
                            </stop>
                            <stop offset="100%" stopColor="#ffffff" stopOpacity="0.72" />
                        </linearGradient>
                    </defs>
                </svg>

                {/* Ambient Red ↔ Purple Glow Wrapper */}
                <div
                    className="shadow-logo-sphere w-full h-full flex items-center justify-center"
                    style={{ animation: 'shadow-aura-crimson-purple 8s ease-in-out infinite' }}
                >
                    <svg
                        viewBox="0 0 32 32"
                        className="shadow-logo-sphere w-full h-full overflow-visible"
                        style={{ animation: `shadow-logo-spin ${spinDuration} linear infinite` }}
                    >
                        <path
                            d="M16 30 C23.732 30 30 23.732 30 16 S23.732 2 16 2 C12.134 2 8.634 3.567 6.1 6.1 A13.96 13.96 0 0 0 2 16 c0 7.732 6.268 14 14 14 Z"
                            fill={`url(#frosted_white_${id})`}
                        />
                        <path
                            d="M16 2 A14 14 0 0 0 16 30 A7 7 0 0 1 16 16 A7 7 0 0 0 16 2 Z"
                            fill={`url(#crimson_purple_${id})`}
                        />
                        <circle cx="16" cy="16" r="13.8" fill={`url(#inner_frost_${id})`} pointerEvents="none" />
                        <circle cx="16" cy="9" r="2.45" fill={`url(#frosted_white_${id})`} />
                        <circle cx="15.15" cy="8.15" r="0.8" fill="#ffffff" />
                        <circle cx="16" cy="23" r="2.45" fill={`url(#crimson_purple_${id})`} />
                        <circle cx="15.15" cy="22.15" r="0.8" fill="#ffffff" opacity="0.72" />
                        <ellipse cx="16" cy="10.2" rx="9.8" ry="5.4" fill={`url(#specular_glare_${id})`} pointerEvents="none" />
                        <circle cx="16" cy="16" r="13.1" fill="none" stroke="#ffffff" strokeOpacity="0.28" strokeWidth="0.75" />
                        <circle cx="16" cy="16" r="14" fill="none" stroke={`url(#rim_glass_${id})`} strokeWidth="1.25" />
                    </svg>
                </div>

                {/* Procedural HiDPI Plasma Lightning Canvas Overlay */}
                <canvas
                    ref={canvasRef}
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 z-40"
                    style={
                        bridgeToTitle
                            ? {
                                  left: -22,
                                  width: 172,
                                  height: 72,
                                  transform: 'translateY(-50%)',
                              }
                            : {
                                  left: '50%',
                                  width: '220%',
                                  height: '200%',
                                  transform: 'translate(-50%, -50%)',
                              }
                    }
                />
            </div>
        </div>
    );
};

export default ShadowLogo;
