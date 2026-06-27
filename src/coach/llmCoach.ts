import type { Analysis, Coaching } from '../types';
import { ruleCoach } from './ruleCoach';

// ── 大模型教练（第二阶段的接入点） ─────────────────────────────────────────
// 设计：把结构化分析指标作为"事实"注入 system prompt，要求模型严格遵守
// 与规则引擎相同的产品规则（先肯定、最多 1-2 个建议、双视角、避免亲子冲突）。
// 这样模型负责"把话说得有温度"，basic-pitch 指标负责"事实不跑偏"。
//
// ⚠️ API key 绝不能放前端。真正调用时，fetch 应指向你自己的后端代理（后端持有 key）。

/** 把分析结果拼成给大模型的 system context（纯函数，便于单测/审阅）。 */
export function buildCoachPrompt(analysis: Analysis): string {
  const dims = analysis.dimensions
    .map((d) => `- ${d.title}（${d.key}）：${d.score} 分（${d.rating}），${d.detail}`)
    .join('\n');

  return [
    '你是一位温柔、懂儿童心理的钢琴陪练老师。根据下面的客观分析数据，生成点评。',
    '',
    '【硬性规则】',
    '1. 永远先真诚肯定做得好的地方，再给建议。',
    '2. 一次最多指出 1-2 个最值得改进的点，其余正向，绝不负面轰炸。',
    '3. 输出两个视角：给孩子（像游戏闯关、第二人称、鼓励）；给家长（零乐理、可照做、含"该说什么/别说什么"以避免亲子冲突）。',
    '4. 由你（App）来当"指出问题的人"，让家长只负责鼓励。',
    '5. 只依据下面的数据，不要编造孩子没有的问题。',
    '',
    '【客观分析数据】',
    `综合分：${analysis.overallScore}/100；识别音符：${analysis.noteCount} 个；时长：${analysis.durationSeconds.toFixed(0)} 秒；估算速度：${analysis.estimatedBpm ?? '未知'} BPM`,
    dims,
    analysis.lowConfidence ? '（注意：数据较少，结果不太可靠，应温柔引导孩子再完整弹一次。）' : '',
  ].join('\n');
}

/** 后端代理函数：传入 prompt，返回符合 Coaching 结构的结果。第二阶段实现。 */
export type CoachProvider = (prompt: string, analysis: Analysis) => Promise<Coaching>;

/**
 * 大模型教练入口。当前未接后端：若未提供 provider，则安全回退到规则引擎，
 * 保证产品任何时候都能给出点评（渐进增强）。
 */
export async function llmCoach(
  analysis: Analysis,
  provider?: CoachProvider,
): Promise<Coaching> {
  if (!provider) return ruleCoach(analysis);
  try {
    return await provider(buildCoachPrompt(analysis), analysis);
  } catch {
    // 网络/后端故障时不能让孩子等不到反馈——回退到规则引擎。
    return ruleCoach(analysis);
  }
}
