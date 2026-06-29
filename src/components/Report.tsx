import { useState } from 'react';
import type { Analysis, Coaching, Dimension, Note, Rating } from '../types';
import { PianoRoll } from './PianoRoll';
import { speak, stopSpeaking, isSpeechSupported } from '../coach/speak';

// ── 报告页 ──────────────────────────────────────────────────────────────────
// 双视角：默认"给孩子"，可切到"给家长"。顶部总分 + 朗读点评，
// 中部四维度红绿灯卡片，底部今天练什么 + piano-roll。

const RATING_META: Record<Rating, { label: string; cls: string; emoji: string }> = {
  great: { label: '很棒', cls: 'great', emoji: '🌟' },
  good: { label: '不错', cls: 'good', emoji: '🙂' },
  'work-on': { label: '练一练', cls: 'work-on', emoji: '💪' },
};

interface Props {
  analysis: Analysis;
  coaching: Coaching;
  notes: Note[];
  isDemo: boolean;
  onRestart: () => void;
  /** 多视频时显示的小标题（如文件名/第N个） */
  headerLabel?: string;
  /** 多视频时由外层统一放一个"再录一次"，单个报告自己隐藏 */
  hideRestart?: boolean;
}

export function Report({
  analysis,
  coaching,
  notes,
  isDemo,
  onRestart,
  headerLabel,
  hideRestart,
}: Props) {
  const [tab, setTab] = useState<'child' | 'parent'>('child');
  const [speaking, setSpeaking] = useState(false);

  const onSpeak = async () => {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    await speak(coaching.speech);
    setSpeaking(false);
  };

  return (
    <div className="report">
      {headerLabel && <div className="report-label">{headerLabel}</div>}
      {isDemo && <div className="demo-badge">示例报告（用合成演奏生成）</div>}

      <ScoreRing score={coaching.overallScore ?? analysis.overallScore} />
      <h2 className="headline">{coaching.headline}</h2>

      {isSpeechSupported() && (
        <button className={`speak-btn ${speaking ? 'on' : ''}`} onClick={onSpeak}>
          {speaking ? '⏹ 停止' : '🔊 听老师点评'}
        </button>
      )}

      <div className="tabs">
        <button className={tab === 'child' ? 'active' : ''} onClick={() => setTab('child')}>
          给孩子 🧒
        </button>
        <button className={tab === 'parent' ? 'active' : ''} onClick={() => setTab('parent')}>
          给家长 👪
        </button>
      </div>

      {tab === 'child' ? (
        <div className="bubble child-bubble">{coaching.forChild}</div>
      ) : (
        <div className="bubble parent-bubble">
          {coaching.forParent.split('\n').map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </div>
      )}

      {coaching.proAssessment && coaching.proAssessment.length > 0 && (
        <>
          <h3 className="section-title">老师专业点评 · 逐项</h3>
          <div className="pro-list">
            {coaching.proAssessment.map((p, i) => (
              <div key={i} className="pro-item">
                <div className="pro-head">
                  <span className="pro-aspect">{p.aspect}</span>
                  <span className="pro-rating">{p.rating}</span>
                </div>
                <p className="pro-obs">{p.observation}</p>
              </div>
            ))}
          </div>
        </>
      )}

      <h3 className="section-title">四个小维度 · 客观测量</h3>
      <div className="dims">
        {analysis.dimensions.map((d) => (
          <DimensionCard key={d.key} dim={d} />
        ))}
      </div>

      <h3 className="section-title">今天陪孩子练这些</h3>
      <ul className="practice">
        {coaching.practiceSteps.map((s, i) => (
          <li key={i}>
            <span className="check">○</span>
            {s}
          </li>
        ))}
      </ul>

      <h3 className="section-title">孩子弹的音符</h3>
      <PianoRoll notes={notes} />
      <p className="meta">
        识别到 {analysis.noteCount} 个音 · 时长 {analysis.durationSeconds.toFixed(0)} 秒
        {analysis.estimatedBpm ? ` · 约 ${analysis.estimatedBpm} BPM` : ''}
      </p>

      {!hideRestart && (
        <button className="primary big" onClick={onRestart}>
          再录一次
        </button>
      )}
    </div>
  );
}

function DimensionCard({ dim }: { dim: Dimension }) {
  const meta = RATING_META[dim.rating];
  const [open, setOpen] = useState(false);
  return (
    <button className={`dim-card ${meta.cls}`} onClick={() => setOpen((o) => !o)}>
      <div className="dim-head">
        <span className="dim-emoji">{meta.emoji}</span>
        <span className="dim-title">{dim.title}</span>
        <span className="dim-rating">{meta.label}</span>
      </div>
      {open && (
        <div className="dim-body">
          <p>{dim.plainExplain}</p>
          <p className="dim-detail">{dim.detail}</p>
        </div>
      )}
      {!open && <p className="dim-hint">点一下看说明</p>}
    </button>
  );
}

function ScoreRing({ score }: { score: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const off = c * (1 - score / 100);
  const hue = score >= 80 ? 145 : score >= 60 ? 45 : 12;
  return (
    <div className="score-ring">
      <svg viewBox="0 0 130 130">
        <circle cx="65" cy="65" r={r} className="ring-bg" />
        <circle
          cx="65"
          cy="65"
          r={r}
          className="ring-fg"
          stroke={`hsl(${hue} 75% 55%)`}
          strokeDasharray={c}
          strokeDashoffset={off}
          transform="rotate(-90 65 65)"
        />
        <text x="65" y="60" className="ring-score">
          {score}
        </text>
        <text x="65" y="84" className="ring-label">
          分
        </text>
      </svg>
    </div>
  );
}
