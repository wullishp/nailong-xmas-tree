# 奶龙圣诞树 · Mellow Christmas Tree

**在线地址：https://wullishp.github.io/nailong-xmas-tree/** ← 直接发给别人就能打开

一棵用代码敲出来的圣诞树，树的每一层都由奶龙（Mellow）堆成，支持**手势控制**。

复刻自抖音上「代码敲出来的浪漫」那类圣诞树，角色用的是你之前做的 Codex 桌宠模型
`mellow`（v2 sprite sheet），所以长相和你那张参考图完全一致。

> 在线版：打开即可用，手势识别需要 HTTPS 或 localhost —— GitHub Pages 是 HTTPS，没问题。
> 手机上也能开，但手势/摄像头体验最好在电脑上。

---

## 怎么打开

双击 `start.cmd`，或者：

```bat
cd /d "%~dp0"
node server.mjs
```

然后浏览器访问 **http://127.0.0.1:8123/**

> 不能直接双击 `index.html` —— ES module 和 wasm 需要 http 协议。
> 端口被占用的话：`set PORT=8124 && node server.mjs`

---

## 手势控制

点右上角 **✋ 手势控制**，浏览器会请求摄像头权限（画面只在本地处理，不上传）。
识别用的是 MediaPipe HandLandmarker，模型和 wasm 都已经放在 `vendor/mediapipe/` 里，**断网也能跑**。

| 手势 | 效果 |
|---|---|
| ✋ 张开手掌 | 点亮圣诞树 |
| ✊ 握拳 | 熄灭 / 静态 |
| ☝ 食指 | 左右转头（手掌左右移动 = 旋转，上下移动 = 俯仰） |
| ✌ 剪刀手 | 切换配色（5 套） |
| 👍 点赞 | 放一场烟花 |
| ↔ 手靠近 / 远离 | 拉近 / 推远镜头 |

没有摄像头也能玩：按 **1–6** 模拟上面这些手势，空格放烟花。

---

## 其他操作

- **拖拽**：环视 · **滚轮**：缩放
- **点击任意一只奶龙**：它会跳一下，同时放一朵小烟花
- **♪ 音乐**：铃儿响叮当（纯 WebAudio 合成，没有音频文件）
- **❄ 雪花 / ↻ 旋转 / ⌾ 截图 / ⛶ 全屏**

---

## 技术说明

全部纯前端、零框架、零构建步骤。

| 文件 | 作用 |
|---|---|
| `src/tree.js` | 圣诞树的程序化排布 + instanced sprite 渲染（角色本体） |
| `src/scene.js` | 星空、雪、彩球、彩带、星星、礼盒、地面 |
| `src/gesture.js` | MediaPipe 手部关键点 + 手势分类 |
| `src/audio.js` | WebAudio 合成《Jingle Bells》 |
| `src/main.js` | 场景装配、Bloom 后期、交互与主循环 |

**角色怎么渲染的**

`spriteVersionNumber: 2` 的图集是 1536×2288，8 列 × 11 行、每格 192×208。
树上的每只奶龙是一个 **instanced billboard**（始终正对镜头的四边形），
顶点着色器里按实例的 `aCell` 偏移去图集里取对应帧，所以在 GPU 上就完成了
逐实例动画 —— **70+ 只奶龙，一次 draw call**。

帧表：`idle`(0) / `running-right`(1) / `running-left`(2) / `waving`(3) /
`jumping`(4) / `failed`(5) / `waiting`(6) / `running`(7) / `review`(8)。
树上大部分在 `idle`，随机一部分在 `waving`，点击时切到 `jumping`。

**依赖**

three.js r160 和 @mediapipe/tasks-vision 0.10.14 都已 vendor 到本地，
不依赖 CDN，断网可用。

---

## 关于加载速度

首屏在**有独显/核显的机器上大约 1 秒**，在纯软件渲染（无 GPU 的虚拟机、
远程桌面、或 Chrome 关掉了硬件加速）上会明显慢一些。已经为此做了这些：

- **不做 PMREM 环境贴图烘焙**（省掉约 2.5 秒的着色器编译），改用 64px 渐变立方图
- **去掉水晶星顶的 `transmission`**：那会让 three.js 每帧把整个场景再渲染进一张传输缓冲
- **关掉阴影贴图**：角色是 billboard，本来就没有可投影的东西
- **先画树、后加辉光**：bloom 是第二套全屏着色器链，等幕布拉开后再空闲时编译
- **预编译着色器**（`renderer.compile`），避免第一帧卡住
- **像素比上限 1.5**，并按实测帧率自动再降（只降不升，不会来回抖）

如果还是慢，先确认浏览器打开了硬件加速：
`chrome://gpu` 看 WebGL 是不是 "Hardware accelerated"。

---

## 想换成别的角色？

`assets/mellow.webp` 换掉、改一下 `src/tree.js` 顶部的 `COLS / ROWS / CELL_W / CELL_H`
和 `ROW` 帧表即可。任何同规格的 Codex v2 pet 图集都能直接用。
