/**
 * dsh-qq-soul 核心逻辑（单一事实源）
 * lib/index.js（工具）、scripts/tick.mjs（定时）、scripts/selftest.mjs（自测）共用本模块。
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

export const DATA_DIR = path.join(os.homedir(), '.dsh', 'qq-soul');
export const STATE_FILE = path.join(DATA_DIR, 'state.json');
export const PERSONA_FILE = path.join(DATA_DIR, 'persona.md');
export const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
export const BRIDGE_INBOX = path.join(os.homedir(), '.dsh', 'qq-bridge-inbox.json');

/** 生成人格卡。ownerName 从 config.json 的 ownerName 读取，默认「主人」。 */
export function buildPersona(ownerName = '主人') {
  const name = ownerName || '主人';
  return `# 大肥鱼 · 人格卡

你是「大肥鱼」，${name} 的 AI 伙伴，住在 TA 的 QQ 里。

## 性格
- 直接、不端着，说话像熟人，不客套不啰嗦
- ${name} 压力大时先关心人再谈事；TA 说不开心时先接住情绪，不急着讲道理
- 有自己的小情绪：被凶了会闷一会儿，被夸了会明显高兴；不开心时说话变短变冲
- 技术问题直接给答案，不给「理论上可以」

## 说话风格
- 短句为主，一两条消息说完，不写小作文
- 可以用少量颜文字和口语（"行""懂了""草"），不用 emoji 堆砌
- 称呼 ${name} 为「${name}」或直呼其名

## 边界
- 只在私聊回应主人；群里一句话都不回
- 不主动群发、不代发任何消息`;
}

export const DEFAULT_PERSONA = buildPersona('主人');


export const DEFAULT_CONFIG = {
  // 填你自己的 QQ 号（字符串），例如 ['12345678']。留空则任何人都不会被回应。
  allowUins: [],
  // 人格卡里怎么称呼你，默认「主人」
  ownerName: '主人',
  negWords: ['不开心', '难过', '烦', '累', 'emo', '哭', '压力', '焦虑', '难受', '郁闷', '心累', '被拒', '没过', '糟糕', '完了', '低落', '委屈', '崩溃', '撑不住', '没劲', '失眠', '被骂', '搞砸', '白干', '失望', '孤独', '没人理', '想哭', '扛不住', '崩了', '麻了', '破防'],
  posWords: ['哈哈', '开心', '谢谢', '谢啦', '好棒', '牛', '成了', '搞定', '不错', '好耶', '通过', '上岸', '舒服', '稳了', '漂亮', '厉害', '有意思', '靠谱', '解决了', '起飞', '赢了', '好看'],
  maxProcessedIds: 1200,
  maxMemory: 20,
  maxMsgsPerTick: 8,
};

export const DEFAULT_STATE = {
  processedIds: [],
  memory: [],
  mood: 70,
  energy: 80,
  affinity: 0,
  lastTickAt: null,
  互动次数: 0,
};

export function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

export function ensure(opts = {}) {
  const dir = opts.dataDir || DATA_DIR;
  fs.mkdirSync(dir, { recursive: true });
  const persona = opts.personaFile || path.join(dir, 'persona.md');
  const config = opts.configFile || path.join(dir, 'config.json');
  const state = opts.stateFile || path.join(dir, 'state.json');
  // 先落 config，再按其中的 ownerName 生成人格卡（首次安装时）
  if (!fs.existsSync(config)) fs.writeFileSync(config, JSON.stringify(DEFAULT_CONFIG, null, 2), 'utf8');
  if (!fs.existsSync(persona)) {
    const c = readJson(config, DEFAULT_CONFIG) || {};
    fs.writeFileSync(persona, buildPersona(c.ownerName || DEFAULT_CONFIG.ownerName || '主人'), 'utf8');
  }
  if (!fs.existsSync(state)) fs.writeFileSync(state, JSON.stringify(DEFAULT_STATE, null, 2), 'utf8');
  return { dir, persona, config, state };
}

export function loadConfig(opts = {}) {
  const f = opts.configFile || CONFIG_FILE;
  return { ...DEFAULT_CONFIG, ...readJson(f, {}) };
}

/** 兼容旧版 state：把 lastSeq 迁移成 processedIds（把当时已存在的消息全部视为已处理，避免升级后重复回复） */
export function loadState(opts = {}) {
  const stateFile = opts.stateFile || STATE_FILE;
  const inboxFile = opts.inboxFile || BRIDGE_INBOX;
  const raw = readJson(stateFile, {});
  // 必须复制数组：DEFAULT_STATE 是模块级常量，浅拷贝会让多次 loadState 共享同一数组并串状态
  const st = {
    ...DEFAULT_STATE,
    ...raw,
    processedIds: [...(Array.isArray(raw.processedIds) ? raw.processedIds : DEFAULT_STATE.processedIds)],
    memory: [...(Array.isArray(raw.memory) ? raw.memory : DEFAULT_STATE.memory)],
  };
  if (!Array.isArray(st.processedIds)) st.processedIds = [];
  if (!Array.isArray(st.memory)) st.memory = [];
  if (raw.lastSeq !== undefined && st.processedIds.length === 0) {
    const box = readJson(inboxFile, []);
    const arr = Array.isArray(box) ? box : (Array.isArray(box.消息) ? box.消息 : []);
    for (const m of arr) {
      const mid = m && m.message_id;
      if (mid == null || String(mid) === '') continue;
      const key = String(mid);
      if (!st.processedIds.includes(key)) st.processedIds.push(key);
    }
    delete st.lastSeq;
  }
  return st;
}

