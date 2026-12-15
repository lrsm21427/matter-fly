# 参与贡献 · Contributing

欢迎任何人修改代码、改进画面、补充测试或修正文档。PR 可以用中文或英文撰写。

Everyone is welcome to contribute code, visual improvements, tests, or documentation. Write your pull request in English or Chinese.

## 1. 创建分支 · Start a branch

[Fork 本仓库 / Fork this repository](https://github.com/lrsm21427/matter-fly/fork)

将 `YOUR-USERNAME` 换成你的 GitHub 用户名，从自己 Fork 的 `master` 创建分支。推荐使用 Node.js 22。

Replace `YOUR-USERNAME` with your GitHub username and branch from `master` in your fork. We recommend Node.js 22.

```sh
git clone https://github.com/YOUR-USERNAME/matter-fly.git
cd matter-fly
git switch -c fix/landing
npm ci
npm run dev
```

## 2. 修改与验证 · Make and verify changes

打开终端显示的本地地址，修改代码并检查效果。用另一个终端在项目根目录执行测试和构建。

Open the local URL printed by Vite, make your changes, and check the result. Run the tests and build from the project root in a second terminal.

```sh
npm test
npm run build
```

| 改动 · Change | 建议验证 · Suggested checks |
| --- | --- |
| 渲染 · Rendering | 在相同视角和光照下对比前后截图。路径追踪使用相同采样数。<br>Compare screenshots using the same camera and lighting. Match the sample count for path tracing. |
| 驾驶 · Flight | 按 F 着陆，沿曲面爬行，再按空格起飞。检查退出驾驶后是否恢复原视角。<br>Press F to land, crawl along a curved surface, then press Space to take off. Check that exiting flight restores the previous view. |
| 几何与贴图 · Geometry and textures | 主体几何改变后运行 `npm run bake`。贴图生成命令见 [README](README.md)。<br>Run `npm run bake` after changing the main mesh. See the [English README](README.en.md) for texture generation commands. |

## 3. 提交 PR · Open a pull request

只暂存本次改动涉及的文件。下面以修复着陆为例，请按实际改动替换路径和提交说明。

Stage only files related to your change. Adapt the paths and commit message in this landing fix example.

```sh
git add src/pilot.js tools/pilot.test.mjs
git diff --cached
git commit -m "fix: keep the fly above the surface on landing"
git push -u origin HEAD
```

提交前缀 · Commit prefixes

- `feat:` 新功能 / feature · `fix:` 修复 / bug fix · `docs:` 文档 / documentation
- `test:` 测试 / tests · `perf:` 性能 / performance · `refactor:` 重构 / refactoring

在你的 Fork 中选择 **Compare & pull request**，目标设为 **`lrsm21427/matter-fly` 的 `master` 分支**。说明改动原因和验证结果，画面变化可附对比图。后续修改推送到同一分支即可更新 PR。

Select **Compare & pull request** in your fork. Set the base repository to **`lrsm21427/matter-fly`** and the base branch to **`master`**. Explain why you made the change and how you checked it. For visual changes, include before and after screenshots if possible. Push follow-up changes to the same branch to update the PR.
