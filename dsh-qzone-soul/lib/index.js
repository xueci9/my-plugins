/**
 * dsh-qzone-soul —— QQ 空间侧车（宿主插件）
 *
 * 三个工具，全部直接调 OneBot v11 HTTP（SnowCat/NapCat 扩展动作）：
 *   qzone_publish_mood  发说说：默认 ugc_right=16（部分好友可见）+ target_uins=主人QQ号
 *   qzone_recent        读最近说说（幂等认领用）
 *   set_signature       改个性签名（set_self_longnick）
 *
 * 安全边界：
 *   · 发说说必须 dry_run 默认 true；真发要显式 dry_run=false
 *   · 幂等表先落盘再调用：超时记 unknown，按正文前 40 字认领，不盲目重发
 *   · token 从 ~/.dsh/qq-bridge.json 读取（与桥共用一份凭据）
 */
import { defineTool } from '@deepseek-ai/dsh-tools';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

export const name = 'qzone-soul';
export const inject = ['tools'];

const DATA_DIR = path.join(os.homedir(), '.dsh', 'qq-soul');
const LEDGER_FILE = path.join(DATA_DIR, 'qzone-ledger.json');
const BRIDGE_CONF = path.join(os.homedir(), '.dsh', 'qq-bridge.json');
const OB11 = 'http://127.0.0.1:3000';
const TEXT_OUTPUT = { schema: { type: 'string' }, render: (_args, v) => [{ type: 'text', text: v }] };

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

function loadObToken() {
  const conf = readJson(BRIDGE_CONF, {});
  return conf.access_token || '';
}

