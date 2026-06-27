import { describe, it, expect } from 'vitest';
import { analyze } from '../analyze/analyze';
import { buildCoachPrompt, llmCoach } from '../coach/llmCoach';
import { simulatePerformance } from '../sample/sampleNotes';

describe('buildCoachPrompt', () => {
  it('包含硬性规则与全部维度数据', () => {
    const a = analyze(simulatePerformance({ count: 32, jitter: 0.3 }));
    const p = buildCoachPrompt(a);
    expect(p).toContain('避免亲子冲突');
    expect(p).toContain('节奏稳不稳');
    expect(p).toContain('速度稳不稳');
    expect(p).toContain(String(a.overallScore));
  });
});

describe('llmCoach', () => {
  it('没有 provider 时回退到规则引擎', async () => {
    const a = analyze(simulatePerformance({ count: 32, jitter: 0.2 }));
    const c = await llmCoach(a);
    expect(c.headline).toBeTruthy();
    expect(c.practiceSteps.length).toBeGreaterThan(0);
  });

  it('provider 抛错时安全回退，不让孩子等不到反馈', async () => {
    const a = analyze(simulatePerformance({ count: 32 }));
    const c = await llmCoach(a, async () => {
      throw new Error('backend down');
    });
    expect(c.forChild).toBeTruthy();
  });

  it('provider 正常时返回其结果', async () => {
    const a = analyze(simulatePerformance({ count: 32 }));
    const fake = {
      headline: 'X',
      forChild: 'c',
      forParent: 'p',
      practiceSteps: ['s'],
      speech: 'sp',
    };
    const c = await llmCoach(a, async () => fake);
    expect(c).toEqual(fake);
  });
});
