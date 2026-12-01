/**
 * 大肥鱼 QQ 事件驱动回复器
 *   node watcher.mjs          单次检查（供 Windows 计划任务调用）
 *   node watcher.mjs --loop   常驻循环，每 60 秒检查一次
 *
 * 设计要点：
 *  - 无新消息 → 立即退出，零模型调用（解决 schedule 每轮白唤醒烧钱的问题）
 *  - 有新消息 → POST /api/ai-router/ask 生成回复 → 直接调 OneBot /send_private_msg 发出
 *  - 按 message_id 去重（lib/core.mjs），队列滚动到 1000 条也不漏
 *  - 发送失败不落 processedIds，下轮自动重试
 *  - 锁文件防并发（计划任务 + 常驻循环双跑时互斥）
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  ensure, loadConfig, loadState, saveState, collectNewMessages,
  updateEmotion, addMemory, readJson,
  BRIDGE_INBOX, PERSONA_FILE, DEFAULT_PERSONA, DATA_DIR,
} from '../lib/core.mjs';

const LOCK = path.join(DATA_DIR, 'watcher.lock');
const LOG = path.join(DATA_DIR, 'watcher-log.jsonl');
const ROUTER_STATE = path.join(os.homedir(), '.dsh', 'ai-router');
const TOKEN_FILE = path.join(ROUTER_STATE, 'token.txt');
const PORT_FILE = path.join(ROUTER_STATE, 'port.txt');
const OB11 = 'http://127.0.0.1:3000';
const BRIDGE_CONF = path.join(os.homedir(), '.dsh', 'qq-bridge.json');

/** DSH 重启后 Web GUI 端口会变（本次 65401→64918），必须动态读 port.txt，不能写死 */
function routerUrl() {
  let port = '65401';
  try {
    const p = fs.readFileSync(PORT_FILE, 'utf8').trim();
    if (/^\d+$/.test(p)) port = p;
  } catch { /* 端口文件缺失时退回默认 */ }
  return `http://127.0.0.1:${port}/api/ai-router/ask`;
}

function log(line) {
  try { fs.appendFileSync(LOG, JSON.stringify({ 时刻: new Date().toISOString(), ...line }) + '\n'); } catch { /* ignore */ }
  console.log('[watcher]', line.event || '', line.detail || '');
}

function acquireLock() {
  ensure();
  try {
    const st = fs.statSync(LOCK);
    if (Date.now() - st.mtimeMs < 180000) return false; // 3 分钟内视为有实例在跑
    fs.unlinkSync(LOCK);
  } catch { /* 不存在即正常 */ }
  try { fs.writeFileSync(LOCK, String(process.pid), { flag: 'wx' }); return true; } catch { return false; }
}
function releaseLock() { try { fs.unlinkSync(LOCK); } catch { /* ignore */ } }

function buildPrompt(persona, state, cfg, msgs, tag) {
  const who = (cfg && cfg.ownerName) || '主人';
  const mem = (state.memory || []).slice(-6).map((x) => `- ${x.text}`);
  const mood = state.mood < 45 ? '有点低落' : state.mood >= 75 ? '不错' : '平常';
  return [
    `【本次任务标记】${tag}`,
    '（这是本次专属标记，用于确认回复是这一次生成的，不是旧消息。务必在回复第一行原样输出它。）',
    '',
    `你是「大肥鱼」，${who} 的 AI 伙伴，住在 TA 的 QQ 里。严格按人格卡说话，不要自称 AI、模型、助手。`,
    '',
    persona,
    '',
    '【最近记忆】', ...(mem.length ? mem : ['（暂无）']),
    '',
    `【你现在的情绪】心情${mood}（mood=${state.mood}），好感度 ${state.affinity}，已互动 ${state.互动次数} 次。`,
    '',
    `【${who}刚发来的消息】`,
    ...msgs.map((m) => `- ${m.文本}`),
    '',
    '【输出格式·强制】',
    `第一行只输出标记本身：${tag}`,
    `第二行起才是要发给${who}的回复正文。`,
    '没有第一行标记的回复会被系统丢弃并重发，所以务必先输出标记。',
    '',
    '【回复正文要求】',
    '短句为主，像熟人聊天，一两条说完；他情绪不好时先接住情绪再谈事。',
    '若消息里有任务指令（帮我/规划/查/写/做），先回「在弄了」并用一句话说你会怎么弄。',
    '正文总字数不超过 200 字。',
  ].join('\n');
}

/** 剥掉标记及其之前的说明，只留正文；若文本里根本没有 tag，返回 null（判定为 ai-router 返回的旧回复） */
function stripTag(text, tag) {
  const raw = String(text || '');
  const idx = raw.indexOf(tag);
  if (idx < 0) return null;
  // 取标记之后的内容；若模型把标记写在第一行，正文就是后续行
  let body = raw.slice(idx + tag.length).replace(/^[:：\s]*/, '');
  // 去掉模型可能带上的标记前缀行残留
  body = body.split('\n').filter((s) => !/^【本次任务标记】|^第一行只输出标记|^第二行起才是|^没有第一行标记/.test(s.trim())).join('\n');
  return cleanReply(body) || null;
}

