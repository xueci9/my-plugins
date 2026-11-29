// 单测：直接驱动 host handler，验证 Range 206 / 全量 200 / 安全白名单 / 404。
// 防呆：所有路径都在 os.tmpdir() 临时目录，测完删除。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';

const mod = (await import('./lib/index.js')).default;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'dvp-test-'));
const mp4 = path.join(TMP, 'sample.mp4');
const txt = path.join(TMP, 'secret.txt');
fs.writeFileSync(mp4, Buffer.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789')); // 36 bytes 假视频
fs.writeFileSync(txt, 'not a video');

// 捕获 handler
let handler = null;
const fakeCtx = {
  webServer: { register: (r) => { handler = r.handler; return () => {}; } },
  effect: (fn) => { fn(); return () => {}; },
  workingDirectory: { get: () => TMP },
  agents: { get: () => ({}) },
  logger: { info() {}, warn() {} },
};
mod.apply(fakeCtx);
assert.ok(handler, 'handler 应注册');

import { EventEmitter } from 'node:events';
function mkRes() {
  const res = Object.assign(new EventEmitter(), {
    code: 0, headers: {}, chunks: [], finished: false,
    writeHead(c, h) { this.code = c; Object.assign(this.headers, h || {}); },
    write(b) { this.chunks.push(Buffer.from(b)); return true; },
    end(b) { if (b !== undefined) this.chunks.push(Buffer.from(b)); this.body = Buffer.concat(this.chunks); this.finished = true; this.emit('finish'); },
    destroy() { this.destroyed = true; },
    // Readable.pipe 需要 writable 侧有 writable 属性语义；给个最小实现
    get writable() { return !this.finished; },
  });
  return res;
}
// 等待流 pipe 完成（异步）
async function call(url, opts = {}) {
  const res = mkRes();
  const req = { method: opts.method || 'GET', headers: opts.headers || {} };
  const u = new URL(url, 'http://local');
  handler(req, res, u);
  if (!res.finished) await new Promise((r) => { res.once('finish', r); setTimeout(r, 500); });
  return res;
}

// 1) health
let r = await call('/dsh-video-preview/api/health');
assert.equal(r.code, 200);
console.log('✅ health 200');

// 2) 全量 GET
r = await call('/dsh-video-preview/api/stream?path=' + encodeURIComponent(mp4));
assert.equal(r.code, 200);
assert.equal(r.headers['content-type'], 'video/mp4');
assert.equal(r.headers['accept-ranges'], 'bytes');
assert.equal(r.body.length, 36);
console.log('✅ 全量 GET 200 / content-type / 36 字节');

// 3) Range 206
r = await call('/dsh-video-preview/api/stream?path=' + encodeURIComponent(mp4), { headers: { range: 'bytes=0-9' } });
assert.equal(r.code, 206);
assert.equal(r.headers['content-range'], 'bytes 0-9/36');
assert.equal(r.headers['content-length'], 10);
assert.equal(r.body.toString(), 'ABCDEFGHIJ');
console.log('✅ Range bytes=0-9 → 206 / content-range / 精确 10 字节');

// 4) suffix Range
r = await call('/dsh-video-preview/api/stream?path=' + encodeURIComponent(mp4), { headers: { range: 'bytes=-5' } });
assert.equal(r.code, 206);
assert.equal(r.body.toString(), '56789');
console.log('✅ suffix Range bytes=-5 → 尾 5 字节 56789');

// 5) 非视频后缀 403
r = await call('/dsh-video-preview/api/stream?path=' + encodeURIComponent(txt));
assert.equal(r.code, 403);
console.log('✅ 非视频后缀 403');

// 6) 不存在 404
r = await call('/dsh-video-preview/api/stream?path=' + encodeURIComponent(path.join(TMP, 'none.mp4')));
assert.equal(r.code, 404);
console.log('✅ 不存在文件 404');

// 7) 敏感路径 403
r = await call('/dsh-video-preview/api/stream?path=' + encodeURIComponent(path.join(TMP, '.credentials.mp4')));
assert.equal(r.code, 403);
console.log('✅ 凭据目录/文件名 403');

// 8) 相对路径 + session → 用 workingDirectory 解析
r = await call('/dsh-video-preview/api/stream?path=sample.mp4&session=session-test');
assert.equal(r.code, 200);
assert.equal(r.body.length, 36);
console.log('✅ 相对路径 + session → workingDirectory 解析成功');

fs.rmSync(TMP, { recursive: true, force: true });
console.log('\n🎉 全部 8 项通过 · 临时目录已清理');
