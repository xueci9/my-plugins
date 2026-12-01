/**
 * dsh-qq-soul —— QQ 情感层（宿主插件）
 * 工具注册层；核心逻辑全部在 lib/core.mjs（与 scripts/tick.mjs 共用）。
 */
import { defineTool } from '@deepseek-ai/dsh-tools';
import fs from 'node:fs';
import {
  ensure, loadConfig, loadState, saveState, collectNewMessages,
  updateEmotion, addMemory, renderTickOutput, readJson,
  BRIDGE_INBOX, PERSONA_FILE, DEFAULT_PERSONA,
} from './core.mjs';

export const name = 'qq-soul';
export const inject = ['tools'];

const TEXT_OUTPUT = { schema: { type: 'string' }, render: (_args, v) => [{ type: 'text', text: v }] };

function 建tick工具() {
  return defineTool({
    name: 'soul_tick',
    description: 'QQ 情感层 tick：按 message_id 去重读取 qq-bridge 入站（白名单内私聊），更新大肥鱼情绪与长期记忆（落盘），返回人格上下文与新消息。定时调用；agent 收到结果后按其中指令用 qq_send 回复、用 soul_remember 记忆。',
    parameters: {
      force: { type: 'boolean', description: 'true 时即使无新消息也返回人格上下文（启动自检用）。默认 false。' },
    },
    output: TEXT_OUTPUT,
    isConcurrencySafe: () => false,
    execute: async (args) => {
      ensure();
      const cfg = loadConfig();
      const state = loadState();
      const persona = fs.existsSync(PERSONA_FILE) ? fs.readFileSync(PERSONA_FILE, 'utf8') : DEFAULT_PERSONA;
      const raw = readJson(BRIDGE_INBOX, []);
      const all = Array.isArray(raw) ? raw : (Array.isArray(raw.消息) ? raw.消息 : []);
      const newMsgs = collectNewMessages(all, state, cfg);
      if (newMsgs.length || args?.force) updateEmotion(state, newMsgs.map((m) => m.文本), Date.now(), cfg);
      for (const m of newMsgs) addMemory(state, `${(cfg && cfg.ownerName) || '主人'}：${m.文本.slice(0, 80)}`, cfg);
      saveState(state);
      return renderTickOutput(state, persona, newMsgs, cfg);
    },
  });
}

function 建remember工具() {
  return defineTool({
    name: 'soul_remember',
    description: '给大肥鱼记一条记忆（我回了什么 / 发生了什么 / 约定了什么）。回复完 QQ 后调用，供后续对话续上。',
    parameters: { text: { type: 'string', description: '要记住的一句话，≤200 字。' } },
    output: TEXT_OUTPUT,
    isConcurrencySafe: () => false,
    execute: async (args) => {
      ensure();
      const cfg = loadConfig();
      const state = loadState();
      addMemory(state, String(args?.text || ''), cfg);
      saveState(state);
      return `已记住（共 ${state.memory.length} 条）：${String(args?.text || '').slice(0, 60)}`;
    },
  });
}

function 建status工具() {
  return defineTool({
    name: 'soul_status',
    description: '查看大肥鱼情绪状态、白名单、去重游标与入站处理进度。',
    parameters: {},
    output: TEXT_OUTPUT,
    isConcurrencySafe: () => true,
    execute: async () => {
      ensure();
      const cfg = loadConfig();
      const state = loadState();
      const raw = readJson(BRIDGE_INBOX, []);
      const allNow = Array.isArray(raw) ? raw : (Array.isArray(raw.消息) ? raw.消息 : []);
      return [
        `mood=${state.mood} energy=${state.energy} affinity=${state.affinity}`,
        `互动次数=${state.互动次数} 记忆=${state.memory.length}/${cfg.maxMemory}`,
        `已处理 message_id 数=${state.processedIds.length}/${cfg.maxProcessedIds}（去重游标，不依赖数组长度）`,
        `当前入站数组长度=${allNow.length}（桥上限 1000，滚动后不影响去重）`,
        `上次 tick=${state.lastTickAt || 'never'}`,
        `白名单=${(cfg.allowUins || []).join(', ')}`,
        `情绪词：负面 ${(cfg.negWords || []).length} / 正面 ${(cfg.posWords || []).length}`,
      ].join('\n');
    },
  });
}

export function apply(ctx) {
  if (ctx && ctx.tools && typeof ctx.tools.register === 'function') {
    for (const t of [建tick工具(), 建remember工具(), 建status工具()]) {
      try { ctx.tools.register(t); } catch (e) { try { ctx.logger?.warn?.('[qq-soul] ' + t.name + ' 注册失败：' + String(e && e.message || e)); } catch { /* ignore */ } }
    }
  }
}
