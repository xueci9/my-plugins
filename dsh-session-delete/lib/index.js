// dsh-session-delete 宿主半边：真删会话（先备份到 ~/.dsh/_trash，再改注册表、删正文、清缓存）。
// 只操作 ~/.dsh 下的会话数据；绝不接触模型/凭据层（cordis.patch.yml / .env / .credentials.yaml）。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const ROUTE = '/dsh-session-delete';
const HOME = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
const SESSIONS_DIR = path.join(HOME, 'sessions');
const STORAGE_DIR = path.join(HOME, 'storages');
const WORKSPACE_JSON = path.join(STORAGE_DIR, 'workspace.json');
const PROJCACHE_DIR = path.join(STORAGE_DIR, 'session_projcache', 'sessions');
const TRASH_DIR = path.join(HOME, '_trash');

const 回JSON = (res, 码, 数据) => {
  const 体 = JSON.stringify(数据);
  res.writeHead(码, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(体),
    'cache-control': 'no-store',
  });
  res.end(体);
};

const 读JSON体 = (req) => new Promise((收, 拒) => {
  let 缓冲 = '';
  req.on('data', (块) => { 缓冲 += 块; if (缓冲.length > 64 * 1024) { 拒(new Error('请求体过大')); req.destroy(); } });
  req.on('end', () => {
    if (缓冲.trim() === '') return 收({});
    try { 收(JSON.parse(缓冲)); } catch { 拒(new Error('请求体不是合法 JSON')); }
  });
  req.on('error', 拒);
});

// sessionId 形如 session-<uuid>，严格校验，杜绝路径穿越
const 合法ID = (id) => typeof id === 'string' && /^session-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

function 找会话目录(sessionId) {
  if (!fs.existsSync(SESSIONS_DIR)) return null;
  for (const wsDir of fs.readdirSync(SESSIONS_DIR)) {
    const cand = path.join(SESSIONS_DIR, wsDir, sessionId);
    try { if (fs.statSync(cand).isDirectory()) return cand; } catch { /* ignore */ }
  }
  return null;
}

function 找缓存项(sessionId) {
  const out = [];
  if (!fs.existsSync(PROJCACHE_DIR)) return out;
  for (const name of fs.readdirSync(PROJCACHE_DIR)) {
    if (name.includes(sessionId)) out.push(path.join(PROJCACHE_DIR, name));
  }
  return out;
}

