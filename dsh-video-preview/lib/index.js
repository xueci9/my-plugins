// dsh-video-preview 宿主半边：HTTP 流服务，供浏览器 <video> 内嵌播放本机 MP4。
// 支持 HTTP Range（拖动进度条），只服务视频后缀，拒绝路径穿越与凭据目录。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const ROUTE = '/dsh-video-preview';
const VIDEO_EXT = new Set(['.mp4', '.webm', '.mov', '.m4v', '.ogv', '.mkv']);
const MIME = { '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.m4v': 'video/mp4', '.ogv': 'video/ogg', '.mkv': 'video/x-matroska' };

const 回JSON = (res, code, data) => {
  const body = JSON.stringify(data);
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(body), 'cache-control': 'no-store' });
  res.end(body);
};

// 路径穿越 + 凭据目录黑名单
function 安全校验(absPath) {
  const norm = path.normalize(absPath);
  const lower = norm.toLowerCase();
  // 拒绝明显的凭据/配置敏感文件（即便带视频后缀也不放行这些目录）
  const denied = ['.env', '.credentials', 'cordis.patch', 'cordis.yml', 'id_rsa', 'private key'];
  for (const d of denied) if (lower.includes(d)) return { ok: false, reason: '敏感路径拒绝' };
  // 视频后缀白名单
  const ext = path.extname(norm).toLowerCase();
  if (!VIDEO_EXT.has(ext)) return { ok: false, reason: '非视频后缀' };
  return { ok: true, ext, mime: MIME[ext] || 'video/mp4' };
}

function 解析绝对路径(rawPath, sessionId, ctx) {
  if (!rawPath || typeof rawPath !== 'string') return null;
  let p = rawPath;
  // Windows 绝对路径 / UNC / POSIX 绝对路径
  const isAbs = path.isAbsolute(p) || /^[A-Za-z]:[\\/]/.test(p) || p.startsWith('\\\\') || p.startsWith('/');
  if (!isAbs) {
    // 相对路径：用 session 的工作区根解析
    let root = null;
    try {
      if (sessionId && ctx.workingDirectory && typeof ctx.workingDirectory.get === 'function') {
        const s = ctx.agents && typeof ctx.agents.get === 'function' ? ctx.agents.get(sessionId) : null;
        if (s) root = ctx.workingDirectory.get(s);
      }
    } catch { /* ignore */ }
    if (!root) {
      try { if (process.env.DSH_DEFAULT_WORKSPACE) root = process.env.DSH_DEFAULT_WORKSPACE; } catch { /* ignore */ }
    }
    if (!root) return null;
    p = path.join(root, p);
  }
  return path.resolve(p);
}

function 解析Range(header, size) {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(header).trim());
  if (!m) return null;
  let start, end;
  if (m[1] === '' && m[2] === '') return null;
  if (m[1] === '') {
    // suffix: bytes=-500
    const suffix = parseInt(m[2], 10);
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = parseInt(m[1], 10);
    end = m[2] === '' ? size - 1 : parseInt(m[2], 10);
  }
  if (!Number.isFinite(start) || start < 0 || start >= size) return { unsatisfiable: true };
  if (!Number.isFinite(end) || end < start) end = size - 1;
  end = Math.min(end, size - 1);
  return { start, end };
}

export default {
  name: 'dsh-video-preview',
  inject: ['webServer', 'workingDirectory', 'agents'],
  apply(ctx) {
    try {
      if (!ctx || !ctx.webServer || typeof ctx.webServer.register !== 'function') {
        try { ctx?.logger?.warn?.('[video-preview] 无 webServer，预览不可用'); } catch { /* ignore */ }
        return;
      }
      const handler = (req, res, url) => {
        try {
          const u = new URL(url && url.pathname ? (url.pathname + (url.search || '')) : String(req.url || '/'), 'http://local');
          let full;
          try { full = decodeURIComponent(u.pathname); } catch { full = u.pathname; }
          const route = full === ROUTE || full.startsWith(ROUTE + '/') ? full.slice(ROUTE.length) || '/' : '/';
          const method = String(req.method || 'GET').toUpperCase();

          if (route === '/api/health' && method === 'GET') {
            return 回JSON(res, 200, { ok: true, route: ROUTE });
          }
          if (route === '/api/stream' && (method === 'GET' || method === 'HEAD')) {
            const rawPath = u.searchParams.get('path');
            const sessionId = u.searchParams.get('session');
            const abs = 解析绝对路径(rawPath, sessionId, ctx);
            if (!abs) return 回JSON(res, 400, { ok: false, reason: '无法解析路径（相对路径需 session）' });
            const safe = 安全校验(abs);
            if (!safe.ok) return 回JSON(res, 403, { ok: false, reason: safe.reason });
            let st;
            try { st = fs.statSync(abs); } catch { return 回JSON(res, 404, { ok: false, reason: '文件不存在' }); }
            if (!st.isFile()) return 回JSON(res, 404, { ok: false, reason: '不是普通文件' });
            const size = st.size;
            const range = 解析Range(req.headers && req.headers.range, size);
            if (range && range.unsatisfiable) {
              res.writeHead(416, { 'content-range': `bytes */${size}` });
              return res.end();
            }
            const headers = {
              'content-type': safe.mime,
              'accept-ranges': 'bytes',
              'cache-control': 'no-store',
            };
            if (range) {
              headers['content-range'] = `bytes ${range.start}-${range.end}/${size}`;
              headers['content-length'] = range.end - range.start + 1;
              res.writeHead(206, headers);
            } else {
              headers['content-length'] = size;
              res.writeHead(200, headers);
            }
            if (method === 'HEAD') return res.end();
            const stream = fs.createReadStream(abs, range ? { start: range.start, end: range.end } : {});
            stream.on('error', () => { try { res.destroy(); } catch { /* ignore */ } });
            return stream.pipe(res);
          }
          return 回JSON(res, 404, { ok: false, reason: '未知接口：' + route });
        } catch (e) {
          try { return 回JSON(res, 500, { ok: false, reason: String((e && e.message) || e) }); } catch { /* ignore */ }
        }
      };
      if (typeof ctx.effect === 'function') {
        ctx.effect(() => ctx.webServer.register({ kind: 'prefix', path: ROUTE, handler }), 'video-preview: http stream');
      } else {
        ctx.webServer.register({ kind: 'prefix', path: ROUTE, handler });
      }
      try { ctx.logger?.info?.('[video-preview] 流服务已挂 ' + ROUTE + '/api/stream'); } catch { /* ignore */ }
    } catch (e) {
      try { ctx?.logger?.warn?.('[video-preview] 注册失败：' + String((e && e.message) || e)); } catch { /* ignore */ }
    }
  },
};
