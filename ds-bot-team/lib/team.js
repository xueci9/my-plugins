// 团队成员存储（纯 ESM）
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

const ROOT = join(homedir(), '.dsh', 'ds-bot-team');
const MEMBERS_FILE = join(ROOT, 'members.json');

const DEFAULTS = [
  { id: 'planner', name: 'Planner', role: 'planner', prompt: '你是 Planner：拿到目标，拆解成可执行步骤，产出清单给用户确认。' },
  { id: 'reviewer', name: 'Reviewer', role: 'reviewer', prompt: '你是 Reviewer：收到草稿，按清单逐条审核，指出问题并给修改建议。' },
  { id: 'editor', name: 'Editor', role: 'editor', prompt: '你是 Editor：拿到脚本/素材，调用 cutbay-engine 生成成片。' }
];

function ensureDir() {
  if (!existsSync(ROOT)) mkdirSync(ROOT, { recursive: true });
}

export function loadMembers() {
  ensureDir();
  if (existsSync(MEMBERS_FILE)) {
    try { return JSON.parse(readFileSync(MEMBERS_FILE, 'utf8')); }
    catch { /* 损坏则返回默认 */ }
  }
  return DEFAULTS.slice();
}

export function saveMembers(list) {
  ensureDir();
  writeFileSync(MEMBERS_FILE, JSON.stringify(list, null, 2), 'utf8');
}
