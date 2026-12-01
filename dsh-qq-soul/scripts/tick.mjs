/* 定时 tick 脚本：与 lib/index.js 共用 lib/core.mjs，产物 state.json 互通 */
import fs from 'node:fs';
import {
  ensure, loadConfig, loadState, saveState, collectNewMessages,
  updateEmotion, addMemory, renderTickOutput, readJson,
  BRIDGE_INBOX, PERSONA_FILE, DEFAULT_PERSONA,
} from '../lib/core.mjs';

ensure();
const cfg = loadConfig();
const state = loadState();
const persona = fs.existsSync(PERSONA_FILE) ? fs.readFileSync(PERSONA_FILE, 'utf8') : DEFAULT_PERSONA;
const raw = readJson(BRIDGE_INBOX, []);
const all = Array.isArray(raw) ? raw : (Array.isArray(raw.消息) ? raw.消息 : []);
const newMsgs = collectNewMessages(all, state, cfg);
if (newMsgs.length) updateEmotion(state, newMsgs.map((m) => m.文本), Date.now(), cfg);
for (const m of newMsgs) addMemory(state, `${(cfg && cfg.ownerName) || '主人'}：${m.文本.slice(0, 80)}`, cfg);
saveState(state);
console.log(renderTickOutput(state, persona, newMsgs, cfg));
