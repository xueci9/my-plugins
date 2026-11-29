/**
 * dsh-video-preview 客户端：在右侧文档预览面板内嵌 <video> 播放本机视频。
 * 用官方 documentPreviews 扩展点注册 mp4/webm/mov，渲染组件用 host HTTP 流（支持拖动进度）。
 */
window.__ModuleLoader__.load({
  id: 'dsh-video-preview',
  factory: (require) => {
    try {
      const react = require('react');
      const h = react.createElement;
      const { useEffect, useMemo, useRef, useState } = react;
      const STREAM = '/dsh-video-preview/api/stream';
      const ID = 'dsh-video-preview';
      const BUILD = 'v1.0.0';

      const VIDEO_EXT = ['mp4', 'webm', 'mov', 'm4v', 'ogv', 'mkv'];

      // 严格对齐官方 file-address grammar：
      //   dsh-resource://file/session/<sessionId>/<path...>
      //   dsh-resource://file/absolute/<path>（Windows 盘符段如 C:）
      // 返回 { sessionId?, path }；无法解析返回 null。
      const FILE_PREFIX = 'dsh-resource://file/';
      function isDriveSegment(seg) { return typeof seg === 'string' && /^[A-Za-z]:$/.test(seg); }
      function parseFileAddress(address) {
        try {
          if (typeof address !== 'string' || !address.startsWith(FILE_PREFIX)) return null;
          const end = address.search(/[?#]/);
          const body = address.slice(FILE_PREFIX.length, end === -1 ? undefined : end);
          const parts = body.split('/');
          const scope = parts[0];
          const rest = parts.slice(1);
          if (scope === 'session') {
            const id = rest[0];
            const segments = rest.slice(1);
            if (!id || segments.length === 0) return null;
            return { sessionId: decodeURIComponent(id), path: segments.map(decodeURIComponent).join('/') };
          }
          if (scope === 'absolute') {
            const unc = rest[0] === '' && rest.length > 1;
            const segments = (unc ? rest.slice(1) : rest).map(decodeURIComponent);
            if (segments.length === 0 || segments[0] === '') return null;
            const p = unc ? ('//' + segments.join('/')) : (isDriveSegment(segments[0]) ? segments.join('/') : '/' + segments.join('/'));
            return { path: p };
          }
          return null;
        } catch (e) { return null; }
      }

      function ensureCss() {
        if (typeof document === 'undefined' || document.getElementById('dvp-style')) return;
        const el = document.createElement('style');
        el.id = 'dvp-style';
        el.textContent = `
.dvp-wrap{display:flex;flex-direction:column;gap:8px;width:100%;height:100%;box-sizing:border-box;padding:8px}
.dvp-video{width:100%;max-height:100%;background:#000;border-radius:6px;outline:none}
.dvp-status{padding:16px;font-size:13px;line-height:1.6;color:var(--dsw-alias-text-secondary,#b8b8c0)}
.dvp-err{color:var(--dsw-alias-text-danger,#ff6b78)}
`;
        document.head.appendChild(el);
      }

      // 视频渲染组件：loading:'renderer' 模式。组件立即报告"已就绪"，
      // 视频由浏览器对 host 流路由发 Range 请求流式加载（不经过字节管道、不占内存）。
      function VideoBody(props) {
        ensureCss();
        const content = props && props.content;
        const request = content && content.kind === 'renderer' ? content : undefined;
        const resourceAddress = props && props.resourceAddress;
        const parsed = useMemo(() => parseFileAddress(resourceAddress), [resourceAddress]);
        const videoRef = useRef(null);
        const [err, setErr] = useState('');

        const sid = parsed && parsed.sessionId;
        const filePath = parsed && parsed.path;
        const src = useMemo(() => {
          if (!filePath) return '';
          const q = new URLSearchParams();
          q.set('path', filePath);
          if (sid) q.set('session', sid);
          return STREAM + '?' + q.toString();
        }, [filePath, sid]);

        // 报告渲染器就绪（renderer 协议要求）；把视频流地址作为"源版本"。
        useEffect(() => {
          if (!request) return;
          if (src) { try { request.loaded(src); } catch (e) { /* ignore */ } }
          else { try { request.failed(); } catch (e) { /* ignore */ } }
        }, [request, src]);

        useEffect(() => {
          setErr('');
          const v = videoRef.current;
          if (!v) return;
          const onError = () => { setErr('视频加载失败：文件不可读或格式不受浏览器支持'); };
          v.addEventListener('error', onError);
          return () => { v.removeEventListener('error', onError); try { v.pause(); } catch (e) {} };
        }, [src]);

        if (!src) return h('p', { className: 'dvp-status dvp-err', role: 'alert' }, '无法解析视频地址');
        return h('div', { className: 'dvp-wrap' }, [
          h('video', {
            key: src,
            ref: videoRef,
            className: 'dvp-video',
            src,
            controls: true,
            preload: 'metadata',
            playsInline: true,
          }),
          err ? h('p', { className: 'dvp-status dvp-err', role: 'alert' }, err) : null,
        ]);
      }

      function apply(ctx) {
        try {
          if (!ctx || !ctx.documentPreviews || typeof ctx.documentPreviews.register !== 'function') {
            try { console.warn('[video-preview] 无 documentPreviews 服务，预览未注册'); } catch (e) { /* ignore */ }
            return;
          }
          // 1) 注册预览元数据（extension 档，专用后缀优先于 text 兜底）
          ctx.effect(() => ctx.documentPreviews.register({
            id: ID,
            extensions: VIDEO_EXT,
            binaryExtensions: VIDEO_EXT,
            priority: 'extension',
            title: () => '视频预览',
            loading: 'renderer',
          }), 'video-preview: metadata');

          // 2) 注册渲染组件到官方子 slot
          if (ctx.slots && typeof ctx.slots.inject === 'function' && typeof ctx.slots.register === 'function') {
            ctx.effect(() => ctx.slots.inject('sidebar.right.tab.document', () => {
              try { return ctx.slots.register({ name: 'sidebar.right.tab.document', key: ID }, VideoBody); }
              catch (e) { return undefined; }
            }), 'video-preview: body');
          }
          try { console.info('[video-preview] build ' + BUILD + ' 已注册 mp4/webm/mov 预览'); } catch (e) { /* ignore */ }
        } catch (e) {
          try { console.warn('[video-preview] apply 出错：' + String((e && e.message) || e)); } catch (e2) { /* ignore */ }
        }
      }
      return { inject: ['documentPreviews', 'slots'], apply };
    } catch (e) {
      try { console.warn('[video-preview] 客户层加载失败：' + String((e && e.message) || e)); } catch (e2) { /* ignore */ }
      return { inject: [], apply() { } };
    }
  },
});
