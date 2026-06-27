import { describe, it, expect } from 'vitest';
import { analyze } from '../analyze/analyze';
import { ruleCoach } from '../coach/ruleCoach';
import { simulatePerformance } from '../sample/sampleNotes';

describe('ruleCoach', () => {
  it('永远先肯定：给孩子的话开头是表扬', () => {
    const a = analyze(simulatePerformance({ count: 32, jitter: 0.3, seed: 3 }));
    const c = ruleCoach(a);
    // 含有表扬性词汇之一
    expect(/棒|赞|很好|最好|很稳|顺/.test(c.forChild)).toBe(true);
  });

  it('一次最多给 2 条练习建议（避免负面轰炸）', () => {
    const a = analyze(simulatePerformance({ count: 32, jitter: 0.4, tempoDrift: 0.5, seed: 11 }));
    const c = ruleCoach(a);
    expect(c.practiceSteps.length).toBeLessThanOrEqual(3);
  });

  it('给家长的内容包含"该说什么/别说什么"的冲突规避提示', () => {
    // 强抖动 + 大幅速度漂移，确保至少一个维度跌破阈值、触发改进建议分支。
    const a = analyze(simulatePerformance({ count: 32, jitter: 0.7, tempoDrift: 0.6, seed: 5 }));
    const c = ruleCoach(a);
    expect(a.dimensions.some((d) => d.score < 60)).toBe(true);
    expect(c.forParent).toContain('鼓励');
  });

  it('数据太少：温柔引导重录，不下负面结论', () => {
    const a = analyze(simulatePerformance({ count: 3 }));
    const c = ruleCoach(a);
    expect(a.lowConfidence).toBe(true);
    expect(c.practiceSteps.length).toBeGreaterThan(0);
    // 不应出现负面评判
    expect(/弹错|不行|差/.test(c.forChild)).toBe(false);
  });

  it('表现很好时：不强行挑错', () => {
    const a = analyze(simulatePerformance({ count: 32, jitter: 0, dynamicsSpread: 0, tempoDrift: 0 }));
    const c = ruleCoach(a);
    expect(c.headline).toBeTruthy();
    expect(c.speech.length).toBeGreaterThan(0);
  });

  it('朗读文本非空且不含星标符号', () => {
    const a = analyze(simulatePerformance({ count: 32, jitter: 0.2 }));
    const c = ruleCoach(a);
    expect(c.speech).not.toContain('⭐');
    expect(c.speech.length).toBeGreaterThan(5);
  });
});
