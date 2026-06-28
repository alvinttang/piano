# 🎹 小琴童 · AI 钢琴陪练

> 用 iPhone 录孩子弹琴，App 听完后用孩子听得懂的话告诉他「哪里很棒、哪里可以再练练」，
> 并给不懂音乐的家长一份「怎么陪、该说什么、别说什么」的指导。
>
> **核心理念:让 App 来当那个"指出问题的人",家长只负责鼓励——少一点练琴时的争吵。**

纯前端、离线分析、录音不上传。可一键部署到 GitHub Pages 免费域名,iPhone Safari 直接打开就能用。

---

## 它能做什么

录一段孩子的演奏,几秒后给出一份家长和孩子都看得懂的报告:

- **总评分 + 一句话总结**(永远先肯定)
- **给孩子 / 给家长 双视角**(一键切换)
- **四个维度红绿灯**(零乐理,大白话):
  | 维度 | 通俗含义 |
  |---|---|
  | 节奏稳不稳 | 音和音之间的间隔是否均匀 |
  | 弹得顺不顺 | 中途有没有明显卡壳/停顿 |
  | 轻重均不均 | 有没有个别音突然过重/过轻 |
  | 速度稳不稳 | 整首有没有越弹越快/越拖 |
- **今天陪孩子练这些**:1–3 条具体、可照做的练习建议
- **🔊 听老师点评**:用系统语音把点评念给孩子听
- **Piano-roll**:把孩子实际弹的音符画出来,家长能"看见"演奏

没有真琴?首页点 **「先看个示例报告」** 即可看到完整效果。

---

## 本地运行

```bash
npm install
npm run dev        # 打开终端里显示的 Network 地址，手机和电脑同一 Wi-Fi 即可用 iPhone 访问
```

> ⚠️ 麦克风只在 **HTTPS 或 localhost** 下可用。`npm run dev` 的 `localhost` 地址在电脑上能用麦克风;
> 手机通过局域网 IP 访问时是 http,Safari 会禁用麦克风——要在手机上用麦克风,请走下面的 **部署到 GitHub Pages**(自带 HTTPS)。

其他命令:

```bash
npm test           # 运行分析/点评层单元测试
npm run build      # 生产构建到 dist/
npm run preview    # 本地预览生产构建
```

**转谱自检**:访问 `/#selftest` 会合成一段钢琴音频跑完整转谱链路,用于验证模型能正常加载并识别音符。

---

## 部署到 GitHub Pages(免费域名 + HTTPS)

1. 把代码推到 GitHub 仓库的 `main` 分支。
2. 仓库 **Settings → Pages → Build and deployment → Source** 选 **GitHub Actions**。
3. 推送即自动触发 `.github/workflows/deploy.yml`:跑测试 → 构建 → 发布。
4. 几分钟后访问 `https://<你的用户名>.github.io/<仓库名>/`,用 iPhone Safari 打开即可(HTTPS,麦克风可用)。

部署 workflow 会自动用仓库名设置 Vite 的 `base`,模型路径用 `import.meta.env.BASE_URL` 拼接,子路径下不会 404。

---

## 架构

```
iPhone Safari (纯前端)
  录音 (getUserMedia / MediaRecorder)
    → 解码成 AudioBuffer
    → 重采样 22050Hz 单声道
    → basic-pitch (TF.js) 转谱 → 音符序列
    → 分析层 (纯函数, 已单测) → 四维度评分
    → 教练层 (规则引擎) → 给孩子/给家长 双视角点评 + 练习建议
    → SpeechSynthesis 朗读 + Piano-roll 可视化
```

代码组织(高内聚、小文件):

| 目录 | 职责 |
|---|---|
| `src/audio/` | 麦克风录音 + 解码 |
| `src/transcribe/` | basic-pitch 转谱 + 重采样 + 自检 |
| `src/analyze/` | 演奏分析(纯函数,核心 IP) |
| `src/coach/` | 教练层:规则引擎话术 + 朗读 |
| `src/sample/` | 合成示例数据(演示 + 测试夹具) |
| `src/components/` | UI 组件 |

---

## 路线图(分阶段,每步独立可用)

- **✅ 第一阶段:纯前端,零后端零成本。** 录音→转谱→规则分析→中文点评→SpeechSynthesis 朗读。
- **✅ 第二阶段:Gemini 当"听音频的耳朵"。** `server/` 最小后端把录音+指标交给 Gemini 生成点评,
  失败自动回退规则引擎。见下「接入 Gemini」。
- **⬜ 第三阶段:Gemini Live 实时语音对话。** 把分析指标注入会话,孩子能开口提问、App 基于真实弹奏数据回答。

### 接入 Gemini「听音频的耳朵」(已实现，需配 key)

`server/` 是一个最小后端:安全持有 Gemini key,把「录音 + 客观分析指标」交给 Gemini
(原生听音频),让它判断算法测不出的东西(弹错/迟疑/音色/音乐性),并用客观指标约束它别瞎说,
返回与规则引擎相同结构的双视角点评。前端有后端就走 Gemini、没有自动回退规则引擎(绝不白屏)。

**为什么需要它:** 家长不懂琴,不能让家长当"专家耳朵";会听音频的 AI 才是那只耳朵。
客观指标(速度/赶拍/停顿/力度)由算法给、不需要懂琴也准;音乐性判断由 Gemini 听。

跑起来:

```bash
# 1. 后端
cd server
cp .env.example .env          # 填入你（轮换后）的 GEMINI_API_KEY
npm install
npm start                     # http://localhost:8787 ，访问 /health 自检

# 2. 前端指向后端：在项目根建 .env.local
echo 'VITE_COACH_API=http://localhost:8787' > ../.env.local
npm run dev                   # 录音/上传后会自动让 Gemini 听并点评
```

> ⚠️ **key 绝不进前端代码、绝不提交**。`server/.env` 与 `.env.local` 都已被 .gitignore。
> 生产部署时后端要单独托管(Cloud Run / Vercel / Cloudflare Workers 等),前端的
> `VITE_COACH_API` 指向后端地址;GitHub Pages 只放纯前端,不会接触 key。

---

## 已知限制(诚实说明)

- **无参考曲谱时,不判断"弹错音/漏音"。** 本版只评估演奏质量(节奏/流畅/力度/速度),
  这对转谱误差最不敏感,也不会冤枉孩子。"对照曲谱挑错"留待后续 + OSMD 五线谱高亮。
- **复音/快速段落转谱会有误差。** basic-pitch 对单乐器、中慢速、清晰演奏最准;
  踏板糊在一起、密集和弦时音符识别可能不准。分析维度刻意选取了对此最鲁棒的几项。
- **合成纯音会识别出泛音(高八度)。** 真实钢琴更干净;且同一时刻的泛音会被 onset 聚类合并,不影响节奏分析。
- 分析阈值为 v1,偏宽容(面向儿童,鼓励为主),后续可按真实数据调参。

---

## 技术栈

Vite · React · TypeScript · [@spotify/basic-pitch](https://github.com/spotify/basic-pitch-ts)(TF.js)· Vitest
