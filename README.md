# MATTER · 苍蝇驾驶模拟器｜基于 GPT6.3 ASTRA

[English](README.en.md) · [下载驾驶版](https://github.com/lrsm21427/matter-fly/releases/latest/download/Matter-Fly.html) · [下载展示版](https://github.com/lrsm21427/matter-fly/releases/latest/download/Matter.html) · [参与贡献](CONTRIBUTING.md)

从一只苍蝇的视角探索一坨大便。贴着水面飞行，降落在螺旋状的表面，沿着褶皱一路爬到顶端。也可以退出驾驶，环绕观察这组用 Three.js 搭建的微距场景。

> **项目署名 · 基于 GPT6.3 ASTRA**
>
> 飞行控制、碰撞检测和 Three.js 渲染都在浏览器本地完成。下载离线版后，无需联网、安装模型或配置 API 密钥。

**Fly, land and crawl in first person.** Explore a procedural Three.js scene from a housefly’s point of view, or switch to the interactive viewer for a path-traced still. [Read the English guide](README.en.md).

![第一人称驾驶画面，可见苍蝇前足、准星、飞行高度与速度](Matter-Fly.png)

## 直接体验

在 [Releases](https://github.com/lrsm21427/matter-fly/releases) 中下载一个 HTML 文件，用启用硬件加速的 Chrome 或 Edge 打开。两个版本都包含完整场景和全部资源，可离线运行，区别只在初始视角。浏览器需支持 WebGL 2 和 `EXT_color_buffer_float`。

- **驾驶版**打开即飞。将准星对准模型，按 **F** 着陆，再按 **W** 爬行。按 **F** 或空格重新起飞。
- **展示版**从全景开始。点击右上角「苍蝇驾驶」即可进入第一人称模式。退出驾驶后恢复原来的镜头与渲染模式。

## 驾驶操作

| 操作 | 键鼠 | 触屏 |
| --- | --- | --- |
| 前后、侧移 | WASD | 左下摇杆 |
| 转向 | 拖动画面、方向键，或单击画面锁定鼠标 | 滑动画面 |
| 上升、下降 | 空格、Q | 右侧上、下箭头 |
| 加速 | 按住 Shift | — |
| 着陆、取消着陆、起飞 | F | 橙色按钮 |
| 恢复起始位置 | R | 右上复位按钮 |
| 退出驾驶 | Esc，鼠标锁定时先按一次释放 | 退出驾驶 |

飞行时碰到地面或模型会自动切换到爬行。可以直接从地面爬上模型侧壁。高度和速度按苍蝇体长约 6 毫米换算。

## 展示与渲染

拖动旋转，滚轮或双指缩放，按 **R** 恢复视角。实时模式下按空格暂停动画。工具栏可开启自动环绕、调节顶光与臭气、改变苍蝇数量、切换水迹与反射，并保存不含界面的 PNG。

- **实时渲染**使用屏幕空间反射（SSR），以镜像相机补充屏幕外的信息。驾驶模式始终使用实时渲染。
- **路径追踪**定格动画，对主体和水面反射进行光线求交，每条路径最多 4 次反弹，每像素最多 256 次采样。转动相机或调节参数会重新累积采样。苍蝇按深度合成，体积臭气和丁达尔光束通过光线步进绘制，地面遮蔽与顶光阴影预先计算。
- **4K 导出**在地址末尾加上 `?quality=4k`，重新载入后点击相机按钮。16∶9 的窗口输出 3840 × 2160，其他比例保留构图，长边最多 3840 像素。高分辨率会增加显存占用和采样时间。

<details>
<summary>查看 4K 路径追踪成图</summary>

![纯白摄影棚中的程序化螺旋模型、体积雾和水迹](Matter-4K.png)

</details>

## 本地开发

使用 Node.js 22 和 npm。贴图与预计算数据已经随源码提供，运行场景无需 Python。

```sh
git clone https://github.com/lrsm21427/matter-fly.git
cd matter-fly
npm ci
npm run dev
```

打开终端显示的地址。也可以在地址末尾加上 `#fly` 直接进入驾驶模式。

| 命令 | 用途 |
| --- | --- |
| `npm test` | 检查几何接缝、数据尺寸、飞行避障、起降、爬行和驾驶切换 |
| `npm run build` | 生成网站入口 `dist/index.html` 和两个独立文件 `dist/Matter.html`、`dist/Matter-Fly.html` |
| `npm run preview` | 在本机预览构建后的网站 |

## 重建场景资源

模型、苍蝇、水迹和纹理都由项目里的代码生成。主体使用 4096 × 4096 的底色、法线、高度和 ORM 贴图。ORM 的红、绿、蓝通道分别保存环境遮蔽、粗糙度和金属度。水迹使用独立的同尺寸厚度图。

仅在修改生成算法或模型时重建相应资源。建议在 Python 虚拟环境中执行。

```sh
python -m pip install numpy opencv-python pillow
python tools/make_textures.py
python tools/puddles.py
npm run bake
npm test
npm run build
```

前两个脚本分别重建主体贴图和水迹。修改 [主体几何](src/sculpt.js) 后，运行 `npm run bake` 更新 `public/body.bin` 和 `public/floor.bin`。

## 一起修改

欢迎任何人 [Fork 仓库](https://github.com/lrsm21427/matter-fly/fork)，在自己的分支修改代码、贴图或文档，再向 `master` [提交 PR](https://github.com/lrsm21427/matter-fly/compare)。详见 [贡献指南](CONTRIBUTING.md)。发现问题也可以直接 [提交 Issue](https://github.com/lrsm21427/matter-fly/issues/new)。
