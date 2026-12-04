# MerryChristmas

**A Little Magic for the Winter Night.**

电影级实时三维圣诞场景与交互式数字贺卡项目，计划包含程序化圣诞树、GPU 魔法粒子、冬夜森林、暖窗木屋、互动礼物、动画奶牛猫、背景音乐及个性化祝福。

## 当前状态

M1 已实现 Christmas Rendering Lab。实时 WebGL 2 场景包含 M0 金色五角星、PBR 装饰球、阴影和 HDR Bloom。拖动可旋转视角，滚轮或双指手势可缩放。使用 **Reset view** 恢复初始构图，在 **Rendering settings** 中调整画质、曝光、主光及调试面板。

![Christmas Rendering Lab 桌面 High 实拍](docs/screenshots/m1-desktop-high.png)

参见 [M1 验收报告](docs/milestones/M1.md)和[渲染架构](docs/architecture/rendering-engine.md)。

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
