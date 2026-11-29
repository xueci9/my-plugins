// 群聊记录存储（纯 ESM）
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

const ROOT = join(homedir(), '.dsh', 'ds-bot-team');
const CHAT_FILE = join(ROOT, 'chat.json');

function ensureDir() {
  if (!existsSync(ROOT)) mkdirSync(ROOT, { recursive: true });
}

export function loadChat() {
  ensureDir();
  if (existsSync(CHAT_FILE)) {
    try { return JSON.parse(readFileSync(CHAT_FILE, 'utf8')); }
    catch { return []; }
  }
  return [];
}

export function saveChat(msgs) {
  ensureDir();
  writeFileSync(CHAT_FILE, JSON.stringify(msgs, null, 2), 'utf8');
}

export function addChat(msg) {
  const msgs = loadChat();
  msgs.push(msg);
  saveChat(msgs);
  return msgs.length;
}
