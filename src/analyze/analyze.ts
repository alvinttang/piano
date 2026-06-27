import type { Analysis, Dimension, Rating } from '../types';
import type { Note } from '../types';
import { mean, std, median, coefficientOfVariation, clamp } from './math';

// ── 分析层 v1 ──────────────────────────────────────────────────────────────
// 输入：basic-pitch 转出的音符序列；输出：四维度评分 + 总分。
//
// ⚠️ 设计原则（重要）：没有参考曲谱时，无法判断"弹错音/漏音"。所以本版
// 只评估"演奏质量"而非"对错"——这四个维度对转谱误差最不敏感，也最不会
// 冤枉孩子：
//   1. steadiness  节奏稳定：音符有没有踩在稳定的节拍网格上
//   2. fluency     流畅度：有没有明显卡壳/长时间停顿
//   3. dynamics    力度控制：有没有个别音突然过重/过轻
//   4. pace        速度保持：整首有没有越弹越快或越拖
//
// 所有阈值都偏宽容（面向儿童，鼓励为主），且评级数字会透明展示，方便调参。

/** 把"几乎同时"发生的音符（和弦）归并成一个"击键事件"的起始时间。 */
export function clusterOnsets(notes: Note[], windowSec = 0.05): number[] {
  if (notes.length === 0) return [];
  const starts = notes.map((n) => n.startTimeSeconds).sort((a, b) => a - b);
  const events: number[] = [starts[0]];
  for (let i = 1; i < starts.length; i++) {
    if (starts[i] - events[events.length - 1] > windowSec) {
      events.push(starts[i]);
    }
  }
  return events;
}

/** 相邻击键事件之间的时间间隔（IOI, inter-onset interval）。 */
export function interOnsetIntervals(onsets: number[]): number[] {
  const iois: number[] = [];
  for (let i = 1; i < onsets.length; i++) {
    iois.push(onsets[i] - onsets[i - 1]);
  }
  return iois;
}

/** 估算基础节拍时长（秒）：取"正常演奏"区间内 IOI 的中位数，抗离群。 */
function estimateBasePulse(iois: number[]): number {
  const playing = iois.filter((d) => d >= 0.06 && d <= 2.0);
  return median(playing.length ? playing : iois);
}

// 常见的节拍细分比例（相对基础节拍）：附点、三连音、八分、二分等。
const GRID_RATIOS = [0.25, 0.333, 0.5, 0.667, 0.75, 1, 1.5, 2, 3, 4];

/**
 * 节奏网格误差：每个 IOI 相对基础节拍的比例，量化它离"最近的合理细分"有多远。
 * 稳定的演奏里，每个 IOI 都接近某个简单比例 → 误差小；忽快忽慢 → 误差大。
 * 返回平均相对误差（0 = 完美贴合网格）。
 */
export function gridError(iois: number[], basePulse: number): number {
  if (basePulse <= 0) return 0;
  const errs: number[] = [];
  for (const ioi of iois) {
    const r = ioi / basePulse;
    if (r < 0.15 || r > 6) continue; // 停顿/异常间隔不计入"稳不稳"
    let nearest = GRID_RATIOS[0];
    for (const g of GRID_RATIOS) {
      if (Math.abs(r - g) < Math.abs(r - nearest)) nearest = g;
    }
    errs.push(Math.abs(r - nearest) / nearest);
  }
  return errs.length ? mean(errs) : 0;
}

function ratingFromScore(score: number): Rating {
  if (score >= 80) return 'great';
  if (score >= 60) return 'good';
  return 'work-on';
}

// ── 各维度评分 ──────────────────────────────────────────────────────────────

function scoreSteadiness(iois: number[], basePulse: number): Dimension {
  const err = gridError(iois, basePulse);
  // err 0 → 100 分；err 0.2 → 40 分。系数偏宽容。
  const score = clamp(Math.round(100 - err * 300), 0, 100);
  return {
    key: 'steadiness',
    title: '节奏稳不稳',
    rating: ratingFromScore(score),
    score,
    plainExplain:
      '每个音之间的间隔是不是均匀。像走路步子稳不稳——忽快忽慢就说明节奏还需要稳一稳。',
    detail: `节拍贴合误差 ${(err * 100).toFixed(0)}%`,
  };
}

