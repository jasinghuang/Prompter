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

## 存储与筛选补充修复

原审查指出的三项后续工作已完成：

### 存储失败反馈

- 稿件、设置与已拍摄标记独立记录读取问题和保存错误，区分空间不足与访问被拒；列表、编辑、提词和设置抽屉持续显示反馈与重试入口。
- 写入失败保留内存中的最新修改，不清空旧存档、不触发整页崩溃。重试成功后清除对应错误；列表页存在未保存修改时也注册离开拦截。
- 初始读取和 StrictMode 挂载不回写默认值。修复前先保存原始文本到各自的 `_recovery` 键；备份失败则不覆盖源记录。各类数据保留最近一次修复前的原始备份。
- 读取权限恢复时重新读取；如果期间已有修改，则保留旧稿件并合并新稿、合并设置改动和拍摄标记。稿件未成功读取或当前稿件变更未成功保存时暂停过期标记清理，保存成功后再清理。

### 数据校验

- 读取边界校验 JSON 根类型、文本正文、唯一 id、标题、日期、星标和分组。可读取正文保留；缺失/重复 id 会重新生成，不可读取的记录暂不进入页面，原始文本保留用于修复备份。
- 设置仅接受声明字段，旧版缺少字段补默认值，数值按现有控件范围和精度限制，布尔与枚举严格校验，废弃字段忽略。
- 拍摄标记仅接受非空字符串；阅读进度拒绝 NaN、负数、非整数和混合字符串，并限制在正文的码点范围。

### 筛选类型

- ScriptFilter 改为带 kind 的联合类型，文件夹名在 name 中独立存放。all / starred 文件夹与系统全部 / 星标筛选互不冲突。
- 受控与内部筛选共用此类型；进入提词后返回保留范围，当前文件夹消失时回到全部。

补充验收：28 个测试文件、236 项通过；类型检查和生产构建通过，产物约 321 kB / gzip 93 kB。Chrome 320×568、375×667、844×390 验证存储满额、保存错误跨页和抽屉显示、最新值重试、重载、损坏记录修复及原始备份。另验证完全拒绝存储时应用仍可编辑，恢复后合并原稿和新稿，无运行时异常。未引入新依赖；生产子目录 /Prompter/ 的 Service Worker v5、修复备份、配额失败重试与离线重载已验证。

稿件规模增大时，还应测量每次编辑整库 JSON 序列化和逐字 span 的初始渲染成本，再决定批量更新、持久化方式或列表虚拟化。

## 首轮 UI 验证与验收状态

- 原始基线为 26 个测试文件、198 项测试通过；原始 npx tsc --noEmit 发现未使用 activeIndex 导致 TypeScript 失败。
- 最终 npm test：27 个测试文件、206 项通过。新增覆盖菜单边界与键盘焦点、日期升降序、菜单操作不重启 FLIP、播放帧不逐字测量、后台恢复、拖动暂停与快捷键边界。
- npm run typecheck、npm run build 通过；生产单文件 HTML 约 315 kB，gzip 约 91 kB。未新增依赖。
- Chrome 验证 320×568、375×667、844×390、1024×768、1440×900：排序与长菜单可点击、文件夹名不撑宽页面、关键词输入可用、弹层 Tab 焦点留在内部、Escape 关闭并返回；所有尺寸均无横向页面溢出。
- 长稿件每个尺寸采样约 1.3 秒、79 帧，滚动单向推进，逐字 offsetTop / offsetHeight 读取为 0，浏览器无运行时异常。这是局部功能与性能采样，不是完整帧率基准。
- 列表排列动画按 10% 速度检查；减少动态效果时，无持续运行的排列动画。焦点轮廓与分段颜色属于正常颜色过渡，截图需等待过渡结束。
- 生产静态目录 /Prompter/ 中验证 manifest、Service Worker v4、离线重载与稿件保留。
- **未验证：** iOS Safari 和主屏 PWA 真机的偶发闪屏、摄像头实物流、刘海安全区、软键盘弹出、最大系统文字尺寸、实际设备的 200% 缩放。

**Verdict：Approve（限本地已验证范围）。** 菜单与界面修复通过，原存储错误处理、数据校验、筛选类型三项已在补充修复中完成。上述 iOS 真机、摄像头、安全区、软键盘、最大文字和实际缩放项目仍未验证，不能据桌面检查宣称真机闪屏已经彻底消失。
