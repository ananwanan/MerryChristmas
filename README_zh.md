# MerryChristmas

**A Little Magic for the Winter Night.**

电影级实时三维圣诞场景与交互式数字贺卡项目，计划包含程序化圣诞树、GPU 魔法粒子、冬夜森林、暖窗木屋、互动礼物、动画奶牛猫、背景音乐及个性化祝福。

## 当前状态

M4 首页展示冬夜中的程序化冷杉。金色粒子光带沿树冠向上流动，星尘从枝叶和树梢逸出，三层飘雪具有各自的空间深度。GPU 实例化松针、树皮和枝头积雪采用独立材质，并接入 HDR 环境反射、环境光遮蔽和可选景深。拖动旋转，使用滚轮或双指手势缩放，或通过相机菜单切换八种远近视角。展开 **Rendering settings** 可切换四档画质、四套光照、粒子开关、雪量、风力、动画速度以及高级诊断。修改种子、树型或积雪后，点击 **Regenerate tree** 生成新树。

![冬夜预设桌面 High 实拍](docs/screenshots/m4-tree-three-quarter.png)

使用 `?scene=lab` 可打开 Christmas Rendering Lab 检查材质与光照。参见 [M4 粒子系统与验收](docs/milestones/M4.md)、[M3/M4 同机位对比](docs/screenshots/m4-m3-comparison.png)、[M3 验收报告](docs/milestones/M3.md)、[M2 实现与验收证据](docs/milestones/M2.md)及[程序化树体架构](docs/architecture/procedural-tree.md)。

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

`npm run evidence:m4 -- --gpu-captures` 构建并用 Microsoft Edge 截取 M4 画面。构建后运行 `npm run perf:m4` 可以测量实际 GPU 性能。对照测试、长时运行和资源切换命令见 [M4 复现步骤](docs/milestones/M4.md#reproduction)。

`npm run evidence:m3` 构建并截图。加上 `-- --gpu-captures` 可用已安装的 Microsoft Edge 截图。构建后运行 `npm run perf:m3` 可在 Edge 中测量物理 GPU，并将实际渲染器、绘制分辨率和原始采样写入 `.m3-results/`。M2 基线仍可使用对应的 M2 命令复现。
