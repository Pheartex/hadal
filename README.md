# HADAL

A real-time 3D website that sinks from the surface of the sea to 10,935 metres as you scroll. A foam cup you drew on goes down with you.

![The lander on its crane, about to go into the sea between concrete letters](docs/surface.jpg)

| Whale fall | Glass sphere |
|---|---|
| ![The lander passes between the ribs of a whale skeleton](docs/whale-fall.jpg) | ![A glass sphere with a rough sea and a lighthouse inside](docs/glass-sphere.jpg) |

- **No image files.** Every texture is computed on the graphics card at start-up
- **Models made with code.** All 3D models are generated in Blender with Python
- **One water model.** Light absorption, haze and shadow come from the same calculation in every material
- **Quality adjusts itself** to the measured frame time. On an RTX 4060 at 1440×810, 95% of frames take under 5.3 ms

## Try it

Download [`HADAL.html`](HADAL.html) and open it. The whole site is in that one file: no server, Node or internet needed.

To work on the code:

```
npm install
npm run dev
```

`npm run build` creates both `dist/` and `HADAL.html`.

## Controls

| | |
|---|---|
| Scroll | Dive |
| Move the mouse | Aim the lamp, the lantern and the sun; stir up the sediment |
| Hold the button or `L` | Turn the lamp off |
| Click | Send a sonar ping in the trench, step inside the glass sphere |
| The cup, bottom right | Draw on it |
| `Esc` | Close the open screen |

## Code

- `src/render`: the HDR rendering pipeline
- `src/scenes`: one file for each section
- `src/core`: scrolling, camera and sound
- `src/data/timeline.js`: stops and depths
- `blender`: Python scripts that build the models

**Built with:** three.js, GLSL, Blender, Vite\
**Made in:** December 2026

[Türkçe](README.tr.md)
