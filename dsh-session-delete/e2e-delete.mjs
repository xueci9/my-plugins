// E2E：对真实运行中的 DSH host HTTP 接口发 POST，跑 3 遍完整删除链路。
// 防呆：只用 session-<test uuid> 格式的假 id，绝不碰真实会话；测完恢复 workspace.json 备份。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';

const BASE = 'http://127.0.0.1:53188/dsh-session-delete';
const HOME = path.join(os.homedir(), '.dsh');
const WJ = path.join(HOME, 'storages', 'workspace.json');
const BAK = path.join(HOME, 'storages', 'workspace.json.bak-before-dsd-e2e');
const SESSIONS = path.join(HOME, 'sessions', '--C-Users-~725F~9510-Documents-deepseek-harness-default-workspace--');
const TRASH = path.join(HOME, '_trash');

function readDoc() { return JSON.parse(fs.readFileSync(WJ, 'utf8')); }
function writeDoc(doc) { const t = WJ + '.tmp-e2e'; fs.writeFileSync(t, JSON.stringify(doc, null, 2), 'utf8'); fs.renameSync(t, WJ); }

const ids = [
  'session-aa111111-1111-4111-8111-111111111111',
  'session-bb222222-2222-4222-8222-222222222222',
  'session-cc333333-3333-4333-8333-333333333333',
];

assert.ok(fs.existsSync(BAK), '前置：注册表备份必须存在');
const originalDoc = readDoc();
const wid = originalDoc.global.defaultWorkspaceId;

for (let i = 0; i < ids.length; i++) {
  const sid = ids[i];
  const dir = path.join(SESSIONS, sid);
  // 造测试会话
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'session.v4.jsonl.zstd'), 'E2E-PAYLOAD-' + sid);
  const doc = readDoc();
  doc.tables.workspaces[wid].sessionIds.push(sid);
  writeDoc(doc);
  assert.ok(readDoc().tables.workspaces[wid].sessionIds.includes(sid), `第${i+1}遍 前置：已注册`);
  assert.ok(fs.existsSync(dir), `第${i+1}遍 前置：正文存在`);

  // 调真实 HTTP 删除接口
  const resp = await fetch(BASE + '/api/delete', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: sid }),
  });
  const j = await resp.json();
  assert.equal(resp.status, 200, `第${i+1}遍 HTTP 200：${JSON.stringify(j)}`);
  assert.equal(j.ok, true, `第${i+1}遍 ok=true：${JSON.stringify(j)}`);

  // 验证：注册表移除
  assert.ok(!readDoc().tables.workspaces[wid].sessionIds.includes(sid), `第${i+1}遍 注册表已移除`);
  // 验证：原目录移走
  assert.ok(!fs.existsSync(dir), `第${i+1}遍 原会话目录已移走`);
  // 验证：备份存在且内容完整
  assert.ok(j.backup && fs.existsSync(j.backup), `第${i+1}遍 备份目录存在`);
  const backupFile = path.join(j.backup, 'session.v4.jsonl.zstd');
  assert.ok(fs.existsSync(backupFile), `第${i+1}遍 备份正文存在`);
  assert.equal(fs.readFileSync(backupFile, 'utf8'), 'E2E-PAYLOAD-' + sid, `第${i+1}遍 备份内容完整`);
  // 清理测试备份（保留 _trash 目录本身）
  fs.rmSync(j.backup, { recursive: true, force: true });
  console.log(`✅ 第${i+1}遍：注册移除 / 目录移走 / 备份完整(${path.basename(j.backup)}) / 缓存清理数=${j.cachesCleared}`);
}

// 幂等性：重复删第一个应返回 404
const resp2 = await fetch(BASE + '/api/delete', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ sessionId: ids[0] }),
});
const j2 = await resp2.json();
assert.equal(resp2.status, 404, '幂等：重复删应 404');
console.log('✅ 幂等：重复删除被拦截（404 未找到）');

// 非法 id 拦截
const resp3 = await fetch(BASE + '/api/delete', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ sessionId: '../../etc/passwd' }),
});
assert.equal(resp3.status, 400, '非法 id 应 400');
console.log('✅ 安全：路径穿越 id 被拦截（400）');

// 恢复注册表到测试前状态
fs.copyFileSync(BAK, WJ);
assert.deepEqual(readDoc(), originalDoc, '注册表已恢复到测试前');
console.log('\n🎉 E2E 3 遍全过 + 幂等/安全校验通过 · 注册表已恢复原状');