function 移入回收站(srcDir, sessionId) {
  fs.mkdirSync(TRASH_DIR, { recursive: true });
  const d = new Date();
  const 戳 = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}${String(d.getSeconds()).padStart(2, '0')}`;
  let 目标 = path.join(TRASH_DIR, `${戳}-${sessionId}`);
  let n = 1;
  while (fs.existsSync(目标)) { 目标 = path.join(TRASH_DIR, `${戳}-${sessionId}-${n++}`); }
  fs.renameSync(srcDir, 目标);
  return 目标;
}

function 原子写json(file, obj) {
  const tmp = file + '.tmp-' + process.pid + '-' + Date.now();
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

// 从 workspace.json 的所有 sessionIds / archivedSessionIds 中移除指定 id
function 从注册表移除(sessionId) {
  const raw = fs.readFileSync(WORKSPACE_JSON, 'utf8');
  const doc = JSON.parse(raw);
  let 命中 = false;
  const 过滤 = (arr) => Array.isArray(arr) ? arr.filter((x) => { if (x === sessionId) { 命中 = true; return false; } return true; }) : arr;
  if (doc.global) {
    doc.global.archivedSessionIds = 过滤(doc.global.archivedSessionIds);
    doc.global.pinnedSessionIds = 过滤(doc.global.pinnedSessionIds);
  }
  if (doc.tables && doc.tables.workspaces) {
    for (const wid of Object.keys(doc.tables.workspaces)) {
      const w = doc.tables.workspaces[wid];
      w.sessionIds = 过滤(w.sessionIds);
    }
  }
  if (!命中) return { 命中: false, doc: null };
  原子写json(WORKSPACE_JSON, doc);
  return { 命中: true, doc };
}

export default {
  name: 'dsh-session-delete',
  inject: ['webServer'],
  apply(ctx) {
    try {
      if (!ctx || !ctx.webServer || typeof ctx.webServer.register !== 'function') {
        try { ctx?.logger?.warn?.('[session-delete] 没有 webServer，删除功能不可用'); } catch { /* ignore */ }
        return;
      }
      const handler = async (req, res, url) => {
        const 原始 = (url && url.pathname) ? (url.pathname + (url.search || '')) : String(req.url || '/');
        let 解析;
        try { 解析 = new URL(原始, 'http://local'); } catch { 解析 = new URL('/', 'http://local'); }
        let 全路径;
        try { 全路径 = decodeURIComponent(解析.pathname); } catch { 全路径 = 解析.pathname; }
        const 是路由 = 全路径 === ROUTE || 全路径.startsWith(ROUTE + '/');
        const 路 = (是路由 ? 全路径.slice(ROUTE.length) : 全路径) || '/';
        const 方法 = String(req.method || 'GET').toUpperCase();
        try {
          if (路 === '/api/health' && 方法 === 'GET') {
            return 回JSON(res, 200, { ok: true, home: HOME, trash: TRASH_DIR });
          }
          if (路 === '/api/delete' && 方法 === 'POST') {
            let 体;
            try { 体 = await 读JSON体(req); } catch (e) { return 回JSON(res, 400, { ok: false, reason: String(e.message || e) }); }
            const sessionId = 体 && 体.sessionId;
            if (!合法ID(sessionId)) return 回JSON(res, 400, { ok: false, reason: '非法 sessionId' });

            // 1) 前置检查（只读）：注册表命中 + 会话目录存在，均通过后才动磁盘
            let raw, doc, 命中 = false;
            try { raw = fs.readFileSync(WORKSPACE_JSON, 'utf8'); doc = JSON.parse(raw); } catch (e) { return 回JSON(res, 500, { ok: false, reason: '读注册表失败：' + String(e.message || e) }); }
            const 含有 = (arr) => Array.isArray(arr) && arr.includes(sessionId);
            if (doc.global && (含有(doc.global.archivedSessionIds) || 含有(doc.global.pinnedSessionIds))) 命中 = true;
            if (doc.tables && doc.tables.workspaces) {
              for (const wid of Object.keys(doc.tables.workspaces)) if (含有(doc.tables.workspaces[wid].sessionIds)) 命中 = true;
            }
            if (!命中) return 回JSON(res, 404, { ok: false, reason: '注册表中未找到该会话（可能已删）' });
            const srcDir = 找会话目录(sessionId);
            if (!srcDir) return 回JSON(res, 404, { ok: false, reason: '磁盘上未找到会话目录' });

            // 2) 先备份（移动整个会话目录到 _trash）—— 可恢复的关键
            let backupPath;
            try { backupPath = 移入回收站(srcDir, sessionId); }
            catch (e) { return 回JSON(res, 500, { ok: false, reason: '备份失败，已中止删除：' + String(e.message || e) }); }

            // 3) 改注册表（此时会话目录已在回收站，注册表移除失败也不影响恢复）
            try { 从注册表移除(sessionId); }
            catch (e) {
              // 回滚：把备份移回原处
              try { fs.renameSync(backupPath, srcDir); } catch { /* ignore */ }
              return 回JSON(res, 500, { ok: false, reason: '改注册表失败，已回滚：' + String(e.message || e) });
            }

            // 4) 清投影缓存（失败只告警，不影响主流程）
            const caches = 找缓存项(sessionId);
            let cleared = 0;
            for (const c of caches) {
              try { fs.rmSync(c, { recursive: true, force: true }); cleared++; } catch { /* ignore */ }
            }

            return 回JSON(res, 200, { ok: true, sessionId, backup: backupPath, cachesCleared: cleared, note: '重启 DSH 后从列表彻底消失' });
          }
          return 回JSON(res, 404, { ok: false, reason: '未知接口：' + 路 });
        } catch (e) {
          return 回JSON(res, 500, { ok: false, reason: String((e && e.message) || e) });
        }
      };
      if (typeof ctx.effect === 'function') {
        ctx.effect(() => ctx.webServer.register({ kind: 'prefix', path: ROUTE, handler }), 'session-delete: http 出口');
      } else {
        ctx.webServer.register({ kind: 'prefix', path: ROUTE, handler });
      }
      try { ctx.logger?.info?.('[session-delete] 已挂 HTTP 出口 ' + ROUTE + ' · HOME=' + HOME); } catch { /* ignore */ }
    } catch (e) {
      try { ctx?.logger?.warn?.('[session-delete] 注册失败：' + String((e && e.message) || e)); } catch { /* ignore */ }
    }
  },
};
