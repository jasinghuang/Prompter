# 2026-12-04 项目检查与 UI 整理

## 范围与结论

完整 UI 审查模式。项目使用 React 19、TypeScript 和 Tailwind 4，以 index.css 管理公共样式。检查覆盖稿件列表、编辑器、提词页、设置抽屉、文件夹与删除弹窗、摄像头面板、安装提示，以及相应的 App 状态、滚动和本地存储路径。

应用是三视图状态机，稿件和设置保存在 localStorage；提词由 requestAnimationFrame 驱动原生滚动；生产版本为单文件 HTML，通过 Service Worker 提供离线访问。本轮沿用这些边界，没有新增依赖。

排序越界已在 Chrome 复现并修复：375px 视口中，原菜单右边缘达到 543px。代码中发现并修复了列表动画位置反馈、无效的逐行重渲染、分段控件首次测量动画等稳定性问题。当前浏览器测试没有出现持续闪屏；这些结果不能替代 iOS Safari / 主屏 PWA 真机复测。

## 检查覆盖

| 类别 | 检查证据 | 结果 |
| --- | --- | --- |
| Typography | index.css、ScriptList、ScriptEditor、SettingsPanel、Controls、SwipeableCard；搜索、编辑、空态、已拍摄态 | 建立公共字阶，调整对比度与字重 |
| Surfaces | Dialog、DropdownMenu、CameraMirror、AddToHomeScreenPrompt、CapsuleButton | 统一实色表面、边框和弹层；移除残留 backdrop-filter |
| Animations | 列表 FLIP、卡片高亮与删除、SegmentedPill、底栏、镜子入场 | 修复反馈路径；检查 10% 速度的列表位移和减少动态效果模式 |
| Icons | Lucide 控件图标、星标状态、返回和设置入口 | 同层控件统一 2px 图标描边，星标使用 currentColor 表示状态 |
| Performance | Teleprompter、useAutoScroll、列表排序和生产构建 | 缓存行坐标；播放帧二分查找，移除逐行 React state 更新；无新增运行时依赖 |

## 已处理的问题

