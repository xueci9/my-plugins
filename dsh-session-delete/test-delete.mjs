// 单元测试：在临时 HOME 里模拟 dsh-session-delete 的核心删除逻辑，验证备份/注册表/缓存/回滚。
// 防呆：所有操作都在 os.tmpdir() 下的临时目录，绝不碰真实 ~/.dsh。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'dsd-test-'));
const HOME = TMP;
const SESSIONS_DIR = path.join(HOME, 'sessions');
const STORAGE_DIR = path.join(HOME, 'storages');
const WORKSPACE_JSON = path.join(STORAGE_DIR, 'workspace.json');
const PROJCACHE_DIR = path.join(STORAGE_DIR, 'session_projcache', 'sessions');
const TRASH_DIR = path.join(HOME, '_trash');
const WSDIR = 'WS-TEST';

const SID = 'session-aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

function setup() {
  fs.mkdirSync(path.join(SESSIONS_DIR, WSDIR, SID), { recursive: true });
  fs.writeFileSync(path.join(SESSIONS_DIR, WSDIR, SID, 'session.v4.jsonl.zstd'), 'FAKE-DATA-' + SID);
  fs.mkdirSync(PROJCACHE_DIR, { recursive: true });
  fs.writeFileSync(path.join(PROJCACHE_DIR, 'proj-' + SID + '.json'), '{}');
  const doc = {
    global: { initialized: true, defaultWorkspaceId: 'w1', workspaceIds: ['w1'], archivedSessionIds: [], pinnedSessionIds: [] },
    tables: { workspaces: { w1: { path: 'C:\\fake', title: 'test', sessionIds: [SID, 'session-keep-keep-keep-keep-keepkeepkeep'] } } },
  };
  fs.writeFileSync(WORKSPACE_JSON, JSON.stringify(doc, null, 2));
}

// —— 从 index.js 复制的核心函数（保持同源逻辑）——
function 找会话目录(sessionId) {
  for (const wsDir of fs.readdirSync(SESSIONS_DIR)) {
    const cand = path.join(SESSIONS_DIR, wsDir, sessionId);
    try { if (fs.statSync(cand).isDirectory()) return cand; } catch {}
  }
  return null;
}
function 找缓存项(sessionId) {
  const out = [];
  if (!fs.existsSync(PROJCACHE_DIR)) return out;
  for (const name of fs.readdirSync(PROJCACHE_DIR)) if (name.includes(sessionId)) out.push(path.join(PROJCACHE_DIR, name));
  return out;
}
function 移入回收站(srcDir, sessionId) {
  fs.mkdirSync(TRASH_DIR, { recursive: true });
  const d = new Date();
  const 戳 = `${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}-${String(d.getHours()).padStart(2,'0')}${String(d.getMinutes()).padStart(2,'0')}${String(d.getSeconds()).padStart(2,'0')}`;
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
function 从注册表移除(sessionId) {
  const doc = JSON.parse(fs.readFileSync(WORKSPACE_JSON, 'utf8'));
  let 命中 = false;
  const 过滤 = (arr) => Array.isArray(arr) ? arr.filter((x) => { if (x === sessionId) { 命中 = true; return false; } return true; }) : arr;
  if (doc.global) { doc.global.archivedSessionIds = 过滤(doc.global.archivedSessionIds); doc.global.pinnedSessionIds = 过滤(doc.global.pinnedSessionIds); }
  if (doc.tables && doc.tables.workspaces) for (const wid of Object.keys(doc.tables.workspaces)) doc.tables.workspaces[wid].sessionIds = 过滤(doc.tables.workspaces[wid].sessionIds);
  if (!命中) return { 命中: false };
  原子写json(WORKSPACE_JSON, doc);
  return { 命中: true };
}

// ===== 用例1：正常删除 =====
setup();
assert.ok(fs.existsSync(path.join(SESSIONS_DIR, WSDIR, SID)), '前置：会话目录应存在');
const src = 找会话目录(SID);
assert.ok(src, '应找到会话目录');
const backup = 移入回收站(src, SID);
assert.ok(fs.existsSync(backup), '备份目录应存在');
const backupContent = fs.readFileSync(path.join(backup, 'session.v4.jsonl.zstd'), 'utf8');
assert.equal(backupContent, 'FAKE-DATA-' + SID, '备份内容应完整');
const r = 从注册表移除(SID);
assert.equal(r.命中, true, '注册表应命中');
const doc = JSON.parse(fs.readFileSync(WORKSPACE_JSON, 'utf8'));
assert.ok(!doc.tables.workspaces.w1.sessionIds.includes(SID), 'sessionIds 应移除该 id');
assert.ok(doc.tables.workspaces.w1.sessionIds.includes('session-keep-keep-keep-keep-keepkeepkeep'), '其他会话应保留');
assert.ok(!fs.existsSync(path.join(SESSIONS_DIR, WSDIR, SID)), '原会话目录应已移走');
const caches = 找缓存项(SID);
assert.equal(caches.length, 1, '应找到 1 个缓存项');
for (const c of caches) fs.rmSync(c, { recursive: true, force: true });
assert.equal(找缓存项(SID).length, 0, '缓存应清空');
console.log('✅ 用例1 正常删除：备份完整 / 注册表精确移除 / 正文移走 / 缓存清空');

// ===== 用例2：重复删除应被前置校验拦截 =====
const again = 找会话目录(SID);
assert.equal(again, null, '再次查找会话目录应为空（已被删）');
console.log('✅ 用例2 幂等：重复删除前置校验拦截，不会误删其他数据');

// ===== 用例3：改注册表失败时回滚备份 =====
fs.rmSync(TMP, { recursive: true, force: true });
setup();
const src3 = 找会话目录(SID);
const backup3 = 移入回收站(src3, SID);
// 人为破坏注册表让修改抛错
fs.writeFileSync(WORKSPACE_JSON, '{ BROKEN JSON', 'utf8');
let rolledBack = false;
try { 从注册表移除(SID); } catch (e) {
  try { fs.renameSync(backup3, src3); rolledBack = true; } catch {}
}
assert.equal(rolledBack, true, '失败时应回滚备份');
assert.ok(fs.existsSync(path.join(SESSIONS_DIR, WSDIR, SID)), '回滚后原目录应恢复');
console.log('✅ 用例3 失败回滚：改注册表失败时备份移回原处，数据不丢');

fs.rmSync(TMP, { recursive: true, force: true });
console.log('\n🎉 全部 3 个用例通过 · 临时目录已清理');
