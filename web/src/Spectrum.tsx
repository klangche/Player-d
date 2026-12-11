// Round spectrum for the test build. It is a drawing, not the audio signal:
// low bars are bass, high bars are treble. Real metering arrives with the
// audio path (steps 3 and 5 to 7).

import { useEffect, useRef } from "react";

const BARS = 72;
const SIZE = 320;
const INNER = 58;
const MAX_LENGTH = 76;

function band(index: number): number {
  // 0 at the bottom (bass), 1 at the top (treble), mirrored both sides.
  return Math.min(index, BARS - index) / (BARS / 2);
}

function profile(index: number): number {
  const t = band(index);
  const bass = Math.exp(-t * 4.2) * 0.6 + Math.exp(-t * t * 24) * 0.35;
  const mid = Math.exp(-((t - 0.35) ** 2) / 0.03) * 0.22;
  const treble = t * 0.08;
  return Math.min(1, 0.2 + bass + mid + treble);
}

export function Spectrum({ hue, seed, playing }: { hue: number; seed: string; playing: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) {
      return;
    }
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
      ctx.arc(0, 0, INNER - 10, 0, Math.PI * 2);
      ctx.fillStyle = `hsl(${hue} 45% 18% / 0.55)`;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(0, 0, INNER, 0, Math.PI * 2);
      ctx.strokeStyle = `hsl(${hue} 60% 55% / 0.5)`;
      ctx.lineWidth = 2;
      ctx.stroke();

      const t = time / 1000;
      for (let index = 0; index < BARS; index += 1) {
        const wobble = playing
          ? 0.7 +
            0.2 * Math.sin(t * 2.3 + index * 0.55 + phase) +
            0.1 * Math.sin(t * 5.1 + index * 1.7)
          : 0.16;
        const length = Math.max(4, profile(index) * MAX_LENGTH * wobble);
        const angle = Math.PI / 2 + (index / BARS) * Math.PI * 2;
        const light = 50 + Math.round(band(index) * 20);
        ctx.beginPath();
        ctx.moveTo(Math.cos(angle) * INNER, Math.sin(angle) * INNER);
        ctx.lineTo(
          Math.cos(angle) * (INNER + length),
          Math.sin(angle) * (INNER + length),
        );
        ctx.strokeStyle = `hsl(${hue} 65% ${light}% / 0.9)`;
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        ctx.stroke();
      }
      ctx.restore();
    };

    draw(0);
    return () => cancelAnimationFrame(raf);
  }, [hue, seed, playing]);

  return (
    <canvas
      ref={ref}
      className="spectrum"
      width={SIZE}
      height={SIZE}
      role="img"
      aria-label={playing ? "Round spectrum of the playing track" : "Round spectrum, paused"}
    />
  );
}
