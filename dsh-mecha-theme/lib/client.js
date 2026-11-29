/**
 * dsh-mecha-theme —— 全局机甲风主题 v0.2.0（修正版）
 *
 * 关键修正：DSH 的主题变量定义在 `body` / `body[data-ds-dark-theme]` 上，
 * 不是 :root。旧版覆盖 :root 全部落空。本版：
 *   ① CSS 覆盖 on `html, body, body[data-ds-dark-theme]`（选择器命中真实定义处）
 *   ② JS 强制给 body/html 加 data-ds-dark-theme，让组件走深色分支
 *   ③ 覆盖全部主要 alias 变量（背景/层/边框/文字/品牌/侧栏/交互）
 */
window.__ModuleLoader__.load({
  id: 'dsh-mecha-theme',
  factory: (require) => {
    try {
      const BUILD = 'v0.2.0';
      const STYLE_ID = 'dsh-mecha-theme-style';

      function css() {
        return `
/* ═══ dsh-mecha-theme ${BUILD} —— 命中 body / body[data-ds-dark-theme] ═══ */
html, body, body[data-ds-dark-theme], body[data-ds-light-theme], .dsw-theme-dark, .dsw-theme-light {
  --dsw-alias-bg-base: #040a18 !important;
  --dsw-alias-bg-document-preview: #071326 !important;
  --dsw-alias-bg-elevated: #0a1c38 !important;
  --dsw-alias-bg-l1: #071326 !important;
  --dsw-alias-bg-l2: #0a1c38 !important;
  --dsw-alias-bg-layer-1: #071326 !important;
  --dsw-alias-bg-layer-2: #0a1c38 !important;
  --dsw-alias-bg-layer-3: #0d2347 !important;
  --dsw-alias-bg-layer-4: #10305c !important;
  --dsw-alias-bg-module-platform: #081428 !important;
  --dsw-alias-bg-overlay: #0b1f3d !important;
  --dsw-alias-bg-skeleton: #0a1c38 !important;
  --dsw-alias-border-l1: rgba(63,169,255,0.18) !important;
  --dsw-alias-border-l2: rgba(63,169,255,0.30) !important;
  --dsw-alias-border-l3: rgba(63,169,255,0.42) !important;
  --dsw-alias-border-l4: rgba(63,169,255,0.55) !important;
  --dsw-alias-border-selected: #00d4ff !important;
  --dsw-alias-brand-primary: #3fa9ff !important;
  --dsw-alias-brand-text: #7fd0ff !important;
  --dsw-alias-label-primary: #d6e8ff !important;
  --dsw-alias-label-primary-bluish: #d6e8ff !important;
  --dsw-alias-label-primary-inverted: #040a18 !important;
  --dsw-alias-label-secondary: #8fb3d9 !important;
  --dsw-alias-label-tertiary: #6f93bd !important;
  --dsw-alias-label-caption: #5f86b8 !important;
  --dsw-alias-label-dimmed: #4a6d99 !important;
  --dsw-alias-label-quaternary: #4a6d99 !important;
  --dsw-alias-card-fill: #08122a !important;
  --dsw-alias-card-fill-hover: #0d203f !important;
  --dsw-alias-card-tile-fill: #08122a !important;
  --dsw-alias-settings-card-fill: #08162e !important;
  --dsw-alias-settings-card-stroke: rgba(63,169,255,0.28) !important;
  --dsw-alias-interactive-bg-hover: rgba(63,169,255,0.12) !important;
  --dsw-alias-interactive-bg-active: rgba(0,212,255,0.20) !important;
  --dsw-alias-separator-primary: rgba(63,169,255,0.20) !important;
  --dsw-alias-fill-l1: #0a1c38 !important;
  --dsw-alias-fill-l2: #0d2347 !important;
  --dsw-alias-scrollbar-bg-l1: #040a18 !important;
  --dsw-alias-scrollbar-hover-l1: #1a4a7a !important;
  --dsw-alias-tooltip-bg: #0b1f3d !important;
  --dsw-alias-tooltip-label: #d6e8ff !important;
  --dsw-alias-toast-bg: #0b1f3d !important;
  --dsw-alias-menu-group-header-fill: #071326 !important;
  --dsw-alias-menu-icon: #8fb3d9 !important;
  --dsw-alias-link: #00d4ff !important;
  --dsw-alias-state-business-primary: #3fa9ff !important;
  --dsw-alias-state-done-primary: #37e2a0 !important;
  --dsw-alias-state-success-primary: #37e2a0 !important;
  --dsw-alias-state-warn-primary: #ffb347 !important;
  --dsw-alias-state-warn-label: #ffb347 !important;
  --dsw-alias-state-error-primary: #ff5d6c !important;
  --dsw-alias-state-idle-primary: #5f86b8 !important;
  --dsw-alias-button-primary-fill: #1a7fe0 !important;
  --dsw-alias-button-primary-hover: #3fa9ff !important;
  --dsw-alias-hovercard-bg: #0b1f3d !important;
  --dsw-alias-markdown-inline-code: rgba(0,212,255,0.12) !important;
  --dsw-alias-markdown-code-block: #061024 !important;
  --dsw-specific-sidebar-fill: #050f22 !important;
}

/* 底噪：深蓝驾驶舱 + 网格 + 顶部冷光 */
html, body, body[data-ds-dark-theme] {
  background:
    radial-gradient(1200px 500px at 50% -10%, rgba(31,120,255,0.10), transparent 60%),
    linear-gradient(180deg, #040a18 0%, #071326 60%, #040a18 100%) !important;
  color: #d6e8ff !important;
}
body::before {
  content: ''; position: fixed; inset: 0; pointer-events: none; z-index: 0;
  background-image:
    linear-gradient(rgba(63,169,255,0.045) 1px, transparent 1px),
    linear-gradient(90deg, rgba(63,169,255,0.045) 1px, transparent 1px);
  background-size: 30px 30px;
  -webkit-mask-image: linear-gradient(180deg, rgba(0,0,0,.8), rgba(0,0,0,.15));
          mask-image: linear-gradient(180deg, rgba(0,0,0,.8), rgba(0,0,0,.15));
}
/* 输入/按钮/滚动条机甲化 */
input, textarea, select { background: #0a1c38 !important; color: #d6e8ff !important; border-color: rgba(63,169,255,0.30) !important; }
input:focus, textarea:focus { border-color: #00d4ff !important; box-shadow: 0 0 0 1px rgba(0,212,255,0.4) !important; }
button:hover { border-color: #3fa9ff !important; box-shadow: 0 0 12px rgba(63,169,255,0.30); }
*::-webkit-scrollbar { width: 9px; height: 9px; }
*::-webkit-scrollbar-track { background: #040a18; }
*::-webkit-scrollbar-thumb { background: linear-gradient(180deg, rgba(63,169,255,.5), rgba(0,212,255,.32)); border-radius: 2px; border: 2px solid #040a18; }
a { color: #00d4ff; }
@media (prefers-reduced-motion: reduce) { * { animation-duration: .001ms !important; } }
`;
      }

      function forceDark() {
        try {
          if (typeof document === 'undefined') return;
          document.documentElement.setAttribute('data-ds-dark-theme', '');
          if (document.body) document.body.setAttribute('data-ds-dark-theme', '');
        } catch (e) { /* ignore */ }
      }

      function ensureCss() {
        if (typeof document === 'undefined') return;
        if (document.getElementById(STYLE_ID)) return;
        const el = document.createElement('style');
        el.id = STYLE_ID;
        el.textContent = css();
        document.head.appendChild(el);
      }

      function apply() {
        try {
          ensureCss();
          forceDark();
          // 应用可能在稍后重置属性，短时内多次补挂
          if (typeof setTimeout === 'function') { setTimeout(forceDark, 300); setTimeout(forceDark, 1500); setTimeout(forceDark, 4000); }
          try {
            window.__mechaTheme = {
              build: BUILD, applied: true,
              status: function () {
                const s = getComputedStyle(document.body || document.documentElement);
                return {
                  build: BUILD,
                  styleTag: !!document.getElementById(STYLE_ID),
                  darkAttr: !!(document.body && document.body.hasAttribute('data-ds-dark-theme')),
                  bgBase: s.getPropertyValue('--dsw-alias-bg-base').trim(),
                  label: s.getPropertyValue('--dsw-alias-label-primary').trim(),
                  brand: s.getPropertyValue('--dsw-alias-brand-primary').trim(),
                };
              },
            };
          } catch (e) { /* ignore */ }
          try { console.info('[mecha-theme] ' + BUILD + ' 已注入（控制台 __mechaTheme.status() 查看）'); } catch (e) { /* ignore */ }
        } catch (e) {
          try { console.warn('[mecha-theme] 注入失败：', e && e.message ? e.message : e); } catch (e2) { /* ignore */ }
        }
      }

      return { inject: [], apply };
    } catch (e) {
      try { console.warn('[mecha-theme] 加载失败：', e && e.message ? e.message : e); } catch (e2) { /* ignore */ }
      return { inject: [], apply() {} };
    }
  },
});