| 严重性 | 位置 | 原实现 | 当前实现 | 原因与影响 |
| --- | --- | --- | --- | --- |
| HIGH | [DropdownMenu.tsx](../src/components/DropdownMenu.tsx:16)、[ScriptList.tsx](../src/components/ScriptList.tsx:355) | 右侧排序按钮的菜单使用 left:0，向屏幕外展开；长菜单不限制高度 | 筛选和排序共用 Portal 菜单，按 visualViewport 对齐、选择上下方向、限制高度并滚动；支持方向键、Escape、焦点返回 | 菜单始终可操作，避免横屏和小屏溢出 |
| MEDIUM | [ScriptList.tsx](../src/components/ScriptList.tsx:106) | 日期比较顺序与标题、字数相反，默认降序把旧稿放在前；排序偏好接受任意字符串 | 日期比较统一；读取偏好时校验枚举值 | 升降序含义一致，损坏的偏好可回退 |
| MEDIUM | [ScriptList.tsx](../src/components/ScriptList.tsx:137) | 每次渲染读取含正在进行的 transform 的矩形，并逐卡片强制回流 | 仅在列表数据变化时批量读取 offset 坐标；使用可取消的 Web Animations；减少动态效果时跳过；最近打开保持静态金边 | 消除动画中间位置反复参与下一轮计算的路径，减少跳动与重绘 |
| MEDIUM | [Teleprompter.tsx](../src/components/Teleprompter.tsx:129)、[useAutoScroll.ts](../src/hooks/useAutoScroll.ts:34) | 每帧逐字读取位置，跨行还更新未显示的 React state；后台恢复使用完整时间间隔 | 布局变化时缓存行中心和视口高度，播放时二分定位、仅更新 ref；帧间隔上限 64ms | 长稿播放不再因进度而重渲染整页，恢复后台不会突然跳过大段稿件；同时修复原有类型检查失败 |
| MEDIUM | [Teleprompter.tsx](../src/components/Teleprompter.tsx:230) | scroll 事件用取整位置覆盖亚像素累积，手动拖动与播放争抢位置 | 保留小于等于 1px 的取整差；拖动暂停播放；关闭浏览器滚动锚定 | 降低低速抖动和手势冲突 |
| MEDIUM | [SegmentedPill.tsx](../src/components/SegmentedPill.tsx:14) | 白色选中块依赖 effect 测量，从零宽开始动画，切换时易出现短暂空白或错位 | 由按钮自身直接表示选中态，并公开 aria-pressed | 首帧就有完整的选择反馈，移除不必要的状态与 DOM 测量 |
| MEDIUM | [index.css](../src/index.css:8)、[FilterChip.tsx](../src/components/FilterChip.tsx:3)、[ScriptEditor.tsx](../src/components/ScriptEditor.tsx:142) | 各页面颜色、字重和控件尺寸分散；关键词与长文件夹挤压布局；卡片字数和时长会断行 | 公共 theme tokens、独立 FilterChip 和主操作样式；关键词在窄屏独占一行，卡片元信息成组换行，已拍摄徽章移入信息行以免遮挡星标；控件至少 44px，补齐侧边和底部安全区 | 统一视觉层级，同时保留必要标签和可访问名称 |
| MEDIUM | [Dialog.tsx](../src/components/Dialog.tsx:12)、[Controls.tsx](../src/components/Controls.tsx:55)、[Teleprompter.tsx](../src/components/Teleprompter.tsx:278) | 自绘模态没有焦点限制；隐藏控件仍可 Tab 进入；全局快捷键会干扰控件；点击会强制 blur；页面禁止缩放 | 共用原生模态 Dialog、Escape 和焦点恢复；隐藏区域 inert；快捷键忽略控件和弹层；保留键盘焦点；恢复普通页面缩放，提词正文保留自定义捏合 | 键盘和触摸操作更可靠，不因视觉精简丢失无障碍语义 |
| LOW | [SettingsPanel.tsx](../src/components/SettingsPanel.tsx:64)、[Controls.tsx](../src/components/Controls.tsx:45)、[Toggle.tsx](../src/components/Toggle.tsx:26) | 两套不同滑块，设置增减按钮仅 32px；开关实际点击区只有 24px 高 | 共用 range-input 轨道和滑块；增减按钮和开关点击区 44px，保留小型开关视觉 | 相同参数有一致的外观与操作手感 |
| LOW | index.css、CapsuleButton、SwipeableCard、CameraMirror、AddToHomeScreenPrompt | 部分表面仍模糊；图标描边、按压幅度不统一；深色小字对比度偏低 | 表面使用公共颜色，去除模糊；统一主要图标与按压反馈，系统字体抗锯齿；次级文字使用可读的灰色 | 减少视觉噪声和昂贵重绘，保留暗底、金色主操作及绿色已拍摄状态 |
| LOW | package.json、public/sw.js、README.md、HANDOFF.md | build 不覆盖类型检查，缓存版本与设计说明需要同步 | 增加 npm run typecheck，缓存升级 v4，同步维护说明和测试数量 | 后续改动有明确验收入口，离线入口可获取新版本 |

## 当前视觉规范

| 角色 | 字号 / 字重 | 使用范围 |
| --- | --- | --- |
| 页面标题 | 20px / 600 | 我的稿件、编辑标题、设置标题、重要确认标题 |
| 卡片与区块标题 | 16px / 600 | 稿件标题、文件夹弹窗 |
| 编辑正文 | 16px / 400，行高 1.75 | 稿件输入与编辑 |
| 控件 | 14px / 500；主操作 600 | 选择器、分组、主按钮 |
| 元信息 | 12px / 400 | 字数、日期、辅助说明 |
| 提词正文 | 用户设定，24–120px | 保留独立阅读字号，避免与管理界面混用 |

