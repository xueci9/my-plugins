# dsh-wuxia-theme · 汉军战阵主题

DeepSeek Harness（DS Bot）的界面主题插件：全屏战阵视频当背景，界面全部无框透明，文字带描边保证在画面上的可读性，启动时播一段开场 CG。

**默认这套是汉军千军万马的风格。所有风格元素都做成了配置项，你可以改成自己的。**

---

## 一、怎么改（两种方式，选一种）

### 方式 A：直接改文件（推荐，一次改完长期生效）

打开 `lib/client.js`，最上面有一段 `DEFAULTS`，注释写得很直白。改里面的值，保存，重启 DS Bot，就生效了。

### 方式 B：不改文件，在控制台里改（会保存下来）

打开开发者工具，执行：

```js
__wuxia.setConfig({ palette: { ink: '#ffe8c0', accent: '#ff9a3c' } })
```

会返回“已保存”，重启 DS Bot 后生效。**只写想换的那几项，没写的继续用默认值。** 它存在本机 `localStorage` 里，重启也还在。

配套命令：

```js
__wuxia.getConfig()    // 看当前生效的完整配置
__wuxia.resetConfig()  // 清掉自定义配置，回到默认
```

> 两条规则：方式 B 的优先级高于方式 A（文件里的 DEFAULTS）；写错颜色值（比如 `#ggg`）不会崩，只是那一项不生效。

---

## 二、四个能换的地方

### 1. 开场 CG

```js
intro: {
  enabled: true,                                    // 设 false 就不要开场，直接进界面
  video: 'https://你的地址/intro.mp4',              // 换成自己的开场片
  sealText: '江湖',                                  // 左下角印章，留空 '' 就不显示
  hintText: '点击任意处跳过',                        // 右下角提示，留空 '' 就不显示
  hardRevealMs: 12000                               // 片子卡住时的兜底揭幕时间
}
```

**换片的硬要求**：mp4（H.264）、横版 16:9、建议 1280×720 或 1920×1080、5 秒左右、无音轨或用静音片。片子结尾最好压到接近纯黑，这样接界面的时候不会闪。

`video` 填 https 地址最稳。想用本地文件，把片子放到 `assets/` 下，然后同时改 `assets.baseDir` 指向你自己的插件目录。

### 2. 主界面背景视频

```js
background: {
  video: 'https://你的地址/bg.mp4',   // 背景视频
  localFile: 'han/han-bg-v4.mp4',     // 线上地址挂了时的本地兜底，相对 assets.baseDir
  opacity: 0.92,                      // 背景浓淡，往 1 更实、往 0.6 更淡
  playbackRate: 0.75                  // 播放速度，1 是原速
}
```

**为什么默认是 0.75 倍速**：背景视频是当壁纸用的，慢放能减少“画面在动、抢注意力”的感觉。想正常速度就填 `1`。

**换背景片的建议**：竖屏素材不要用（会被拉伸裁切）；画面中间别放主体（会被文字压住）；色调偏暗一点的素材文字更好读。

### 3. 配色

```js
palette: {
  bg: '#0a0806',                 // 页面底色。所有透明区域透出来的就是这个色
  ink: '#f8f4ea',                // 正文
  dim: 'rgba(248,244,234,.74)',  // 次要文字、输入框占位符
  text: '#ffffff',               // 消息区文字
  glass: 'rgba(18,14,10,.68)',   // 半透明底（目前界面上基本不用了，留着备用）
  gold: 'rgba(214,178,112,.22)', // 金线、描边
  accent: '#e8b07a',             // 链接、强调色
  code: '#ffd8a6'                // 代码块文字
}
```

**一条经验**：`bg` 一定要跟你的背景视频底色接近。这是“界面有没有割裂感”最关键的一项——底色和画面差得远，边缘就会出现一条看得见的接缝。

想要冷色调，可以试试：`bg: '#06080c'`、`ink: '#eaf2ff'`、`accent: '#7fb6ff'`、`gold: 'rgba(120,170,255,.2)'`。

### 4. 字体

```js
font: {
  title: '"SimSun", "STSong", serif',   // 标题字体（现在是宋体，碑刻感）
  body: ''                              // 正文字体，留空就用 DS Bot 自带的
}
```

