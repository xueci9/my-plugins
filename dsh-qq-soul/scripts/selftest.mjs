/* dsh-qq-soul 自测：只操作临时目录，不碰真实 inbox/state */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ensure, loadConfig, loadState, saveState, collectNewMessages,
  updateEmotion, addMemory, DEFAULT_CONFIG, DEFAULT_STATE,
} from '../lib/core.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'soul-selftest-'));
const opts = {
  dataDir: tmp,
  personaFile: path.join(tmp, 'persona.md'),
  configFile: path.join(tmp, 'config.json'),
  stateFile: path.join(tmp, 'state.json'),
  inboxFile: path.join(tmp, 'inbox.json'),
};
ensure(opts);
// 测试用固定白名单，不依赖默认配置里是否填了真实 QQ 号
const cfg = { ...loadConfig(opts), allowUins: ['10000'] };
const fresh = () => ({ ...DEFAULT_STATE, processedIds: [], memory: [] });
let pass = 0;
const check = (name, fn) => { try { fn(); console.log('PASS', name); pass++; } catch (e) { console.log('FAIL', name, '|', e.message); } };

const mk = (mid, text = '测试', uid = '10000') => ({
  post_type: 'message', message_type: 'private', message_id: mid,
  时刻: '2026-11-14T10:00:00.000Z', user_id: uid, 文本: text, time: 1,
});

// 场景 A：正常增量，只挑新的一条
check('A 正常增量：15 条已处理 + 1 条新 → 只出 1 条', () => {
  const state = { ...fresh(), processedIds: Array.from({ length: 15 }, (_, i) => String(1000 + i)) };
  const all = state.processedIds.map((m) => mk(m));
  all.push(mk('NEW-1'));
  const out = collectNewMessages(all, state, cfg);
  assert.equal(out.length, 1);
  assert.equal(out[0].message_id, 'NEW-1');
});

// 场景 B：队列滚动（模拟桥 slice(-1000)），已处理过 1000 条，新消息仍能抓到
check('B 队列滚动：1000 条已满 + 新消息 → 仍能抓到，且不重复处理旧消息', () => {
  const state = fresh();
  // 模拟历史上处理过 1000 条（mid 1..1000）
  state.processedIds = Array.from({ length: 1000 }, (_, i) => String(i + 1));
  // 桥滚动后数组只剩最近 1000 条：丢掉 mid=1，保留 2..1000，再追加新消息 1001
  const all = Array.from({ length: 999 }, (_, i) => mk(String(i + 2)));
  all.push(mk('1001', '滚动后的新消息'));
  const out = collectNewMessages(all, state, cfg);
  assert.equal(out.length, 1, `期望 1 条，实际 ${out.length}：` + JSON.stringify(out.map((x) => x.message_id)));
  assert.equal(out[0].message_id, '1001');
  assert.ok(state.processedIds.length <= cfg.maxProcessedIds);
});

// 场景 C：重复 mid 不重复处理
check('C 重复 mid 第二次不重复处理', () => {
  const state = fresh();
  const all = [mk('DUP-1')];
  assert.equal(collectNewMessages(all, state, cfg).length, 1);
  assert.equal(collectNewMessages(all, state, cfg).length, 0);
});

// 场景 D：notice / 无 mid / 群聊 / 白名单外 全部跳过
check('D 噪声过滤：notice、无mid、群聊、陌生人全跳过', () => {
  const state = fresh();
  const all = [
    { post_type: 'notice', message_type: '', message_id: null, 文本: '通知', user_id: '10000' },
    mk(null, '无mid'),
    { ...mk('G-1'), message_type: 'group' },
    mk('S-1', '陌生人', '999999999'),
  ];
  assert.equal(collectNewMessages(all, state, cfg).length, 0);
});

// 场景 E：processedIds 上限大于桥上限，滚动后队列内消息不会因 LRU 被重复处理
check('E 去重集合容量 > 桥队列上限 1000', () => {
  assert.ok(cfg.maxProcessedIds > 1000, `maxProcessedIds=${cfg.maxProcessedIds} 必须 > 1000`);
});

// 场景 F：情绪与记忆
check('F 负面词降 mood、正面词升 mood、记忆写入', () => {
  const state = { ...fresh(), mood: 70 };
  updateEmotion(state, ['今天特别不开心，压力很大'], Date.now(), cfg);
  assert.ok(state.mood < 70, `mood 应下降，实际 ${state.mood}`);
  const before = state.mood;
  updateEmotion(state, ['哈哈搞定了，谢谢'], Date.now(), cfg);
  assert.ok(state.mood > before, 'mood 应回升');
  addMemory(state, '主人说他今天压力很大', cfg);
  assert.equal(state.memory.length, 1);
});

// 场景 G：旧 state（lastSeq）迁移不重复回复历史消息
check('G 旧 state 迁移：lastSeq → processedIds 不重复回复', () => {
  fs.writeFileSync(opts.inboxFile, JSON.stringify([mk('OLD-1'), mk('OLD-2')]), 'utf8');
  fs.writeFileSync(opts.stateFile, JSON.stringify({ lastSeq: 2, mood: 70 }), 'utf8');
  const st = loadState(opts);
  assert.equal(st.processedIds.length, 2);
  assert.equal(st.lastSeq, undefined);
  const all = JSON.parse(fs.readFileSync(opts.inboxFile, 'utf8'));
  assert.equal(collectNewMessages(all, st, cfg).length, 0);
});

console.log(`\n结果：${pass}/7 PASS`);
fs.rmSync(tmp, { recursive: true, force: true });
if (pass !== 7) process.exit(1);