function cleanReply(text) {
  return String(text || '')
    .replace(/^```[\s\S]*?```$/gm, '')
    .replace(/^["'「『]|["'」』]$/g, '')
    .split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 4).join('\n')
    .trim().slice(0, 1000);
}

async function askRouter(prompt) {
  const token = fs.existsSync(TOKEN_FILE) ? fs.readFileSync(TOKEN_FILE, 'utf8').trim() : '';
  const res = await fetch(routerUrl(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-ai-router-token': token },
    body: JSON.stringify({ prompt, timeoutMs: 90000 }),
    signal: AbortSignal.timeout(100000),
  });
  const body = await res.json();
  if (!res.ok) throw new Error('ai-router ' + res.status + ': ' + (body.error || JSON.stringify(body).slice(0, 200)));
  return body.text || '';
}

async function sendQQ(userId, text) {
  const conf = readJson(BRIDGE_CONF, {});
  const token = conf.access_token || '';
  const res = await fetch(`${OB11}/send_private_msg`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ user_id: Number(userId), message: text }),
    signal: AbortSignal.timeout(15000),
  });
  const body = await res.json();
  if (!res.ok || (body.retcode !== undefined && body.retcode !== 0)) {
    throw new Error('send_private_msg 失败: ' + JSON.stringify(body).slice(0, 200));
  }
  return body.data?.message_id ?? null;
}

export async function runOnce() {
  if (!acquireLock()) return { skipped: 'lock' };
  try {
    ensure();
    const cfg = loadConfig();
    const state = loadState();
    const persona = fs.existsSync(PERSONA_FILE) ? fs.readFileSync(PERSONA_FILE, 'utf8') : DEFAULT_PERSONA;
    const raw = readJson(BRIDGE_INBOX, []);
    const all = Array.isArray(raw) ? raw : (Array.isArray(raw.消息) ? raw.消息 : []);
    const msgs = collectNewMessages(all, state, cfg);
    if (!msgs.length) return { skipped: 'no_new' };

    // 每次任务一个唯一标记：ai-router 桥会复用会话，历史上曾把旧回复当本次结果返回（3/3 复现）。
    // 用标记校验：返回文本不含本次标记 → 判定旧回复，改 prompt 重试。
    const tag = 'DF' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase();
    let reply = null;
    let lastRaw = '';
    for (let attempt = 1; attempt <= 3; attempt++) {
      const prompt = buildPrompt(persona, state, cfg, msgs, tag + (attempt > 1 ? '-R' + attempt : ''));
      const activeTag = tag + (attempt > 1 ? '-R' + attempt : '');
      try {
        lastRaw = await askRouter(prompt);
        reply = stripTag(lastRaw, activeTag);
      } catch (e) {
        lastRaw = 'ERR ' + String(e && e.message || e);
        reply = null;
      }
      if (reply) { log({ event: 'reply_ok', attempt, tag: activeTag }); break; }
      log({ event: 'stale_reply', attempt, detail: '返回不含本次标记，判定为旧回复，重试', 原文: lastRaw.slice(0, 80) });
      if (attempt < 3) await new Promise((r) => setTimeout(r, 2500));
    }
    if (!reply) {
      log({ event: 'all_attempts_stale', detail: '3 次均拿到旧回复，本轮放弃（不落去重、不发送，下轮再试）', 末次原文: lastRaw.slice(0, 120) });
      return { error: 'stale_reply', detail: lastRaw.slice(0, 120) }; // 不保存 state → 下轮重试
    }

    let sentId = null;
    for (const m of msgs) {
      try { sentId = await sendQQ(m.user_id, reply); }
      catch (e) {
        log({ event: 'send_failed', detail: String(e && e.message || e), 未落去重: true });
        return { error: 'send_failed', detail: String(e && e.message || e) }; // 不保存 → 下轮重试
      }
      break; // 多条消息合并成一条回复，避免刷屏
    }

    if (msgs.length) updateEmotion(state, msgs.map((m) => m.文本), Date.now(), cfg);
    addMemory(state, `${(cfg && cfg.ownerName) || '主人'}：${msgs.map((m) => m.文本).join(' / ').slice(0, 80)}`, cfg);
    addMemory(state, `我：${reply.slice(0, 80)}`, cfg);
    saveState(state);
    log({ event: 'replied', 消息数: msgs.length, 回复: reply.slice(0, 80), message_id: sentId });
    return { replied: true, 消息数: msgs.length, message_id: sentId, 回复: reply };
  } finally {
    releaseLock();
  }
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('watcher.mjs')) {
  const loop = process.argv.includes('--loop');
  const tick = async () => {
    try { fs.writeFileSync(path.join(DATA_DIR, 'watcher-heartbeat'), new Date().toISOString()); } catch { /* ignore */ }
    try {
      const r = await runOnce();
      if (r.replied) console.log('[watcher] 已回复:', r.回复);
      else if (r.skipped === 'no_new') console.log('[watcher] 无新消息（零模型调用）');
      else if (r.error) console.log('[watcher] 失败:', r.error, r.detail || '');
    } catch (e) { console.log('[watcher] 异常:', String(e && e.message || e)); }
  };
  await tick();
  if (loop) {
    console.log('[watcher] 常驻循环启动，间隔 60s');
    setInterval(tick, 60000);
  }
}
