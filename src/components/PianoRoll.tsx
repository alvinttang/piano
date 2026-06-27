import type { Note } from '../types';

// ── Piano-roll 可视化 ──────────────────────────────────────────────────────
// 把孩子实际弹的音符画出来：横轴=时间，纵轴=音高。让家长"看见"演奏。
// 颜色按力度深浅，越重越饱和。纯 SVG，无依赖。

interface Props {
  notes: Note[];
}

export function PianoRoll({ notes }: Props) {
  if (notes.length === 0) return null;

  const W = 1000;
  const H = 220;
  const pad = 8;

  const endTime = Math.max(...notes.map((n) => n.startTimeSeconds + n.durationSeconds));
  const minPitch = Math.min(...notes.map((n) => n.pitchMidi)) - 1;
  const maxPitch = Math.max(...notes.map((n) => n.pitchMidi)) + 1;
  const pitchRange = Math.max(1, maxPitch - minPitch);

  const x = (t: number) => pad + (t / Math.max(endTime, 0.001)) * (W - 2 * pad);
  const y = (p: number) => pad + (1 - (p - minPitch) / pitchRange) * (H - 2 * pad);
  const rowH = (H - 2 * pad) / pitchRange;

  return (
    <div className="piano-roll">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="演奏音符图">
        {notes.map((n, i) => {
          const w = Math.max(3, x(n.startTimeSeconds + n.durationSeconds) - x(n.startTimeSeconds));
          const hue = 255; // 紫色系
          const light = 72 - Math.round(n.amplitude * 32); // 越响越深
          return (
            <rect
              key={i}
              x={x(n.startTimeSeconds)}
              y={y(n.pitchMidi) - rowH / 2}
              width={w}
              height={Math.max(3, rowH * 0.8)}
              rx={2}
              fill={`hsl(${hue} 80% ${light}%)`}
            />
          );
        })}
      </svg>
      <div className="piano-roll-axis">
        <span>开始</span>
        <span>← 时间 →</span>
        <span>{endTime.toFixed(0)} 秒</span>
      </div>
    </div>
  );
}
