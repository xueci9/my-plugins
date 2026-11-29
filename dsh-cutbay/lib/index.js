// dsh-cutbay 宿主半边：HTTP 出口 + 去气口执行引擎（本地 ffmpeg，零云端）。
//
// 路由（prefix /dsh-cutbay）：
//   GET  /api/status         环境自检（ffmpeg/ffprobe/python 版本）
//   POST /api/cut            去气口：{ input, thresholdDb, minSilence, guard, output }
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, rmSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { homedir } from 'node:os';
import { promisify } from 'node:util';

const execFileP = promisify(execFile);
const ROUTE = '/dsh-cutbay';

/** 固定收件目录：用户把视频丢这里，页面自动列出并一键剪 */
const 收件目录 = () => join(homedir(), 'CutBay-Inbox');
const 视频扩展 = /\.(mp4|mov|mkv|avi|webm|m4v|flv)$/i;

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
  req.on('data', (块) => { 缓冲 += 块; if (缓冲.length > 2 * 1024 * 1024) { 拒(new Error('请求体过大')); req.destroy(); } });
  req.on('end', () => {
    if (缓冲.trim() === '') return 收({});
    try { 收(JSON.parse(缓冲)); } catch { 拒(new Error('请求体不是合法 JSON')); }
  });
  req.on('error', 拒);
});

/** 跑一个命令，返回 {ok, stdout, stderr, code} */
async function 跑(命令, 参数, 选项 = {}) {
  try {
    const { stdout, stderr } = await execFileP(命令, 参数, { timeout: 选项.timeout || 120000, maxBuffer: 8 * 1024 * 1024, ...选项 });
    return { ok: true, stdout: String(stdout || ''), stderr: String(stderr || '') };
  } catch (e) {
    return { ok: false, stdout: String((e && e.stdout) || ''), stderr: String((e && e.stderr) || (e && e.message) || e), code: (e && e.code) };
  }
}

/** 跑命令版本行；PATH 找不到时可给一组候选绝对路径回退。
 *  注意：python 不认单横线 -version（会被拆成 -v -e -r），必须用 --version。 */
async function 版本行(命令, 候选, 版本参数) {
  const 参 = 版本参数 || ['-version'];
  const 有效 = (r) => r.ok && !/Unknown option|usage:/i.test(r.stdout + r.stderr);
  const r = await 跑(命令, 参, { timeout: 8000 });
  if (有效(r)) return r.stdout.split('\n')[0].trim();
  for (const c of (候选 || [])) {
    if (existsSync(c)) {
      const r2 = await 跑(c, 参, { timeout: 8000 });
      if (有效(r2)) return r2.stdout.split('\n')[0].trim();
    }
  }
  return null;
}

/** 本机已知的 python 候选（宿主进程 PATH 常不含它） */
function python候选() {
  const h = process.env.USERPROFILE || process.env.HOME || '';
  return [
    h + '\\.dsh\\dsh-runtimes\\dsh-primary-runtime\\dependencies\\python\\python.exe',
    h + '\\.dsh\\cache\\dsh-vision-toolkit\\python\\python.exe',
  ];
}

async function 自检() {
  const [ff, fp, py] = await Promise.all([版本行('ffmpeg'), 版本行('ffprobe'), 版本行('python', python候选(), ['--version'])]);
  return {
    ffmpeg: ff || '未找到',
    ffprobe: fp || '未找到',
    python: py || '未找到',
    ready: !!(ff && fp),
  };
}

/** 解析 silencedetect 输出里的静音段 */
function 解析静音(文本, 总时长) {
  const starts = [...文本.matchAll(/silence_start:\s*([\d.]+)/g)].map((m) => parseFloat(m[1]));
  const ends = [...文本.matchAll(/silence_end:\s*([\d.]+)/g)].map((m) => parseFloat(m[1]));
  while (ends.length < starts.length) ends.push(总时长);
  return starts.map((s, i) => [s, ends[i]]);
}

