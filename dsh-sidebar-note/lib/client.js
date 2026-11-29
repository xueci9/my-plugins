/**
 * dsh-sidebar-note 客户端 v0.4：任务中补充 · 机甲风 UI
 * 位置：主输入框工具栏「✎」→ 切角机甲面板（HUD角标/电平条/字数/发光交互）
 */
window.__ModuleLoader__.load({
  id: 'dsh-sidebar-note',
  factory: (require) => {
    try {
      const react = require('react');
      const h = react.createElement;
      const STEER = '/dsh-sidebar-note/api/steer';
      const ASR = '/dsh-local-asr/api/transcribe';
      const BUILD = 'v0.4.0';

      function ensureCss() {
        if (typeof document === 'undefined' || document.getElementById('dsn-style')) return;
        const el = document.createElement('style'); el.id = 'dsn-style';
        el.textContent = `
.dsn-btn{position:relative;display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:8px;border:1px solid transparent;background:transparent;cursor:pointer;color:var(--dsw-alias-label-secondary,#6b7280);font-size:14px}
.dsn-btn:hover{color:#3fa9ff;background:rgba(63,169,255,.10);box-shadow:0 0 10px rgba(63,169,255,.25)}
.dsn-pop{position:fixed;z-index:9600;width:392px;box-sizing:border-box;color:#cfe6ff;
  font-family:'Segoe UI','Microsoft YaHei',sans-serif;
  background:linear-gradient(180deg,rgba(9,24,48,.97),rgba(5,13,29,.99));
  border:1px solid rgba(63,169,255,.45);
  clip-path:polygon(0 12px,12px 0,calc(100% - 12px) 0,100% 12px,100% calc(100% - 12px),calc(100% - 12px) 100%,12px 100%,0 calc(100% - 12px));
  padding:16px 16px 14px;box-shadow:0 14px 44px rgba(0,0,0,.55),0 0 0 1px rgba(0,212,255,.10),inset 0 0 30px rgba(0,60,130,.25)}
.dsn-corner{position:absolute;width:10px;height:10px;border:0 solid rgba(0,212,255,.9)}
.dsn-corner.tl{top:0;left:0;border-top-width:2px;border-left-width:2px}
.dsn-corner.tr{top:0;right:0;border-top-width:2px;border-right-width:2px}
.dsn-corner.bl{bottom:0;left:0;border-bottom-width:2px;border-left-width:2px}
.dsn-corner.br{bottom:0;right:0;border-bottom-width:2px;border-right-width:2px}
.dsn-h{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}
.dsn-title{font:700 11px/1 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.16em;color:#9fd4ff;text-shadow:0 0 8px rgba(63,169,255,.5)}
.dsn-title i{display:inline-block;width:6px;height:6px;border-radius:50%;background:#37e2a0;box-shadow:0 0 6px #37e2a0;margin-right:7px;animation:dsn-pulse 2.2s infinite}
.dsn-x{background:transparent;border:0;color:#5f86b8;cursor:pointer;font-size:15px;line-height:1}
.dsn-x:hover{color:#ff6b78}
.dsn-ta{width:100%;box-sizing:border-box;min-height:86px;resize:vertical;background:rgba(4,16,36,.9);color:#d6e8ff;
  border:1px solid rgba(63,169,255,.4);border-radius:2px;padding:9px 11px;font:13px/1.6 'Segoe UI','Microsoft YaHei',sans-serif;outline:none;transition:border-color .15s,box-shadow .15s}
.dsn-ta:focus{border-color:#00d4ff;box-shadow:0 0 0 1px rgba(0,212,255,.35),0 0 14px rgba(0,212,255,.2)}
.dsn-ta::placeholder{color:#4a6d99}
.dsn-meter{display:flex;align-items:flex-end;gap:3px;height:22px;margin-top:9px;flex:1}
.dsn-meter i{width:5px;background:linear-gradient(180deg,#00d4ff,#1a7fe0);border-radius:1px;height:3px;transition:height .08s;box-shadow:0 0 4px rgba(0,212,255,.5)}
.dsn-meter.off i{background:rgba(63,169,255,.25);box-shadow:none;height:3px}
.dsn-meta{display:flex;justify-content:space-between;align-items:center;margin-top:9px;gap:10px}
.dsn-st{font:11px/1.4 'Segoe UI','Microsoft YaHei',sans-serif;color:#8fb3d9;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsn-st.err{color:#ff6b78}.dsn-st.ok{color:#37e2a0}
.dsn-count{font:10px/1 ui-monospace,Menlo,monospace;color:#4a6d99;flex:none}
.dsn-row{display:flex;gap:8px;margin-top:10px}
.dsn-mic{position:relative;width:38px;height:38px;border-radius:4px;border:1px solid rgba(63,169,255,.45);background:rgba(4,16,36,.7);color:#9fd4ff;cursor:pointer;font-size:15px;flex:none;transition:all .15s}
.dsn-mic:hover{border-color:#00d4ff;box-shadow:0 0 12px rgba(0,212,255,.35)}
.dsn-mic.rec{color:#fff;background:#e5484d;border-color:#e5484d;animation:dsn-pulse 1s infinite;box-shadow:0 0 16px rgba(229,72,77,.6)}
@keyframes dsn-pulse{0%,100%{opacity:1}50%{opacity:.55}}
.dsn-send{flex:1;height:38px;background:linear-gradient(180deg,#1a7fe0,#0b4c8f);color:#eaf6ff;border:1px solid #3fa9ff;border-radius:4px;
  font:700 13px/1 'Segoe UI','Microsoft YaHei',sans-serif;cursor:pointer;letter-spacing:.1em;transition:box-shadow .15s,filter .15s}
.dsn-send:hover{box-shadow:0 0 16px rgba(63,169,255,.55);filter:brightness(1.1)}
.dsn-send:disabled{opacity:.5;cursor:wait}
.dsn-send.ok{background:linear-gradient(180deg,#0e9e6e,#0a6e4c);border-color:#37e2a0}
.dsn-tip{font:10.5px/1.6 'Segoe UI','Microsoft YaHei',sans-serif;color:#4a6d99;margin-top:8px}
.dsn-tip b{color:#7fb6e6;font-weight:600}
`;
        document.head.appendChild(el);
      }

      async function blobB64(blob) { return new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result)); fr.onerror = no; fr.readAsDataURL(blob); }); }

      class 补充按钮 extends react.Component {
        constructor(p) { super(p); this.state = { open: false, text: '', busy: false, rec: false, st: '', stCls: '', levels: [3, 3, 3, 3, 3, 3, 3], sentOk: false }; this.toggle = this.toggle.bind(this); this.send = this.send.bind(this); this.mic = this.mic.bind(this); }
        set(st, cls) { this.setState({ st, stCls: cls || '' }); }
        toggle() { this.setState((s) => ({ open: !s.open, st: '', sentOk: false })); }
        async send() {
          const text = this.state.text.trim();
          if (!text) { this.set('先写或说点内容', 'err'); return; }
          this.setState({ busy: true }); this.set('注入中…');
          try {
            const r = await fetch(STEER, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) });
            const j = await r.json().catch(() => ({ ok: false, 原因: 'HTTP ' + r.status }));
            if (j.ok) { this.setState({ text: '', busy: false, sentOk: true }); this.set('✓ 已注入 · 我下一步就能看到', 'ok'); setTimeout(() => { try { this.setState({ open: false, sentOk: false }); } catch (e) { } }, 1200); }
            else { this.setState({ busy: false }); this.set('✗ ' + (j.原因 || '失败'), 'err'); }
          } catch (e) { this.setState({ busy: false }); this.set('✗ ' + String(e && e.message || e), 'err'); }
        }
        async mic() {
          if (this.state.rec) { try { this._mr.stop(); } catch (e) { } return; }
          this.set('请求麦克风…');
          try {
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { this.set('✗ 无麦克风接口', 'err'); return; }
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            const mr = new MediaRecorder(stream); this._mr = mr; this._chunks = [];
            mr.ondataavailable = (e) => { if (e.data && e.data.size) this._chunks.push(e.data); };
            mr.onstop = async () => {
              clearInterval(this._t); clearInterval(this._st);
              try { stream.getTracks().forEach((x) => x.stop()); } catch (e) { }
              try { this._ac && this._ac.close(); } catch (e) { }
              this.setState({ rec: false, levels: [3, 3, 3, 3, 3, 3, 3] }); this.set('识别中…');
              try {
                const blob = new Blob(this._chunks, { type: mr.mimeType || 'audio/webm' });
                if (blob.size < 2000) { this.set('✗ 录音太短', 'err'); return; }
                const b64 = await blobB64(blob);
                const r = await fetch(ASR, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ audioBase64: b64, ext: '.webm' }) });
                const j = await r.json().catch(() => ({ ok: false, 原因: 'HTTP ' + r.status }));
                if (j.ok && j.text) {
                  const cur = this.state.text ? this.state.text.replace(/\s+$/, '') + ' ' : '';
                  this.setState({ text: cur + j.text }); this.set('✓ 转写完成 · 可编辑后注入', 'ok');
                } else this.set('✗ ' + (j.原因 || '识别失败'), 'err');
              } catch (e) { this.set('✗ ' + String(e && e.message || e), 'err'); }
            };
            const AC = window.AudioContext || window.webkitAudioContext; this._ac = new AC();
            const srcN = this._ac.createMediaStreamSource(stream); const an = this._ac.createAnalyser(); an.fftSize = 1024; srcN.connect(an);
            const buf = new Uint8Array(an.fftSize);
            let elapsed = 0, inflight = false, li = 0;
            mr.start(600); this.setState({ rec: true }); this.set('● 录音中 · 再点结束');
            this._t = setInterval(() => {
              elapsed += 100;
              an.getByteTimeDomainData(buf);
              let sum = 0; for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v; }
              const rms = Math.sqrt(sum / buf.length);
              li = (li + 1) % 7;
              this.setState((s) => { const lv = s.levels.slice(); lv[li] = Math.max(3, Math.min(22, Math.round(rms * 160) + 3)); for (let k = 0; k < 7; k++) if (k !== li) lv[k] = Math.max(3, lv[k] - 2); return { levels: lv }; });
              if (elapsed > 300000) { try { mr.stop(); } catch (e) { } }
            }, 100);
            this._st = setInterval(async () => {
              if (inflight || elapsed > 20000 || !this._chunks.length) return; inflight = true;
              try {
                const blob = new Blob(this._chunks, { type: mr.mimeType || 'audio/webm' });
                if (blob.size > 3000) {
                  const b64 = await blobB64(blob);
                  const r = await fetch(ASR, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ audioBase64: b64, ext: '.webm' }) });
                  const j = await r.json().catch(() => null);
                  if (j && j.ok && j.text) { this.setState({ text: j.text }); this.set('● 实时识别中…'); }
                }
              } catch (e) { } finally { inflight = false; }
            }, 1600);
          } catch (e) {
            this.setState({ rec: false, levels: [3, 3, 3, 3, 3, 3, 3] });
            const n = e && e.name ? e.name : ''; let m = '✗ ' + (e && e.message || e);
            if (n === 'NotAllowedError' || n === 'SecurityError') m = '✗ 麦克风被拒'; else if (n === 'NotFoundError') m = '✗ 无麦克风设备';
            this.set(m, 'err');
          }
        }
        render() {
          const s = this.state;
          const chars = s.text.length;
          return h('span', null, [
            h('button', { key: 'b', type: 'button', className: 'dsn-btn', title: '任务中补充（可语音）', onClick: this.toggle }, '✎'),
            s.open ? h('div', { key: 'p', className: 'dsn-pop', style: { bottom: '118px', left: '50%', transform: 'translateX(-50%)' } }, [
              h('i', { key: 'c1', className: 'dsn-corner tl' }), h('i', { key: 'c2', className: 'dsn-corner tr' }), h('i', { key: 'c3', className: 'dsn-corner bl' }), h('i', { key: 'c4', className: 'dsn-corner br' }),
              h('div', { key: 'h', className: 'dsn-h' }, [
                h('span', { key: 't', className: 'dsn-title' }, h('i'), 'SIDEBAR FEED · 任务中补充'),
                h('button', { key: 'x', className: 'dsn-x', onClick: this.toggle }, '×'),
              ]),
              h('textarea', { key: 'ta', className: 'dsn-ta', placeholder: '任务跑着的时候，把补充 / 改需求 / 新素材路径丢进来…', value: s.text, onChange: (e) => this.setState({ text: e.target.value }) }),
              h('div', { key: 'meter', className: 'dsn-meter' + (s.rec ? '' : ' off') }, s.levels.map((v, i) => h('i', { key: i, style: { height: v + 'px' } }))),
              h('div', { key: 'meta', className: 'dsn-meta' }, [
                h('span', { key: 'st', className: 'dsn-st ' + (s.stCls || '') }, s.st || (s.rec ? '' : '待输入')),
                h('span', { key: 'c', className: 'dsn-count' }, chars + ' 字'),
              ]),
              h('div', { key: 'r', className: 'dsn-row' }, [
                h('button', { key: 'm', type: 'button', className: 'dsn-mic' + (s.rec ? ' rec' : ''), title: s.rec ? '结束录音' : '语音输入（实时转写）', onClick: this.mic }, s.rec ? '■' : '🎙'),
                h('button', { key: 's', type: 'button', className: 'dsn-send' + (s.sentOk ? ' ok' : ''), disabled: s.busy, onClick: this.send }, s.busy ? '注入中…' : (s.sentOk ? '✓ 已注入' : '⤴ 注入当前会话')),
              ]),
              h('div', { key: 'tip', className: 'dsn-tip' }, '不打断当前任务 · 注入后我在', h('b', null, '下一步'), '就能看到 · 🎙 说完点', h('b', null, '■'), '结束'),
            ]) : null,
          ]);
        }
      }

      const inject = ['slots'];
      function apply(ctx) {
        try {
          ensureCss();
          if (!ctx || !ctx.slots || typeof ctx.slots.inject !== 'function') return;
          ctx.slots.inject('conversation.input.left', function* () {
            try { yield ctx.slots.register({ name: 'conversation.input.left', id: 'sidebar-note', order: 9, label: '任务中补充' }, 补充按钮); }
            catch (e) { try { console.warn('[sidebar-note] 注册失败：', e && e.message ? e.message : e); } catch (e2) { } }
          });
          try { console.info('[sidebar-note] build ' + BUILD + ' 机甲风面板已注册'); } catch (e) { }
        } catch (e) { try { console.warn('[sidebar-note] apply 出错：', e && e.message ? e.message : e); } catch (e2) { } }
      }
      return { inject, apply };
    } catch (e) {
      try { console.warn('[sidebar-note] 客户层加载失败：', e && e.message ? e.message : e); } catch (e2) { }
      return { inject: [], apply() { } };
    }
  },
});
