import type { Note } from '../types';

// ── 合成示例数据 ──────────────────────────────────────────────────────────
// 用途：①"试听示例"按钮，让家长没真琴时也能看到完整效果；②单测夹具。
// 全部确定性生成（可选 seed），不依赖 Math.random，便于测试断言。

/** 极简可复现伪随机（mulberry32），保证示例每次一致。 */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SimOptions {
  /** 音符个数 */
  count?: number;
  /** 基础节拍秒数（0.5 ≈ 120BPM 的四分音符） */
  basePulse?: number;
  /** 节奏抖动幅度（0 = 完美稳定，0.2 = 忽快忽慢） */
  jitter?: number;
  /** 在第 n 个音后插入一次明显卡壳（停顿秒数） */
  stallAt?: { index: number; pauseSeconds: number };
  /** 力度波动（0 = 完全均匀） */
  dynamicsSpread?: number;
  /** 速度漂移（>0 越弹越快，<0 越弹越慢，相对比例） */
  tempoDrift?: number;
  seed?: number;
}

const C_MAJOR = [60, 62, 64, 65, 67, 69, 71, 72]; // 一段 C 大调音阶，循环用

/** 生成一段合成演奏。 */
export function simulatePerformance(opts: SimOptions = {}): Note[] {
  const {
    count = 32,
    basePulse = 0.5,
    jitter = 0,
    stallAt,
    dynamicsSpread = 0.1,
    tempoDrift = 0,
    seed = 42,
  } = opts;
  const rand = rng(seed);
  const notes: Note[] = [];
  let t = 0;
  for (let i = 0; i < count; i++) {
    const drift = 1 - (tempoDrift * i) / count; // 线性改变节拍
    const jit = 1 + (rand() * 2 - 1) * jitter;
    const pulse = basePulse * drift * jit;
    const amp = clamp01(0.6 + (rand() * 2 - 1) * dynamicsSpread);
    notes.push({
      startTimeSeconds: t,
      durationSeconds: pulse * 0.9,
      pitchMidi: C_MAJOR[i % C_MAJOR.length],
      amplitude: amp,
    });
    t += pulse;
    if (stallAt && i === stallAt.index) t += stallAt.pauseSeconds;
  }
  return notes;
}

function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}

// 一段"典型琴童"的演奏：整体不错，但节奏有点抖、中间卡壳一次、后半略快。
// 用于 UI 的"试听示例"，能产出有看头、有表扬也有建议的报告。
export const DEMO_NOTES: Note[] = simulatePerformance({
  count: 36,
  basePulse: 0.5,
  jitter: 0.32, // 节奏明显忽快忽慢 → "节奏稳不稳"会落到"练一练"
  stallAt: { index: 14, pauseSeconds: 1.8 }, // 中间卡壳一次（piano-roll 能看到空档）
  dynamicsSpread: 0.18, // 力度尚可
  tempoDrift: 0.42, // 后半越弹越快 → "速度稳不稳"会落到"练一练"
  seed: 7,
});
