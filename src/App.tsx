import { useRef, useState, useEffect } from 'react';
import { MicRecorder, decodeToAudioBuffer } from './audio/recorder';
import { transcribe } from './transcribe/transcribe';
import { analyze } from './analyze/analyze';
import { ruleCoach } from './coach/ruleCoach';
import { geminiCoach, geminiEnabled } from './coach/geminiProvider';
import { stopSpeaking } from './coach/speak';
import { DEMO_NOTES } from './sample/sampleNotes';
import { DEMO_COACHING } from './sample/demoReport';
import { Report } from './components/Report';
import type { Analysis, Coaching, Note } from './types';

type Stage = 'welcome' | 'recording' | 'processing' | 'report' | 'error';

interface Result {
  analysis: Analysis;
  coaching: Coaching;
  notes: Note[];
  isDemo: boolean;
  /** 多视频时用于区分（文件名） */
  label?: string;
}

export function App() {
  const [stage, setStage] = useState<Stage>('welcome');
  const [elapsed, setElapsed] = useState(0);
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState('');
  const [error, setError] = useState('');
  const [results, setResults] = useState<Result[]>([]);

  const recorderRef = useRef<MicRecorder | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => () => stopSpeaking(), []);

  const startRecording = async () => {
    setError('');
    try {
      const rec = new MicRecorder();
      await rec.start();
      recorderRef.current = rec;
      setElapsed(0);
      setStage('recording');
      timerRef.current = window.setInterval(() => setElapsed((e) => e + 0.1), 100);
    } catch (e) {
      setError(humanizeError(e));
      setStage('error');
    }
  };

  const stopRecording = async () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    const rec = recorderRef.current;
    if (!rec) return;
    setStage('processing');
    try {
      setProgressLabel('正在听孩子弹的琴…');
      setProgress(0.05);
      const recording = await rec.stop();
      const audioBuffer = await decodeToAudioBuffer(recording.blob);

      setProgressLabel('正在把琴声变成音符…');
      const notes = await transcribe(audioBuffer, (p) => setProgress(0.1 + p * 0.8));

      const r = await buildResult(notes, false, recording.blob);
      setResults([r]);
      setProgress(1);
      setStage('report');
    } catch (e) {
      setError(humanizeError(e));
      setStage('error');
    }
  };

  // 支持多文件：逐个转谱+分析+点评，分别评分。
  const handleFiles = async (files: File[]) => {
    setError('');
    setStage('processing');
    try {
      const out: Result[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const prefix = files.length > 1 ? `第 ${i + 1}/${files.length} 个 · ` : '';
        setProgressLabel(`${prefix}正在读取…`);
        setProgress(0.02);
        const audioBuffer = await decodeToAudioBuffer(file);
        setProgressLabel(`${prefix}正在把琴声变成音符…`);
        const notes = await transcribe(audioBuffer, (p) => setProgress(0.05 + p * 0.7));
        out.push(await buildResult(notes, false, file, prefix, file.name));
      }
      setResults(out);
      setProgress(1);
      setStage('report');
    } catch (e) {
      setError(humanizeError(e));
      setStage('error');
    }
  };

  const runDemo = () => {
    setProgressLabel('正在生成示例报告…');
    setStage('processing');
    setProgress(0.6);
    window.setTimeout(() => {
      // 示例直接用内置的 3.1-pro 专业点评，让没真琴/没 key 也能看到老师级报告。
      const analysis = analyze(DEMO_NOTES);
      setResults([{ analysis, coaching: DEMO_COACHING, notes: DEMO_NOTES, isDemo: true }]);
      setProgress(1);
      setStage('report');
    }, 350);
  };

  /** 把一段演奏算成一个 Result（分析 + 点评）。 */
  const buildResult = async (
    notes: Note[],
    isDemo: boolean,
    audioBlob?: Blob,
    progressPrefix = '',
    label?: string,
  ): Promise<Result> => {
    setProgress(0.95);
    const analysis = analyze(notes);
    const useGemini = geminiEnabled() && !!audioBlob && !isDemo;
    setProgressLabel(`${progressPrefix}${useGemini ? 'AI 老师正在听…' : '正在生成点评…'}`);
    const coaching = useGemini ? await geminiCoach(analysis, audioBlob) : ruleCoach(analysis);
    return { analysis, coaching, notes, isDemo, label };
  };

  const restart = () => {
    stopSpeaking();
    setResults([]);
    setStage('welcome');
  };

  return (
    <div className="app">
      <header className="topbar">
        <span className="logo">🎹 小琴童</span>
        <span className="tagline">AI 钢琴陪练 · 让陪练不再吵架</span>
      </header>

      {stage === 'welcome' && (
        <Welcome onRecord={startRecording} onDemo={runDemo} onFiles={handleFiles} />
      )}

      {stage === 'recording' && <Recording elapsed={elapsed} onStop={stopRecording} />}

      {stage === 'processing' && <Processing progress={progress} label={progressLabel} />}

      {stage === 'report' && results.length > 0 && (
        <ReportList results={results} onRestart={restart} />
      )}

      {stage === 'error' && <ErrorView message={error} onRetry={restart} />}
    </div>
  );
}

