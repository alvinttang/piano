import type { Analysis, Coaching } from '../types';
import { ruleCoach } from './ruleCoach';

// ── 前端 → 后端 Gemini 教练 ────────────────────────────────────────────────
// 把"录音 + 客观分析指标"发给自己的后端（后端持有 key、调 Gemini）。
// 任何失败都回退到规则引擎，保证孩子永远能拿到反馈（渐进增强）。

const API_BASE = import.meta.env.VITE_COACH_API as string | undefined;

/** 是否已配置后端（决定走 Gemini 还是纯规则引擎）。 */
export function geminiEnabled(): boolean {
  return Boolean(API_BASE);
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result as string;
      // data:URL 形如 "data:audio/mp4;base64,AAAA..."，只取逗号后的部分
      resolve(result.slice(result.indexOf(',') + 1));
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function isCoaching(x: unknown): x is Coaching {
  const c = x as Coaching;
  return (
    !!c &&
    typeof c.headline === 'string' &&
    typeof c.forChild === 'string' &&
    typeof c.forParent === 'string' &&
    Array.isArray(c.practiceSteps) &&
    typeof c.speech === 'string'
  );
}

/**
 * 让 Gemini 听录音并结合客观指标生成点评。
 * @param analysis  客观分析结果（作为事实底线注入）
 * @param audioBlob 录音（可选；没有就只凭指标，质量会差些）
 */
export async function geminiCoach(analysis: Analysis, audioBlob?: Blob): Promise<Coaching> {
  if (!API_BASE) return ruleCoach(analysis);
  try {
    const payload: Record<string, unknown> = { analysis };
    if (audioBlob) {
      payload.audioBase64 = await blobToBase64(audioBlob);
      payload.mimeType = audioBlob.type || 'audio/mp4';
    }
    const r = await fetch(`${API_BASE}/coach`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!r.ok) throw new Error(`coach api ${r.status}`);
    const data = await r.json();
    if (!isCoaching(data)) throw new Error('coach api 返回结构不合法');
    return data;
  } catch (e) {
    // 网络/后端/模型任何问题都不能让孩子等不到反馈。
    console.warn('Gemini 教练失败，回退规则引擎：', e);
    return ruleCoach(analysis);
  }
}
