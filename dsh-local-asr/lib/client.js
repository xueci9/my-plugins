/**
 * dsh-local-asr 客户端 v0.6：主输入框语音输入（无独立面板）
 * 位置：主输入框工具栏 conversation.input.activity（官方语音按钮原位）
 * 行为：点🎙 → 录音（底部浮出实时文字）→ 再点■结束 → 文字填进主输入框 → 你照常发送
 *       若会话正在跑任务，DSH 原生会把这条消息进 inbox，作为"补充对话"送达（无需额外插件）
 */
window.__ModuleLoader__.load({
  id: 'dsh-local-asr',
  factory: (require) => {
    try {
      const react = require('react');
      const h = react.createElement;
      const API = '/dsh-local-asr/api';
      const BUILD = 'v0.6.0';

      function ensureCss() {
        if (typeof document === 'undefined' || document.getElementById('lasr-style')) return;
        const el = document.createElement('style'); el.id = 'lasr-style';
        el.textContent = `
.lasr-wrap{display:inline-flex;align-items:center;gap:6px}
.lasr-mic{position:relative;display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:8px;border:1px solid transparent;background:transparent;cursor:pointer;color:var(--dsw-alias-label-secondary,#6b7280);font-size:15px;line-height:1}
.lasr-mic:hover{color:#3fa9ff;background:rgba(63,169,255,.10);box-shadow:0 0 10px rgba(63,169,255,.25)}
.lasr-mic.rec{color:#fff;background:#e5484d;border-color:#e5484d;animation:lasr-pulse 1s infinite;box-shadow:0 0 14px rgba(229,72,77,.55)}
@keyframes lasr-pulse{0%,100%{opacity:1}50%{opacity:.55}}
.lasr-live{position:fixed;z-index:9700;left:50%;transform:translateX(-50%);bottom:128px;min-width:300px;max-width:min(720px,88vw);
  box-sizing:border-box;background:linear-gradient(180deg,rgba(9,24,48,.96),rgba(5,13,29,.98));border:1px solid rgba(63,169,255,.45);
  clip-path:polygon(0 10px,10px 0,calc(100% - 10px) 0,100% 10px,100% calc(100% - 10px),calc(100% - 10px) 100%,10px 100%,0 calc(100% - 10px));
  color:#d6e8ff;font:14px/1.6 'Segoe UI','Microsoft YaHei',sans-serif;padding:10px 14px;box-shadow:0 10px 36px rgba(0,0,0,.5),inset 0 0 26px rgba(0,60,130,.22)}
.lasr-live .t{display:block;font:700 10.5px/1 ui-monospace,Menlo,monospace;letter-spacing:.14em;color:#9fd4ff;margin-bottom:5px}
.lasr-live .m{display:flex;align-items:flex-end;gap:3px;height:16px;margin-top:7px}
.lasr-live .m i{width:4px;background:linear-gradient(180deg,#00d4ff,#1a7fe0);border-radius:1px;height:3px;transition:height .08s;box-shadow:0 0 4px rgba(0,212,255,.5)}
.lasr-live .m.off i{background:rgba(63,169,255,.22);box-shadow:none;height:3px}
.lasr-live .c{float:right;font:10px/1 ui-monospace,Menlo,monospace;color:#4a6d99}
`;
        document.head.appendChild(el);
      }

      let liveEl = null;
      function liveShow(text, title, levels, off) {
        try {
          if (!liveEl) { liveEl = document.createElement('div'); liveEl.className = 'lasr-live'; document.body.appendChild(liveEl); }
          liveEl.innerHTML = '';
          const t = document.createElement('span'); t.className = 't'; t.textContent = title || '识别中…';
          const c = document.createElement('span'); c.className = 'c'; c.textContent = (text || '').length + ' 字';
          const b = document.createElement('span'); b.textContent = text || '';
          const m = document.createElement('span'); m.className = 'm' + (off ? ' off' : '');
          const lv = levels || [3, 3, 3, 3, 3, 3, 3];
          for (let i = 0; i < 7; i++) { const bar = document.createElement('i'); bar.style.height = lv[i] + 'px'; m.appendChild(bar); }
          liveEl.appendChild(t); liveEl.appendChild(c); liveEl.appendChild(b); liveEl.appendChild(m);
          liveEl.style.display = 'block';
        } catch (e) { }
      }
      function liveHide() { try { if (liveEl) liveEl.style.display = 'none'; } catch (e) { } }

      function findInput() {
        let el = document.activeElement;
        const ok = (n) => n && (n.isContentEditable || /^(textarea|input)$/i.test(n.tagName || ''));
        if (!ok(el)) el = document.querySelector('[contenteditable="true"]') || document.querySelector('textarea');
        return ok(el) ? el : null;
      }
      function insertText(text) {
        try {
          const el = findInput();
          if (!el) { try { navigator.clipboard.writeText(text); return '已复制到剪贴板'; } catch (e) { } return '未找到输入框'; }
          el.focus();
          if (el.isContentEditable) { const did = document.execCommand && document.execCommand('insertText', false, text); if (!did) { el.textContent = (el.textContent || '') + text; el.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, inputType: 'insertText' })); } }
          else { const s = el.selectionStart != null ? el.selectionStart : el.value.length, e2 = el.selectionEnd != null ? el.selectionEnd : s; el.value = el.value.slice(0, s) + text + el.value.slice(e2); el.selectionStart = el.selectionEnd = s + text.length; el.dispatchEvent(new Event('input', { bubbles: true })); }
          return '✓ 已填入输入框';
        } catch (err) { try { navigator.clipboard.writeText(text); } catch (e) { } return '插入失败，已复制'; }
      }
      async function blobB64(blob) { return new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result)); fr.onerror = no; fr.readAsDataURL(blob); }); }
      async function transcribeBlob(blob) {
        const b64 = await blobB64(blob);
        const r = await fetch(API + '/transcribe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ audioBase64: b64, ext: '.webm' }) });
        return await r.json().catch(() => ({ ok: false, 原因: 'HTTP ' + r.status }));
      }

      class MicBtn extends react.Component {
        constructor(p) { super(p); this.state = { rec: false, busy: false, st: '', levels: [3, 3, 3, 3, 3, 3, 3] }; this.onClick = this.onClick.bind(this); }
        async onClick() {
          if (this.state.busy) return;
          if (this.state.rec) { try { this._mr.stop(); } catch (e) { } return; }
          this.setState({ st: '请求麦克风…' });
          try {
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { this.setState({ st: '✗ 无麦克风接口' }); return; }
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            const mr = new MediaRecorder(stream); this._mr = mr; this._chunks = []; this._last = '';
            mr.ondataavailable = (e) => { if (e.data && e.data.size) this._chunks.push(e.data); };
            mr.onstop = async () => {
              clearInterval(this._timer); clearInterval(this._streamTimer);
              try { stream.getTracks().forEach((t) => t.stop()); } catch (e) { }
              try { this._ac && this._ac.close(); } catch (e) { }
              this.setState({ rec: false, levels: [3, 3, 3, 3, 3, 3, 3] });
              liveShow(this._last, '识别中…', null, true);
              try {
                const blob = new Blob(this._chunks, { type: mr.mimeType || 'audio/webm' });
                if (blob.size < 2000) { this.setState({ st: '✗ 录音太短' }); liveHide(); return; }
                const j = await transcribeBlob(blob);
                if (j.ok && j.text) { const msg = insertText(j.text); this.setState({ st: msg }); }
                else this.setState({ st: '✗ ' + (j.原因 || '识别失败') });
              } catch (e) { this.setState({ st: '✗ ' + String(e && e.message || e) }); }
              liveHide();
            };
            const AC = window.AudioContext || window.webkitAudioContext; this._ac = new AC();
            const src = this._ac.createMediaStreamSource(stream); const an = this._ac.createAnalyser(); an.fftSize = 1024; src.connect(an);
            const buf = new Uint8Array(an.fftSize);
            let elapsed = 0, inflight = false, li = 0;
            mr.start(600); this.setState({ rec: true, st: '● 录音中 · 再点■结束' });
            this._timer = setInterval(() => {
              elapsed += 100; an.getByteTimeDomainData(buf);
              let sum = 0; for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v; }
              const rms = Math.sqrt(sum / buf.length); li = (li + 1) % 7;
              this.setState((s) => { const lv = s.levels.slice(); lv[li] = Math.max(3, Math.min(20, Math.round(rms * 150) + 3)); for (let k = 0; k < 7; k++) if (k !== li) lv[k] = Math.max(3, lv[k] - 2); return { levels: lv }; });
              if (elapsed > 300000) { try { mr.stop(); } catch (e) { } }
            }, 100);
            this._streamTimer = setInterval(async () => {
              if (inflight || elapsed > 20000 || !this._chunks.length) return; inflight = true;
              try {
                const blob = new Blob(this._chunks, { type: mr.mimeType || 'audio/webm' });
                if (blob.size > 3000) { const j = await transcribeBlob(blob); if (j.ok && j.text) { this._last = j.text; liveShow(j.text, '● 实时识别中…', this.state.levels, false); } }
              } catch (e) { } finally { inflight = false; }
            }, 1600);
          } catch (e) {
            this.setState({ rec: false });
            const n = e && e.name ? e.name : ''; let m = '✗ ' + (e && e.message || e);
            if (n === 'NotAllowedError' || n === 'SecurityError') m = '✗ 麦克风被拒'; else if (n === 'NotFoundError') m = '✗ 无麦克风设备';
            this.setState({ st: m }); liveHide();
          }
        }
        render() {
          const s = this.state;
          return h('span', { className: 'lasr-wrap' }, [
            h('button', { key: 'b', type: 'button', className: 'lasr-mic' + (s.rec ? ' rec' : ''), title: s.st || '语音输入（本地识别·实时转写）', onClick: this.onClick }, s.busy ? '…' : (s.rec ? '■' : '🎙')),
          ]);
        }
      }

      const inject = ['slots'];
      function apply(ctx) {
        try {
          ensureCss();
          if (!ctx || !ctx.slots || typeof ctx.slots.inject !== 'function') return;
          ctx.slots.inject('conversation.input.activity', function* () {
            try { yield ctx.slots.register({ name: 'conversation.input.activity' }, MicBtn); }
            catch (e) { try { console.warn('[local-asr] mic 注册失败：', e && e.message ? e.message : e); } catch (e2) { } }
          });
          try { console.info('[local-asr] build ' + BUILD + ' 主输入框语音已注册'); } catch (e) { }
        } catch (e) { try { console.warn('[local-asr] apply 出错：', e && e.message ? e.message : e); } catch (e2) { } }
      }
      return { inject, apply };
    } catch (e) {
      try { console.warn('[local-asr] 客户层加载失败：', e && e.message ? e.message : e); } catch (e2) { }
      return { inject: [], apply() { } };
    }
  },
});
