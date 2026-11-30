// 模拟最小 DOM 环境，实跑 client.js 的 factory + apply，验证不抛错且结构正确
const fs = require('fs');
const path = require('path');

let captured = null;
global.window = { __ModuleLoader__: { load: (o) => { captured = o; } } };

const created = [];
function mkEl(tag) {
  const e = {
    tagName: tag, id: '', className: '', textContent: '', style: {},
    children: [], _removed: false, readyState: 0, error: null, muted: false, volume: 1, src: '',
    classList: {
      _s: new Set(),
      add(c) { this._s.add(c); },
      remove(c) { this._s.delete(c); },
      contains(c) { return this._s.has(c); }
    },
    appendChild(c) { this.children.push(c); return c; },
    setAttribute(k, v) { (this._attrs = this._attrs || {})[k] = v; },
    getAttribute(k) { return (this._attrs || {})[k] ?? null; },
    hasAttribute(k) { return !!(this._attrs && k in this._attrs); },
    removeAttribute() {},
    remove() { this._removed = true; },
    addEventListener(t, f) { (this._ev = this._ev || {})[t] = f; },
    load() {}, play() { return Promise.resolve(); }, pause() {}
  };
  created.push(e);
  return e;
}

global.document = {
  head: mkEl('head'),
  body: mkEl('body'),
  documentElement: mkEl('html'),
  createElement: mkEl,
  getElementById(id) { return created.find(x => x.id === id) || null; },
  addEventListener() {}
};
global.getComputedStyle = () => ({ getPropertyValue: () => '#07090b' });
global.Image = function () { return mkEl('img'); };
const store = {};
global.sessionStorage = {
  getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
  setItem(k, v) { store[k] = String(v); },
  removeItem(k) { delete store[k]; }
};
global.window.sessionStorage = global.sessionStorage;

const file = path.join(__dirname, 'lib', 'client.js');
const code = fs.readFileSync(file, 'utf8');
console.log('文件大小:', (code.length / 1024).toFixed(1), 'KB');

// 执行（CommonJS 下 window 已挂到 global）
eval(code);

if (!captured) { console.log('FAIL: 没有捕获到 load()'); process.exit(1); }
console.log('PASS: 捕获 load(), id =', captured.id);

const mod = captured.factory(function () {});
console.log('PASS: factory 返回, apply 类型 =', typeof mod.apply, ', inject =', JSON.stringify(mod.inject));

mod.apply();
console.log('PASS: apply() 未抛错');

const styleEl = document.getElementById('dsh-wuxia-style');
console.log('PASS: 样式节点注入 =', !!styleEl, ', CSS 长度 =', styleEl ? styleEl.textContent.length : 0);

const bg = document.getElementById('dsh-wuxia-bg');
console.log('PASS: 动态背景层插入 =', !!bg);
if (bg) {
  const bv = bg.children.find(c => c.tagName === 'video');
  console.log('      video 子节点 =', !!bv,
    ', muted =', bv ? !!bv.muted : '-',
    ', loop =', bv ? !!bv.loop : '-',
    ', data-ready =', bg.getAttribute('data-ready'));
  if (!bv || !bv.muted || !bv.loop) process.exitCode = 1;
}

const intro = document.getElementById('dsh-wuxia-intro');
console.log('PASS: 开场遮罩插入 =', !!intro);
if (intro) {
  const kinds = intro.children.map(c => c.className || c.tagName);
  console.log('      子节点:', JSON.stringify(kinds));
  const vid = intro.children.find(c => c.tagName === 'video');
  console.log('      视频元素 =', !!vid, ', src 前缀 =', vid ? String(vid.src).slice(0, 42) : '-');
}

if (styleEl) {
  const css = styleEl.textContent;
  const varCount = (css.match(/--dsw-[\w-]+\s*:/g) || []).length;
  console.log('      变量声明总数 =', varCount);
  const checks = {
    '宣纸底色': css.includes('--dsw-alias-bg-base: #ece5d6'),
    '朱砂主色': css.includes('--dsw-alias-brand-primary: #a8352a'),
    '墨色文字': css.includes('--dsw-alias-label-primary: #23201a'),
    '侧栏纸背': css.includes('--dsw-specific-sidebar-fill: #e4dcc9'),
    '侧栏半透层': css.includes('--dsw-specific-sidebar-tint: color-mix'),
    '消息气泡': css.includes('--dsw-specific-bubble: rgba(255,253,247,.72)'),
    '输入框主体': css.includes('--dsw-specific-input-major: rgba(255,253,247,.82)'),
    '菜单表面': css.includes('--dsw-menu-surface-fill'),
    '原生控件亮色': css.includes('color-scheme: light'),
    '布局层兜底': css.includes('[class*="sidebarCol"]'),
    '选择器提权': css.includes('html body[data-ds-dark-theme]'),
    '变量总量>=160': varCount >= 160,
    '宣纸渐变底': css.includes('#f0eadc'),
    '升起态': css.includes('.dsh-wx-rise video'),
    '灯光一暗': css.includes('.dsh-wx-dim'),
    '雨丝': css.includes('@keyframes dshWxRain'),
    '水墨正片叠底': css.includes('mix-blend-mode: multiply'),
    '水墨浓度变量': css.includes('--dsh-wx-ink-opacity'),
    '水墨只占右半': css.includes('mask-image: linear-gradient(to right'),
    '宋体标题': css.includes('Songti SC'),
    '图标墨化': css.includes('saturate(.34) contrast(1.12)'),
    '跳过提示': css.includes('dsh-wx-hint'),
    '动态背景浓度变量': css.includes('--dsh-wx-video-opacity'),
    '背景层选择器': css.includes('#dsh-wuxia-bg'),
    '视频兜底开关': css.includes('html.dsh-wx-novideo body::after'),
    '静态图默认隐藏': css.includes('display: none'),
    '双层遮罩': css.includes('mask-composite: intersect')
  };
  let ok = true;
  for (const k in checks) { if (!checks[k]) { ok = false; } console.log((checks[k] ? 'PASS' : 'FAIL') + ': CSS 含' + k); }
  if (!ok) process.exitCode = 1;
}

console.log('__wuxia 暴露 =', !!global.window.__wuxia);
if (global.window.__wuxia && global.window.__wuxia.status) {
  console.log('status() =', JSON.stringify(global.window.__wuxia.status()));
}

process.exit(process.exitCode || 0);
