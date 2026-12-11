// Round spectrum for the test build. It is a drawing, not the audio signal:
// low bars are bass, high bars are treble. Real metering arrives with the
// audio path (steps 3 and 5 to 7).

import { useEffect, useRef } from "react";

const FULL_BARS = 72;
const COMPACT_BARS = 28;
const SIZE = 320;

/** 0 at the bottom (bass), 1 at the top (treble), mirrored both sides. */
function band(index: number, bars: number): number {
  return Math.min(index, bars - index) / (bars / 2);
}

function profile(index: number, bars: number): number {
  const t = band(index, bars);
  const bass = Math.exp(-t * 4.2) * 0.6 + Math.exp(-t * t * 24) * 0.35;
  const mid = Math.exp(-((t - 0.35) ** 2) / 0.03) * 0.22;
  const treble = t * 0.08;
  return Math.min(1, 0.2 + bass + mid + treble);
}

export function Spectrum({
  hue,
  seed,
  playing,
  compact = false,
}: {
  hue: number;
  seed: string;
  playing: boolean;
  compact?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) {
      return;
    }
    const bars = compact ? COMPACT_BARS : FULL_BARS;
    const inner = compact ? 86 : 58;
    const maxLength = compact ? 64 : 76;
    const lineWidth = compact ? 8 : 3;
    const lightBase = compact ? 78 : 50;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const phase = seed.length * 1.7 + hue * 0.05;
    let raf = 0;
    let last = -1000;

    const draw = (time: number) => {
      if (playing && !reduce) {
        raf = requestAnimationFrame(draw);
      }
      if (time - last < 33) {
        return;
      }
      last = time;
      ctx.clearRect(0, 0, SIZE, SIZE);
      ctx.save();
      ctx.translate(SIZE / 2, SIZE / 2);

      ctx.beginPath();
      ctx.arc(0, 0, inner - 10, 0, Math.PI * 2);
      ctx.fillStyle = `hsl(${hue} 45% 18% / ${compact ? 0.35 : 0.55})`;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(0, 0, inner, 0, Math.PI * 2);
      ctx.strokeStyle = `hsl(${hue} 60% 55% / 0.5)`;
      ctx.lineWidth = 2;
      ctx.stroke();

      const t = time / 1000;
      for (let index = 0; index < bars; index += 1) {
        const wobble = playing
          ? 0.7 +
            0.2 * Math.sin(t * 2.3 + index * 0.55 + phase) +
            0.1 * Math.sin(t * 5.1 + index * 1.7)
          : 0.16;
        const length = Math.max(4, profile(index, bars) * maxLength * wobble);
        const angle = Math.PI / 2 + (index / bars) * Math.PI * 2;
        const light = lightBase + Math.round(band(index, bars) * (compact ? 14 : 20));
        ctx.beginPath();
        ctx.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
        ctx.lineTo(
          Math.cos(angle) * (inner + length),
          Math.sin(angle) * (inner + length),
        );
        ctx.strokeStyle = `hsl(${hue} 65% ${light}% / 0.9)`;
        ctx.lineWidth = lineWidth;
        ctx.lineCap = "round";
        ctx.stroke();
      }
      ctx.restore();
    };

    draw(0);
    return () => cancelAnimationFrame(raf);
  }, [hue, seed, playing, compact]);

  return (
    <canvas
      ref={ref}
      className={`spectrum ${compact ? "spectrum-compact" : ""}`.trim()}
      width={SIZE}
      height={SIZE}
      role="img"
      aria-label={playing ? "Round spectrum of the playing track" : "Round spectrum, paused"}
    />
  );
}
