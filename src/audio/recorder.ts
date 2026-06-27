// ── 录音层 ──────────────────────────────────────────────────────────────────
// getUserMedia 取麦克风 → MediaRecorder 录制 → 解码成 AudioBuffer 供转谱用。
// iOS Safari 注意：14.3+ 才支持 MediaRecorder；录出来通常是 mp4/aac，
// decodeAudioData 能解。必须在 HTTPS 或 localhost 下才允许用麦克风。

export interface Recording {
  blob: Blob;
  /** 录音时长（秒），用于 UI 显示与"太短"判断 */
  durationSeconds: number;
}

function pickMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/aac'];
  for (const t of candidates) {
    if (MediaRecorder.isTypeSupported?.(t)) return t;
  }
  return undefined; // 让浏览器用默认
}

export class MicRecorder {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private startedAt = 0;

  /** 申请麦克风权限并开始录音。需在用户手势（点击）中调用。 */
  async start(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('当前浏览器不支持麦克风录音');
    }
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    const mimeType = pickMimeType();
    this.recorder = new MediaRecorder(this.stream, mimeType ? { mimeType } : undefined);
    this.chunks = [];
    this.recorder.ondataavailable = (e) => {
      if (e.data.size > 0) this.chunks.push(e.data);
    };
    this.recorder.start();
    this.startedAt = performance.now();
  }

  get isRecording(): boolean {
    return this.recorder?.state === 'recording';
  }

  /** 停止录音并返回录音数据。 */
  stop(): Promise<Recording> {
    return new Promise((resolve, reject) => {
      if (!this.recorder) {
        reject(new Error('尚未开始录音'));
        return;
      }
      const type = this.recorder.mimeType || 'audio/webm';
      this.recorder.onstop = () => {
        const blob = new Blob(this.chunks, { type });
        const durationSeconds = (performance.now() - this.startedAt) / 1000;
        this.cleanup();
        resolve({ blob, durationSeconds });
      };
      this.recorder.stop();
    });
  }

  private cleanup(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.recorder = null;
  }
}

/** 把录音 Blob 解码成 AudioBuffer。 */
export async function decodeToAudioBuffer(blob: Blob): Promise<AudioBuffer> {
  const arrayBuffer = await blob.arrayBuffer();
  const AudioCtx =
    window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    return await ctx.decodeAudioData(arrayBuffer);
  } finally {
    // Safari 下 close 可能抛错，吞掉。
    ctx.close().catch(() => {});
  }
}
