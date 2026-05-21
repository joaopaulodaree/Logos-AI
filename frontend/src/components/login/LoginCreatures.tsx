import { useEffect, useRef, useState } from 'react';
import './LoginCreatures.css';

interface MousePos { x: number; y: number; }

function pupilOffset(ex: number, ey: number, mouse: MousePos, maxR = 5): { dx: number; dy: number } {
  const dx = mouse.x - ex;
  const dy = mouse.y - ey;
  const dist = Math.sqrt(dx * dx + dy * dy);
  if (dist === 0) return { dx: 0, dy: 0 };
  const r = Math.min(maxR, dist * 0.18);
  return { dx: (dx / dist) * r, dy: (dy / dist) * r };
}

export function LoginCreatures() {
  const [mouse, setMouse] = useState<MousePos>({ x: 0, y: 0 });
  const [mounted, setMounted] = useState(false);
  const ref = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 80);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    function onMove(e: MouseEvent) {
      setMouse({ x: e.clientX, y: e.clientY });
    }
    window.addEventListener('mousemove', onMove);
    return () => window.removeEventListener('mousemove', onMove);
  }, []);

  // Convert mouse to SVG coordinate space
  function toSvg(mx: number, my: number): MousePos {
    const svg = ref.current;
    if (!svg) return { x: mx, y: my };
    const rect = svg.getBoundingClientRect();
    return {
      x: ((mx - rect.left) / rect.width) * 400,
      y: ((my - rect.top) / rect.height) * 560,
    };
  }

  const m = toSvg(mouse.x, mouse.y);

  return (
    <div className={`login-creatures-wrap ${mounted ? 'mounted' : ''}`} aria-hidden="true">
      <svg
        ref={ref}
        viewBox="0 0 400 560"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="login-creatures-svg"
      >
        {/* ── Creature 1: Round blob (top-left) ─────────── */}
        <g className="creature creature-1">
          {/* Body */}
          <ellipse cx="90" cy="130" rx="52" ry="58" fill="oklch(0.32 0.08 255)" stroke="oklch(0.5 0.15 255)" strokeWidth="1.5" />
          {/* Ear-bumps */}
          <circle cx="54" cy="90" r="14" fill="oklch(0.32 0.08 255)" stroke="oklch(0.5 0.15 255)" strokeWidth="1.5" />
          <circle cx="126" cy="90" r="14" fill="oklch(0.32 0.08 255)" stroke="oklch(0.5 0.15 255)" strokeWidth="1.5" />
          {/* Left eye */}
          <circle cx="73" cy="125" r="13" fill="white" fillOpacity="0.92" />
          <circle
            cx={73 + pupilOffset(73, 125, m, 5).dx}
            cy={125 + pupilOffset(73, 125, m, 5).dy}
            r="6"
            fill="oklch(0.18 0.06 255)"
          />
          <circle cx={73 + pupilOffset(73, 125, m, 5).dx + 2} cy={125 + pupilOffset(73, 125, m, 5).dy - 2} r="2" fill="white" fillOpacity="0.7" />
          {/* Right eye */}
          <circle cx="107" cy="125" r="13" fill="white" fillOpacity="0.92" />
          <circle
            cx={107 + pupilOffset(107, 125, m, 5).dx}
            cy={125 + pupilOffset(107, 125, m, 5).dy}
            r="6"
            fill="oklch(0.18 0.06 255)"
          />
          <circle cx={107 + pupilOffset(107, 125, m, 5).dx + 2} cy={125 + pupilOffset(107, 125, m, 5).dy - 2} r="2" fill="white" fillOpacity="0.7" />
          {/* Smile */}
          <path d="M76 145 Q90 158 104 145" stroke="oklch(0.65 0.18 255)" strokeWidth="2.5" strokeLinecap="round" fill="none" />
          {/* Tiny feet */}
          <ellipse cx="72" cy="186" rx="12" ry="7" fill="oklch(0.32 0.08 255)" stroke="oklch(0.5 0.15 255)" strokeWidth="1.5" />
          <ellipse cx="108" cy="186" rx="12" ry="7" fill="oklch(0.32 0.08 255)" stroke="oklch(0.5 0.15 255)" strokeWidth="1.5" />
        </g>

        {/* ── Creature 2: Tall capsule (center) ─────────── */}
        <g className="creature creature-2">
          {/* Body */}
          <rect x="168" y="200" width="64" height="110" rx="32" fill="oklch(0.28 0.1 310)" stroke="oklch(0.52 0.18 310)" strokeWidth="1.5" />
          {/* Head */}
          <circle cx="200" cy="192" r="36" fill="oklch(0.28 0.1 310)" stroke="oklch(0.52 0.18 310)" strokeWidth="1.5" />
          {/* Antenna */}
          <line x1="200" y1="158" x2="200" y2="140" stroke="oklch(0.52 0.18 310)" strokeWidth="2" strokeLinecap="round" />
          <circle cx="200" cy="135" r="6" fill="oklch(0.72 0.22 310)" />
          {/* Left eye */}
          <circle cx="185" cy="192" r="11" fill="white" fillOpacity="0.92" />
          <circle
            cx={185 + pupilOffset(185, 192, m, 4).dx}
            cy={192 + pupilOffset(185, 192, m, 4).dy}
            r="5"
            fill="oklch(0.18 0.08 310)"
          />
          <circle cx={185 + pupilOffset(185, 192, m, 4).dx + 1.5} cy={192 + pupilOffset(185, 192, m, 4).dy - 1.5} r="1.5" fill="white" fillOpacity="0.7" />
          {/* Right eye */}
          <circle cx="215" cy="192" r="11" fill="white" fillOpacity="0.92" />
          <circle
            cx={215 + pupilOffset(215, 192, m, 4).dx}
            cy={192 + pupilOffset(215, 192, m, 4).dy}
            r="5"
            fill="oklch(0.18 0.08 310)"
          />
          <circle cx={215 + pupilOffset(215, 192, m, 4).dx + 1.5} cy={192 + pupilOffset(215, 192, m, 4).dy - 1.5} r="1.5" fill="white" fillOpacity="0.7" />
          {/* Mouth - surprised O */}
          <ellipse cx="200" cy="208" rx="7" ry="5" fill="oklch(0.18 0.08 310)" />
          {/* Arms */}
          <path d="M168 240 Q148 230 142 248" stroke="oklch(0.52 0.18 310)" strokeWidth="8" strokeLinecap="round" fill="none" />
          <path d="M232 240 Q252 230 258 248" stroke="oklch(0.52 0.18 310)" strokeWidth="8" strokeLinecap="round" fill="none" />
        </g>

        {/* ── Creature 3: Square-ish (bottom-right) ─────── */}
        <g className="creature creature-3">
          {/* Body */}
          <rect x="270" y="340" width="90" height="85" rx="18" fill="oklch(0.26 0.09 160)" stroke="oklch(0.48 0.17 160)" strokeWidth="1.5" />
          {/* Horns */}
          <rect x="285" y="326" width="14" height="20" rx="7" fill="oklch(0.26 0.09 160)" stroke="oklch(0.48 0.17 160)" strokeWidth="1.5" />
          <rect x="331" y="326" width="14" height="20" rx="7" fill="oklch(0.26 0.09 160)" stroke="oklch(0.48 0.17 160)" strokeWidth="1.5" />
          {/* Left eye */}
          <circle cx="300" cy="367" r="12" fill="white" fillOpacity="0.92" />
          <circle
            cx={300 + pupilOffset(300, 367, m, 5).dx}
            cy={367 + pupilOffset(300, 367, m, 5).dy}
            r="5.5"
            fill="oklch(0.15 0.07 160)"
          />
          <circle cx={300 + pupilOffset(300, 367, m, 5).dx + 1.5} cy={367 + pupilOffset(300, 367, m, 5).dy - 1.5} r="2" fill="white" fillOpacity="0.7" />
          {/* Right eye */}
          <circle cx="330" cy="367" r="12" fill="white" fillOpacity="0.92" />
          <circle
            cx={330 + pupilOffset(330, 367, m, 5).dx}
            cy={367 + pupilOffset(330, 367, m, 5).dy}
            r="5.5"
            fill="oklch(0.15 0.07 160)"
          />
          <circle cx={330 + pupilOffset(330, 367, m, 5).dx + 1.5} cy={367 + pupilOffset(330, 367, m, 5).dy - 1.5} r="2" fill="white" fillOpacity="0.7" />
          {/* Frown */}
          <path d="M304 392 Q315 384 326 392" stroke="oklch(0.48 0.17 160)" strokeWidth="2.5" strokeLinecap="round" fill="none" />
          {/* Feet */}
          <rect x="282" y="422" width="22" height="12" rx="6" fill="oklch(0.26 0.09 160)" stroke="oklch(0.48 0.17 160)" strokeWidth="1.5" />
          <rect x="326" y="422" width="22" height="12" rx="6" fill="oklch(0.26 0.09 160)" stroke="oklch(0.48 0.17 160)" strokeWidth="1.5" />
        </g>

        {/* ── Creature 4: Tiny floating (top-right) ─────── */}
        <g className="creature creature-4">
          <circle cx="320" cy="90" r="36" fill="oklch(0.30 0.1 35)" stroke="oklch(0.55 0.2 35)" strokeWidth="1.5" />
          {/* Spiky top */}
          <path d="M305 58 L312 42 L320 58" fill="oklch(0.30 0.1 35)" stroke="oklch(0.55 0.2 35)" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M319 56 L326 40 L334 56" fill="oklch(0.30 0.1 35)" stroke="oklch(0.55 0.2 35)" strokeWidth="1.5" strokeLinejoin="round" />
          {/* Left eye */}
          <circle cx="308" cy="88" r="10" fill="white" fillOpacity="0.92" />
          <circle
            cx={308 + pupilOffset(308, 88, m, 4).dx}
            cy={88 + pupilOffset(308, 88, m, 4).dy}
            r="4.5"
            fill="oklch(0.16 0.07 35)"
          />
          <circle cx={308 + pupilOffset(308, 88, m, 4).dx + 1.5} cy={88 + pupilOffset(308, 88, m, 4).dy - 1.5} r="1.5" fill="white" fillOpacity="0.7" />
          {/* Right eye */}
          <circle cx="332" cy="88" r="10" fill="white" fillOpacity="0.92" />
          <circle
            cx={332 + pupilOffset(332, 88, m, 4).dx}
            cy={88 + pupilOffset(332, 88, m, 4).dy}
            r="4.5"
            fill="oklch(0.16 0.07 35)"
          />
          <circle cx={332 + pupilOffset(332, 88, m, 4).dx + 1.5} cy={88 + pupilOffset(332, 88, m, 4).dy - 1.5} r="1.5" fill="white" fillOpacity="0.7" />
          {/* Tongue */}
          <path d="M312 103 Q320 112 328 103" stroke="oklch(0.55 0.2 35)" strokeWidth="2.5" strokeLinecap="round" fill="none" />
          {/* Small hands */}
          <circle cx="283" cy="95" r="8" fill="oklch(0.30 0.1 35)" stroke="oklch(0.55 0.2 35)" strokeWidth="1.5" />
          <circle cx="357" cy="95" r="8" fill="oklch(0.30 0.1 35)" stroke="oklch(0.55 0.2 35)" strokeWidth="1.5" />
        </g>

        {/* ── Creature 5: Tiny blob (bottom-left) ──────── */}
        <g className="creature creature-5">
          <ellipse cx="60" cy="420" rx="44" ry="38" fill="oklch(0.29 0.09 200)" stroke="oklch(0.5 0.16 200)" strokeWidth="1.5" />
          {/* Frilly top */}
          <circle cx="40" cy="384" r="10" fill="oklch(0.29 0.09 200)" stroke="oklch(0.5 0.16 200)" strokeWidth="1.5" />
          <circle cx="60" cy="381" r="10" fill="oklch(0.29 0.09 200)" stroke="oklch(0.5 0.16 200)" strokeWidth="1.5" />
          <circle cx="80" cy="384" r="10" fill="oklch(0.29 0.09 200)" stroke="oklch(0.5 0.16 200)" strokeWidth="1.5" />
          {/* Left eye */}
          <circle cx="45" cy="418" r="11" fill="white" fillOpacity="0.92" />
          <circle
            cx={45 + pupilOffset(45, 418, m, 4).dx}
            cy={418 + pupilOffset(45, 418, m, 4).dy}
            r="5"
            fill="oklch(0.16 0.07 200)"
          />
          <circle cx={45 + pupilOffset(45, 418, m, 4).dx + 1.5} cy={418 + pupilOffset(45, 418, m, 4).dy - 1.5} r="1.8" fill="white" fillOpacity="0.7" />
          {/* Right eye */}
          <circle cx="75" cy="418" r="11" fill="white" fillOpacity="0.92" />
          <circle
            cx={75 + pupilOffset(75, 418, m, 4).dx}
            cy={418 + pupilOffset(75, 418, m, 4).dy}
            r="5"
            fill="oklch(0.16 0.07 200)"
          />
          <circle cx={75 + pupilOffset(75, 418, m, 4).dx + 1.5} cy={418 + pupilOffset(75, 418, m, 4).dy - 1.5} r="1.8" fill="white" fillOpacity="0.7" />
          {/* Happy grin */}
          <path d="M46 434 Q60 446 74 434" stroke="oklch(0.5 0.16 200)" strokeWidth="2.5" strokeLinecap="round" fill="none" />
        </g>

        {/* Floating geometric deco shapes */}
        <circle cx="155" cy="55" r="8" fill="oklch(0.45 0.14 255)" fillOpacity="0.35" className="deco-shape deco-1" />
        <rect x="240" y="290" width="18" height="18" rx="4" fill="oklch(0.45 0.14 310)" fillOpacity="0.3" className="deco-shape deco-2" transform="rotate(20 249 299)" />
        <circle cx="355" cy="220" r="6" fill="oklch(0.45 0.14 35)" fillOpacity="0.4" className="deco-shape deco-3" />
        <rect x="30" y="290" width="14" height="14" rx="3" fill="oklch(0.45 0.14 160)" fillOpacity="0.3" className="deco-shape deco-4" transform="rotate(-15 37 297)" />
        <circle cx="140" cy="490" r="5" fill="oklch(0.45 0.14 200)" fillOpacity="0.35" className="deco-shape deco-5" />
      </svg>
    </div>
  );
}
