# 提词器 · PWA

手机提词器 —— 把手机横放架在三脚架上，大字号文字连续滚动，省去背稿。

**纯前端、零后端**，浏览器打开即用。支持 PWA 全屏 + 离线。

iOS 原生版独立维护于 [Prompter-iOS](https://github.com/jasinghuang/Prompter-iOS)。

PWA 仓库及访问地址沿用原来的 `Prompter` 名称。本地稿件按浏览器来源保存，请使用原浏览器且不要清理网站数据。

---

## 功能亮点

### 提词体验

轻点正文开始或暂停，拖动回看。左侧橙色指针标出阅读位置。播放时工具栏自动隐藏，暂停后显示已用时间、字号和速度滑条。双指捏合也可以调字号。

- 竖屏底栏、横屏顶栏均可切换明暗主题、标记已拍摄、打开前置镜子。镜子仅在本机预览，关闭后释放摄像头。
- 右上角打开提词设置。横屏在右侧调节，竖屏从底部调节。正文按剩余空间重新换行，字号保持一致。可调字间距、行距、边距、对齐和镜像翻转。两种方向分别记忆字号。
- 在设置底部或竖屏工具栏点改稿，编辑器会选中当前句。点「完成」回到提词，点左上角「稿件」回列表。回顶会暂停并清零计时。
- 读完后可重读，或标记已拍并打开当前筛选范围内的下一篇待拍稿。

### 稿件管理

- 待拍和已拍摄分区显示，各区内星标稿件置顶。可按星标、文件夹筛选，按日期、标题或字数排序。
- 点击稿件进入提词，右侧可标记拍摄状态或编辑。稿件操作菜单提供星标、移动到文件夹、多选、删除。长按也能多选，支持批量移动和删除。删除后 5.5 秒内可撤销并恢复拍摄标记。
- 顶部更多菜单提供屏蔽词规则和稿件库导入、导出。导入支持合并及覆盖。
- 编辑页自动保存，显示口播字数和预计时长。屏蔽内容在原文中划线保留，不计入口播时长。点击底栏文件夹可选择或新建分组。

### 智能拆分稿件

点「拆分」后按空行或关键词预览。关键词会保留在每篇开头。新稿继承原文件夹，以首行为标题。默认保留原稿，取消勾选后拆分会替换原稿。

### 键盘快捷键

| 键 | 效果 |
| --- | --- |
| `空格` | 播放或暂停 |
| `←` `→` | 上一句或下一句 |
| `↑` `↓` | 调速，按住 Shift 微调 |
| `R` | 回顶并清零 |
| `Esc` | 关闭弹层或返回列表 |

---

## 怎么用

### 推荐：PWA（全屏 + 离线）

1. iPhone Safari 打开 **<https://jasinghuang.github.io/Prompter/>**
2. 点底部「分享」→「添加到主屏幕」
3. 从桌面图标启动 → 全屏无浏览器外壳，断网也能用

> 微信里点链接：右上角「…」→「在 Safari 中打开」再做第 2 步。

### 开发模式

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # 运行测试
npm run typecheck # TypeScript 类型检查
npm run build    # 输出 dist/（单文件 HTML）
```

Push 到 `main` 自动通过 GitHub Actions 部署到 GitHub Pages。

---

## 技术栈

**Vite 6 · React 19 · TypeScript · TailwindCSS 4 · lucide-react · Vitest + Testing Library**

- **零运行时依赖**（仅 React 与图标库）：无路由库、无状态管理库、无动画库——三视图状态机手写、FLIP 动画手写、撤销系统手写
- **PWA**：自写 Service Worker（导航 network-first 带 3s 超时兜底、静态资源 cache-first）+ manifest 横屏全屏；`vite-plugin-singlefile` 把整个应用打进一个 HTML
- **平台 API**：getUserMedia（前置化妆镜）、Wake Lock（屏幕常亮，含卸载竞态处理）、`beforeinstallprompt`、ResizeObserver、Pointer Events（长按多选/捏合字号）
- **设计系统（暗房 2.0）**：CSS 变量统一管理颜色、圆角与字阶（页面标题 20px/600、卡片和区块标题 16px/600、正文 16px/400、控件 14px/500、元信息 12px/400），主要控件触摸区域至少 44px。全部表面**无 backdrop-filter**——细线（hairline）+ 表面明度分层，层级靠亮度不靠阴影；chip 反色激活（白底黑字），金色收敛到主 CTA、星标、时长徽章与提词导光线
- **组件复用**：`CapsuleButton`（胶囊控件体系）、`SegmentedPill`、`FilterChip` 等跨页共享，保证设计语言一致

---

## 项目结构

```
├── index.html
├── vite.config.ts           # base /Prompter/ + singlefile 打包
├── public/                  # PWA 图标、manifest、Service Worker
├── scripts/                 # 图标生成脚本
└── src/
    ├── main.tsx             # SW 注册 + iOS PWA 玻璃降级判定
    ├── App.tsx              # 三视图状态机：list / prompter / editor
    ├── types.ts             # Script/Settings 类型 + 提词参数范围
    ├── index.css            # 设计 token（颜色/层级/玻璃体系）与全部动画
    ├── lib/                 # 纯函数
    │   ├── tokens.ts        #   按码点拆字、可读字数统计
    │   ├── speed.ts         #   速度常量、口播时长估算
    │   ├── split.ts         #   智能拆分（空行/关键词）
    │   ├── editResolve.ts   #   编辑后阅读位置恢复
    │   ├── pinch.ts         #   捏合手势 → 字号换算
    │   ├── format.ts        #   时间格式化
    │   └── pwa.ts           #   PWA/iOS 环境检测与降级判定
    ├── store/               # localStorage 持久化
    │   ├── useScripts.ts    #   稿件 CRUD + 撤销恢复 + 星标/分组
    │   ├── useSettings.ts   #   提词设置（含旧字段迁移）
    │   └── useFilmed.ts     #   已拍摄标记
    ├── hooks/
    │   ├── useAutoScroll.ts #   rAF 驱动原生 scrollTop 自动滚动
    │   ├── useSwipeAction.ts#   卡片滑动手势（划右标记/划左删除）
    │   ├── useWakeLock.ts   #   屏幕常亮
    │   ├── useTimer.ts      #   计时器
    │   └── useTransientFlag / useDebouncedCallback
    ├── sw/registerSW.ts
    └── components/
        ├── Teleprompter.tsx     # 提词主视图（双胶囊顶栏/中央提示/自动隐藏）
        ├── ScriptList.tsx       # 列表（筛选/排序/长按多选/FLIP 动画）
        ├── SwipeableCard.tsx    # 卡片（滑动/长按多选/高亮定位）
        ├── ScriptEditor.tsx     # 编辑（分组行/智能拆分主按钮）
        ├── CapsuleButton.tsx    # 胶囊控件体系（跨页共享）
        ├── Controls.tsx         # 播放页底部滑块栏
        ├── SettingsPanel.tsx    # 设置抽屉
        ├── Dialog.tsx / DropdownMenu.tsx # 原生模态框与视口内菜单
        ├── FilterChip.tsx / SegmentedPill.tsx / Toggle.tsx
        └── AddToHomeScreenPrompt.tsx
```

---

## 数据存储

全部存 `localStorage`，不跨设备同步。稿件、设置或已拍摄标记保存失败时会保留页面中的修改并提示重试；保存成功后提示消失。读取异常数据时会先加载可读取的内容，修复保存前保留原始备份。初始读取不会直接覆盖原存档。

存储键：

| Key | 内容 |
|-----|------|
| `prompter_scripts` | 稿件列表（含 `starred` / `folder` 字段） |
| `prompter_settings` | 提词设置 |
| `prompter_filmed` | 已拍摄稿件 id |
| `prompter_scripts_recovery` / `prompter_settings_recovery` / `prompter_filmed_recovery` | 各类数据最近一次修复前的原始备份 |
| `prompter_pos_{id}` | 每篇阅读进度（字 index，缩放后仍准确） |
| `prompter_sort` | 排序偏好 |
| `prompter_scroll` | 列表滚动位置 |
| `prompter_onboarded` / `prompter_aths_dismissed` | 引导标记 |

---

## 已知限制

| 限制 | 说明 |
|------|------|
| iOS 屏幕常亮 | Wake Lock API 在 iOS Safari 的 `file://` 下不可用，网页版正常 |
| 跨设备同步 | 不支持，各设备 localStorage 独立 |
| iOS 全屏 | 仅 PWA「添加到主屏幕」可全屏 |
| 提词区域手势 | 正文区域双指调整提词字号；其他页面保留浏览器缩放 |

---

## 许可

个人项目，自由使用。
