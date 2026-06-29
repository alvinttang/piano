// ── 共享领域类型 ─────────────────────────────────────────────────────────
// 整个分析链路只依赖这些类型，方便单测与未来替换实现。

/** basic-pitch 转谱后得到的单个音符（时间域）。 */
export interface Note {
  /** 起始时间，秒 */
  startTimeSeconds: number;
  /** 持续时长，秒 */
  durationSeconds: number;
  /** MIDI 音高编号（A0=21 .. C8=108） */
  pitchMidi: number;
  /** 0..1 的振幅，近似力度 */
  amplitude: number;
}

/** 单个评估维度的结果。 */
export type Rating = 'great' | 'good' | 'work-on';

export type DimensionKey = 'steadiness' | 'fluency' | 'dynamics' | 'pace';

export interface Dimension {
  /** 维度内部 key */
  key: DimensionKey;
  /** 给家长看的维度名（中文，零乐理） */
  title: string;
  /** 红绿灯评级 */
  rating: Rating;
  /** 0..100 的分数，用于排序与总分 */
  score: number;
  /** 这个维度"是什么"的大白话解释（家长能懂） */
  plainExplain: string;
  /** 支撑评级的关键数字（调试/透明用，可展示） */
  detail: string;
}

/** 一次完整分析的结构化结果。 */
export interface Analysis {
  /** 录音里识别到的音符总数 */
  noteCount: number;
  /** 演奏总时长，秒 */
  durationSeconds: number;
  /** 估算的演奏速度 BPM（可能为 null，音符太少时） */
  estimatedBpm: number | null;
  /** 四个维度 */
  dimensions: Dimension[];
  /** 0..100 综合分 */
  overallScore: number;
  /** 是否数据太少、结果不可靠（音符过少/录音过短） */
  lowConfidence: boolean;
}

/** 专业逐项点评的单条（像老师的评估量表）。 */
export interface ProAssessmentItem {
  /** 维度名，如 音准/节奏/速度/力度与表情/连奏与触键/双手配合/手型与姿势/音乐性 */
  aspect: string;
  /** 优秀 / 良好 / 待提高 / 无法判断 */
  rating: string;
  /** 具体、专业但家长能懂的观察 */
  observation: string;
}

/** 教练层产出：双视角 + 朗读文本 + 练习建议。 */
export interface Coaching {
  /** 专业逐项点评（来自会听/看的大模型；规则引擎无此项） */
  proAssessment?: ProAssessmentItem[];
  /** 整体评分 0-100：由会看/听的大模型像鼓励型老师那样给出（优先于客观平均分展示） */
  overallScore?: number;
  /** 给孩子听/看的话：先肯定，再最多 1-2 个鼓励式建议 */
  forChild: string;
  /** 给家长看的话：怎么陪、该说什么、别说什么，零乐理 */
  forParent: string;
  /** 今天具体陪练 1-3 件事 */
  practiceSteps: string[];
  /** 供 SpeechSynthesis 朗读的纯文本（面向孩子，口语化） */
  speech: string;
  /** 一句话总评 */
  headline: string;
}
