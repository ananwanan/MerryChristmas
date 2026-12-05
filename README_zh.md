# MerryChristmas

**A Little Magic for the Winter Night.**

电影级实时三维圣诞场景与交互式数字贺卡项目，计划包含程序化圣诞树、GPU 魔法粒子、冬夜森林、暖窗木屋、互动礼物、动画奶牛猫、背景音乐及个性化祝福。

## 当前状态

M5 首页是一处雪松森林里的冬夜空地。金色粒子绕过主树，灯笼照亮通向木屋的雪径，暖窗上方有随风飘散的烟。月亮、星空和缓慢流动的极光构成远景。拖动可环绕，滚轮或双指手势可缩放，**Camera view** 可切换木屋、森林、极光和树体特写。在 **Rendering settings** 中开启 **Show diagnostics** 后，可调整独立的环境种子和各层开关。

![M5 冬夜全景实机渲染](docs/screenshots/m5-overview.png)

`?scene=tree` 打开 Tree Only，`?scene=lab` 打开 Christmas Rendering Lab。参见 [M5 验收报告](docs/milestones/M5.md)、[M4 与 M5 同机位对比](docs/screenshots/m5-m4-comparison.png)、[动态环绕](docs/screenshots/m5-environment-orbit.webp)和[冬日环境架构](docs/architecture/winter-environment.md)。

## 开发规范

[完整项目开发提示词](PROJECT_PROMPT.md) 包含技术选型、艺术设计、渲染系统、性能目标、测试要求、M0–M13 里程碑及验收标准。当前技术栈为 TypeScript、Three.js、WebGL 2、Vite、npm 和 Playwright。

## 三种模式

- Cinema Mode：60–90 秒实时电影式展示。
- Explore Mode：自由探索、相机控制、互动和截图。
- Gift Mode：个性化数字贺卡与礼物彩蛋。

## 开发路线

M0–M1：工程与渲染基础；M2–M3：核心视觉；M4–M6：完整圣诞世界；M7–M8：角色与电影动画；M9–M11：音乐、交互与个性化；M12–M13：质量优化与发布。

许可证及第三方资源授权将在开发阶段确定。私人贺卡配置与公共版本分离。

## 本地开发

需要 Node.js 24、npm 和支持 WebGL 2 的浏览器。在仓库根目录运行：

```sh
npm ci
npm run dev
```

打开 Vite 输出的网址。构建生产包、运行浏览器测试及预览：

```sh
npx playwright install chromium
npm run build
npm test
npm run preview
```

静态构建输出在 `dist/`。参见[里程碑记录](docs/milestones/STATUS.md)和[技术选型](docs/architecture/technology-selection.md)。

`npm run evidence:m5 -- --gpu-captures` 在 Microsoft Edge 中截取冬景。生产构建后运行 `npm run perf:m5`，可在真实 GPU 上执行画质矩阵、长时连续运行和上下文恢复。参见 [M5 复现步骤](docs/milestones/M5.md#reproduction)。

`npm run evidence:m4 -- --gpu-captures` 构建并用 Microsoft Edge 截取 M4 画面。构建后运行 `npm run perf:m4` 可以测量实际 GPU 性能。对照测试、长时运行和资源切换命令见 [M4 复现步骤](docs/milestones/M4.md#reproduction)。

`npm run evidence:m3` 构建并截图。加上 `-- --gpu-captures` 可用已安装的 Microsoft Edge 截图。构建后运行 `npm run perf:m3` 可在 Edge 中测量物理 GPU，并将实际渲染器、绘制分辨率和原始采样写入 `.m3-results/`。M2 基线仍可使用对应的 M2 命令复现。
