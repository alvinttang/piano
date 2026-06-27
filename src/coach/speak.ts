// ── 浏览器朗读（SpeechSynthesis） ─────────────────────────────────────────
// Stage 1 用系统自带 TTS 把点评念给孩子听，零成本、离线可用。
// iOS Safari 注意点：
//   1. voices 是异步加载的，首次可能为空，需要监听 voiceschanged。
//   2. speak 必须由用户手势链触发（点击"听点评"按钮里调用即可）。
//   3. 中文要显式挑一个 zh 语音，否则可能用英文音色念中文。

let cachedVoices: SpeechSynthesisVoice[] = [];

function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  return new Promise((resolve) => {
    const existing = window.speechSynthesis.getVoices();
    if (existing.length) {
      cachedVoices = existing;
      resolve(existing);
      return;
    }
    const onChange = () => {
      cachedVoices = window.speechSynthesis.getVoices();
      window.speechSynthesis.removeEventListener('voiceschanged', onChange);
      resolve(cachedVoices);
    };
    window.speechSynthesis.addEventListener('voiceschanged', onChange);
    // 兜底：有些浏览器不触发事件，1 秒后强制返回当前结果。
    setTimeout(() => resolve(window.speechSynthesis.getVoices()), 1000);
  });
}

function pickChineseVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  // 优先大陆普通话，其次任意中文，再退回 null（用系统默认）。
  return (
    voices.find((v) => /zh[-_]CN/i.test(v.lang)) ??
    voices.find((v) => /^zh/i.test(v.lang)) ??
    null
  );
}

export function isSpeechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function stopSpeaking(): void {
  if (isSpeechSupported()) window.speechSynthesis.cancel();
}

/** 念一段中文。返回的 Promise 在念完或出错时 resolve。 */
export async function speak(text: string): Promise<void> {
  if (!isSpeechSupported() || !text.trim()) return;
  window.speechSynthesis.cancel(); // 先停掉上一段

  const voices = cachedVoices.length ? cachedVoices : await loadVoices();
  const voice = pickChineseVoice(voices);

  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    if (voice) u.voice = voice;
    u.lang = voice?.lang ?? 'zh-CN';
    u.rate = 0.95; // 略慢，照顾孩子
    u.pitch = 1.05; // 略微上扬，更亲切
    u.onend = () => resolve();
    u.onerror = () => resolve();
    window.speechSynthesis.speak(u);
  });
}