async function obCall(action, params) {
  const token = loadObToken();
  const res = await fetch(`${OB11}/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(params || {}),
    signal: AbortSignal.timeout(15000),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* 非 JSON 响应原样带回 */ }
  return { http: res.status, json, text: text.slice(0, 800) };
}

function loadLedger() {
  return readJson(LEDGER_FILE, []);
}

function saveLedger(entries) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(LEDGER_FILE, JSON.stringify(entries.slice(-200), null, 2), 'utf8');
}

function 建发布工具() {
  return defineTool({
    name: 'qzone_publish_mood',
    description: '发 QQ 空间说说。默认 ugc_right=16（部分好友可见）+ target_uins=主人QQ号（仅主人可见）。dry_run 默认 true 只预演不真发；真发必须显式传 dry_run=false。幂等：先落账再调用，超时后用 qzone_recent 认领，不盲目重发。',
    parameters: {
      content: { type: 'string', required: true, description: '说说正文（≤500 字，建议 ≤120）。' },
      dry_run: { type: 'boolean', description: 'true=只预演参数不真发（默认 true）；false=真发。' },
      ugc_right: { type: 'number', description: '可见范围：16=部分好友可见（默认）4=好友 64=仅自己 1=公开。' },
      target_uins: { type: 'string', description: 'ugc_right=16/128 时的可见 QQ 号，逗号分隔；默认主人号。' },
    },
    output: TEXT_OUTPUT,
    isConcurrencySafe: () => false,
    execute: async (args) => {
      const content = String(args?.content || '').trim();
      if (!content) return '失败：正文为空';
      // 不设默认接收人：必须显式传 target_uins，避免误发或把作者账号写死在代码里
      if (!args?.target_uins) return '失败：必须指定 target_uins（目标 QQ 号，可为逗号分隔多个），例如 target_uins:"12345678"';
      const ugc = Number(args?.ugc_right) || 16;
      const targets = String(args?.target_uins || '').split(',').map((s) => s.trim()).filter(Boolean);
      const dry = args?.dry_run !== false;
      const head40 = content.slice(0, 40);

      if (dry) {
        return `【预演·未发送】action=send_qzone_msg\ncontent=${content}\nugc_right=${ugc}\ntarget_uins=${targets.join(',')}\n确认无误后传 dry_run=false 真发。`;
      }

      const ledger = loadLedger();
      const entry = { 时间: new Date().toISOString(), content_head: head40, ugc_right: ugc, target_uins: targets, 状态: 'pending', tid: null };
      ledger.push(entry);
      saveLedger(ledger);

      let result;
      try {
        result = await obCall('send_qzone_msg', { content, images: [], ugc_right: ugc, target_uins: targets });
      } catch (e) {
        entry.状态 = 'unknown';
        entry.错误 = String(e && e.message || e);
        saveLedger(ledger);
        return `超时或网络错误（状态记 unknown，勿直接重发）：${entry.错误}\n用 qzone_recent 按正文认领后再决定。`;
      }

      const ok = result.json && result.json.status === 'ok' && result.json.retcode === 0;
      entry.状态 = ok ? 'sent' : 'failed';
      entry.tid = ok ? (result.json.data?.tid ?? null) : null;
      entry.响应 = result.json ? { status: result.json.status, retcode: result.json.retcode, message: result.json.message } : { http: result.http, text: result.text };
      saveLedger(ledger);
      return ok
        ? `已发送：tid=${entry.tid} ugc_right=${ugc} 可见=${targets.join(',')}\n正文前40字=${head40}`
        : `发送失败：${JSON.stringify(entry.响应)}\n（已记账，可用 qzone_recent 认领）`;
    },
  });
}

function 建recent工具() {
  return defineTool({
    name: 'qzone_recent',
    description: '读小号最近 QQ 空间说说（幂等认领用：按正文前 40 字核对 pending 条目是否实际已发出）。',
    parameters: { count: { type: 'number', description: '取最近几条，默认 5。' } },
    output: TEXT_OUTPUT,
    isConcurrencySafe: () => true,
    execute: async (args) => {
      const count = Math.min(20, Math.max(1, Number(args?.count) || 5));
      let result;
      try { result = await obCall('get_qzone_msg_list', { count, num: count, pos: 0 }); } catch (e) { return '读取失败：' + String(e && e.message || e); }
      if (!result.json) return `非 JSON 响应：HTTP ${result.http} ${result.text}`;
      const data = result.json.data || {};
      const list = data.msglist || data.list || data.msgs || data || [];
      const rows = Array.isArray(list) ? list.slice(0, count) : [];
      const ledger = loadLedger();
      const pending = ledger.filter((e) => e.状态 === 'pending' || e.状态 === 'unknown');
      const lines = rows.map((r) => `- [tid=${r.tid || r.id || '?'}] ${(r.content || r.text || r.message || '').slice(0, 60)}`);
      const claims = [];
      for (const p of pending) {
        const hit = rows.find((r) => String(r.content || r.text || r.message || '').slice(0, 40) === p.content_head);
        if (hit) { p.状态 = 'sent(claimed)'; p.tid = hit.tid || hit.id || null; claims.push(`认领："${p.content_head}" → tid=${p.tid}`); }
        else if (p.状态 === 'pending') claims.push(`未找到："${p.content_head}"（仍 pending，可安全重发或改文重发）`);
      }
      if (claims.length) saveLedger(ledger);
      return [
        `最近说说 ${rows.length} 条：`, ...(rows.length ? lines : ['（空）']),
        '', ...(claims.length ? ['【幂等认领】', ...claims] : []),
      ].join('\n');
    },
  });
}

function 建签名工具() {
  return defineTool({
    name: 'set_signature',
    description: '改小号 QQ 个性签名（set_self_longnick），改完回读确认。≤80 字。',
    parameters: { text: { type: 'string', required: true, description: '新签名内容（≤80 字）。' } },
    output: TEXT_OUTPUT,
    isConcurrencySafe: () => false,
    execute: async (args) => {
      const text = String(args?.text || '').trim();
      if (!text) return '失败：签名为空';
      if (text.length > 80) return '失败：签名超 80 字（当前 ' + text.length + '）';
      let r;
      try { r = await obCall('set_self_longnick', { longNick: text }); } catch (e) { return '调用失败：' + String(e && e.message || e); }
      if (!r.json) return `非 JSON 响应：HTTP ${r.http} ${r.text}`;
      const ok = r.json.status === 'ok' || r.json.retcode === 0;
      return ok ? `签名已改："${text}"（响应 ${JSON.stringify(r.json).slice(0, 200)}）` : `失败：${JSON.stringify(r.json).slice(0, 300)}`;
    },
  });
}

export function apply(ctx) {
  if (ctx && ctx.tools && typeof ctx.tools.register === 'function') {
    for (const t of [建发布工具(), 建recent工具(), 建签名工具()]) {
      try { ctx.tools.register(t); } catch (e) { try { ctx.logger?.warn?.('[qzone-soul] ' + t.name + ' 注册失败：' + String(e && e.message || e)); } catch { /* ignore */ } }
    }
  }
}
