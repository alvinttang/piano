import { useEffect, useState } from 'react';
import { runSelfTest } from '../transcribe/selftest';
import { analyze } from '../analyze/analyze';
import type { Note } from '../types';

// 访问 #selftest 时渲染：验证模型能在浏览器加载并转谱。仅用于开发/部署冒烟测试。
export function SelfTest() {
  const [status, setStatus] = useState('正在加载模型并转谱…');
  const [progress, setProgress] = useState(0);
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const expected = [60, 62, 64, 65, 67, 64, 60];
    runSelfTest(setProgress)
      .then((n) => {
        setNotes(n);
        const a = analyze(n);
        setStatus(
          `✅ 模型加载并转谱成功：识别到 ${n.length} 个音（喂入 ${expected.length} 个）` +
            `，估算 ${a.estimatedBpm ?? '?'} BPM`,
        );
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  return (
    <div className="app" style={{ padding: 20 }}>
      <h2>🔧 转谱自检</h2>
      {!notes && !error && (
        <>
          <p>{status}</p>
          <p>进度：{Math.round(progress * 100)}%</p>
        </>
      )}
      {error && <p style={{ color: 'crimson' }}>❌ 失败：{error}</p>}
      {notes && (
        <>
          <p>{status}</p>
          <pre style={{ fontSize: 12, overflow: 'auto', background: '#f3f1fb', padding: 12, borderRadius: 8 }}>
            {notes
              .map(
                (n) =>
                  `t=${n.startTimeSeconds.toFixed(2)}s  midi=${n.pitchMidi}  dur=${n.durationSeconds.toFixed(2)}s  amp=${n.amplitude.toFixed(2)}`,
              )
              .join('\n')}
          </pre>
        </>
      )}
    </div>
  );
}
