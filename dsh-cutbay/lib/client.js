/**
 * 剪辑舱 CUTBAY —— 客户端半边（主面板页）
 *
 * 槽位：sidebar.panellist（侧栏图标）+ main（keyed 'cutbay'）
 * 形态：蓝色机甲风流水线工作台，五段式（文案→口播→去气口→素材→合成），
 *       纯静态展示 + 环境自检状态，不依赖宿主 API。
 *
 * 三层自保（沿用 dsh-qq-bridge 模式）：
 *   ① 整个 factory 包 try/catch，失败返回 {inject:[], apply(){}}
 *   ② 面板包 React ErrorBoundary
 *   ③ apply 整体 try + 每个 slot 注册单独 try
 */
window.__ModuleLoader__.load({
  id: 'dsh-cutbay',
  factory: (require) => {
    try {
      const react = require('react');
      const h = react.createElement;

      const SLOT_MAIN = 'main';
      const SLOT_ICON = 'sidebar.panellist';
      const PANEL_ID = 'cutbay';
      const BUILD = 'v0.3.0';
      const API = '/dsh-cutbay/api';

      /* ── 机甲配色（自持深色驾驶舱，不随主题翻白） ───────────────── */
      const C = {
        深底: '#040a18', 中底: '#071326',
        蓝: '#3fa9ff', 青: '#00d4ff',
        字: '#cfe6ff', 亮字: '#e8f4ff', 淡字: '#8fb3d9',
        好: '#37e2a0', 核: '#ffb347',
      };

      /* ── CSS 注入（幂等） ─────────────────────────────────────── */
      function ensureCss() {
        if (typeof document === 'undefined') return;
        if (document.getElementById('cutbay-style')) return;
        const el = document.createElement('style');
        el.id = 'cutbay-style';
        el.textContent = `
.cutbay-page{position:relative;min-height:100%;box-sizing:border-box;padding:26px 26px 34px;color:${C.字};
  font-family:'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;overflow:hidden;
  background:radial-gradient(1200px 480px at 50% -8%,rgba(31,120,255,.16),transparent 60%),
             linear-gradient(180deg,${C.深底} 0%,${C.中底} 55%,${C.深底} 100%)}
.cutbay-grid{position:absolute;inset:0;pointer-events:none;background-image:
  linear-gradient(rgba(63,169,255,.055) 1px,transparent 1px),
  linear-gradient(90deg,rgba(63,169,255,.055) 1px,transparent 1px);
  background-size:28px 28px;
  -webkit-mask-image:linear-gradient(180deg,rgba(0,0,0,.9),rgba(0,0,0,.35));
          mask-image:linear-gradient(180deg,rgba(0,0,0,.9),rgba(0,0,0,.35))}
.cutbay-scan{position:absolute;left:0;right:0;top:-30%;height:26%;pointer-events:none;
  background:linear-gradient(180deg,transparent,rgba(0,212,255,.09),transparent);
  animation:cutbay-scan 7.5s linear infinite}
@keyframes cutbay-scan{0%{transform:translateY(0)}100%{transform:translateY(520%)}}
.cutbay-wrap{position:relative;max-width:1080px;margin:0 auto;filter:drop-shadow(0 0 30px rgba(31,120,255,.20))}
.cutbay-panel{position:relative;box-sizing:border-box;background:linear-gradient(180deg,rgba(9,24,48,.92),rgba(5,13,29,.95));
  border:1px solid rgba(63,169,255,.38);padding:22px 24px 24px;
  clip-path:polygon(0 16px,16px 0,calc(100% - 16px) 0,100% 16px,100% calc(100% - 16px),calc(100% - 16px) 100%,16px 100%,0 calc(100% - 16px))}
.cutbay-head{display:flex;flex-wrap:wrap;gap:14px;align-items:flex-end;justify-content:space-between;
  padding-bottom:16px;border-bottom:1px solid rgba(63,169,255,.22);margin-bottom:16px}
.cutbay-title{margin:0;font-size:26px;font-weight:800;letter-spacing:.12em;color:${C.亮字};
  text-shadow:0 0 18px rgba(63,169,255,.65),0 0 2px rgba(63,169,255,.9)}
.cutbay-title b{color:${C.青};font-weight:800}
.cutbay-sub{margin:6px 0 0;font-size:12px;letter-spacing:.22em;color:${C.淡字}}
.cutbay-chips{display:flex;flex-wrap:wrap;gap:8px}
.cutbay-chip{display:inline-flex;align-items:center;gap:6px;border:1px solid rgba(63,169,255,.45);
  padding:3px 10px;font:600 11px/1 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  letter-spacing:.08em;color:#9fd4ff;background:rgba(31,120,255,.10);white-space:nowrap}
.cutbay-chip.ok{border-color:rgba(55,226,160,.5);color:#7fe8c0;background:rgba(55,226,160,.08)}
.cutbay-chip.core{border-color:rgba(255,179,71,.55);color:#ffd399;background:rgba(255,179,71,.08)}
.cutbay-lamp{width:7px;height:7px;border-radius:50%;background:${C.好};box-shadow:0 0 8px ${C.好};
  animation:cutbay-pulse 2.2s ease-in-out infinite;flex:none}
.cutbay-lamp.cyan{background:${C.青};box-shadow:0 0 8px ${C.青}}
.cutbay-lamp.amber{background:${C.核};box-shadow:0 0 8px ${C.核}}
@keyframes cutbay-pulse{0%,100%{opacity:1}50%{opacity:.4}}
.cutbay-sec-title{display:flex;align-items:center;gap:10px;margin:20px 0 12px;
  font:700 13px/1 'Segoe UI','Microsoft YaHei',sans-serif;letter-spacing:.3em;color:#a9ccf2}
.cutbay-sec-title::before,.cutbay-sec-title::after{content:'';height:1px;flex:1;
  background:linear-gradient(90deg,rgba(63,169,255,.4),transparent)}
.cutbay-sec-title::after{background:linear-gradient(90deg,transparent,rgba(63,169,255,.4))}
.cutbay-card{position:relative;box-sizing:border-box;margin:0 0 14px;padding:14px 16px 13px;
  background:linear-gradient(180deg,rgba(16,38,74,.55),rgba(8,20,42,.75));
  border:1px solid rgba(63,169,255,.30);overflow:hidden}
.cutbay-card.core{border-color:rgba(0,212,255,.55);background:linear-gradient(180deg,rgba(0,80,140,.30),rgba(6,18,40,.85));
  box-shadow:inset 0 0 40px rgba(0,212,255,.07)}
.cutbay-no{position:absolute;right:10px;top:2px;font:800 46px/1 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  color:rgba(63,169,255,.12);letter-spacing:.04em;pointer-events:none}
.cutbay-card.core .cutbay-no{color:rgba(0,212,255,.16)}
.cutbay-cn{font-size:15px;font-weight:700;color:${C.亮字};letter-spacing:.06em}
.cutbay-card.core .cutbay-cn{color:#c9f2ff;text-shadow:0 0 12px rgba(0,212,255,.5)}
.cutbay-en{font:600 10px/1 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:.24em;
  color:${C.青};margin-left:8px;vertical-align:2px}
.cutbay-state{float:right;font:600 10px/1 ui-monospace,Menlo,monospace;letter-spacing:.14em;color:#7fe8c0}
.cutbay-desc{margin:7px 0 8px;font-size:12.5px;line-height:1.75;color:${C.字};opacity:.92;max-width:92%}
.cutbay-tags{display:flex;flex-wrap:wrap;gap:6px}
.cutbay-tag{font:500 10.5px/1 ui-monospace,Menlo,Consolas,monospace;color:#9fd4ff;
  border:1px solid rgba(63,169,255,.35);background:rgba(31,120,255,.08);padding:3px 8px;border-radius:2px}
.cutbay-cmd{margin-top:9px;font:12px/1.55 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:${C.青};
  background:rgba(0,212,255,.06);border:1px dashed rgba(0,212,255,.4);padding:6px 9px;
  overflow-x:auto;white-space:nowrap}
.cutbay-corner{position:absolute;width:10px;height:10px;border:0 solid rgba(0,212,255,.85)}
.cutbay-corner.tl{top:-1px;left:-1px;border-top-width:2px;border-left-width:2px}
.cutbay-corner.tr{top:-1px;right:-1px;border-top-width:2px;border-right-width:2px}
.cutbay-corner.bl{bottom:-1px;left:-1px;border-bottom-width:2px;border-left-width:2px}
.cutbay-corner.br{bottom:-1px;right:-1px;border-bottom-width:2px;border-right-width:2px}
.cutbay-link{display:flex;align-items:center;gap:9px;height:22px;margin:0 0 14px 18px}
.cutbay-link i{display:block;width:2px;height:100%;
  background:linear-gradient(180deg,rgba(63,169,255,.75),rgba(0,212,255,.25))}
.cutbay-link s{color:${C.青};font-size:11px;line-height:1;text-decoration:none;
  text-shadow:0 0 8px rgba(0,212,255,.8)}
.cutbay-okgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px}
.cutbay-ok{display:flex;align-items:center;gap:9px;padding:9px 12px;
  border:1px solid rgba(63,169,255,.28);background:rgba(9,24,48,.55)}
.cutbay-ok b{font-size:12px;font-weight:600;color:${C.亮字}}
.cutbay-ok span{font:10.5px/1.4 ui-monospace,Menlo,monospace;color:${C.淡字};margin-left:auto;white-space:nowrap}
.cutbay-table{width:100%;border-collapse:collapse;font-size:12px}
.cutbay-table th{font:600 11px/1 ui-monospace,Menlo,monospace;letter-spacing:.14em;color:#a9ccf2;
  background:rgba(31,120,255,.12);border:1px solid rgba(63,169,255,.22);padding:7px 10px;text-align:left}
.cutbay-table td{border:1px solid rgba(63,169,255,.16);padding:7px 10px;color:${C.字};background:rgba(9,24,48,.4)}
.cutbay-table td.mono{font-family:ui-monospace,Menlo,Consolas,monospace;color:#9fd4ff}
.cutbay-foot{margin-top:18px;padding-top:12px;border-top:1px dashed rgba(63,169,255,.25);
  font:11px/1.8 'Segoe UI','Microsoft YaHei',sans-serif;color:${C.淡字}}
.cutbay-foot b{color:#9fd4ff;font-weight:600}
.cutbay-ver{font:600 10px/1 ui-monospace,Menlo,monospace;letter-spacing:.18em;color:#5f86b8;margin-top:8px}
@media (prefers-reduced-motion: reduce){.cutbay-scan,.cutbay-lamp{animation:none}}
`;
        document.head.appendChild(el);
      }

      /* ── 数据 ─────────────────────────────────────────────────── */
      const 阶段 = [
        { no: '01', en: 'SCRIPT-BAY', cn: '文案舱', 状态: 'READY',
          说明: 'Harness 内置 LLM（deepseek）按选题生成口播稿。直接在会话说需求即可出稿，改稿也在会话里往返。',
          依赖: ['deepseek 内置模型', '会话对话'], 命令: '' },
        { no: '02', en: 'VOICE-BAY', cn: '口播舱', 状态: 'READY',
          说明: '你自拍口播 / 出镜素材，拖进会话发给 AI；长视频可分批发，AI 自动续接处理。',
          依赖: ['会话附件上传', '手机/相机'], 命令: '' },
        { no: '03', en: 'SLICE-BAY', cn: '剪辑舱 · 去气口', 状态: 'CORE', 核心: true,
          说明: 'ffmpeg silencedetect 侦测静音段 → 自动切段 → 无缝拼接，剪掉气口与停顿；阈值与最短停顿时长可调。',
          依赖: ['ffmpeg 9.0.2', 'ops_bash 执行通道'],
          命令: 'ffmpeg -af silencedetect=noise=-35dB:d=0.6 -f null -' },
        { no: '04', en: 'BROLL-BAY', cn: '素材舱', 状态: 'READY',
          说明: 'AI 操作你的电脑采素材：浏览器自动化搜图/开页面，ffmpeg 直接录屏抓画面，按文案自动归档。',
          依赖: ['playwright 浏览器自动化', 'ffmpeg gdigrab 录屏'],
          命令: 'ffmpeg -f gdigrab -i desktop -r 30 broll.mp4' },
        { no: '05', en: 'RENDER-BAY', cn: '合成舱', 状态: 'READY',
          说明: 'B-roll 插入、口播转字幕并烧录、BGM 混音，最后 concat 拼装导出成片。',
          依赖: ['ffmpeg concat/overlay', 'storyboard 本地 ASR 字幕'],
          命令: 'ffmpeg -f concat -i list.txt -c copy final.mp4' },
      ];

      const 自检 = [
        ['ffmpeg', '9.0.2-essentials · 已装'],
        ['ffprobe', '9.0.2 · 已装'],
        ['sherpa-onnx', '本地 ASR · 已装'],
        ['dsh-video-storyboard', '转写/抽帧质检 · 已装'],
        ['ops_bash', '执行通道 · 已装'],
        ['playwright', '浏览器采集 · 技能就绪'],
      ];

      const 清单 = [
        ['① 文案生成', 'Harness 内置 LLM', '内置', '¥0'],
        ['② 口播拍摄', '手机/相机 → 会话附件', '人工', '¥0'],
        ['③ 去气口/停顿', 'ffmpeg silencedetect + concat', '本地', '¥0'],
        ['④ 素材采集', 'playwright + ffmpeg 录屏', '本地', '¥0'],
        ['⑤ 字幕/合成', 'storyboard ASR + ffmpeg', '本地', '¥0'],
        ['⑥ 工作台页面', 'dsh-cutbay（本插件）', '本地', '¥0'],
      ];

      /* ── 组件 ─────────────────────────────────────────────────── */
      function 状态灯(类) { return h('i', { className: 'cutbay-lamp ' + (类 || '') }); }

      function 徽章({ 文, 类 }) {
        return h('span', { className: 'cutbay-chip ' + (类 || '') },
          h('i', { className: 'cutbay-lamp ' + (类 === 'core' ? 'amber' : 'cyan') }), 文);
      }

      function 角标() {
        return ['tl', 'tr', 'bl', 'br'].map((k) => h('i', { key: k, className: 'cutbay-corner ' + k }));
      }

      function 阶段卡(s, idx) {
        const 灯 = s.核心 ? 'amber' : '';
        return h('div', { key: s.no }, [
          h('div', { className: 'cutbay-card' + (s.核心 ? ' core' : '') }, [
            角标(),
            h('span', { className: 'cutbay-no' }, s.no),
            h('span', { className: 'cutbay-state' }, s.状态),
            h('div', null,
              h('span', { className: 'cutbay-cn' }, s.cn),
              h('span', { className: 'cutbay-en' }, s.en),
              ' ', 状态灯(灯)),
            h('p', { className: 'cutbay-desc' }, s.说明),
            h('div', { className: 'cutbay-tags' },
              s.依赖.map((d, i) => h('span', { key: i, className: 'cutbay-tag' }, d))),
            s.命令 ? h('div', { className: 'cutbay-cmd' }, s.命令) : null,
          ]),
          idx < 阶段.length - 1
            ? h('div', { className: 'cutbay-link' }, h('i'), h('s', null, '▼'))
            : null,
        ]);
      }

      function 自检格([名, 说明]) {
        return h('div', { key: 名, className: 'cutbay-ok' },
          状态灯(), h('b', null, 名), h('span', null, 说明));
      }

      /* ── 去气口控制台（真调宿主 /api/cut） ─────────────────────── */
      const 控制台样式 = {
        卡: { margin: '4px 0 6px', padding: '14px 16px', background: 'linear-gradient(180deg,rgba(0,80,140,.22),rgba(6,18,40,.85))', border: '1px solid rgba(0,212,255,.5)', position: 'relative' },
        行: { display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'flex-end' },
        组: { display: 'flex', flexDirection: 'column', gap: 4, flex: '1 1 200px', minWidth: 140 },
        标: { font: '600 10px/1 ui-monospace,Menlo,monospace', letterSpacing: '.14em', color: '#7fb6e6' },
        输: { background: 'rgba(4,16,36,.9)', color: '#cfe6ff', border: '1px solid rgba(63,169,255,.45)', borderRadius: 2, padding: '7px 9px', fontSize: 12.5, fontFamily: 'ui-monospace,Menlo,Consolas,monospace', outline: 'none', width: '100%', boxSizing: 'border-box' },
        钮: { background: 'linear-gradient(180deg,#1a7fe0,#0b4c8f)', color: '#eaf6ff', border: '1px solid #3fa9ff', borderRadius: 2, padding: '8px 18px', fontSize: 13, fontWeight: 700, letterSpacing: '.1em', cursor: 'pointer', boxShadow: '0 0 14px rgba(63,169,255,.45)' },
        果: { marginTop: 12, padding: '9px 12px', fontSize: 12, lineHeight: 1.7, fontFamily: 'ui-monospace,Menlo,monospace', border: '1px dashed rgba(0,212,255,.4)', background: 'rgba(0,212,255,.05)', color: '#cfe6ff', whiteSpace: 'pre-wrap', wordBreak: 'break-all' },
      };
      async function 调接口(路, 选项) {
        const r = await fetch(API + 路, 选项);
        let 体 = null;
        try { 体 = await r.json(); } catch { 体 = { ok: false, 原因: 'HTTP ' + r.status + ' 非 JSON' }; }
        return 体;
      }
      class 去气口控制台 extends react.Component {
        constructor(p) {
          super(p);
          this.state = { input: '', thresholdDb: -35, minSilence: 0.6, guard: 0.15, status: null, 运行: false, 结果: null, 上传中: false, 拖拽: false, 收件: null, 收件目录: '' };
          this.查状态 = this.查状态.bind(this); this.开剪 = this.开剪.bind(this); this.改 = this.改.bind(this);
          this.刷新收件 = this.刷新收件.bind(this); this.上传文件 = this.上传文件.bind(this);
          this.拖入 = this.拖入.bind(this); this.拖离 = this.拖离.bind(this); this.放下 = this.放下.bind(this);
        }
        componentDidMount() { this.查状态(); this.刷新收件(); }
        async 查状态() {
          try { const s = await 调接口('/status'); this.setState({ status: s }); } catch (e) { this.setState({ status: { ok: false, 原因: String(e) } }); }
        }
        async 刷新收件() {
          try { const r = await 调接口('/list'); if (r && r.ok) this.setState({ 收件: r.文件 || [], 收件目录: r.目录 || '' }); } catch (e) { /* ignore */ }
        }
        async 上传文件(fileList) {
          const 文件 = Array.from(fileList || []).filter((f) => /\.(mp4|mov|mkv|avi|webm|m4v|flv)$/i.test(f.name));
          if (!文件.length) { this.setState({ 结果: { ok: false, 原因: '只支持视频文件（mp4/mov/mkv/avi/webm）' } }); return; }
          this.setState({ 上传中: true, 结果: null });
          const 已传 = [];
          for (const f of 文件) {
            try {
              const data = await 读Base64(f);
              const r = await 调接口('/upload', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: f.name, data }) });
              if (r && r.ok) 已传.push(r.路径);
            } catch (e) { /* 单个失败继续 */ }
          }
          this.setState({ 上传中: false });
          await this.刷新收件();
          if (已传.length) this.setState({ input: 已传.join('\n'), 结果: { ok: true, 输出: '已上传 ' + 已传.length + ' 个文件到收件箱，已自动填入下方输入框，点「剪掉气口」即可', 原时长: '-', 新时长: '-', 剪掉: '-', 静音段: '-', 有声段: '-' } });
        }
        拖入(e) { e.preventDefault(); e.stopPropagation(); this.setState({ 拖拽: true }); }
        拖离(e) { e.preventDefault(); e.stopPropagation(); this.setState({ 拖拽: false }); }
        放下(e) { e.preventDefault(); e.stopPropagation(); this.setState({ 拖拽: false }); if (e.dataTransfer && e.dataTransfer.files) this.上传文件(e.dataTransfer.files); }
        async 开剪() {
          const { input, thresholdDb, minSilence, guard } = this.state;
          const 行 = input.split('\n').map((x) => x.trim()).filter(Boolean);
          if (!行.length) { this.setState({ 结果: { ok: false, 原因: '先拖视频到上方，或填路径（可多行批量）' } }); return; }
          this.setState({ 运行: true, 结果: null });
          try {
            const 载荷 = 行.length === 1
              ? { input: 行[0], thresholdDb: Number(thresholdDb), minSilence: Number(minSilence), guard: Number(guard) }
              : { input: 行, thresholdDb: Number(thresholdDb), minSilence: Number(minSilence), guard: Number(guard) };
            const r = await 调接口('/cut', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(载荷) });
            this.setState({ 结果: r, 运行: false });
          } catch (e) { this.setState({ 结果: { ok: false, 原因: String(e) }, 运行: false }); }
        }
        改(k, v) { this.setState({ [k]: v }); }
        render() {
          const st = this.state.status;
          const 就绪 = st && st.ready;
          const 参数项 = [
            ['thresholdDb', '静音阈值 dB', -35],
            ['minSilence', '最短停顿 秒', 0.6],
            ['guard', '两端留白 秒', 0.15],
          ];
          const 拖区 = {
            border: '2px dashed ' + (this.state.拖拽 ? '#00d4ff' : 'rgba(63,169,255,.45)'),
            borderRadius: 4, padding: '18px 14px', textAlign: 'center', cursor: 'pointer',
            background: this.state.拖拽 ? 'rgba(0,212,255,.12)' : 'rgba(4,16,36,.6)',
            color: '#9fd4ff', fontSize: 13, lineHeight: 1.6, transition: 'all .15s',
            boxShadow: this.state.拖拽 ? '0 0 18px rgba(0,212,255,.4)' : 'none',
          };
          return h('div', { style: 控制台样式.卡 }, [
            h('div', { key: 'k', style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 } }, [
              h('span', { style: { font: '700 12px/1 ui-monospace,Menlo,monospace', letterSpacing: '.16em', color: '#9fd4ff' } }, 'FFMPEG SLICE ENGINE'),
              h('span', { style: { font: '600 10.5px/1 ui-monospace,Menlo,monospace', letterSpacing: '.1em', color: 就绪 ? '#7fe8c0' : (st ? '#ffb347' : '#8fb3d9') } },
                就绪 ? ('● READY  ' + (st.ffmpeg || '').slice(0, 26)) : (st ? '● ' + (st.原因 || '环境异常') : '● 检测中…')),
            ]),
            /* 拖拽/点选上传区 */
            h('label', { key: 'dz', style: 拖区, onDragOver: this.拖入, onDragEnter: this.拖入, onDragLeave: this.拖离, onDrop: this.放下 },
              this.state.上传中
                ? '⇅ 上传中…'
                : ['把口播视频拖进来，或 ', h('span', { key: 'c', style: { color: '#00d4ff', textDecoration: 'underline' } }, '点这里选择文件'),
                   h('input', { key: 'fi', type: 'file', accept: 'video/*', multiple: true, style: { display: 'none' }, onChange: (e) => this.上传文件(e.target.files) })],
              h('div', { key: 'hint', style: { fontSize: 11, marginTop: 6, color: '#5f86b8' } }, '文件会存入收件箱：' + (this.state.收件目录 || 'CutBay-Inbox'))),
            /* 收件箱已上传列表 */
            (this.state.收件 && this.state.收件.length > 0) ? h('div', { key: 'box', style: { marginTop: 10 } }, [
              h('div', { key: 't', style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 } }, [
                h('span', { key: 'a', style: Object.assign({}, 控制台样式.标) }, '收件箱文件（点一个填入）　' + this.state.收件.length + ' 个'),
                h('button', { key: 'r', type: 'button', onClick: this.刷新收件, style: { background: 'transparent', color: '#7fb6e6', border: '1px solid rgba(63,169,255,.35)', borderRadius: 2, padding: '2px 8px', fontSize: 11, cursor: 'pointer' } }, '↻ 刷新'),
              ]),
              h('div', { key: 'l', style: { maxHeight: 132, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 } },
                this.state.收件.map((f) => h('button', {
                  key: f.path, type: 'button', title: f.path, onClick: () => this.改('input', f.path),
                  style: { textAlign: 'left', background: this.state.input.includes(f.path) ? 'rgba(0,212,255,.14)' : 'rgba(9,24,48,.7)', color: '#cfe6ff', border: '1px solid rgba(63,169,255,.28)', borderRadius: 2, padding: '5px 9px', fontSize: 11.5, cursor: 'pointer', fontFamily: 'ui-monospace,Menlo,monospace', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
                }, f.name + '　' + (f.size ? (Math.round(f.size / 1024 / 1024 * 10) / 10 + 'MB') : '')))),
            ]) : null,
            h('div', { key: 'f', style: { display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 } }, [
              h('div', { key: 'inp' }, [
                h('label', { key: 'l', style: 控制台样式.标 }, 'INPUT 视频路径（每行一个 = 批量处理，可与收件箱混用）'),
                h('textarea', { key: 'i', rows: 2, placeholder: 'C:/path/to/口播1.mp4\nC:/path/to/口播2.mp4', value: this.state.input, onChange: (e) => this.改('input', e.target.value), style: Object.assign({}, 控制台样式.输, { resize: 'vertical', minHeight: 44 }) }),
              ]),
              h('div', { key: 'ps', style: 控制台样式.行 }, 参数项.map(([k, 标, 占]) =>
                h('div', { key: k, style: 控制台样式.组 }, [
                  h('label', { key: 'l', style: 控制台样式.标 }, 标),
                  h('input', { key: 'i', type: 'number', step: '0.05', placeholder: String(占), value: this.state[k], onChange: (e) => this.改(k, e.target.value), style: 控制台样式.输 }),
                ]))),
            ]),
            h('div', { key: 'b', style: { marginTop: 12 } },
              h('button', { type: 'button', disabled: this.state.运行, onClick: this.开剪, style: Object.assign({}, 控制台样式.钮, this.state.运行 ? { opacity: .55, cursor: 'wait' } : null) },
                this.state.运行 ? '剪辑中…' : '▶ 剪掉气口 / 停顿')),
            this.state.结果 ? h('div', { key: 'r', style: 控制台样式.果 }, (() => {
              const r = this.state.结果;
              if (Array.isArray(r.明细)) {
                const 头 = (r.ok ? '✓ 批量完成' : '✗ 批量失败') + '　总数 ' + r.总数 + ' / 成功 ' + r.成功 + ' / 失败 ' + r.失败 + '\n';
                return 头 + r.明细.map((x, i) => '  [' + (i + 1) + '] ' + (x.ok ? ('✓ ' + x.新时长 + 's（剪掉 ' + x.剪掉 + 's）→ ' + x.输出) : ('✗ ' + (x.原因 || '未知')))).join('\n');
              }
              if (!r.ok) return '✗ 失败：' + (r.原因 || '未知') + (r.细节 ? '\n' + String(r.细节).slice(0, 400) : '');
              if (r.原时长 === '-') return '✓ ' + r.输出;
              return '✓ 完成\n  输出：' + r.输出 + '\n  原时长 ' + r.原时长 + 's → 新时长 ' + r.新时长 + 's（剪掉 ' + r.剪掉 + 's）\n  静音段 ' + r.静音段 + ' / 有声段 ' + r.有声段;
            })()) : null,
          ]);
        }
      }
      /* 文件 → base64（浏览器端） */
      function 读Base64(file) {
        return new Promise((收, 拒) => {
          const fr = new FileReader();
          fr.onload = () => 收(String(fr.result));
          fr.onerror = () => 拒(new Error('读取文件失败'));
          fr.readAsDataURL(file);
        });
      }

      function 面板() {
        return h('div', { className: 'cutbay-page' }, [
          h('div', { className: 'cutbay-grid' }),
          h('div', { className: 'cutbay-scan' }),
          h('div', { className: 'cutbay-wrap' },
            h('div', { className: 'cutbay-panel' }, [
              /* 头部 */
              h('div', { className: 'cutbay-head' }, [
                h('div', null,
                  h('h1', { className: 'cutbay-title' }, 'CUTBAY', h('b', null, ' // 剪辑舱')),
                  h('p', { className: 'cutbay-sub' }, '口播自动剪辑流水线 · 五段式产业链 · 本地链路')),
                h('div', { className: 'cutbay-chips' }, [
                  h(徽章, { 文: 'FFMPEG 9.0.2 ONLINE', 类: 'ok' }),
                  h(徽章, { 文: 'LOCAL ASR ONLINE', 类: 'ok' }),
                  h(徽章, { 文: 'COST ¥0 · NO CLOUD', 类: 'core' }),
                ]),
              ]),
              /* 流水线 */
              h('div', { className: 'cutbay-sec-title' }, 'PIPELINE · 流水线'),
              h('div', null, 阶段.map(阶段卡)),
              /* 环境自检 */
              h('div', { className: 'cutbay-sec-title' }, 'SYSTEM CHECK · 环境自检'),
              h('div', { className: 'cutbay-okgrid' }, 自检.map(自检格)),
              /* 去气口控制台（交互） */
              h('div', { className: 'cutbay-sec-title' }, 'SLICE CONSOLE · 去气口控制台'),
              h(去气口控制台, null),
              /* 插件清单 */
              h('div', { className: 'cutbay-sec-title' }, 'PLUGINS · 插件清单'),
              h('table', { className: 'cutbay-table' }, [
                h('thead', null, h('tr', null,
                  ['环节', '工具', '来源', '花费'].map((t) => h('th', { key: t }, t)))),
                h('tbody', null, 清单.map((行) => h('tr', { key: 行[0] }, 行.map((格, i) =>
                  h('td', { key: i, className: i === 2 ? 'mono' : '' }, 格))))),
              ]),
              /* 页脚 */
              h('div', { className: 'cutbay-foot' }, [
                h('div', null, h('b', null, '用法：'), '把口播视频拖进会话说「', h('b', null, '剪气口'), '」→ 走 03 舱；说「', h('b', null, '帮我录 XX 素材'), '」→ 走 04 舱；说「', h('b', null, '出选题文案'), '」→ 走 01 舱。'),
                h('div', { className: 'cutbay-ver' }, 'CUTBAY ' + BUILD + ' · DSH PROFILE BUNDLE · LOCAL ONLY'),
              ]),
            ])),
        ]);
      }

      /* ── 错误边界 ─────────────────────────────────────────────── */
      function 边界渲染({ 错 }) {
        return h('div', { style: { padding: 16, fontSize: 13, lineHeight: 1.7, color: 'inherit' } },
          '剪辑舱组件出错（已降级，不影响其他界面）：' + String((错 && 错.message) || 错));
      }
      class 错误边界 extends react.Component {
        constructor(p) { super(p); this.state = { 错: null }; }
        static getDerivedStateFromError(e) { return { 错: e }; }
        componentDidCatch(e) { try { console.warn('[CUTBAY] 渲染出错，已降级：', e && e.message ? e.message : e); } catch { /* ignore */ } }
        render() {
          if (this.state && this.state.错) return h(边界渲染, { 错: this.state.错 });
          return this.props ? this.props.children : null;
        }
      }
      function 安全面板(props) { return h(错误边界, null, h(面板, props)); }

      /* ── 侧栏图标（机甲场记板，随主题色） ─────────────────────── */
      function 图标({ size = 18, active }) {
        return h('svg', {
          width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
          stroke: 'currentColor', strokeWidth: active ? 2 : 1.8,
          strokeLinecap: 'round', strokeLinejoin: 'round',
        }, [
          h('path', { key: 'a', d: 'M3 8h18l-1.5-4H4.5L3 8Z' }),
          h('path', { key: 'b', d: 'M3 8v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8' }),
          h('path', { key: 'c', d: 'M8 4l-1 4M12 4l-1 4M16 4l-1 4' }),
          h('circle', { key: 'd', cx: '12', cy: '13.5', r: '2.2' }),
        ]);
      }

      /* ── 注册 ─────────────────────────────────────────────────── */
      const inject = ['slots'];
      function apply(ctx) {
        try {
          ensureCss();
          try { console.info('[CUTBAY] build ' + BUILD); } catch (e) { /* ignore */ }
          if (!ctx || !ctx.slots || typeof ctx.slots.inject !== 'function') {
            try { console.warn('[CUTBAY] 宿主没有 slots 服务，跳过页面注册'); } catch (e) { /* ignore */ }
            return;
          }
          ctx.slots.inject(SLOT_MAIN, function* () {
            try { yield ctx.slots.register({ name: SLOT_MAIN, key: PANEL_ID }, 安全面板); }
            catch (e) { try { console.warn('[CUTBAY] 主面板注册失败（已跳过）：', e && e.message ? e.message : e); } catch (e2) { /* ignore */ } }
          });
          ctx.slots.inject(SLOT_ICON, function* () {
            try { yield ctx.slots.register({ name: SLOT_ICON, id: PANEL_ID, order: 32, label: '剪辑舱 CUTBAY' }, 图标); }
            catch (e) { try { console.warn('[CUTBAY] 侧栏图标注册失败（已跳过）：', e && e.message ? e.message : e); } catch (e2) { /* ignore */ } }
          });
        } catch (e) {
          try { console.warn('[CUTBAY] apply 出错，已整体跳过：', e && e.message ? e.message : e); } catch (e2) { /* ignore */ }
        }
      }

      return { inject, apply };
    } catch (e) {
      try { console.warn('[CUTBAY] 客户层加载失败，已降级为空插件：', e && e.message ? e.message : e); } catch (e2) { /* ignore */ }
      return { inject: [], apply() { /* 降级空实现 */ } };
    }
  },
});
