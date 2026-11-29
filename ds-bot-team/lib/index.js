// ds-bot-team 宿主半边：Chief 派活 + 成员管理 + 群聊记录（纯 ESM）
import { loadMembers, saveMembers } from './team.js';
import { loadChat, saveChat, addChat } from './chat.js';

const OUT = (schema) => ({
  schema,
  render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2).slice(0, 2000) }],
});
const OBJ = { type: 'object' };

export default {
  name: 'ds-bot-team',
  inject: ['tools'],
  apply(ctx) {
    const members = loadMembers();
    if (!members.length) saveMembers([]);
    try { ctx.logger?.info?.('[ds-bot-team] 已加载，成员：' + loadMembers().map((m) => m.id).join(',')); } catch (e) { /* ignore */ }

    const tools = [];

    tools.push({
      name: 'team_members',
      description: '查看 AI 团队的全部成员（Chief + Planner/Reviewer/Editor）。用户问"团队有哪些人/成员"时调用。',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      timeoutMs: 5000,
      isConcurrencySafe: () => true,
      output: OUT({ type: 'object', properties: { ok: { type: 'boolean' }, chief: { type: 'string' }, members: { type: 'array', items: OBJ } }, required: ['ok'] }),
      execute: async () => ({ ok: true, chief: 'Chief（总管，由当前会话 AI 担任）', members: loadMembers() }),
    });

    tools.push({
      name: 'chief_dispatch',
      description: 'Chief 接收目标，拆解并派发给成员，产出可直接用 subagent 执行的任务清单。用户说"让团队做X/派活/分工"时调用。',
      parameters: {
        type: 'object',
        properties: {
          goal: { type: 'string', description: '总目标，如"把这段口播剪成有BGM和字幕的成片"' },
          assign: { type: 'array', items: { type: 'string', enum: ['planner', 'reviewer', 'editor'] }, description: '派给哪些成员，默认全部' },
        },
        required: ['goal'],
        additionalProperties: false,
      },
      timeoutMs: 10000,
      isConcurrencySafe: () => false,
      output: OUT({ type: 'object', properties: { ok: { type: 'boolean' }, goal: { type: 'string' }, assignments: { type: 'array', items: OBJ }, hint: { type: 'string' }, reason: { type: 'string' } }, required: ['ok'] }),
      execute: async (args) => {
        const goal = (args && args.goal) || '';
        if (!goal.trim()) return { ok: false, reason: '目标为空' };
        const targets = (args && args.assign && args.assign.length) ? args.assign : ['planner', 'reviewer', 'editor'];
        const roster = loadMembers();
        const assignments = targets.map((id) => {
          const m = roster.find((x) => x.id === id);
          return {
            to: id,
            name: m ? m.name : id,
            role: m ? m.role : id,
            subagentPrompt: (m ? m.prompt : '') + '\n\n【总目标】' + goal + '\n【你的分工】按你的角色产出结果，只做你这part，做完明确交给下一个成员。',
          };
        });
        addChat({ type: 'chief', from: 'Chief', goal, targets, ts: Date.now() });
        return { ok: true, goal, assignments, hint: '请用 subagent 逐个执行 assignments[].subagentPrompt，完成后把结果 send_message 回 Chief 汇总。' };
      },
    });

    tools.push({
      name: 'team_chat',
      description: '查看团队群聊记录（Chief 派活历史 + 成员回报）。用户问"团队聊了什么/派活记录"时调用。',
      parameters: { type: 'object', properties: { limit: { type: 'integer', description: '最近几条，默认 20' } }, additionalProperties: false },
      timeoutMs: 5000,
      isConcurrencySafe: () => true,
      output: OUT({ type: 'object', properties: { ok: { type: 'boolean' }, total: { type: 'integer' }, recent: { type: 'array', items: OBJ } }, required: ['ok', 'total'] }),
      execute: async (args) => {
        const msgs = loadChat();
        const limit = Math.min((args && args.limit) || 20, 100);
        return { ok: true, total: msgs.length, recent: msgs.slice(-limit).reverse() };
      },
    });

    tools.push({
      name: 'team_report',
      description: '成员完成分工后，把结果回报给团队群聊（写入记录，供 Chief 汇总）。',
      parameters: {
        type: 'object',
        properties: {
          from: { type: 'string', enum: ['planner', 'reviewer', 'editor'], description: '哪个成员回报' },
          result: { type: 'string', description: '回报内容（产物路径/结论）' },
        },
        required: ['from', 'result'],
        additionalProperties: false,
      },
      timeoutMs: 5000,
      isConcurrencySafe: () => false,
      output: OUT({ type: 'object', properties: { ok: { type: 'boolean' }, recorded: { type: 'integer' }, reason: { type: 'string' } }, required: ['ok'] }),
      execute: async (args) => {
        if (!args || !args.result) return { ok: false, reason: '回报内容为空' };
        const n = addChat({ type: 'report', from: args.from, result: args.result, ts: Date.now() });
        return { ok: true, recorded: n };
      },
    });

    tools.push({
      name: 'team_clear',
      description: '清空团队群聊记录。',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      timeoutMs: 5000,
      isConcurrencySafe: () => false,
      output: OUT({ type: 'object', properties: { ok: { type: 'boolean' }, cleared: { type: 'boolean' } }, required: ['ok'] }),
      execute: async () => { saveChat([]); return { ok: true, cleared: true }; },
    });

    if (ctx.tools && typeof ctx.tools.register === 'function') {
      const disposers = tools.map((t) => ctx.tools.register(t));
      if (typeof ctx.effect === 'function') {
        ctx.effect(() => { for (const d of disposers) if (typeof d === 'function') d(); }, 'ds-bot-team: tools');
      }
      try { ctx.logger?.info?.('[ds-bot-team] 已注册工具：' + tools.map((t) => t.name).join(', ')); } catch (e) { /* ignore */ }
    }
  },
};
