import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import {
  BasicPitch,
  outputToNotesPoly,
  addPitchBendsToNoteEvents,
  noteFramesToTime,
} from '@spotify/basic-pitch';
import { analyze } from '../analyze/analyze';
import { ruleCoach } from '../coach/ruleCoach';
import type { Note } from '../types';

// 手动 harness（不进 CI）：用真实钢琴录音验证整条链路。
// 需先把音频转成 22050Hz 单声道 f32le 裸 PCM，并让 preview server 在 4310 端口跑（提供模型）。
const PCM = process.env.PCM_PATH ?? '';
const MODEL = process.env.MODEL_URL ?? 'http://localhost:4310/model/model.json';

describe.skipIf(!PCM)('真实录音端到端', () => {
  it('转谱→分析→点评', async () => {
    const buf = fs.readFileSync(PCM);
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const samples = new Float32Array(ab);

    const bp = new BasicPitch(MODEL);
    const frames: number[][] = [];
    const onsets: number[][] = [];
    const contours: number[][] = [];
    await bp.evaluateModel(
      samples,
      (f, o, c) => {
        frames.push(...f);
        onsets.push(...o);
        contours.push(...c);
      },
      () => {},
    );
    const events = noteFramesToTime(
      addPitchBendsToNoteEvents(contours, outputToNotesPoly(frames, onsets, 0.25, 0.25, 5)),
    );
    const notes: Note[] = events.map((e) => ({
      startTimeSeconds: e.startTimeSeconds,
      durationSeconds: e.durationSeconds,
      pitchMidi: e.pitchMidi,
      amplitude: e.amplitude,
    }));

    const a = analyze(notes);
    const c = ruleCoach(a);

    // —— 额外的"可解释"细节，用于人工判断这段到底弹得怎样 ——
    const sorted = [...notes].sort((x, y) => x.startTimeSeconds - y.startTimeSeconds);
    // 1) 5 秒窗口内的击键密度（粗略反映快慢/速度变化）
    const winSec = 5;
    const totalDur = Math.max(...sorted.map((nn) => nn.startTimeSeconds + nn.durationSeconds));
    const nWin = Math.ceil(totalDur / winSec);
    const density: number[] = new Array(nWin).fill(0);
    for (const nn of sorted) density[Math.min(nWin - 1, Math.floor(nn.startTimeSeconds / winSec))]++;
    // 2) 最长的几个"空档"（可能是卡壳）
    const starts = sorted.map((nn) => nn.startTimeSeconds);
    const uniq = [...new Set(starts.map((s) => Math.round(s * 50) / 50))].sort((p, q) => p - q);
    const gaps: { at: number; gap: number }[] = [];
    for (let i = 1; i < uniq.length; i++) gaps.push({ at: uniq[i - 1], gap: uniq[i] - uniq[i - 1] });
    gaps.sort((p, q) => q.gap - p.gap);
    // 3) 力度随时间（前/中/后三段均值）
    const third = totalDur / 3;
    const seg = [0, 0, 0];
    const cnt = [0, 0, 0];
    for (const nn of sorted) {
      const k = Math.min(2, Math.floor(nn.startTimeSeconds / third));
      seg[k] += nn.amplitude;
      cnt[k]++;
    }

    // eslint-disable-next-line no-console
    console.log('\n========== 细节解读 ==========');
    console.log('每 5 秒击键数:', density.map((d, i) => `${i * 5}-${i * 5 + 5}s:${d}`).join('  '));
    console.log('最长空档(疑似卡壳) top5:', gaps.slice(0, 5).map((g) => `${g.at.toFixed(1)}s处停${g.gap.toFixed(2)}s`).join('  '));
    console.log('力度前/中/后段均值:', seg.map((s, i) => (cnt[i] ? (s / cnt[i]).toFixed(2) : 'NA')).join(' / '));
    console.log('================================');

    // eslint-disable-next-line no-console
    console.log('\n==================== 真实录音报告 ====================');
    console.log(`识别音符: ${a.noteCount} 个 | 时长: ${a.durationSeconds.toFixed(1)}s | BPM: ${a.estimatedBpm} | 总分: ${a.overallScore} | lowConf: ${a.lowConfidence}`);
    console.log('--- 维度 ---');
    a.dimensions.forEach((d) => console.log(`  ${d.title}: ${d.score} (${d.rating}) — ${d.detail}`));
    console.log('--- 总评 ---\n  ' + c.headline);
    console.log('--- 给孩子 ---\n  ' + c.forChild);
    console.log('--- 给家长 ---\n' + c.forParent.split('\n').map((l) => '  ' + l).join('\n'));
    console.log('--- 今天练 ---');
    c.practiceSteps.forEach((s) => console.log('  • ' + s));
    console.log('=====================================================\n');

    expect(a.noteCount).toBeGreaterThan(0);
  }, 600000);
});
