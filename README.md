# dsh-plugins

DeepSeek Harness（DSH）桌面版的客户端插件集合，全部自建、纯前端注入，不改主程序。

## 插件清单

| 插件 | 版本 | 干什么 |
| --- | --- | --- |
| `dsh-wuxia-theme` | 0.7 | 汉军千军万马武侠主题：全屏战阵视频背景 + 完全无框文字层（纯白字 + 黑色描边阴影），背景零遮挡、文字始终可读，附 CG 开场 |
| `dsh-mecha-theme` | 0.2 | 中文机甲风全局主题：深蓝驾驶舱 + 电光蓝描边 |
| `dsh-cutbay` | 0.1 | 剪辑舱 CUTBAY：口播自动剪辑工作台，文案→口播→去气口→素材→合成 五段式链路，本地 ffmpeg，不花钱 |
| `dsh-local-asr` | 0.2 | 本地语音识别：SenseVoice + sherpa-onnx 离线转写，不联网不要密钥，带麦克风按钮 |
| `dsh-session-delete` | 1.0 | 会话「删除对话」：二次确认后先备份到 `~/.dsh/_trash` 再真删，能恢复 |
| `dsh-video-preview` | 1.0 | 右侧面板内嵌播放本机视频，支持拖进度，不跳出应用 |
| `dsh-sidebar-note` | 0.1 | 任务跑到一半，你在侧栏补一句话，实时插进当前会话的下一步 |
| `ds-bot-team` | 0.1 | 轻量组队层：Chief + Planner / Reviewer / Editor 三成员 |
| `dsh-qq-soul` | 0.1 | QQ 情感层：人格 + 情绪状态机 + 白名单，配合 `@deepwhale-cn/dsh-qq-bridge` |
| `dsh-qzone-soul` | 0.1 | QQ 空间侧车：发说说、改签名，走 OneBot v11 扩展动作 |

## 怎么装

每个插件目录都是标准的 DSH 插件包，两种装法：

**链接安装**（开发时改完即生效）

```json
// ~/.dsh/profiles/desktop/package.json
"dependencies": {
  "dsh-wuxia-theme": "link:D:/path/to/dsh-wuxia-theme"
}
```

**打包安装**

```powershell
cd dsh-wuxia-theme
npm pack
```

把生成的 `.tgz` 放到 profile 目录，依赖里写 `"file:./dsh-wuxia-theme-0.5.0.tgz"`。

然后在该 profile 的 `package.json` 里把插件名加进 `dsh.profile.bundles`：

```json
"bundles": ["dsh-wuxia-theme"]
```

重启 DSH 生效。

## 主题类插件的注意点

`dsh-wuxia-theme` 和 `dsh-mecha-theme` 走的是覆盖 CSS 变量的路子。DSH 深色模式下 `--dsw-*` 变量有两百多个，只覆盖一部分会出现「侧栏还是白的、气泡还是浅的」这类半截效果。两个主题都把能覆盖的变量覆盖全了，并额外加了结构兜底选择器。

`dsh-wuxia-theme` 的 `lib/client.js` 里内嵌了开场视频和水墨图的 base64，所以文件接近 3 MB。想改素材就改 `assets/` 下的文件，再重新生成 client.js。

`dsh-wuxia-theme` v0.7 的可读性方案值得记一笔：背景视频层如果用了 `mix-blend-mode: multiply` 又压在内容上层，会把所有文字按比例压暗，这时改字色完全无效。必须同时做到三件事——视频层降到内容之下、去掉混合模式、用运行时 inline style 强制覆盖应用后置加载的样式表。

## 说明

这些插件是针对特定版本的 DSH 内部类名和变量写的，DSH 大版本升级后可能失效，需要跟着调选择器。