颜色使用 canvas、surface、raised、border、accent 和文字 tokens。主要文字保持高对比，次级文字统一为 #A1A1AA；提示文字 #909099。普通文本在这些深色实色表面上满足 4.5:1 对比度。禁用状态、装饰分隔线不作为普通文本对比验收对象。

按钮、筛选、菜单项和主要滑块的触摸区域至少 44px。卡片圆角 16px、模态面板 24px、常用控件保持胶囊形。滑块外观在设置与播放底栏之间共用；视觉上的层级由字体、颜色与布局表达。

## 考虑后未采用

| 位置 | 候选方案 | 未采用原因 |
| --- | --- | --- |
| 全局样式 | 更换主题并引入网络字体 | 现有暗色金色语言适合拍摄环境；系统字体支持离线，避免额外下载与字体替换造成布局变化 |
| 菜单与弹窗 | 引入组件库和动画库 | 两个小型共享组件加原生 dialog 已覆盖当前问题，无需增加运行时依赖 |
| ScriptList | 直接引入全列表虚拟化 | 本轮确认的瓶颈是动画反馈与布局测量；大量稿件的瓶颈应以实际规模测量后决定，避免改变滚动恢复与多选行为 |

## 后续代码优化项

以下已通过静态检查确认，未纳入本轮界面修改；建议作为下一轮独立改动：

1. **MEDIUM：持久化写入失败反馈。** storage.ts 的 saveScripts / saveSettings 直接调用 localStorage.setItem，达到存储上限或浏览器拒绝写入时会抛异常，当前没有对应的保存失败反馈。应该先确定失败时的保留和提示行为，并覆盖错误路径。
2. **MEDIUM：持久化数据校验。** loadScripts 仅验证是否为数组，loadSettings 直接合并字段；异常字段可能进入排序、分词或布局计算。可以对存储边界进行轻量校验和范围限制。
3. **MEDIUM：筛选器类型。** Filter = 'all' | 'starred' | string 无法区分同名文件夹和系统筛选。后续可改为带 kind 字段的联合类型，避免保留字符串与用户数据冲突。

稿件规模增大时，还应测量每次编辑整库 JSON 序列化和逐字 span 的初始渲染成本，再决定批量更新、持久化方式或列表虚拟化。

## 验证与验收状态

- 原始基线为 26 个测试文件、198 项测试通过；原始 npx tsc --noEmit 发现未使用 activeIndex 导致 TypeScript 失败。
- 最终 npm test：27 个测试文件、206 项通过。新增覆盖菜单边界与键盘焦点、日期升降序、菜单操作不重启 FLIP、播放帧不逐字测量、后台恢复、拖动暂停与快捷键边界。
- npm run typecheck、npm run build 通过；生产单文件 HTML 约 315 kB，gzip 约 91 kB。未新增依赖。
- Chrome 验证 320×568、375×667、844×390、1024×768、1440×900：排序与长菜单可点击、文件夹名不撑宽页面、关键词输入可用、弹层 Tab 焦点留在内部、Escape 关闭并返回；所有尺寸均无横向页面溢出。
- 长稿件每个尺寸采样约 1.3 秒、79 帧，滚动单向推进，逐字 offsetTop / offsetHeight 读取为 0，浏览器无运行时异常。这是局部功能与性能采样，不是完整帧率基准。
- 列表排列动画按 10% 速度检查；减少动态效果时，无持续运行的排列动画。焦点轮廓与分段颜色属于正常颜色过渡，截图需等待过渡结束。
- 生产静态目录 /Prompter/ 中验证 manifest、Service Worker v4、离线重载与稿件保留。
- **未验证：** iOS Safari 和主屏 PWA 真机的偶发闪屏、摄像头实物流、刘海安全区、软键盘弹出、最大系统文字尺寸、实际设备的 200% 缩放。

**Verdict：Needs changes。** 本轮菜单与界面修复在已验证环境中通过；存储错误处理、数据校验、筛选类型仍有后续工作，上述真机项目未验证。尤其不能据桌面检查宣称真机闪屏已经彻底消失。
