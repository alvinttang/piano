import type { Analysis, Coaching, Dimension } from '../types';
import { COPY, headlineFor } from './copy';

// ── 规则引擎教练 ──────────────────────────────────────────────────────────
// 把结构化分析翻译成"给孩子 / 给家长"双视角内容。
// 核心规则（避免亲子冲突）：
//   1. 永远先肯定：挑出做得最好的维度，真诚表扬。
//   2. 一次最多 1-2 个改进点：只取分数最低的维度，避免负面轰炸。
//   3. App 当"提出问题的人"，家长当"鼓励的队友"。
//   4. 给孩子的话像闯关；给家长的话零乐理、可照做。

const GREAT = 80; // ≥80 视为"做得好"
const WORK_ON = 60; // <60 视为"值得练一练"

export function ruleCoach(analysis: Analysis): Coaching {
  const { dimensions, overallScore, lowConfidence } = analysis;

  // 数据太少：不下结论，只温柔引导再录一次。
  if (lowConfidence) {
    const speech =
      '我好像没太听清楚呢～可以请小朋友靠近手机一点，完整地再弹一小段给我听吗？我准备好啦！';
    return {
      headline: '再来一次就好啦～',
      forChild: speech,
      forParent:
        '这次录到的声音太短或太弱，分析不准。请让孩子离手机近一点（30 厘米内）、在安静环境里完整弹一小段（建议 15 秒以上）再录一次。',
      practiceSteps: ['手机离钢琴近一点', '挑一小段完整弹一遍（15 秒以上）', '关掉电视等背景声'],
      speech,
    };
  }

  const sorted = [...dimensions].sort((a, b) => b.score - a.score);
  const best = sorted[0];
  // 改进点：分数最低、且确实 <60 的维度，最多取 2 个。
  const toImprove = sorted.filter((d) => d.score < WORK_ON).slice(-2).reverse();

  const headline = headlineFor(overallScore);

  // —— 给孩子：先夸最好的，再温柔提 1-2 个小目标 ——
  const childParts: string[] = [praise(best)];
  if (toImprove.length === 0) {
    childParts.push('今天几乎没有要改的地方，继续保持，你超棒！🎉');
  } else {
    for (const d of toImprove) childParts.push(COPY[d.key].improveChild);
  }
  const forChild = childParts.join(' ');

  // —— 给家长：怎么陪 + 该说什么 / 别说什么 ——
  const forParent = buildParentGuidance(best, toImprove);

  // —— 今天练这些：最多 3 条具体动作 ——
  const practiceSteps =
    toImprove.length === 0
      ? ['保持每天的练习节奏', '可以试着把整首连起来流畅弹一遍']
      : toImprove.map((d) => COPY[d.key].practice).slice(0, 3);

  // —— 朗读文本：面向孩子、口语化、简短（SpeechSynthesis 念） ——
  const speech = `${headline.replace(/[⭐]/g, '').trim()} ${forChild}`;

  return { headline, forChild, forParent, practiceSteps, speech };
}

function praise(d: Dimension): string {
  // 即便最好的维度也没满分，仍然真诚表扬其相对优势。
  return d.score >= GREAT ? COPY[d.key].praiseChild : `这次你的「${d.title}」是几项里最好的，先给你点个赞！👍`;
}

function buildParentGuidance(best: Dimension, toImprove: Dimension[]): string {
  const lines: string[] = [];
  lines.push(`✅ 先表扬：孩子这次「${best.title}」表现最好，记得当面具体夸一句。`);

  if (toImprove.length === 0) {
    lines.push('今天整体很好，不需要纠错。陪伴和肯定就是最好的指导。');
    return lines.join('\n');
  }

  for (const d of toImprove) {
    lines.push(`🎯 可以一起练：${COPY[d.key].parentTip}`);
  }
  lines.push(
    '💬 小提示：让 App 来当"指出问题的人"，您只负责鼓励。把"你怎么又弹错"换成"我们慢一点再来一次"，孩子更愿意配合，也少很多争执。',
  );
  return lines.join('\n');
}
