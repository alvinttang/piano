import { describe, it, expect } from 'vitest';
import { analyze, clusterOnsets, interOnsetIntervals, gridError } from '../analyze/analyze';
import { simulatePerformance } from '../sample/sampleNotes';

describe('clusterOnsets', () => {
  it('把和弦（几乎同时的音）归并成一个事件', () => {
    const notes = [
      { startTimeSeconds: 0.0, durationSeconds: 0.4, pitchMidi: 60, amplitude: 0.6 },
      { startTimeSeconds: 0.01, durationSeconds: 0.4, pitchMidi: 64, amplitude: 0.6 },
      { startTimeSeconds: 0.02, durationSeconds: 0.4, pitchMidi: 67, amplitude: 0.6 },
      { startTimeSeconds: 0.5, durationSeconds: 0.4, pitchMidi: 62, amplitude: 0.6 },
    ];
    expect(clusterOnsets(notes)).toEqual([0.0, 0.5]);
  });

  it('空输入返回空数组', () => {
    expect(clusterOnsets([])).toEqual([]);
  });
});

describe('interOnsetIntervals', () => {
  it('计算相邻间隔', () => {
    expect(interOnsetIntervals([0, 0.5, 1.0, 1.5])).toEqual([0.5, 0.5, 0.5]);
  });
});

describe('gridError', () => {
  it('完美等间隔 → 误差为 0', () => {
    const iois = [0.5, 0.5, 0.5, 0.5];
    expect(gridError(iois, 0.5)).toBeCloseTo(0, 5);
  });

  it('混合时值（八分+四分）仍贴合网格 → 误差很小', () => {
    const iois = [0.5, 0.25, 0.25, 0.5, 1.0];
    expect(gridError(iois, 0.5)).toBeLessThan(0.05);
  });

  it('忽快忽慢 → 误差变大', () => {
    const steady = gridError([0.5, 0.5, 0.5, 0.5], 0.5);
    const jittery = gridError([0.5, 0.35, 0.66, 0.41, 0.6], 0.5);
    expect(jittery).toBeGreaterThan(steady);
  });
});

describe('analyze — 整体行为', () => {
  it('完美稳定的演奏：节奏与速度都拿高分', () => {
    const perfect = simulatePerformance({ count: 32, jitter: 0, dynamicsSpread: 0, tempoDrift: 0 });
    const a = analyze(perfect);
    const steadiness = a.dimensions.find((d) => d.key === 'steadiness')!;
    const pace = a.dimensions.find((d) => d.key === 'pace')!;
    expect(steadiness.score).toBeGreaterThanOrEqual(80);
    expect(pace.score).toBeGreaterThanOrEqual(80);
    expect(a.overallScore).toBeGreaterThanOrEqual(75);
    expect(a.lowConfidence).toBe(false);
  });

  it('忽快忽慢的演奏：节奏稳定分明显更低', () => {
    const steady = analyze(simulatePerformance({ count: 32, jitter: 0 }));
    const jittery = analyze(simulatePerformance({ count: 32, jitter: 0.35, seed: 9 }));
    const sSteady = steady.dimensions.find((d) => d.key === 'steadiness')!.score;
    const sJittery = jittery.dimensions.find((d) => d.key === 'steadiness')!.score;
    expect(sJittery).toBeLessThan(sSteady);
  });

  it('中途卡壳：流畅度被扣分', () => {
    const smooth = analyze(simulatePerformance({ count: 32, jitter: 0 }));
    const stalled = analyze(
      simulatePerformance({ count: 32, jitter: 0, stallAt: { index: 15, pauseSeconds: 2.5 } }),
    );
    const fSmooth = smooth.dimensions.find((d) => d.key === 'fluency')!.score;
    const fStalled = stalled.dimensions.find((d) => d.key === 'fluency')!.score;
    expect(fStalled).toBeLessThan(fSmooth);
  });

  it('越弹越快：速度保持被扣分', () => {
    const steady = analyze(simulatePerformance({ count: 32, jitter: 0, tempoDrift: 0 }));
    const drifting = analyze(simulatePerformance({ count: 32, jitter: 0, tempoDrift: 0.4 }));
    const pSteady = steady.dimensions.find((d) => d.key === 'pace')!.score;
    const pDrift = drifting.dimensions.find((d) => d.key === 'pace')!.score;
    expect(pDrift).toBeLessThan(pSteady);
  });

  it('音符过少 → lowConfidence 为真', () => {
    const a = analyze(simulatePerformance({ count: 3 }));
    expect(a.lowConfidence).toBe(true);
  });

  it('空输入不崩溃', () => {
    const a = analyze([]);
    expect(a.noteCount).toBe(0);
    expect(a.lowConfidence).toBe(true);
  });

  it('估算 BPM 在合理范围（基础节拍 0.5s ≈ 120BPM）', () => {
    const a = analyze(simulatePerformance({ count: 32, basePulse: 0.5, jitter: 0 }));
    expect(a.estimatedBpm).not.toBeNull();
    expect(a.estimatedBpm!).toBeGreaterThan(90);
    expect(a.estimatedBpm!).toBeLessThan(150);
  });
});
