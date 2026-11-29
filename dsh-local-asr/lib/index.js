// dsh-local-asr 宿主插件 v0.4：持久 ASR 服务(实时) + 工具 + HTTP，ASR 在独立 Node 进程跑
import { spawn } from 'node:child_process';
import http from 'node:http';
import { existsSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

const ROUTE = '/dsh-local-asr';
const HERE = dirname(fileURLToPath(import.meta.url));
const SRV = join(HERE, 'asr_server.mjs');
const WORKER = join(HERE, 'asr_worker.mjs');
const HF = homedir().replace(/\\/g, '/');
const NODE_EXE = HF + '/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/node/bin/node.exe';
const PORT = 47901;

let srvProc = null, srvReady = false;
function startServer(ctx) {
  try {
    srvProc = spawn(NODE_EXE, [SRV], { env: Object.assign({}, process.env, { LASR_PORT: String(PORT) }), windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    srvProc.stdout.on('data', (d) => { if (String(d).includes('ASR_SERVER_READY')) srvReady = true; });
    srvProc.on('exit', () => { srvReady = false; });
    try { ctx.effect(() => () => { try { srvProc && srvProc.kill(); } catch { } }, 'local-asr: server'); } catch { }
  } catch (e) { srvReady = false; }
}
function postLocal(obj, timeout = 120000) {
  return new Promise((ok, no) => {
    const data = Buffer.from(JSON.stringify(obj));
    const req = http.request({ host: '127.0.0.1', port: PORT, path: '/transcribe', method: 'POST', headers: { 'content-type': 'application/json', 'content-length': data.length }, timeout }, (res) => {
      let s = ''; res.on('data', (c) => { s += c; }); res.on('end', () => { try { ok(JSON.parse(s)); } catch { no(new Error('bad resp')); } });
    });
    req.on('error', no); req.on('timeout', () => { req.destroy(); no(new Error('timeout')); });
    req.end(data);
  });
}
function spawnWorker(mediaPath) {
  return new Promise((ok, no) => {
    const exe = existsSync(NODE_EXE) ? NODE_EXE : process.execPath;
    const p = spawn(exe, [WORKER, resolve(mediaPath)], { windowsHide: true });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.on('error', no);
    p.on('close', () => { try { const j = JSON.parse(out.trim().split('\n').pop()); if (j.ok) ok(j); else no(new Error(j.原因 || 'ASR失败')); } catch (e) { no(new Error('worker输出解析失败')); } });
  });
}
async function transcribe(input) {
  // input: {path} 或 {audioBase64, ext}
  if (srvReady) { try { const r = await postLocal(input); if (r && r.ok) return r; } catch (e) { /* fallback */ } }
  if (input.path) return spawnWorker(input.path);
  throw new Error('ASR 服务未就绪且无法回退');
}
function ts(sec) { sec = Math.max(0, sec); const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = Math.floor(sec % 60), ms = Math.round((sec - Math.floor(sec)) * 1000); const p = (n, w = 2) => String(n).padStart(w, '0'); return `${p(h)}:${p(m)}:${p(s)},${p(ms, 3)}`; }

const 回JSON = (res, code, obj) => { const b = JSON.stringify(obj); res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(b), 'cache-control': 'no-store' }); res.end(b); };
const 读体 = (req) => new Promise((ok, no) => { let s = ''; req.on('data', (c) => { s += c; if (s.length > 200 * 1024 * 1024) { no(new Error('too large')); req.destroy(); } }); req.on('end', () => { try { ok(s ? JSON.parse(s) : {}); } catch { no(new Error('bad json')); } }); req.on('error', no); });

export default {
  name: 'dsh-local-asr',
  inject: ['webServer', 'tools'],
  apply(ctx) {
    startServer(ctx);
    const ready = existsSync(WORKER) && existsSync(HF + '/.dsh/speech-to-text/sensevoice/models/sensevoice-onnx/model.int8.onnx');

    try {
      if (ctx.tools && typeof ctx.tools.register === 'function') {
        const dispose = ctx.tools.register({
          name: 'transcribe_audio',
          description: '本地离线语音识别：把任意音频/视频转写成文字并生成带时间戳的字幕(SRT)。零密钥零联网。用户说"转写/听写/识别语音/给视频配字幕"时调用。path 传音视频完整本地路径。',
          parameters: { type: 'object', properties: { path: { type: 'string', description: '音视频完整本地路径' }, saveSrt: { type: 'boolean', description: '是否存 SRT，默认 true' } }, required: ['path'], additionalProperties: false },
          timeoutMs: 1200000, isConcurrencySafe: () => false,
          output: { schema: { type: 'object', properties: { ok: { type: 'boolean' }, text: { type: 'string' }, 字数: { type: 'integer' }, 字幕条数: { type: 'integer' }, srt: { type: 'string' }, 原因: { type: 'string' } }, required: ['ok'] }, render: (_a, v) => [{ type: 'text', text: v && v.ok ? ('转写完成：' + v.字数 + ' 字 / ' + v.字幕条数 + ' 条字幕\n' + (v.srt ? '字幕已存：' + v.srt + '\n' : '') + '全文：' + String(v.text).slice(0, 500)) : ('转写失败：' + ((v && v.原因) || '未知')) }] },
          execute: async (args) => {
            const p = args && args.path;
            if (!p || !existsSync(resolve(p))) return { ok: false, 原因: '文件不存在：' + p };
            if (!ready) return { ok: false, 原因: '模型缺失' };
            const r = await transcribe({ path: resolve(p) });
            let srt = '';
            if (args.saveSrt !== false && r.cues && r.cues.length) { srt = resolve(p).replace(/(\.[^.]+)$/, '.srt'); let s = ''; r.cues.forEach((c, i) => { s += `${i + 1}\n${ts(c.start)} --> ${ts(c.end)}\n${c.text}\n\n`; }); writeFileSync(srt, s, 'utf8'); }
            return { ok: true, text: r.text, 字数: (r.text || '').length, 字幕条数: (r.cues || []).length, srt };
          },
        });
        if (typeof dispose === 'function') { try { ctx.effect(() => dispose, 'local-asr: 工具'); } catch { } }
      }
    } catch (e) { try { ctx.logger?.warn?.('[local-asr] 工具注册失败：' + String(e && e.message || e)); } catch { } }

    try {
      if (ctx.webServer && typeof ctx.webServer.register === 'function') {
        const handler = async (req, res, url) => {
          const raw = (url && url.pathname) ? (url.pathname + (url.search || '')) : String(req.url || '/');
          let u; try { u = new URL(raw, 'http://local'); } catch { u = new URL('/', 'http://local'); }
          let full; try { full = decodeURIComponent(u.pathname); } catch { full = u.pathname; }
          const isR = full === ROUTE || full.startsWith(ROUTE + '/');
          const p = (isR ? full.slice(ROUTE.length) : full) || '/';
          const m = String(req.method || 'GET').toUpperCase();
          try {
            if (p === '/api/status' && m === 'GET') return 回JSON(res, 200, { ok: true, ready, server: srvReady });
            if (p === '/api/transcribe' && m === 'POST') {
              if (!ready) return 回JSON(res, 503, { ok: false, 原因: '模型缺失' });
              const body = await 读体(req);
              const input = body.path ? { path: resolve(body.path) } : { audioBase64: body.audioBase64 || body.wavBase64, ext: body.ext || '.webm' };
              if (!input.path && !input.audioBase64) return 回JSON(res, 400, { ok: false, 原因: '缺 path 或 audioBase64' });
              const r = await transcribe(input);
              return 回JSON(res, 200, { ok: true, text: r.text, cues: r.cues });
            }
            return 回JSON(res, 404, { ok: false, 原因: '未知接口 ' + p });
          } catch (e) { return 回JSON(res, 500, { ok: false, 原因: String(e && e.message || e) }); }
        };
        if (typeof ctx.effect === 'function') ctx.effect(() => ctx.webServer.register({ kind: 'prefix', path: ROUTE, handler }), 'local-asr: http');
        else ctx.webServer.register({ kind: 'prefix', path: ROUTE, handler });
      }
    } catch (e) { try { ctx.logger?.warn?.('[local-asr] HTTP 注册失败：' + String(e && e.message || e)); } catch { } }
  },
};