function scoreFluency(iois: number[], basePulse: number): Dimension {
  // 卡壳 = 异常长的间隔（超过 1.2 秒 且 超过 3 倍基础节拍），且不是最后一个间隔（结尾停顿正常）。
  const threshold = Math.max(1.2, basePulse * 3);
  let stalls = 0;
  for (let i = 0; i < iois.length - 1; i++) {
    if (iois[i] > threshold) stalls++;
  }
  const score = clamp(100 - stalls * 18, 0, 100);
  return {
    key: 'fluency',
    title: '弹得顺不顺',
    rating: ratingFromScore(score),
    score,
    plainExplain:
      '中途有没有突然停下来想很久。偶尔停一下没关系，但反复卡壳说明这几小节还不熟。',
    detail: stalls === 0 ? '没有明显卡壳' : `检测到 ${stalls} 次明显停顿`,
  };
}

function scoreDynamics(notes: Note[]): Dimension {
  const amps = notes.map((n) => n.amplitude).filter((a) => a > 0);
  if (amps.length < 4) {
    return {
      key: 'dynamics',
      title: '轻重均不均',
      rating: 'good',
      score: 70,
      plainExplain: '每个音的轻重是否协调，有没有个别音突然砸得很重或几乎没声音。',
      detail: '音符太少，暂不评估',
    };
  }
  const m = mean(amps);
  const s = std(amps);
  const cv = coefficientOfVariation(amps);
  // 离群音：偏离均值 2 个标准差以上（突然过重/过轻）。
  const outliers = amps.filter((a) => Math.abs(a - m) > 2 * s).length;
  const outlierFrac = outliers / amps.length;
  const score = clamp(Math.round(100 - cv * 55 - outlierFrac * 120), 0, 100);
  return {
    key: 'dynamics',
    title: '轻重均不均',
    rating: ratingFromScore(score),
    score,
    plainExplain: '每个音的轻重是否协调，有没有个别音突然砸得很重或几乎没声音。',
    detail: `力度波动 ${(cv * 100).toFixed(0)}%${outliers ? `，${outliers} 个突兀音` : ''}`,
  };
}

function scorePace(onsets: number[]): { dim: Dimension; bpm: number | null } {
  const iois = interOnsetIntervals(onsets);
  const basePulse = estimateBasePulse(iois);
  const bpm = basePulse > 0 ? Math.round(60 / basePulse) : null;

  if (onsets.length < 8) {
    return {
      dim: {
        key: 'pace',
        title: '速度稳不稳',
        rating: 'good',
        score: 70,
        plainExplain: '整首弹下来，有没有越弹越快或越弹越慢。',
        detail: '音符太少，暂不评估',
      },
      bpm,
    };
  }
  // 把击键事件分成前后两半，比较各自的基础节拍 → 整体速度漂移。
  const mid = Math.floor(onsets.length / 2);
  const firstPulse = estimateBasePulse(interOnsetIntervals(onsets.slice(0, mid + 1)));
  const secondPulse = estimateBasePulse(interOnsetIntervals(onsets.slice(mid)));
  const drift = firstPulse > 0 ? Math.abs(secondPulse - firstPulse) / firstPulse : 0;
  const score = clamp(Math.round(100 - drift * 250), 0, 100);
  const direction =
    drift < 0.08 ? '速度很稳' : secondPulse < firstPulse ? '后半段偏快了' : '后半段偏慢了';
  return {
    dim: {
      key: 'pace',
      title: '速度稳不稳',
      rating: ratingFromScore(score),
      score,
      plainExplain: '整首弹下来，有没有越弹越快或越弹越慢。',
      detail: `${direction}（漂移 ${(drift * 100).toFixed(0)}%）`,
    },
    bpm,
  };
}

// ── 主入口 ──────────────────────────────────────────────────────────────────

/** 把音符序列分析成结构化的四维度评分。纯函数，便于单测。 */
export function analyze(notes: Note[]): Analysis {
  const sorted = [...notes].sort((a, b) => a.startTimeSeconds - b.startTimeSeconds);
  const onsets = clusterOnsets(sorted);
  const iois = interOnsetIntervals(onsets);
  const basePulse = estimateBasePulse(iois);

  const durationSeconds =
    sorted.length === 0
      ? 0
      : Math.max(...sorted.map((n) => n.startTimeSeconds + n.durationSeconds));

  const { dim: paceDim, bpm } = scorePace(onsets);
  const dimensions: Dimension[] = [
    scoreSteadiness(iois, basePulse),
    scoreFluency(iois, basePulse),
    scoreDynamics(sorted),
    paceDim,
  ];

  const overallScore = Math.round(mean(dimensions.map((d) => d.score)));
  const lowConfidence = sorted.length < 8 || durationSeconds < 3;

  return {
    noteCount: sorted.length,
    durationSeconds,
    estimatedBpm: bpm,
    dimensions,
    overallScore,
    lowConfidence,
  };
}
