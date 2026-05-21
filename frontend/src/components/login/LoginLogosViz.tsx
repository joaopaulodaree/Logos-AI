import { useEffect, useRef } from 'react';
import './LoginLogosViz.css';

// accent green: oklch(0.79 0.19 159) ≈ #1ee198 ≈ rgb(30,225,152)
const ACC = '30,225,152';
// lighter text green: oklch(0.85 0.14 159) ≈ rgb(100,240,185)
const ACC_LIGHT = '100,240,185';

const CONCEPTS = [
  { g: 'λόγος',     pt: 'razão' },
  { g: 'σοφία',     pt: 'sabedoria' },
  { g: 'νοῦς',      pt: 'mente' },
  { g: 'ἀλήθεια',  pt: 'verdade' },
  { g: 'ἐπιστήμη', pt: 'saber' },
  { g: 'φρόνησις', pt: 'prudência' },
  { g: 'ψυχή',      pt: 'alma' },
  { g: 'διάλογος', pt: 'diálogo' },
  { g: 'τέχνη',     pt: 'arte' },
  { g: 'ἀρετή',    pt: 'virtude' },
  { g: 'μνήμη',     pt: 'memória' },
  { g: 'εἰκών',    pt: 'imagem' },
];

interface Node {
  cx: number; cy: number;
  phase: number; speed: number;
  ampX: number; ampY: number;
  rot: number;
  isText: boolean;
  concept?: { g: string; pt: string };
  glow: number;
  x: number; y: number;
}

function seededRand(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) & 0xffffffff;
    return (s >>> 0) / 0xffffffff;
  };
}

function buildNodes(): Node[] {
  const rand = seededRand(137);
  const nodes: Node[] = [];

  CONCEPTS.forEach((c, i) => {
    const a = (i / CONCEPTS.length) * Math.PI * 2 + 0.3;
    const r = 0.30 + ((i * 1.37) % 1) * 0.14;
    nodes.push({
      cx: 0.5 + Math.cos(a) * r,
      cy: 0.5 + Math.sin(a) * r * 0.92,
      phase: rand() * Math.PI * 2,
      speed: 0.00018 + rand() * 0.00028,
      ampX: 0.025 + rand() * 0.035,
      ampY: 0.020 + rand() * 0.030,
      rot: (rand() - 0.5) * 0.06,
      isText: true,
      concept: c,
      glow: 0,
      x: 0, y: 0,
    });
  });

  for (let i = 0; i < 38; i++) {
    nodes.push({
      cx: rand(), cy: rand(),
      phase: rand() * Math.PI * 2,
      speed: 0.00012 + rand() * 0.0004,
      ampX: 0.04 + rand() * 0.06,
      ampY: 0.04 + rand() * 0.06,
      rot: 0,
      isText: false,
      glow: 0,
      x: 0, y: 0,
    });
  }

  return nodes;
}

export function LoginLogosViz() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const nodesRef = useRef<Node[]>(buildNodes());
  const mouseRef = useRef({ x: -9999, y: -9999, active: false });

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let W = 0, H = 0;

    function resize() {
      const rect = wrap!.getBoundingClientRect();
      W = rect.width;
      H = rect.height;
      canvas!.width = Math.round(W * dpr);
      canvas!.height = Math.round(H * dpr);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    let raf: number;

    function tick(t: number) {
      const nodes = nodesRef.current;
      const mouse = mouseRef.current;

      for (const n of nodes) {
        n.x = (n.cx + Math.cos(t * n.speed + n.phase) * n.ampX) * W;
        n.y = (n.cy + Math.sin(t * n.speed * 0.73 + n.phase) * n.ampY) * H;
        const dx = n.x - mouse.x;
        const dy = n.y - mouse.y;
        const d = Math.hypot(dx, dy);
        const inf = mouse.active ? Math.max(0, 1 - d / 220) : 0;
        n.glow += (inf - n.glow) * 0.08;
      }

      ctx!.clearRect(0, 0, W, H);

      // lines
      const MAX = 130;
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < MAX * MAX) {
            const d = Math.sqrt(d2);
            const baseA = (1 - d / MAX) * 0.20;
            const g = Math.max(a.glow, b.glow);
            const alpha = Math.min(0.65, baseA + g * 0.55);
            ctx!.strokeStyle = `rgba(${ACC},${alpha.toFixed(3)})`;
            ctx!.lineWidth = 0.55 + g * 0.8;
            ctx!.beginPath();
            ctx!.moveTo(a.x, a.y);
            ctx!.lineTo(b.x, b.y);
            ctx!.stroke();
          }
        }
      }

      // nodes
      for (const n of nodes) {
        if (n.isText && n.concept) {
          const baseAlpha = 0.50 + n.glow * 0.45;
          ctx!.save();
          ctx!.translate(n.x, n.y);
          ctx!.rotate(n.rot);
          ctx!.textAlign = 'center';
          ctx!.textBaseline = 'middle';
          if (n.glow > 0.04) {
            ctx!.shadowColor = `rgba(${ACC},0.9)`;
            ctx!.shadowBlur = 14 * n.glow;
          }
          ctx!.font = 'italic 13px Georgia, "Times New Roman", serif';
          ctx!.fillStyle = `rgba(${ACC_LIGHT},${baseAlpha.toFixed(3)})`;
          ctx!.fillText(n.concept.g, 0, 0);
          ctx!.shadowBlur = 0;
          if (n.glow > 0.18) {
            ctx!.font = '9px monospace';
            ctx!.fillStyle = `rgba(${ACC},${(n.glow * 0.85).toFixed(3)})`;
            ctx!.fillText(n.concept.pt.toUpperCase(), 0, 15);
          }
          ctx!.restore();
        } else {
          const r = 1.2 + n.glow * 2.2;
          if (n.glow > 0.04) {
            ctx!.shadowColor = `rgba(${ACC},0.9)`;
            ctx!.shadowBlur = 10 * n.glow;
          }
          ctx!.beginPath();
          ctx!.arc(n.x, n.y, r, 0, Math.PI * 2);
          ctx!.fillStyle = `rgba(${ACC},${(0.40 + n.glow * 0.55).toFixed(3)})`;
          ctx!.fill();
          ctx!.shadowBlur = 0;
        }
      }

      raf = requestAnimationFrame(tick);
    }

    resize();
    raf = requestAnimationFrame(tick);

    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    function onMove(e: MouseEvent) {
      const r = canvas!.getBoundingClientRect();
      mouseRef.current.x = e.clientX - r.left;
      mouseRef.current.y = e.clientY - r.top;
      mouseRef.current.active = true;
    }
    function onLeave() {
      mouseRef.current.active = false;
      mouseRef.current.x = -9999;
      mouseRef.current.y = -9999;
    }

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseleave', onLeave);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseleave', onLeave);
    };
  }, []);

  return (
    <div ref={wrapRef} className="llv-wrap" aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  );
}
