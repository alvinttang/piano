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

/** 估算"细分脉冲"时长（秒）：取正常演奏区间内 IOI 的中位数。用于节奏均匀度的网格基准。 */
function estimateBasePulse(iois: number[]): number {
  const playing = iois.filter((d) => d >= 0.06 && d <= 2.0);
  return median(playing.length ? playing : iois);
}

/**
 * 用自相关做节拍归纳，估算"四分音符"级别的节拍周期（秒）。
 * 相比"取 IOI 中位数"，这对密集复音/细分音符鲁棒得多——后者会把最快的细分
 * 当成节拍，导致 BPM 离谱（真实钢琴录音里我们见过 646 BPM 的错误）。
 * 限定在 50–180 BPM 的合理区间内搜索。返回周期秒数，数据不足时返回 null。
 */
export function estimateBeatPeriod(
  onsets: number[],
  duration: number,
  preferCenter = 0.5, // 偏好的节拍周期中心（秒），~120BPM；用对数高斯加权抑制八度误差
): number | null {
  if (onsets.length < 8 || duration <= 0) return null;
  const bin = 0.02; // 20ms 分辨率
  const n = Math.max(1, Math.ceil(duration / bin));
  const sig = new Float64Array(n);
  for (const t of onsets) {
    const i = Math.min(n - 1, Math.max(0, Math.floor(t / bin)));
    sig[i] += 1;
  }
  const minPeriod = 0.33; // ~180 BPM
  const maxPeriod = 1.2; // ~50 BPM
  const minLag = Math.floor(minPeriod / bin);
  const maxLag = Math.min(n - 1, Math.ceil(maxPeriod / bin));
  let bestLag = minLag;
  let best = -1;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let s = 0;
    for (let i = 0; i + lag < n; i++) s += sig[i] * sig[i + lag];
    s /= n - lag; // 按重叠长度归一，避免偏向小 lag
    // 音乐节拍偏好加权：越接近 preferCenter 权重越高，压制 2 倍/0.5 倍周期的八度误差。
    const period = lag * bin;
    const w = Math.exp(-0.5 * (Math.log(period / preferCenter) / 0.55) ** 2);
    s *= w;
    if (s > best) {
      best = s;
      bestLag = lag;
    }
  }
  return best > 0 ? bestLag * bin : null;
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

function scoreFluency(onsets: number[], basePulse: number, duration: number): Dimension {
  // 卡壳 = 演奏中途异常长的间隔（超过 1.2 秒 且 超过 3 倍基础节拍）。
  // 校准修正：开头还没进入状态的停顿（前 10% 或前 2 秒）不算卡壳；结尾停顿也不算。
  const threshold = Math.max(1.2, basePulse * 3);
  const settleEnd = Math.max(2, duration * 0.1);
  let stalls = 0;
  for (let i = 0; i < onsets.length - 1; i++) {
    if (onsets[i] < settleEnd) continue; // 开头热身阶段，跳过
    const gap = onsets[i + 1] - onsets[i];
    if (gap > threshold) stalls++;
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
  // 校准修正：
  //  - 乐曲本就有强弱起伏，CV 在 0.35 以下视为正常表现，不扣分；
  //  - 离群音占比 <3% 视为检测噪声，不报给家长、不扣分。
  const significantOutliers = outlierFrac >= 0.03;
  const score = clamp(
    Math.round(100 - Math.max(0, cv - 0.35) * 120 - Math.max(0, outlierFrac - 0.03) * 150),
    0,
    100,
  );
  return {
    key: 'dynamics',
    title: '轻重均不均',
    rating: ratingFromScore(score),
    score,
    plainExplain: '每个音的轻重是否协调，有没有个别音突然砸得很重或几乎没声音。',
    detail: significantOutliers
      ? `力度波动 ${(cv * 100).toFixed(0)}%，${outliers} 个突兀音`
      : `力度均匀（波动 ${(cv * 100).toFixed(0)}%）`,
  };
}

function scorePace(onsets: number[], duration: number): { dim: Dimension; bpm: number | null } {
  // 用自相关节拍归纳估算 BPM（对密集复音鲁棒，避免把细分当节拍）。
  const beatPeriod = estimateBeatPeriod(onsets, duration);
  const bpm = beatPeriod ? Math.round(60 / beatPeriod) : null;

  if (onsets.length < 8 || beatPeriod === null) {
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
  // 把演奏按时间分成前后两半，各自做节拍归纳，比较 → 整体速度漂移。
  const mid = duration / 2;
  const firstHalf = onsets.filter((t) => t <= mid);
  const secondHalf = onsets.filter((t) => t > mid).map((t) => t - mid);
  // 以全局节拍为偏好中心，避免某一半锁到 2 倍/0.5 倍周期造成假漂移。
  const firstPulse = estimateBeatPeriod(firstHalf, mid, beatPeriod) ?? beatPeriod;
  const secondPulse = estimateBeatPeriod(secondHalf, duration - mid, beatPeriod) ?? beatPeriod;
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

  const { dim: paceDim, bpm } = scorePace(onsets, durationSeconds);
  const dimensions: Dimension[] = [
    scoreSteadiness(iois, basePulse),
    scoreFluency(onsets, basePulse, durationSeconds),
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
