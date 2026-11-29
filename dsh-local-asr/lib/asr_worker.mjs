#!/usr/bin/env node
// ASR worker：在独立真实 Node 进程中运行（避开 Electron 的 external-buffer 限制）
// 用法: node asr_worker.mjs <mediaPath>  → stdout 打印 JSON {text,cues,tokens,timestamps}
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir, homedir } from 'node:os';

const require = createRequire(import.meta.url);
const sherpa = require('sherpa-onnx-node');
const HF = homedir().replace(/\\/g, '/');
const MDIR = HF + '/.dsh/speech-to-text/sensevoice/models/sensevoice-onnx';
const MODEL = MDIR + '/model.int8.onnx';
const TOKENS = MDIR + '/tokens.txt';

function buildCues(tokens, times) {
  const cues = []; let cur = [], start = 0, last = 0;
  const flush = (e) => { const text = cur.join('').trim(); if (text) cues.push({ start, end: Math.max(e, start + 0.3), text }); cur = []; };
  const isP = (t) => /^[。！？；，、,.!?;]$/.test(t);
  for (let i = 0; i < tokens.length; i++) { const t = tokens[i], tm = Number(times[i]) || last; if (!cur.length) start = tm; cur.push(t); last = tm; if (isP(t) || cur.join('').replace(/\s/g, '').length >= 16) flush(tm + 0.15); }
  flush(last + 0.3); return cues;
}

try {
  const media = process.argv[2];
  if (!media || !existsSync(media)) { console.log(JSON.stringify({ ok: false, 原因: '文件不存在' })); process.exit(0); }
  const tmp = mkdtempSync(join(tmpdir(), 'lasr-'));
  const wav = join(tmp, 'a.wav');
  const r = spawnSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-i', resolve(media), '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav], { timeout: 600000, encoding: 'buffer' });
  if (r.status !== 0) { console.log(JSON.stringify({ ok: false, 原因: '抽音轨失败' })); process.exit(0); }
  const wave = sherpa.readWave(wav);
  const rec = new sherpa.OfflineRecognizer({ modelConfig: { senseVoice: { model: MODEL, language: 'zh', useInverseTextNormalization: 1 }, tokens: TOKENS, numThreads: 2, provider: 'cpu', debug: 0 }, decodingMethod: 'greedy_search' });
  const stream = rec.createStream();
  stream.acceptWaveform({ samples: wave.samples, sampleRate: wave.sampleRate });
  rec.decode(stream);
  const res = rec.getResult(stream);
  try { rmSync(tmp, { recursive: true, force: true }); } catch { }
  const tokens = res.tokens || [], times = res.timestamps || [];
  console.log(JSON.stringify({ ok: true, text: res.text || '', tokens, timestamps: times, cues: buildCues(tokens, times) }));
} catch (e) { console.log(JSON.stringify({ ok: false, 原因: String(e && e.message || e) })); }
