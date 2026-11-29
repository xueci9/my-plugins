// dsh-sidebar-note 宿主半边：/api/steer 把补充内容注入当前运行会话的下一步。
import { randomUUID } from 'node:crypto';

const ROUTE = '/dsh-sidebar-note';

const 回JSON = (res, 码, 数据) => {
  const 体 = JSON.stringify(数据);
  res.writeHead(码, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(体),
    'cache-control': 'no-store',
  });
  res.end(体);
};

const 读JSON体 = (req) => new Promise((收, 拒) => {
  let 缓冲 = '';
  req.on('data', (块) => { 缓冲 += 块; if (缓冲.length > 1 * 1024 * 1024) { 拒(new Error('请求体过大')); req.destroy(); } });
  req.on('end', () => {
    if (缓冲.trim() === '') return 收({});
    try { 收(JSON.parse(缓冲)); } catch { 拒(new Error('请求体不是合法 JSON')); }
  });
  req.on('error', 拒);
});

function 造用户消息(text) {
  return { id: randomUUID(), role: 'user', content: [{ type: 'text', text }], source: { kind: 'user' } };
}

function 选目标(agents) {
  if (!agents || !agents.length) return null;
  const 运行中 = agents.filter((a) => { try { return a && a.status === 'running'; } catch { return false; } });
  if (运行中.length) return 运行中[运行中.length - 1];
  return agents[agents.length - 1];
}

export default {
  name: 'dsh-sidebar-note',
  inject: ['webServer', 'agents'],
  apply(ctx) {
    try {
      if (!ctx || !ctx.webServer || typeof ctx.webServer.register !== 'function') {
        try { ctx?.logger?.warn?.('[sidebar-note] 没有 webServer'); } catch { /* ignore */ }
        return;
      }
      const handler = async (req, res, url) => {
        const 原始 = (url && url.pathname) ? (url.pathname + (url.search || '')) : String(req.url || '/');
        let 解析;
        try { 解析 = new URL(原始, 'http://local'); } catch { 解析 = new URL('/', 'http://local'); }
        let 全路径;
        try { 全路径 = decodeURIComponent(解析.pathname); } catch { 全路径 = 解析.pathname; }
        const 是路由 = 全路径 === ROUTE || 全路径.startsWith(ROUTE + '/');
        const 路 = (是路由 ? 全路径.slice(ROUTE.length) : 全路径) || '/';
        const 方法 = String(req.method || 'GET').toUpperCase();
        try {
          if (路 === '/api/steer' && 方法 === 'POST') {
            let 体;
            try { 体 = await 读JSON体(req); } catch (e) { return 回JSON(res, 400, { ok: false, 原因: String(e.message || e) }); }
            const text = 体 && typeof 体.text === 'string' ? 体.text.trim() : '';
            if (!text) return 回JSON(res, 400, { ok: false, 原因: '补充内容为空' });
            let agents = [];
            try { agents = ctx.agents.list() || []; } catch (e) { return 回JSON(res, 500, { ok: false, 原因: '读取 agent 失败：' + String(e.message || e) }); }
            const agent = 选目标(agents);
            if (!agent) return 回JSON(res, 409, { ok: false, 原因: '当前没有活跃会话可补充' });
            try {
              agent.inbox.append('next-step', 造用户消息(text));
            } catch (e) {
              try { agent.inbox.append('next-turn', 造用户消息(text)); }
              catch (e2) { return 回JSON(res, 500, { ok: false, 原因: '注入失败：' + String((e2 && e2.message) || e2) }); }
            }
            return 回JSON(res, 200, { ok: true, 已注入: text.slice(0, 200) });
          }
          if (路 === '/api/status' && 方法 === 'GET') {
            let n = 0, running = 0;
            try { const a = ctx.agents.list() || []; n = a.length; running = a.filter((x) => { try { return x.status === 'running'; } catch { return false; } }).length; } catch { /* ignore */ }
            return 回JSON(res, 200, { ok: true, 会话数: n, 运行中: running });
          }
          return 回JSON(res, 404, { ok: false, 原因: '未知接口：' + 路 });
        } catch (e) {
          return 回JSON(res, 500, { ok: false, 原因: String((e && e.message) || e) });
        }
      };
      if (typeof ctx.effect === 'function') {
        ctx.effect(() => ctx.webServer.register({ kind: 'prefix', path: ROUTE, handler }), 'sidebar-note: http 出口');
      } else {
        ctx.webServer.register({ kind: 'prefix', path: ROUTE, handler });
      }
      try { ctx.logger?.info?.('[sidebar-note] 已挂 HTTP 出口 ' + ROUTE); } catch { /* ignore */ }
    } catch (e) {
      try { ctx?.logger?.warn?.('[sidebar-note] 注册失败：' + String((e && e.message) || e)); } catch { /* ignore */ }
    }
  },
};
