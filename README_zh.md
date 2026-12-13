# MerryChristmas

**A Little Magic for the Winter Night.**

电影级实时三维圣诞场景与交互式数字贺卡项目，包含程序化圣诞树、GPU 魔法粒子、冬夜森林、暖窗木屋、互动礼物、动画奶牛猫、背景音乐及可下载的节日祝福。

## 只属于你的圣诞节

点击 **Personalize**，写下祝福、宠物名和三份礼物的寄语，也可以设置场景、电影结尾、版式和尺寸。**Apply** 只应用当前草稿，**Save & apply** 还会保存到浏览器。按 **Escape** 放弃草稿。打开 **Greeting Card**，点击 **Save card** 导出 PNG。无字照片请用 **Photo Mode**。

默认构建输出公共包 dist。将私人配置放到 config/christmas.local.json，用 npm run build:private 生成 dist-private。私人素材只放在 assets-private/，私人截图保存在 output/private/。请勿上传私人包或把私人文件放入 public。浏览器本地存储未加密。详见[私人构建指南](docs/architecture/public-private-builds.md)和 [M11 验收记录](docs/milestones/M11.md)。

## 当前状态

[M11 个性化版本](docs/milestones/M11.md)默认打开冬夜森林。选择 **Play Film** 观看七章短片，选择 **Explore** 和 Coco 打招呼或打开礼物，选择 **Greeting Card** 保存片尾祝福。声音需要用户操作后才会开启。

拖动旋转，滚轮或双指缩放，在相机菜单选择特写。**Settings** 集中管理节日氛围和渲染参数。**Photo Mode** 可以冻结场景并导出最高 3840 × 2160 的 PNG。按 H 隐藏界面，再按 H 或轻触画面恢复。查看[桌面截图](docs/screenshots/m11-desktop.png)和[竖屏截图](docs/screenshots/m11-mobile.png)。

![M11 冬夜森林](docs/screenshots/m11-desktop.png)

按 [M11 验证说明](docs/milestones/M11.md)准备 M10 生产构建后，可运行 `npm run evidence:m11` 和 `npm run perf:m11`。维护者已于 2026 年 12 月 13 日确认 M9 人工试听和 M10 画面验收通过。M7.1 角色外观专项审批和实体手机验证仍待完成。

`?scene=tree` 打开 Tree Only，`?scene=lab` 打开 Christmas Rendering Lab。参见 [M6 实现与验收报告](docs/milestones/M6.md)、[装饰系统架构](docs/architecture/decoration-system.md)和[冬日环境架构](docs/architecture/winter-environment.md)。

## 开发规范

[完整项目开发提示词](PROJECT_PROMPT.md) 包含技术选型、艺术设计、渲染系统、性能目标、测试要求、M0–M13 里程碑及验收标准。当前技术栈为 TypeScript、Three.js、WebGL 2、Vite、npm 和 Playwright。

## 体验模式

- Cinema Mode：在冬日场景播放 90 秒实时短片。
- Explore Mode：自由探索、相机控制、互动和截图。
- Greeting Card 使用片尾镜头，提供四种贺卡版式。
- Photo Mode 支持导出带字或无字照片。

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
