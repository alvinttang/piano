import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';

dotenv.config();

// ── 小琴童后端 ──────────────────────────────────────────────────────────────
// 唯一职责：安全持有 Gemini key，把"录音 + 客观分析指标"交给 Gemini，
// 让它当那只"懂琴的耳朵"，但用客观指标约束它别瞎说，返回结构化点评。
//
// key 从环境变量读，绝不写进代码/前端。见 server/.env.example。

const PORT = process.env.PORT || 8787;
const API_KEY = process.env.GEMINI_API_KEY;
// Gemini 模型；可用环境变量覆盖（不同时期模型名可能不同）。
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite-preview';

const app = express();
app.use(cors());
app.use(express.json({ limit: '30mb' })); // base64 音频会比较大

app.get('/health', (_req, res) => {
  res.json({ ok: true, hasKey: Boolean(API_KEY), model: MODEL });
});

// 强制 Gemini 返回与前端 Coaching 一致的结构。
const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    headline: { type: 'string' },
    forChild: { type: 'string' },
    forParent: { type: 'string' },
    practiceSteps: { type: 'array', items: { type: 'string' } },
    speech: { type: 'string' },
  },
  required: ['headline', 'forChild', 'forParent', 'practiceSteps', 'speech'],
};

const SYSTEM_PROMPT = `你是一位温柔、懂儿童心理的钢琴陪练老师，面向"不懂音乐的家长"和正在学琴的孩子。
你会同时拿到：一段孩子练琴的录音、以及一份客观分析数据（速度/节奏/力度/停顿等，由专门算法得出）。

你的工作方式：
- 用耳朵听录音，判断算法测不出的东西：是否有明显弹错/迟疑的音、音色是否均匀、连贯性、音乐性。
- 但客观数据是"事实底线"：当你不确定时，以数据为准，绝不编造数据里没有的问题。
- 只评论你有把握的地方。听不准的就不说，宁可少说。

【硬性规则】
1. 永远先真诚肯定做得好的地方，再给建议。
2. 一次最多指出 1-2 个最值得改进的点，其余正向，绝不负面轰炸。
3. 输出两个视角：
   - forChild：给孩子，像游戏闯关、第二人称、温暖鼓励，可用 emoji。
   - forParent：给家长，零乐理、可照做，必须包含"该说什么 / 别说什么"以避免亲子冲突。
4. 由你（App）来当"指出问题的人"，让家长只负责鼓励。
5. practiceSteps：1-3 条具体、今天就能做的练习。
6. speech：把给孩子的话整理成一段适合朗读的口语，简短自然，不带 emoji 和符号。
7. 全部用简体中文。`;

app.post('/coach', async (req, res) => {
  if (!API_KEY) {
    return res.status(503).json({ error: 'GEMINI_API_KEY 未配置，请在 server/.env 设置后重启' });
  }
  const { audioBase64, mimeType, analysis } = req.body || {};
  if (!analysis) return res.status(400).json({ error: '缺少 analysis 字段' });

  const userParts = [
    {
      text:
        '这是客观分析数据（JSON）：\n' +
        JSON.stringify(analysis, null, 2) +
        '\n\n请结合录音和以上数据，按规则生成点评。',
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
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${API_KEY}`;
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
