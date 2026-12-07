# Prompter 维护交接

## 项目边界

2026-11-14 从双端仓库拆分。当前目录是独立 Git 仓库；同级 `../Prompter-iOS/` 是另一仓库。父目录 `提词器/` 只负责收纳，不要在父目录执行 Git 初始化。

- GitHub：`https://github.com/jasinghuang/Prompter`
- Pages：`https://jasinghuang.github.io/Prompter/`
- 保留原仓库完整历史，历史提交中的 `ios/` 属于拆分前记录；当前版本仅维护 PWA。

## 构建和地址

在本目录运行 `npm ci`、`npm test`、`npm run build`。GitHub Actions 从 `main` 部署 `dist/`。

仓库改名涉及 Vite `base`、manifest 的 `start_url` / `scope`、Service Worker 预缓存路径和 README 地址；修改时须一起核对。应用的 SW 注册路径由 `import.meta.env.BASE_URL` 派生。缓存版本为 `prompter-v10`。

`vite-plugin-singlefile` 的默认配置会把实际 `base` 改成 `./`，因此注册路径最终相对于当前页面解析。`npm run preview` 在本机根路径提供文件，不能用其 SPA 回退结果证明生产子路径中的 manifest 或 SW 可用；应在真正的 `/Prompter/` 静态目录下验证。

PWA 已恢复原来的 `Prompter` 仓库名称及 `/Prompter/` 访问路径。曾从临时 `/Prompter-PWA/` 地址安装的桌面入口需要重新添加。稿件仍使用原 localStorage 键，按浏览器来源保存；请勿通过清理网站数据解决入口问题。

## 清理边界

已移除旧构建产物、浏览器诊断日志和截图、根目录临时 PNG、开发工具缓存，以及 `public/preview-design.html` 和 `public/preview-mirror.html` 原型页。保留源码、测试、图标、设计文档及文档截图。

不要用全局 `*.png` 忽略规则：正式图标和文档图片必须能够入库。`node_modules/`、`dist/` 与本地工具缓存继续忽略。

## 拆分验收与备份

- 拆分前后均为 29 个测试文件、230 项测试通过；现有测试中的 React act、jsdom 媒体和 Node localStorage 警告在拆分前已存在。
- 生产构建通过；单文件 HTML 约 323 kB，gzip 约 92 kB。
- GitHub Pages 部署成功，新地址的 HTML、manifest scope、SW 和全部 manifest 图标均已通过线上 HTTP 核验。
- 拆分前 Git bundle、原始引用和清理清单位于本机 `~/.codex/backups/prompter-split-2026-11-14/`，不随项目发布。


## 2026-12-04：菜单越界、渲染稳定性与 UI 统一

- 排序按钮在右侧时不能用 `left: 0` 展开菜单。筛选和排序统一走 `DropdownMenu`：Portal + fixed 定位，按 visualViewport 计算边界、上下空间与可滚动高度，支持方向键、Escape 和焦点返回。聚焦必须发生在定位可见之后。
- FLIP 不能在每次渲染时读取 `getBoundingClientRect()` 并覆盖 transform：该值包含尚未结束的动画，会把中间位置带入下一次动画。现仅在列表数据变化时读取不含 transform 的 offset 坐标，先批量读，再用可取消的 Web Animations 动画；减少动态效果时跳过。
- 阅读位置只用 ref 保存。不要恢复未用于显示的 activeIndex state，否则跨行会重渲染整页。布局变化时缓存行中心，滚动帧二分查找；scrollTop 的浏览器取整值不能覆盖每帧的亚像素累积。手动拖动暂停播放，避免手势与自动滚动争抢位置。
- 所有模态面板复用原生 `Dialog`，保留浏览器焦点限制和 Escape 行为；不要重新叠加 backdrop-filter。设置和底栏滑块共用 range-input，隐藏控件用 inert 阻止键盘误入。
- 颜色与字阶由 index.css 的 Tailwind theme tokens 管理；控件最小高度统一为 control-height=44px，不再使用三个相同值的控件层级变量。选中状态保留静态提示，去掉卡片呼吸光晕和依赖 DOM 测量的分段控件白块动画。
- 2026-12-04 验收：27 个测试文件、206 项测试；npm run typecheck、npm run build 通过。Chrome 检查 320×568、375×667、844×390、1024×768、1440×900，覆盖菜单、文件夹、编辑、弹层焦点、长稿播放、减少动态效果。生产子目录 /Prompter/ 中的 SW v4、manifest、离线重载与本地稿件保留通过。
- iOS Safari / 主屏 PWA 真机闪屏、刘海安全区、软键盘及最大系统字号尚未实测，不应把桌面 Chrome 验证写成真机问题全部解决。详细审查见 docs/code-review-2026-12-04.md。


