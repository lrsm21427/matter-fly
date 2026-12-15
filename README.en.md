# MATTER · Housefly Simulator — Based on GPT6.3 ASTRA

[中文](README.md) · [Download flight mode](https://github.com/lrsm21427/matter-fly/releases/latest/download/Matter-Fly.html) · [Download viewer](https://github.com/lrsm21427/matter-fly/releases/latest/download/Matter.html) · [Contribute](CONTRIBUTING.md)

Explore a pile of poop from a housefly’s point of view. Skim the puddles, land on a ridge and climb the spiral to the tip. Switch to the Three.js viewer to orbit the scene or render a path-traced still.

> **Project credit · Based on GPT6.3 ASTRA**
>
> Flight controls, collision detection and Three.js rendering all run locally in the browser. Once downloaded, the offline edition needs no internet connection, model installation or API key.

![First-person view with articulated fly legs, a landing reticle and flight instruments](Matter-Fly.png)

## Try it offline

Download either HTML file from [Releases](https://github.com/lrsm21427/matter-fly/releases) and open it in Chrome or Edge with hardware acceleration enabled. Both files contain the whole scene and work offline. Your browser needs WebGL 2 and `EXT_color_buffer_float`.

- **Flight mode** starts in the air. Aim at a surface and press **F** to land. Press **W** to crawl, then **F** or **Space** to take off.
- **Viewer** starts in orbit view. Select **苍蝇驾驶** at the top right to take control of a fly. Exiting flight restores your previous camera and render mode.

The on-screen controls are in Chinese. The tables below describe how to use them.

## Flight controls

| Action | Keyboard and mouse | Touch |
| --- | --- | --- |
| Move and strafe | WASD | Left joystick |
| Look around | Drag, use the arrow keys, or click to lock the pointer | Swipe the scene |
| Ascend and descend | Space and Q | Up and down arrows |
| Accelerate | Hold Shift | — |
| Land, cancel landing or take off | F | Orange button |
| Reset position | R | Reset button at the top right |
| Exit flight | Esc, twice if the pointer is locked | 退出驾驶 |

Touching the ground or the model switches the fly to crawling. You can walk from the floor straight up the side of the pile. The instrument readings assume a fly about 6 mm long.

## Viewer and rendering

Drag to orbit, scroll or pinch to zoom, and press **R** to reset the camera. Press **Space** in real-time mode to pause the animation. The toolbar lets you orbit automatically, adjust lighting and odour density, change the fly count, toggle puddles and reflections, and save a PNG without the interface.

- **Real-time rendering (实时渲染)** uses screen-space reflections (SSR) with a mirrored camera for surfaces outside the frame. Flight always runs in real time.
- **Path tracing (路径追踪)** freezes the animation and traces the main mesh and water reflections with up to four bounces and 256 samples per pixel. Moving the camera or adjusting settings restarts accumulation. Flies are depth-composited, the odour and light shafts are ray-marched, and floor occlusion and shadows are precomputed.
- **4K export** is available by appending `?quality=4k` to the address, reloading and clicking the camera icon. A 16∶9 viewport produces 3840 × 2160 pixels. Other aspect ratios retain their framing with a maximum long edge of 3840 pixels. Higher resolutions take more GPU memory and render time.

<details>
<summary>View the 4K path-traced still</summary>

![The procedural model, volumetric haze and puddles in a white studio](Matter-4K.png)

</details>

## Local development

Use Node.js 22 and npm. The repository includes the textures and baked data, so you can run the scene without Python.

```sh
git clone https://github.com/lrsm21427/matter-fly.git
cd matter-fly
npm ci
npm run dev
```

Open the address printed in the terminal. Append `#fly` to start in the cockpit.

| Command | Result |
| --- | --- |
| `npm test` | Checks seams, data sizes, obstacle avoidance, landing, crawling, takeoff and mode changes |
| `npm run build` | Builds the website at `dist/index.html` and the standalone files `dist/Matter.html` and `dist/Matter-Fly.html` |
| `npm run preview` | Serves the production website locally |

## Regenerate the assets

The project generates its own meshes, flies, puddles and textures. The model uses 4096 × 4096 albedo, normal, height and ORM maps. The ORM map stores ambient occlusion, roughness and metalness in its red, green and blue channels. A separate 4096 × 4096 map stores water thickness.

Run the relevant steps only when modifying an asset generator or the geometry. A Python virtual environment is recommended.

```sh
python -m pip install numpy opencv-python pillow
python tools/make_textures.py
python tools/puddles.py
npm run bake
npm test
npm run build
```

The two Python scripts regenerate the model textures and the water map respectively. After editing the [sculpted mesh](src/sculpt.js), run `npm run bake` to update `public/body.bin` and `public/floor.bin`.

## Contributions

Everyone is welcome to [fork the repository](https://github.com/lrsm21427/matter-fly/fork), change the code, assets or documentation on a branch, and [open a pull request](https://github.com/lrsm21427/matter-fly/compare) against `master`. See the [contributing guide](CONTRIBUTING.md) for details or [file an issue](https://github.com/lrsm21427/matter-fly/issues/new) to report a problem.
