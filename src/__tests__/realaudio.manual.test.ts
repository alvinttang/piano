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