function ReportList({ results, onRestart }: { results: Result[]; onRestart: () => void }) {
  const multi = results.length > 1;
  return (
    <div>
      {multi && (
        <div className="compare-bar">
          <h3 className="section-title">{results.length} 段对比</h3>
          {results.map((r, i) => (
            <div key={i} className="compare-row">
              <span className="compare-name">{r.label ?? `视频 ${i + 1}`}</span>
              <span className="compare-score">{r.analysis.overallScore} 分</span>
            </div>
          ))}
        </div>
      )}
      {results.map((r, i) => (
        <Report
          key={i}
          analysis={r.analysis}
          coaching={r.coaching}
          notes={r.notes}
          isDemo={r.isDemo}
          onRestart={onRestart}
          headerLabel={multi ? r.label ?? `视频 ${i + 1}` : undefined}
          hideRestart={multi}
        />
      ))}
      {multi && (
        <button className="primary big" onClick={onRestart}>
          重新开始
        </button>
      )}
    </div>
  );
}

function Welcome({
  onRecord,
  onDemo,
  onFiles,
}: {
  onRecord: () => void;
  onDemo: () => void;
  onFiles: (files: File[]) => void;
}) {
  return (
    <div className="welcome">
      <p className="lead">
        让孩子完整弹一小段，<b>小琴童</b>会听完后用孩子听得懂的话，
        告诉他哪里很棒、哪里可以再练练——<b>由 App 来当那个"老师"，您只负责鼓励。</b>
      </p>

      <ol className="how-to">
        <li>
          <span className="step-n">1</span>把手机放在钢琴边，离琴 30 厘米左右
        </li>
        <li>
          <span className="step-n">2</span>点下面的按钮，让孩子完整弹一小段（15 秒以上）
        </li>
        <li>
          <span className="step-n">3</span>弹完点"停止"，等几秒就能看到点评
        </li>
      </ol>

      <button className="primary big record" onClick={onRecord}>
        🎤 开始录音
      </button>
      <label className="ghost upload-label">
        已经录好了？上传视频（可多选，逐个评分）→
        <input
          type="file"
          accept="video/*,audio/*"
          multiple
          style={{ display: 'none' }}
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            if (files.length) onFiles(files);
          }}
        />
      </label>
      <button className="ghost" onClick={onDemo}>
        没真琴？先看个示例报告 →
      </button>

      <p className="hint-small">
        首次会请求麦克风权限，请点"允许"。全程在手机本地分析，录音不上传。
      </p>
    </div>
  );
}

function Recording({ elapsed, onStop }: { elapsed: number; onStop: () => void }) {
  const tooShort = elapsed < 5;
  return (
    <div className="recording">
      <div className="pulse" />
      <div className="rec-time">{elapsed.toFixed(1)}s</div>
      <p className="rec-hint">
        {tooShort ? '让孩子开始弹吧，尽量弹完整一小段～' : '弹得很好，弹完就点停止'}
      </p>
      <button className="primary big stop" onClick={onStop}>
        ⏹ 停止并分析
      </button>
    </div>
  );
}

function Processing({ progress, label }: { progress: number; label: string }) {
  return (
    <div className="processing">
      <div className="spinner" />
      <p className="proc-label">{label}</p>
      <div className="bar">
        <div className="bar-fill" style={{ width: `${Math.round(progress * 100)}%` }} />
      </div>
      <p className="hint-small">第一次分析要加载模型，可能稍慢，请稍候…</p>
    </div>
  );
}

function ErrorView({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="error-view">
      <div className="err-emoji">😕</div>
      <p className="err-msg">{message}</p>
      <button className="primary big" onClick={onRetry}>
        返回重试
      </button>
    </div>
  );
}

function humanizeError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (/Permission|denied|NotAllowed/i.test(msg)) {
    return '没拿到麦克风权限。请在浏览器设置里允许本网站使用麦克风后重试。';
  }
  if (/NotFound|device/i.test(msg)) {
    return '没找到麦克风设备，请检查手机麦克风是否可用。';
  }
  if (/sample rate|mono/i.test(msg)) {
    return '音频处理出错了，请再录一次试试。';
  }
  return `出了点小问题：${msg}`;
}