/** 去气口主流程：detect → 有声段(两端留 guard) → 逐段重编码 → concat */
async function 去气口({ input, thresholdDb = -35, minSilence = 0.6, guard = 0.15, output }) {
  if (!input || typeof input !== 'string') return { ok: false, 原因: '缺少 input 视频路径' };
  const 入 = resolve(input);
  if (!existsSync(入)) return { ok: false, 原因: '输入文件不存在：' + 入 };
  const 出 = output ? resolve(output) : 入.replace(/(\.[^.]+)$/, '_cut$1');
  mkdirSync(dirname(出), { recursive: true });

  // 1) 总时长
  const 探 = await 跑('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', 入]);
  if (!探.ok) return { ok: false, 原因: 'ffprobe 读时长失败', 细节: 探.stderr };
  const 总时长 = parseFloat(探.stdout.trim());
  if (!isFinite(总时长) || 总时长 <= 0) return { ok: false, 原因: '无法读取有效时长' };

  // 2) 静音检测
  const 检 = await 跑('ffmpeg', ['-hide_banner', '-i', 入, '-af', `silencedetect=noise=${thresholdDb}dB:d=${minSilence}`, '-f', 'null', '-']);
  const 静音段 = 解析静音(检.stderr, 总时长);

  // 3) 算有声段（两端各留 guard 秒防削字）
  const 有声 = [];
  let 游标 = 0;
  for (const [s, e] of 静音段) {
    const 留到 = Math.min(s + guard, 总时长);
    if (留到 - 游标 > 0.1) 有声.push([游标, 留到]);
    游标 = Math.max(游标, Math.min(e - guard, 总时长));
  }
  if (总时长 - 游标 > 0.1) 有声.push([游标, 总时长]);

  if (有声.length <= 1) {
    await 跑('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-i', 入, '-c', 'copy', 出]);
    return { ok: true, 输出: 出, 原时长: +总时长.toFixed(2), 新时长: +总时长.toFixed(2), 剪掉: 0, 静音段: 静音段.length, 有声段: 有声.length, 说明: '未检出可剪静音，原样输出' };
  }

  // 4) 逐段重编码（输入级 seek 提速）
  const 临时目录 = join(dirname(出), '.cutbay_seg_' + Date.now());
  mkdirSync(临时目录, { recursive: true });
  const 段文件 = [];
  for (let i = 0; i < 有声.length; i++) {
    const [a, b] = 有声[i];
    const 段 = join(临时目录, `seg_${String(i).padStart(3, '0')}.mp4`);
    const r = await 跑('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-ss', a.toFixed(3), '-to', b.toFixed(3), '-i', 入,
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-c:a', 'aac', '-b:a', '96k', 段]);
    if (!r.ok) return { ok: false, 原因: `第 ${i + 1} 段编码失败`, 细节: r.stderr };
    段文件.push(段);
  }

  // 5) concat 拼接
  const 清单 = join(临时目录, 'list.txt');
  writeFileSync(清单, 段文件.map((s) => `file '${s.replace(/\\/g, '/')}'`).join('\n'), 'utf8');
  const 拼 = await 跑('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', 清单, '-c', 'copy', 出]);
  if (!拼.ok) return { ok: false, 原因: 'concat 拼接失败', 细节: 拼.stderr };

  // 6) 核验成品时长
  const 验 = await 跑('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', 出]);
  const 新时长 = parseFloat(验.stdout.trim()) || 0;

  try { rmSync(临时目录, { recursive: true, force: true }); } catch { /* 清理失败不影响结果 */ }

  return {
    ok: true, 输出: 出, 原时长: +总时长.toFixed(2), 新时长: +新时长.toFixed(2),
    剪掉: +(总时长 - 新时长).toFixed(2), 静音段: 静音段.length, 有声段: 有声.length,
  };
}

