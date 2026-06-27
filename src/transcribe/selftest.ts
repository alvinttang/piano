import { transcribe } from './transcribe';
import type { Note } from '../types';

// ── 自检：合成一段钢琴式音频，跑完整转谱链路 ─────────────────────────────
// 用途：在没有真钢琴时验证"模型加载 + 推理 + 转音符"在浏览器里真的能跑。
// 这覆盖了真实路径里除"麦克风采集/解码"以外的全部环节。

/** 合成一段由若干钢琴音组成的 AudioBuffer（带衰减包络，接近真实音色）。 */
export function makeToneBuffer(
  midiNotes: number[] = [60, 62, 64, 65, 67, 64, 60],
  noteDur = 0.5,
  sampleRate = 44100,
): AudioBuffer {
  const AudioCtx =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  const total = Math.ceil(midiNotes.length * noteDur * sampleRate);
  const buffer = ctx.createBuffer(1, total, sampleRate);
  const data = buffer.getChannelData(0);

  midiNotes.forEach((midi, i) => {
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    const start = Math.floor(i * noteDur * sampleRate);
    const len = Math.floor(noteDur * sampleRate);
    for (let s = 0; s < len; s++) {
      const t = s / sampleRate;
      // 衰减包络 + 基频 + 一点二次谐波，听起来更像琴
      const env = Math.exp(-3 * t);
      const sample =
        env * (0.6 * Math.sin(2 * Math.PI * freq * t) + 0.2 * Math.sin(2 * Math.PI * 2 * freq * t));
      data[start + s] = sample;
    }
  });
  ctx.close().catch(() => {});
  return buffer;
}

/** 跑一次自检，返回识别到的音符。 */
export async function runSelfTest(onProgress?: (p: number) => void): Promise<Note[]> {
  const buffer = makeToneBuffer();
  return transcribe(buffer, onProgress);
}