标题想换成楷体：`'"KaiTi", "STKaiti", "楷体", serif'`。想换成黑体：`'"Microsoft YaHei", "PingFang SC", sans-serif'`。

**注意**：字体名要用系统里真有的。Windows 上常见的是 SimSun（宋体）、KaiTi（楷体）、Microsoft YaHei（微软雅黑）；Mac 上用 Songti SC、PingFang SC。写不存在的字体名不会报错，但会静默回退到默认字体。

---

## 三、三套现成配方（复制到控制台就能试）

### 冷蓝·雪夜

```js
__wuxia.setConfig({
  palette: { bg: '#06080c', ink: '#eaf2ff', dim: 'rgba(234,242,255,.72)', text: '#ffffff', gold: 'rgba(120,170,255,.2)', accent: '#7fb6ff', code: '#bdd8ff' },
  font: { title: '"Source Han Serif SC", "Noto Serif SC", serif' }
})
```

### 暖金·黄昏

```js
__wuxia.setConfig({
  palette: { bg: '#0e0903', ink: '#ffe8c0', dim: 'rgba(255,232,192,.72)', text: '#fff2d0', gold: 'rgba(230,170,80,.26)', accent: '#ff9a3c', code: '#ffd8a6' },
  font: { title: 'KaiTi, STKaiti, "楷体", serif' }
})
```

### 朱红·战场

```js
__wuxia.setConfig({
  palette: { bg: '#0a0505', ink: '#f6e8e2', dim: 'rgba(246,232,226,.7)', text: '#fff5f2', gold: 'rgba(200,70,50,.3)', accent: '#e05a3c', code: '#ffbfa8' },
  font: { title: '"SimSun", "STSong", serif' }
})
```

三套都只动配色和字体，不动视频。想同时换视频，把 `intro.video` 和 `background.video` 一起写进去。

---

## 四、目录结构

```
dsh-wuxia-theme/
├── lib/
│   ├── client.js          ← 主文件。配置块在最上面，改固定值改这里
│   └── index.js           ← 宿主侧入口，不用动
├── assets/
│   ├── wuxia-intro.mp4    ← 默认开场片（也可内嵌在 client.js 里当兜底）
│   └── han/han-bg-v4.mp4  ← 默认背景片
├── package.json           ← 版本号、描述
├── cordis.patch.yml       ← 插件挂载声明
├── README.md              ← 你在看的这份
└── CHANGELOG.md           ← 每次改了什么
```

**只改 `lib/client.js` 顶部的 `DEFAULTS`，别的地方不用碰。**

---

## 五、装好之后想确认有没有生效

打开开发者工具，执行：

```js
__wuxia.status()
```

会返回当前版本号、开场是否播过、背景视频状态、配色变量当前实际值。改完配置重启后先看这个，比肉眼猜快。

---

## 六、常见问题

**顶部或底部出现一条白边**
说明页面底色漏出来了。把 `palette.bg` 调成和背景视频上下边缘接近的颜色。

**字在亮画面上看不清**
不是描边的问题，是底色对比不够。把 `palette.ink`、`palette.text` 调亮，或者给背景加一层遮罩（把 `background.opacity` 调低到 0.8 左右）。

**开场没播出来**
先看 `__wuxia.status()` 里的视频状态。如果是地址加载失败，换成 https 直链（有些网盘的分享链接不是视频直链，加载不出来）。

**改完没变化**
配置是页面加载时读一次的，必须重启 DS Bot，不是刷新就行。

---

## 七、素材要求速查

| 用途 | 格式 | 建议规格 |
| --- | --- | --- |
| 开场 CG | mp4 / H.264 | 16:9，1280×720 或 1920×1080，4~6 秒，结尾接近黑场 |
| 背景视频 | mp4 / H.264 | 16:9，1280×720 够用（1440p 解码压力大、收益不明显），8~12 秒循环 |
| 兜底静帧 | jpg | 与背景视频同构图，1920 宽即可 |

大文件别直接塞进仓库，用对象存储或 CDN，配置里填地址就行。

---

MIT License.
