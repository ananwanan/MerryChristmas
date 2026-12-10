# MerryChristmas

**A Little Magic for the Winter Night.**

电影级实时三维圣诞场景与交互式数字贺卡项目，计划包含程序化圣诞树、GPU 魔法粒子、冬夜森林、暖窗木屋、互动礼物、动画奶牛猫、背景音乐及个性化祝福。

## 当前状态

默认冬日场景在雪地空地上摆放了一棵完整装饰的圣诞树。拖动环绕可查看玻璃球、金属球、灯串和立体金星，点击礼物可开启盒盖。**Camera view** 提供彩球、星星、礼物和丝带特写，**Rendering settings → Christmas decorations** 可调整主题、灯光和装饰开关。

![M6 装饰冬景由 RTX 4060 Ti 实时渲染](docs/screenshots/m6-overview.png)

`?scene=tree` 打开 Tree Only，`?scene=lab` 打开 Christmas Rendering Lab。参见 [M6 实现与验收报告](docs/milestones/M6.md)、[装饰系统架构](docs/architecture/decoration-system.md)和[冬日环境架构](docs/architecture/winter-environment.md)。

## 开发规范

[完整项目开发提示词](PROJECT_PROMPT.md) 包含技术选型、艺术设计、渲染系统、性能目标、测试要求、M0–M13 里程碑及验收标准。当前技术栈为 TypeScript、Three.js、WebGL 2、Vite、npm 和 Playwright。

## 三种模式

- Cinema Mode：在冬日场景播放 90 秒实时短片。
- Explore Mode：自由探索、相机控制、互动和截图。
- Gift Mode：规划中的个性化数字贺卡。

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

### 圣诞短片

在冬日场景选择 **Play Film** 播放约 90 秒的实时短片。可用进度条或左右方向键定位，空格暂停或继续，Home 回到开场，Esc 退出。**Greeting Card** 可直接打开静态终章。截图、性能验证及音频 Cue 接口见 [M8 里程碑](docs/milestones/M8.md)。

打开右上角 **Sound**，选择 **Enable Sound**，即可听到原创探索音乐、电影配乐和冬夜环境声。面板可调节各类音量、静音或关闭三维定位。音量偏好会保留，每次访问仍需通过交互解锁浏览器音频。详见 [M9 圣诞交响](docs/milestones/M9.md)。

### 冬日场景中的可可

通过相机选择器切换可可的特写和场景镜头。设置面板中的 Coco 区域可控制角色显示、自主行为、互动和毛发细节。查看 [M7 验收记录](docs/milestones/M7.md)和[本地私人模型流程](docs/rendering/coco-model.md)。