## 2026-12-04：存储失败反馈、数据校验与筛选类型

- `storage.ts` 的 loadScripts / loadSettings / loadFilmed 返回 Loaded<T>（value、issue、原始 raw）；save 函数返回 quota / unavailable / null。所有核心数据经 useStoredState 统一处理，保存失败保留内存值，重试始终使用最新值，三个数据域的错误独立。
- 禁止在挂载时回写读取结果。StrictMode、损坏 JSON、部分清洗数据、存储拒绝读取都可能把默认值误写回原存档。首次挂载跳过写入；仅实际变更或显式修复才保存。
- 修复写入前，先把原始文本写到对应 `<key>_recovery`（scripts / settings / filmed）；每类保留最近一次修复前的原始备份。备份失败就中止主记录写入，不为腾空间清空网站数据。成功后后续普通修改不重复备份。
- 读取权限恢复时，未编辑则重新读取；已编辑则把新稿件、修改过的设置字段、拍摄标记变化与之前无法读取的数据合并，先备份再保存。不要直接把空状态/默认设置覆盖到恢复可读的存档。
- App 只有在稿件读取可信、当前版本成功落库后才 clearStale，否则读取失败的空列表或未保存的删除会误清理已有拍摄标记。isSaved() 读取当前值与已保存值的引用，必须在清理 effect 中检查，不能在 render 时预先计算，否则会读到保存 effect 运行前的旧状态。beforeunload 在列表页有保存错误时也生效；移动端系统强退仍无法保证拦截，提示中明确当前修改仅在页面中。
- StorageNotice 放在列表和编辑页的内容流中；提词页的错误提示在正文上层，打开设置后移入原生 dialog 内，避免被 top layer 遮住。普通读取异常和保存失败均有明确重试入口；安装引导、列表滚动位置等辅助存储也捕获访问异常，避免全局拒绝存储时仍然崩溃。
- 稿件数据仅接受文本正文，保留可读取内容，修复缺失/重复 id 和标题，校验日期与可选字段。设置白名单合并默认值，校验数值范围/精度和布尔/枚举类型；旧版缺少字段可兼容，废弃字段不再进入运行时。阅读进度按非负整数和正文码点长度限制。
- 筛选改为 types.ts 中的 ScriptFilter 联合类型：{kind:'all'} / {kind:'starred'} / {kind:'folder',name:string}；不再用文件夹名充当系统枚举，all/starred 文件夹往返播放后仍保持范围。
- 验收：28 个测试文件、236 项通过，npm run typecheck、npm run build 通过；Chrome 320×568 / 375×667 / 844×390 模拟满额、权限拒绝、修复备份和重试，验证错误在设置抽屉中可见、重载保留最新稿件，读取恢复后旧稿件与新稿合并。未增加依赖，离线缓存升级 v5；生产子目录 /Prompter/ 验证修复备份、保存失败重试与离线重载。


## 2026-12-04：紧凑稿件卡片与设置黄线

- 已拍摄卡片原先把状态、日期字数时长和操作按钮放进同一个 flex-wrap，375px 下同内容普通卡约 170px、已拍卡约 202px。现在底栏使用独立的元信息 / 分组 / 星标三列，已拍状态与日期同一行；同一内容两态实测均为 154px。不要为状态单独新增行，也不要用强制固定卡片高度遮盖溢出。
- 移除搜索输入、query 状态、搜索过滤和搜索空态，保留文件夹/星标筛选与排序；主内容上下间距收敛到 16px。预览最多两行，已拍正文保留可读性，仅标题维持划线。
- 分组按钮 88×44px、星标按钮 44×44px，图标均 20px，有底色与边界；长分组名截断在按钮内，完整名称由移动弹层提供。按钮使用 data-card-action 避免长按被卡片多选截获，进入多选后禁用。
- 设置左侧黄线有两种来源：正文阅读标线仍露在抽屉外；键盘打开时，带 tabIndex=-1 的整个面板会获得全高金色焦点轮廓。设置打开时隐藏阅读标线，关闭后恢复；移除面板容器 tabIndex，让原生 dialog 初始聚焦第一个控件（关闭按钮）。不要全局去掉 focus-visible，控件的键盘提示仍须保留。
- 验收：238 项测试、类型检查、生产构建通过；Chrome 320×568、375×667、844×390、1024×768 验证已拍/未拍等高、长分组不换行、操作按钮可点击、搜索移除、鼠标/键盘打开设置无阅读标线和全高焦点边框。缓存版本 v6；生产 /Prompter/ 中实际标记切换、分组与星标操作、设置焦点、离线重载通过。
