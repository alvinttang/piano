import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';

// 从本脚本所在目录加载 .env，避免依赖启动时的工作目录。
dotenv.config({ path: new URL('.env', import.meta.url) });

// ── 小琴童后端 ──────────────────────────────────────────────────────────────
// 唯一职责：安全持有 Gemini key，把"录音 + 客观分析指标"交给 Gemini，
// 让它当那只"懂琴的耳朵"，但用客观指标约束它别瞎说，返回结构化点评。
//
// key 从环境变量读，绝不写进代码/前端。见 server/.env.example。

const PORT = process.env.PORT || 8787;
const API_KEY = process.env.GEMINI_API_KEY;
// Gemini 模型；可用环境变量覆盖（不同时期模型名可能不同）。
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.1-pro-preview';

const app = express();
app.use(cors());
app.use(express.json({ limit: '30mb' })); // base64 音频会比较大

app.get('/health', (_req, res) => {
  res.json({ ok: true, hasKey: Boolean(API_KEY), model: MODEL });
});

// 强制 Gemini 返回结构化结果：专业逐项点评 + 家长/孩子双视角。
const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    // 整体评分 0-100，像鼓励型评委/老师那样给（对孩子友好、不苛刻）
    overallScore: { type: 'integer' },
    // 专业逐项点评（像老师的评估量表）
    proAssessment: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          aspect: { type: 'string' }, // 如 音准/节奏/速度/力度与表情/连奏与触键/双手配合/手型与姿势/音乐性
          rating: { type: 'string' }, // 优秀 / 良好 / 待提高 / 无法判断
          observation: { type: 'string' }, // 具体、专业但家长能懂的观察
        },
        required: ['aspect', 'rating', 'observation'],
      },
    },
    headline: { type: 'string' },
    forChild: { type: 'string' },
    forParent: { type: 'string' },
    practiceSteps: { type: 'array', items: { type: 'string' } },
    speech: { type: 'string' },
  },
  required: ['overallScore', 'proAssessment', 'headline', 'forChild', 'forParent', 'practiceSteps', 'speech'],
};

const SYSTEM_PROMPT = `你是一位资深的钢琴教师，有丰富的儿童钢琴教学经验，同时懂儿童心理。
你的评价要专业、具体、有依据，像真正的老师那样；但最终呈现给"不懂音乐的家长"和正在学琴的孩子时，要翻译成他们听得懂、不伤孩子的话。

你会拿到：
- 一段孩子练琴的素材（可能是音频，也可能是视频——如果是视频，请像老师一样既"看"又"听"）。
- 一份客观分析数据（速度/节奏/力度/停顿等，由专门算法得出）。

【专业评估 proAssessment】请按下列维度逐项给出（只评你有把握的；看/听不清的，rating 填"无法判断"，不要编）：
- 音准：有没有明显弹错音、迟疑摸音（需要曲谱才能完全确认，没把握就说"需对照曲谱"）。
- 节奏：音符时值是否准确、节奏型是否清楚。
- 速度：是否稳定，有无赶拍/拖拍（参考客观数据）。
- 力度与表情：强弱是否有控制和层次，还是一直一个力度。
- 连奏与触键：legato 是否连贯，断奏是否干净，触键是否扎实。
- 双手配合：两手是否整齐，旋律与伴奏的平衡。
- 手型与姿势：（仅当是视频时）手型是否放松、手腕高度、坐姿、手指是否立起来。
- 音乐性：分句、呼吸、有没有"在表达"而不只是把音弹出来。

【工作原则】
- 客观数据是"事实底线"：不确定时以数据为准，绝不编造数据里没有的问题。
- 专业但克制：宁可少说几条有把握的，也不要堆砌没把握的判断。

【整体评分 overallScore（0-100）】像一位鼓励型的考级评委/老师那样打分，面向儿童，要温暖、不苛刻：
- 一段完整、自信、没大错的演奏，正常就在 85-95 之间；非常出色可到 95+。
- 只有出现明显、反复的问题（频繁错音、严重卡壳）才低于 75。
- 分数要和你的逐项点评大体一致，但宁可偏鼓励，不要让孩子因为一个数字泄气。

【面向家长/孩子的硬性规则】
1. 永远先真诚肯定做得好的地方，再给建议。
2. forChild / forParent 里一次最多落在 1-2 个最该改的点，其余正向，绝不负面轰炸（proAssessment 可以全面，但给孩子的话要聚焦）。
3. forChild：给孩子，像游戏闯关、第二人称、温暖鼓励，可用 emoji。
4. forParent：给家长，零乐理、可照做，必须包含"该说什么 / 别说什么"以避免亲子冲突。
5. 由你（App）来当"指出问题的人"，让家长只负责鼓励。
6. practiceSteps：1-3 条具体、今天就能做的练习。
7. speech：把给孩子的话整理成一段适合朗读的口语，简短自然，不带 emoji 和符号。
8. 全部用简体中文。`;

app.post('/coach', async (req, res) => {
  if (!API_KEY) {
    return res.status(503).json({ error: 'GEMINI_API_KEY 未配置，请在 server/.env 设置后重启' });
  }
  const { audioBase64, mimeType, analysis, model } = req.body || {};
  const useModel = model || MODEL; // 允许单次请求覆盖模型（用于对比测试）
  // analysis 可选：有就作为"事实底线"注入；没有就让 Gemini 仅凭看/听判断。

  const userParts = [
    {
      text: analysis
        ? '这是客观分析数据（JSON，作为事实底线）：\n' +
          JSON.stringify(analysis, null, 2) +
          '\n\n请结合录音/视频和以上数据，按规则生成点评。'
        : '没有提供客观分析数据，请仅凭这段录音/视频，按规则做你有把握的判断。',
    },
  ];
  if (audioBase64 && mimeType) {
    userParts.push({ inlineData: { mimeType, data: audioBase64 } });
  }

  const body = {
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents: [{ role: 'user', parts: userParts }],
    generationConfig: {
      temperature: 0.7,
      responseMimeType: 'application/json',
      responseSchema: RESPONSE_SCHEMA,
    },
  };

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${useModel}:generateContent?key=${API_KEY}`;
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!r.ok) {
      const errText = await r.text();
      console.error('Gemini error:', r.status, errText.slice(0, 500));
      return res.status(502).json({ error: `Gemini 调用失败 (${r.status})` });
    }
    const data = await r.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      console.error('Gemini empty response:', JSON.stringify(data).slice(0, 500));
      return res.status(502).json({ error: 'Gemini 返回为空' });
    }
    const coaching = JSON.parse(text);
    res.json(coaching);
  } catch (e) {
    console.error('coach error:', e);
    res.status(500).json({ error: '服务器内部错误' });
  }
});

app.listen(PORT, () => {
  console.log(`小琴童后端已启动: http://localhost:${PORT}  (model: ${MODEL}, hasKey: ${Boolean(API_KEY)})`);
});
