#!/usr/bin/env node
// 持久 ASR HTTP 服务：SenseVoice 只加载一次，供前端"边说边转"反复调用（快）
// 独立真实 Node 进程运行（避开 Electron external-buffer 限制）
// POST /transcribe {audioBase64,ext} 或 {path}  → {ok,text,cues}
// GET  /ping → {ok,ready}
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir, homedir } from 'node:os';

const require = createRequire(import.meta.url);
const sherpa = require('sherpa-onnx-node');
const HF = homedir().replace(/\\/g, '/');
const MDIR = HF + '/.dsh/speech-to-text/sensevoice/models/sensevoice-onnx';
const MODEL = MDIR + '/model.int8.onnx';
const TOKENS = MDIR + '/tokens.txt';
const PORT = Number(process.env.LASR_PORT) || 47901;

const rec = new sherpa.OfflineRecognizer({ modelConfig: { senseVoice: { model: MODEL, language: 'zh', useInverseTextNormalization: 1 }, tokens: TOKENS, numThreads: 4, provider: 'cpu', debug: 0 }, decodingMethod: 'greedy_search' });

function buildCues(tokens, times) {
  const cues = []; let cur = [], start = 0, last = 0;
  const flush = (e) => { const text = cur.join('').trim(); if (text) cues.push({ start, end: Math.max(e, start + 0.3), text }); cur = []; };
  const isP = (t) => /^[。！？；，、,.!?;]$/.test(t);
  for (let i = 0; i < tokens.length; i++) { const t = tokens[i], tm = Number(times[i]) || last; if (!cur.length) start = tm; cur.push(t); last = tm; if (isP(t) || cur.join('').replace(/\s/g, '').length >= 16) flush(tm + 0.15); }
  flush(last + 0.3); return cues;
}
function decodeFile(mediaPath) {
  const tmp = mkdtempSync(join(tmpdir(), 'lasrsrv-'));
  const wav = join(tmp, 'a.wav');
  const r = spawnSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-i', mediaPath, '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav], { timeout: 120000, encoding: 'buffer' });
  if (r.status !== 0) { try { rmSync(tmp, { recursive: true, force: true }); } catch { } throw new Error('抽音轨失败'); }
  const wave = sherpa.readWave(wav);
  const stream = rec.createStream();
  stream.acceptWaveform({ samples: wave.samples, sampleRate: wave.sampleRate });
  rec.decode(stream);
  const res = rec.getResult(stream);
  try { rmSync(tmp, { recursive: true, force: true }); } catch { }
  return { text: res.text || '', tokens: res.tokens || [], timestamps: res.timestamps || [], cues: buildCues(res.tokens || [], res.timestamps || []) };
}

// 简单串行队列（sherpa 单实例）
let chain = Promise.resolve();
function enqueue(fn) { const p = chain.then(fn, fn); chain = p.catch(() => { }); return p; }

const server = http.createServer((req, res) => {
  const reply = (code, obj) => { const b = JSON.stringify(obj); res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(b) }); res.end(b); };
  if (req.method === 'GET' && (req.url || '').startsWith('/ping')) return reply(200, { ok: true, ready: true });
  if (req.method === 'POST' && (req.url || '').startsWith('/transcribe')) {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 200 * 1024 * 1024) { req.destroy(); } });
    req.on('end', () => {
      enqueue(() => {
        let tmpDir = null, mediaPath = null;
        try {
          const j = body ? JSON.parse(body) : {};
          if (j.path && existsSync(j.path)) mediaPath = j.path;
          else if (j.audioBase64) { tmpDir = mkdtempSync(join(tmpdir(), 'lasrup-')); mediaPath = join(tmpDir, 'up' + (j.ext || '.webm')); writeFileSync(mediaPath, Buffer.from(String(j.audioBase64).replace(/^data:[^,]*,/, ''), 'base64')); }
          if (!mediaPath) return reply(400, { ok: false, 原因: '缺 path/audioBase64' });
          const r = decodeFile(mediaPath);
          if (tmpDir) try { rmSync(tmpDir, { recursive: true, force: true }); } catch { }
          reply(200, { ok: true, text: r.text, cues: r.cues });
        } catch (e) {
          if (tmpDir) try { rmSync(tmpDir, { recursive: true, force: true }); } catch { }
          reply(500, { ok: false, 原因: String(e && e.message || e) });
        }
      });
    });
    return;
  }
  reply(404, { ok: false });
});
server.listen(PORT, '127.0.0.1', () => { console.log('ASR_SERVER_READY ' + PORT); });