export default {
  name: 'dsh-cutbay',
  inject: ['webServer', 'tools'],
  apply(ctx) {
    try {
      if (!ctx || !ctx.webServer || typeof ctx.webServer.register !== 'function') {
        try { ctx?.logger?.warn?.('[cutbay] 没有 webServer，页面仍可显示但接口不可用'); } catch { /* ignore */ }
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
          if (路 === '/api/status' && 方法 === 'GET') {
            const 检 = await 自检();
            return 回JSON(res, 200, { ok: true, ...检 });
          }
          if (路 === '/api/list' && 方法 === 'GET') {
            const 目录 = 收件目录();
            try { mkdirSync(目录, { recursive: true }); } catch { /* ignore */ }
            let 项 = [];
            try {
              项 = readdirSync(目录).filter((f) => 视频扩展.test(f)).map((f) => {
                const 全 = join(目录, f);
                let 大小 = 0, mtime = 0;
                try { const st = statSync(全); 大小 = st.size; mtime = st.mtimeMs; } catch { /* ignore */ }
                return { name: f, path: 全, size: 大小, mtime };
              }).sort((a, b) => b.mtime - a.mtime);
            } catch (e) { return 回JSON(res, 500, { ok: false, 原因: '扫描收件目录失败：' + String(e.message || e) }); }
            return 回JSON(res, 200, { ok: true, 目录, 数量: 项.length, 文件: 项 });
          }
          if (路 === '/api/upload' && 方法 === 'POST') {
            let 体;
            try { 体 = await 读JSON体(req); } catch (e) { return 回JSON(res, 400, { ok: false, 原因: String(e.message || e) }); }
            if (!体 || !体.name || !体.data) return 回JSON(res, 400, { ok: false, 原因: '需要 name 与 data(base64)' });
            if (!视频扩展.test(String(体.name))) return 回JSON(res, 400, { ok: false, 原因: '只接受视频文件：' + 体.name });
            const 目录 = 收件目录();
            try { mkdirSync(目录, { recursive: true }); } catch { /* ignore */ }
            // 防重名：追加时间戳
            const 安全名 = String(体.name).replace(/[\\/:*?"<>|]/g, '_');
            const 落名 = Date.now() + '_' + 安全名;
            const 全 = join(目录, 落名);
            try {
              const buf = Buffer.from(String(体.data).replace(/^data:[^;]+;base64,/, ''), 'base64');
              writeFileSync(全, buf);
            } catch (e) { return 回JSON(res, 500, { ok: false, 原因: '写文件失败：' + String(e.message || e) }); }
            return 回JSON(res, 200, { ok: true, 路径: 全, 名称: 落名 });
          }
          if (路 === '/api/cut' && 方法 === 'POST') {
            let 体;
            try { 体 = await 读JSON体(req); } catch (e) { return 回JSON(res, 400, { ok: false, 原因: String(e.message || e) }); }
            if (!体 || typeof 体 !== 'object') return 回JSON(res, 400, { ok: false, 原因: '请求体必须是对象' });
            const 参数 = {
              thresholdDb: Number(体.thresholdDb) || -35,
              minSilence: Math.max(0.1, Number(体.minSilence) || 0.6),
              guard: Math.max(0, Number(体.guard ?? 0.15)),
            };
            if (Array.isArray(体.input)) {
              // 批处理：逐条剪，单条失败不影响其余
              if (体.input.length === 0) return 回JSON(res, 400, { ok: false, 原因: 'input 数组为空' });
              const 明细 = [];
              for (const 项 of 体.input) {
                const r = await 去气口({ ...参数, input: 项, output: undefined });
                明细.push({ input: 项, ...r });
              }
              const 成 = 明细.filter((x) => x.ok).length;
              return 回JSON(res, 成 > 0 ? 200 : 400, { ok: 成 > 0, 总数: 明细.length, 成功: 成, 失败: 明细.length - 成, 明细 });
            }
            const 结果 = await 去气口({ ...参数, input: 体.input, output: 体.output });
            return 回JSON(res, 结果.ok ? 200 : 400, 结果);
          }
          return 回JSON(res, 404, { ok: false, 原因: '未知接口：' + 路 });
        } catch (e) {
          return 回JSON(res, 500, { ok: false, 原因: String((e && e.message) || e) });
        }
      };
      if (typeof ctx.effect === 'function') {
        ctx.effect(() => ctx.webServer.register({ kind: 'prefix', path: ROUTE, handler }), 'cutbay: http 出口');
      } else {
        ctx.webServer.register({ kind: 'prefix', path: ROUTE, handler });
      }
      try { ctx.logger?.info?.('[cutbay] 已挂 HTTP 出口 ' + ROUTE); } catch { /* ignore */ }
    } catch (e) {
      try { ctx?.logger?.warn?.('[cutbay] HTTP 出口注册失败（已跳过）：' + String((e && e.message) || e)); } catch { /* ignore */ }
    }

    // ── Agent 工具：对话里发视频说"剪气口"，模型直接调这个自动剪 ──
    try {
      if (ctx && ctx.tools && typeof ctx.tools.register === 'function') {
        const dispose = ctx.tools.register({
          name: 'video_cut_silence',
          description: '剪掉口播视频里的气口/停顿/静音段：自动侦测静音→切有声段→无缝拼接导出。用户发来视频说"剪气口/去停顿/剪静音/dead air"时调用。input 传视频完整本地路径。',
          parameters: {
            type: 'object',
            properties: {
              input: { type: 'string', description: '待剪视频的完整本地路径（用户发来的视频附件路径）。' },
              thresholdDb: { type: 'number', description: '静音阈值 dB，默认 -35；越大越激进。' },
              minSilence: { type: 'number', description: '判定为停顿的最短时长（秒），默认 0.6。' },
              guard: { type: 'number', description: '每段首尾保留秒数防削字，默认 0.15。' }
            },
            required: ['input'],
            additionalProperties: false
          },
          timeoutMs: 600000,
          isConcurrencySafe: () => false,
          output: {
            schema: { type: 'object', properties: { ok: { type: 'boolean' }, 输出: { type: 'string' }, 原时长: { type: 'number' }, 新时长: { type: 'number' }, 剪掉: { type: 'number' }, 原因: { type: 'string' } }, required: ['ok'] },
            render: (_a, v) => [{ type: 'text', text: v && v.ok ? ('✓ 剪好了：' + v.输出 + '\n原 ' + v.原时长 + 's → 新 ' + v.新时长 + 's（剪掉 ' + v.剪掉 + 's）') : ('✗ 失败：' + ((v && v.原因) || '未知')) }]
          },
          execute: async (args) => {
            const a = args || {};
            return await 去气口({ input: a.input, thresholdDb: Number(a.thresholdDb) || -35, minSilence: Number(a.minSilence) || 0.6, guard: a.guard != null ? Number(a.guard) : 0.15 });
          }
        });
        if (typeof dispose === 'function') { try { ctx.effect(() => dispose, 'cutbay: 视频剪辑工具'); } catch { /* ignore */ } }
        try { ctx.logger?.info?.('[cutbay] 已注册工具 video_cut_silence'); } catch { /* ignore */ }
      }
    } catch (e) {
      try { ctx?.logger?.warn?.('[cutbay] 工具注册失败（已跳过）：' + String((e && e.message) || e)); } catch { /* ignore */ }
    }
  },
};