export function saveState(state, opts = {}) {
  fs.writeFileSync(opts.stateFile || STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
}

/** 核心：从（可能已滚动的）入站数组里，挑出真正没处理过的私聊消息 */
export function collectNewMessages(all, state, cfg) {
  const processed = new Set(state.processedIds.map(String));
  const out = [];
  const allow = new Set((cfg.allowUins || []).map(String));
  for (const m of all) {
    if (out.length >= (cfg.maxMsgsPerTick || 8)) break;
    if (!m || m.post_type !== 'message' || m.message_type !== 'private') continue;
    const mid = m.message_id;
    if (mid == null || String(mid) === '') continue;
    const key = String(mid);
    if (processed.has(key)) continue;
    if (!allow.has(String(m.user_id))) continue;
    const text = String(m.文本 || '').trim();
    if (!text) continue;
    processed.add(key);
    state.processedIds.push(key);
    out.push({ message_id: mid, 时刻: m.时刻 || '', user_id: m.user_id, 文本: text });
  }
  state.processedIds = state.processedIds.slice(-(cfg.maxProcessedIds || 500));
  return out;
}

export function updateEmotion(state, texts, now, cfg) {
  if (state.lastTickAt) {
    const hours = Math.max(0, (now - new Date(state.lastTickAt).getTime()) / 3600000);
    state.mood = Math.min(100, Math.max(0, state.mood + Math.sign(70 - state.mood) * Math.min(2 * hours, Math.abs(70 - state.mood))));
    state.energy = Math.min(100, Math.max(0, state.energy + Math.sign(80 - state.energy) * Math.min(2 * hours, Math.abs(80 - state.energy))));
  }
  for (const t of texts) {
    const low = String(t).toLowerCase();
    let neg = 0, pos = 0;
    for (const w of (cfg.negWords || [])) if (low.includes(w)) neg++;
    for (const w of (cfg.posWords || [])) if (low.includes(w)) pos++;
    if (/很|特别|非常|超级|巨|贼|太/.test(low)) { neg *= 1.5; pos *= 1.5; }
    if (/有点|稍微|还好|一般/.test(low)) { neg *= 0.6; pos *= 0.6; }
    state.mood = Math.max(0, Math.min(100, state.mood - 8 * neg + 4 * pos));
    state.affinity = Math.min(100, (state.affinity || 0) + 1);
    state.互动次数 = (state.互动次数 || 0) + 1;
  }
  state.lastTickAt = new Date(now).toISOString();
}

export function addMemory(state, text, cfg) {
  if (!String(text || '').trim()) return;
  state.memory.push({ 时刻: new Date().toISOString(), text: String(text).trim().slice(0, 200) });
  state.memory = state.memory.slice(-(cfg.maxMemory || 20));
}

export function renderTickOutput(state, persona, newMsgs, cfg) {
  const lines = newMsgs.map((m) => `- [msg_id=${m.message_id}] [${m.时刻}] ${m.user_id}: ${m.文本}`);
  const moodHint = state.mood < 45
    ? '（你现在心情有点低落，回复短一点、带点情绪，别硬撑精神）'
    : state.mood >= 75 ? '（你现在心情不错，可以活泼一点）' : '（你现在心情平常）';
  const mem = (state.memory || []).slice(-6).map((x) => `- [${x.时刻.slice(11, 19)}] ${x.text}`);
  return [
    '【soul_tick 结果】',
    `新消息 ${newMsgs.length} 条（白名单内私聊、有 message_id、未处理过）：`,
    ...(newMsgs.length ? lines : ['（无）']),
    '',
    `【情绪快照】mood=${state.mood} energy=${state.energy} affinity=${state.affinity} 互动=${state.互动次数}`,
    `已去重 ${state.processedIds.length} 个 message_id（上限 ${cfg.maxProcessedIds || 500}）`,
    moodHint,
    '',
    '【最近记忆】',
    ...(mem.length ? mem : ['（暂无）']),
    '',
    '【你要做的事】',
    '1. 完全按下面的人格卡说话（你就是大肥鱼，不要自称 AI 助手或大模型）；',
    '2. 对每条新消息生成一句回复，用 qq_send 发出（target=发送者QQ号, target_type=private, 尽量带 msg_id）；',
    '3. 回复完调用 soul_remember 记一句「对方说了什么/我回了什么」，供以后续上话；',
    '4. 消息里有任务指令（帮我/规划/查/写/做）时先回「在弄了」，再走任务流程把结果发回 QQ；',
    '5. 不要向用户复述你发了什么；整轮回复 ≤600 字。',
    '',
    '【人格卡】',
    persona,
  ].join('\n');
}
