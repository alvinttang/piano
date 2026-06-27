import {
  BasicPitch,
  outputToNotesPoly,
  addPitchBendsToNoteEvents,
  noteFramesToTime,
} from '@spotify/basic-pitch';
import type { Note } from '../types';

// ── 转谱层 ──────────────────────────────────────────────────────────────────
// 用 Spotify basic-pitch（浏览器端 TF.js 模型）把录音 AudioBuffer 转成音符。
// 模型文件在 public/model/ 下，用 BASE_URL 拼路径以兼容 GitHub Pages 子路径。

const MODEL_URL = `${import.meta.env.BASE_URL}model/model.json`;
const TARGET_RATE = 22050; // 模型要求的采样率

// 复用单例，避免每次重新加载模型。
let basicPitch: BasicPitch | null = null;
function getModel(): BasicPitch {
  if (!basicPitch) basicPitch = new BasicPitch(MODEL_URL);
  return basicPitch;
}

/** 把任意采样率/声道的 AudioBuffer 重采样成 22050Hz 单声道（模型硬性要求）。 */
export async function resampleTo22050Mono(input: AudioBuffer): Promise<AudioBuffer> {
  if (input.sampleRate === TARGET_RATE && input.numberOfChannels === 1) return input;
  const offline = new OfflineAudioContext(
    1, // 单声道输出（自动下混）
    Math.ceil(input.duration * TARGET_RATE),
    TARGET_RATE,
  );
  const src = offline.createBufferSource();
  src.buffer = input;
  src.connect(offline.destination);
  src.start(0);
  return offline.startRendering();
}

/**
 * 把录音转成音符序列。
 * @param audioBuffer 任意采样率/声道的录音
 * @param onProgress  0..1 进度回调（模型推理较慢，用于显示进度）
 */
export async function transcribe(
  audioBuffer: AudioBuffer,
  onProgress?: (pct: number) => void,
): Promise<Note[]> {
  const resampled = await resampleTo22050Mono(audioBuffer);

  const frames: number[][] = [];
  const onsets: number[][] = [];
  const contours: number[][] = [];

  await getModel().evaluateModel(
    resampled,
    (f: number[][], o: number[][], c: number[][]) => {
      frames.push(...f);
      onsets.push(...o);
      contours.push(...c);
    },
    (pct: number) => onProgress?.(pct),
  );

  // onsetThresh / frameThresh / minNoteLen(帧)。0.25/0.25/5 是官方 demo 的参数。
  const events = noteFramesToTime(
    addPitchBendsToNoteEvents(contours, outputToNotesPoly(frames, onsets, 0.25, 0.25, 5)),
  );

  // 映射成我们的 Note 类型（字段已对齐：pitchMidi / amplitude / startTimeSeconds / durationSeconds）。
  return events.map((e) => ({
    startTimeSeconds: e.startTimeSeconds,
    durationSeconds: e.durationSeconds,
    pitchMidi: e.pitchMidi,
    amplitude: e.amplitude,
  }));
}
