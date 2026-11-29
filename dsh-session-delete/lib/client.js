/**
 * dsh-session-delete 客户端：在会话三点菜单加「删除对话」。
 * 点它 → 二次确认弹窗 → 调宿主 /api/delete（先备份再真删）→ 归档当前会话让 UI 立即移除。
 * 用官方 contextMenus 服务注册，和内置「归档」等菜单项并列；自动拿到 target.sessionId。
 */
window.__ModuleLoader__.load({
  id: 'dsh-session-delete',
  factory: (require) => {
    try {
      const react = require('react');
      const h = react.createElement;
      const API = '/dsh-session-delete/api/delete';
      const BUILD = 'v1.0.0';

      // ---------- 垃圾桶图标（供 contextMenu.icon 槽按 key 取用）----------
      function TrashIcon(props) {
        const size = (props && props.icon && props.icon.size) || 16;
        return h('svg', {
          width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
          stroke: 'currentColor', 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
          'aria-hidden': 'true',
        }, [
          h('polyline', { key: 'p', points: '3 6 5 6 21 6' }),
          h('path', { key: 'd', d: 'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6' }),
          h('path', { key: 'h', d: 'M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2' }),
        ]);
      }

      // ---------- 主题化确认弹窗（portal 到 body，Esc 关闭，无外部 UI 依赖）----------
      let reactDom = null;
      try { reactDom = require('react-dom'); } catch (e) { reactDom = null; }
      let reactDomClient = null;
      try { reactDomClient = require('react-dom/client'); } catch (e) { reactDomClient = null; }

      function ensureCss() {
        if (typeof document === 'undefined' || document.getElementById('dsd-style')) return;
        const el = document.createElement('style');
        el.id = 'dsd-style';
        el.textContent = `
.dsd-mask{position:fixed;inset:0;z-index:10050;display:flex;align-items:center;justify-content:center;
  background:rgba(0,0,0,.5);font-family:'Segoe UI','Microsoft YaHei',sans-serif}
.dsd-box{width:min(420px,90vw);box-sizing:border-box;padding:22px 24px 18px;border-radius:12px;
  background:var(--dsw-alias-surface-raised,#1e1e24);color:var(--dsw-alias-text-primary,#e8e8ec);
  border:1px solid var(--dsw-alias-border-strong,#44444d);
  box-shadow:0 20px 60px rgba(0,0,0,.55)}
.dsd-title{display:flex;align-items:center;gap:9px;font-size:16px;font-weight:600;margin:0 0 12px}
.dsd-title svg{color:var(--dsw-alias-text-danger,#e5484d)}
.dsd-msg{font-size:13px;line-height:1.65;color:var(--dsw-alias-text-secondary,#b8b8c0);margin:0 0 8px}
.dsd-name{display:block;margin:6px 0 10px;padding:9px 12px;border-radius:7px;font-size:13px;
  background:var(--dsw-alias-surface-sunken,#15151a);border:1px solid var(--dsw-alias-border,#33333b);
  color:var(--dsw-alias-text-primary,#e8e8ec);word-break:break-all}
.dsd-hint{font-size:11.5px;line-height:1.6;color:var(--dsw-alias-text-tertiary,#8a8a94);margin:10px 0 0}
.dsd-row{display:flex;justify-content:flex-end;gap:10px;margin-top:18px}
.dsd-btn{min-width:78px;height:34px;padding:0 15px;border-radius:7px;font-size:13px;cursor:pointer;
  border:1px solid var(--dsw-alias-border-strong,#44444d);background:transparent;
  color:var(--dsw-alias-text-primary,#e8e8ec);transition:filter .15s,background .15s}
.dsd-btn:hover{filter:brightness(1.15)}
.dsd-btn.danger{background:var(--dsw-alias-surface-danger,#c62f38);border-color:var(--dsw-alias-surface-danger,#c62f38);color:var(--dsw-alias-text-on-danger,#fff);font-weight:600}
.dsd-btn:disabled{opacity:.55;cursor:wait}
`;
        document.head.appendChild(el);
      }

      // 用原生 DOM 弹窗（不依赖 React 版本/端口，最稳）；返回 Promise<boolean>
      function confirmDelete(title, onConfirm) {
        ensureCss();
        return new Promise((resolve) => {
          let settled = false;
          let busy = false;
          const opener = (typeof document !== 'undefined' && document.activeElement) ? document.activeElement : null;
          const done = (v) => {
            if (settled || busy) return; // 删除进行中禁止关闭，避免"以为取消实则已删"
            settled = true;
            document.removeEventListener('keydown', onKey);
            mask.remove();
            try { if (opener && typeof opener.focus === 'function') opener.focus(); } catch (e) { /* ignore */ }
            resolve(v);
          };
          const mask = document.createElement('div');
          mask.className = 'dsd-mask';
          mask.innerHTML =
            '<div class="dsd-box" role="dialog" aria-modal="true" aria-label="删除对话确认">' +
            '<div class="dsd-title"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path></svg>删除对话</div>' +
            '<p class="dsd-msg">确定要删除这条对话吗？</p>' +
            '<span class="dsd-name"></span>' +
            '<p class="dsd-hint">会话正文会先备份到 ~/.dsh/_trash/（可恢复），再从列表和磁盘移除。重启 DSH 后彻底生效。</p>' +
            '<p class="dsd-err" role="alert" style="display:none;color:var(--dsw-alias-text-danger,#ff6b78);font-size:12px;margin-top:10px"></p>' +

            '<div class="dsd-row"><button type="button" class="dsd-btn" data-act="cancel">取消</button>' +
            '<button type="button" class="dsd-btn danger" data-act="ok">删除</button></div>' +
            '</div>';
          const nameEl = mask.querySelector('.dsd-name');
          if (nameEl) nameEl.textContent = title || '(无标题对话)';
          const cancelBtn = mask.querySelector('[data-act="cancel"]');
          const okBtn = mask.querySelector('[data-act="ok"]');
          const errEl = mask.querySelector('.dsd-err');
          cancelBtn.addEventListener('click', () => done(false));
          okBtn.addEventListener('click', async () => {
            busy = true; // 删除期间锁定弹窗
            okBtn.disabled = true; cancelBtn.disabled = true;
            okBtn.textContent = '删除中…';
            let result = { ok: false, reason: '' };
            try { result = await onConfirm(); } catch (e) { result = { ok: false, reason: String((e && e.message) || e) }; }
            busy = false;
            if (result.ok) { done(true); }
            else {
              if (errEl) { errEl.textContent = '删除失败：' + (result.reason || '未知错误'); errEl.style.display = 'block'; }
              okBtn.disabled = false; cancelBtn.disabled = false; okBtn.textContent = '重试删除';
            }
          });
          const onKey = (e) => {
            if (e.key === 'Escape') done(false);
            if (e.key === 'Tab') { // 焦点陷阱：仅在两个按钮间循环
              const focusables = [cancelBtn, okBtn];
              const cur = focusables.indexOf(document.activeElement);
              if (cur >= 0) { e.preventDefault(); focusables[(cur + (e.shiftKey ? -1 : 1) + focusables.length) % focusables.length].focus(); }
            }
          };
          document.addEventListener('keydown', onKey);
          mask.addEventListener('mousedown', (e) => { if (e.target === mask) done(false); });
          document.body.appendChild(mask);
          setTimeout(() => { try { cancelBtn.focus(); } catch (e) { /* ignore */ } }, 0);
        });
      }

      function apply(ctx) {
        try {
          if (!ctx || !ctx.contextMenus || typeof ctx.contextMenus.register !== 'function') {
            try { console.warn('[session-delete] 无 contextMenus 服务，菜单项未注册'); } catch (e) { /* ignore */ }
            return;
          }
          // 注册菜单项（跟内置项并列；order 650 在归档 600 之后）
          ctx.effect(() => ctx.contextMenus.register({
            id: 'session.delete',
            target: 'session',
            order: 650,
            resolve: (target) => {
              // 官方 registry.ts 传入的是解包后的 target.value = { sessionId, displayTitle }，没有 kind 字段
              if (!target || !target.sessionId) return [];
              const sid = target.sessionId;
              const title = target.displayTitle || target.sessionId;
              return [{
                id: 'delete',
                label: '删除对话',
                icon: { key: 'dsh-session-delete.trash' },
                separatorBefore: true,
                danger: true,
                run: () => {
                  confirmDelete(title, async () => {
                    // 顺序关键：DSH 无官方 deleteSession API，列表由运行时内存状态驱动。
                    // ① 先调官方 archiveSession —— 它走 setState 同步内存+UI，让这条对话立即从列表消失。
                    //    必须在删正文之前调（archiveSession 内部 sessionKnown 会校验会话仍存在）。
                    // ② 归档成功后再调宿主删磁盘（备份+正文+缓存），保证"删了就看不见"。
                    let archived = false;
                    try {
                      if (ctx.workspaces && typeof ctx.workspaces.archiveSession === 'function') {
                        await ctx.workspaces.archiveSession(sid, { stopActivity: true });
                        archived = true;
                      } else if (ctx.remote && ctx.remote.workspace && typeof ctx.remote.workspace.archiveSession === 'function') {
                        await ctx.remote.workspace.archiveSession({ sessionId: sid, stopActivity: true });
                        archived = true;
                      }
                    } catch (e) {
                      // 已归档的会话 archiveSession 会直接 return（幂等），这里多为"会话不在主列表"的边缘情况
                      try { console.warn('[session-delete] archive 失败（继续删磁盘）：', String((e && e.message) || e)); } catch (e2) { /* ignore */ }
                    }

                    // ② 调宿主：备份 + 删正文 + 清缓存（后端仍会清注册表 sessionIds，重启后归档空壳也消失）
                    let r, j;
                    try {
                      r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId: sid }) });
                      j = await r.json().catch(() => ({ ok: false, reason: 'HTTP ' + r.status }));
                    } catch (e) {
                      const reason = String((e && e.message) || e);
                      try { ctx.contextMenus.notify('删除失败：' + reason, false); } catch (e2) { /* ignore */ }
                      return { ok: false, reason };
                    }
                    if (!j.ok) {
                      // 磁盘删失败：尝试取消归档，把会话恢复回主列表（避免"看不见但没删"）
                      if (archived) {
                        try {
                          if (ctx.workspaces && typeof ctx.workspaces.unarchiveSession === 'function') await ctx.workspaces.unarchiveSession(sid);
                          else if (ctx.remote && ctx.remote.workspace && typeof ctx.remote.workspace.unarchiveSession === 'function') await ctx.remote.workspace.unarchiveSession({ sessionId: sid });
                        } catch (e2) { /* ignore */ }
                      }
                      const reason = j.reason || ('HTTP ' + r.status);
                      try { ctx.contextMenus.notify('删除失败：' + reason, false); } catch (e3) { /* ignore */ }
                      return { ok: false, reason };
                    }
                    const backup = j.backup ? (' · 备份：' + j.backup) : '';
                    const tail = archived ? ' · 已从列表移除' : ' · 重启 DSH 后从列表消失';
                    try { ctx.contextMenus.notify('已删除' + backup + tail, true); } catch (e2) { /* ignore */ }
                    return { ok: true };
                  });
                },
              }];
            },
          }), 'session-delete: menu');

          // 注册图标
          if (ctx.slots && typeof ctx.slots.inject === 'function' && typeof ctx.slots.register === 'function') {
            ctx.effect(() => ctx.slots.inject('contextMenu.icon', () => {
              try { return ctx.slots.register({ name: 'contextMenu.icon', key: 'dsh-session-delete.trash' }, TrashIcon); }
              catch (e) { return undefined; }
            }), 'session-delete: icon');
          }
          try { console.info('[session-delete] build ' + BUILD + ' 菜单项已注册'); } catch (e) { /* ignore */ }
        } catch (e) {
          try { console.warn('[session-delete] apply 出错：' + String((e && e.message) || e)); } catch (e2) { /* ignore */ }
        }
      }
      return { inject: ['contextMenus', 'slots', 'workspaces'], apply };
    } catch (e) {
      try { console.warn('[session-delete] 客户层加载失败：' + String((e && e.message) || e)); } catch (e2) { /* ignore */ }
      return { inject: [], apply() { } };
    }
  },
});
