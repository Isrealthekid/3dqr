# QR Sakura — Multi-Theme WebGPU Next.js Prompt

Paste the block below into Claude to generate the full implementation.

---

## Prompt

Build a Next.js 14 App Router page at `app/page.tsx` ("use client") that renders a scannable QR code as an interactive 3D scene using the browser's native WebGPU API. The system must support multiple swappable themes (cherry blossom tree, mountains + pine trees, city skyline, ocean waves) and per-slot color overrides with an instant live preview.

---

## Core concept

A QR code is a 2D grid of dark and light boolean modules. Every rendering decision — scene shape, column heights, block types, colors — flows from a pluggable **theme classifier** that reads that grid. The GPU pipeline (shaders, buffers, render passes) is shared across all themes and never rebuilt when the theme or palette changes.

The scene must remain **scannable** in both isometric 3D view and flat top-down view. Every block maps 1-to-1 to a QR module position.

---

## Tech stack

- Next.js 14 App Router, TypeScript, no external 3D library
- Browser WebGPU API (`navigator.gpu`) directly — no WebGL, no Three.js
- `qrcode-generator` for QR matrix
- `simplex-noise` for terrain-based themes
- All WebGPU code in a single "use client" component
- Inline styles only — no Tailwind, no CSS modules needed

Install: `npm install qrcode-generator simplex-noise && npm install -D @types/webgpu`

---

## Data types

```typescript
interface BlockDescriptor {
  blockType: number;    // 0–7, indexes into palette uniform
  y: number;           // world-space Y position of this block
  colorNoise: number;  // per-instance variation ±0.1
}

interface Theme {
  name: string;
  icon: string;
  palette: [number, number, number, number][];  // 8 RGBA entries, floats 0–1
  classify(
    row: number, col: number,
    isDark: boolean,
    matrix: boolean[][], gridSize: number
  ): BlockDescriptor[];
}
```

---

## Themes — implement all four

### 1. Sakura tree (default)

Classify by radial distance from grid center:

- `trunkRadius = 2`: TRUNK (blockType 2, brown stacked columns)
- `canopyOuterRadius = gridSize * 0.4`: inside = CHERRY_BLOSSOM (blockType 1)
  - Dome stacking: `t = 1 - dist/canopyOuterRadius`
  - `layersHere = max(3, round(maxLayers * (0.25 + 0.75 * t * t)))`
  - `domeOffset = floor(t * 3) * cubeHeight`
  - Stack layersHere blocks from `canopyBaseHeight + domeOffset` upward
  - Add 0–2 extra blocks using seeded noise (stable across re-renders)
- Outside canopy: GRASS (blockType 3) at ground, FALLEN_PETAL (blockType 4) under canopy edge
- Light modules: DIRT (blockType 0, bright cream)

Default palette:
```
0: [0.96, 0.87, 0.70, 1.0]  // Dirt/path — cream
1: [0.91, 0.63, 0.69, 1.0]  // Cherry blossom — pink
2: [0.55, 0.37, 0.24, 1.0]  // Trunk — brown
3: [0.42, 0.67, 0.37, 1.0]  // Grass — green
4: [0.79, 0.63, 0.48, 1.0]  // Fallen petals — tan
5: [0.94, 0.95, 1.00, 1.0]  // Snow/accent — near white
6: [0.67, 0.67, 0.67, 1.0]  // Reserved A
7: [0.47, 0.47, 0.47, 1.0]  // Reserved B
```

### 2. Mountains + pine trees

Use `simplex-noise` to generate a 2D heightmap. Seed with a constant so it's stable.

```typescript
const noise = createNoise2D(() => 0.42);  // seeded

function classify(row, col, isDark, matrix, gridSize): BlockDescriptor[] {
  const nx = col / gridSize, ny = row / gridSize;
  const h = (noise(nx * 3, ny * 3) * 0.6 + noise(nx * 7, ny * 7) * 0.4 + 1) / 2;
  const stackHeight = Math.max(1, Math.round(h * maxLayers));

  const blocks: BlockDescriptor[] = [];
  for (let i = 0; i < stackHeight; i++) {
    const isSnow = i > stackHeight * 0.8;
    const isAlpine = i > stackHeight * 0.4;
    blocks.push({
      blockType: isSnow ? 5 : isAlpine ? 1 : 3,
      y: i * cubeHeight,
      colorNoise: seededNoise(row, col, i)
    });
  }

  // Pine tree on local peaks — only on dark modules
  if (isDark && isPeak(row, col, matrix)) {
    for (let p = 0; p < 3; p++) {
      blocks.push({
        blockType: 4,  // pine
        y: stackHeight * cubeHeight + p * cubeHeight * 0.7,
        colorNoise: seededNoise(row, col, 100 + p)
      });
    }
  }
  return blocks;
}

// isPeak: noise value is local max among 8 neighbours
```

Mountain palette:
```
0: [0.78, 0.69, 0.42, 1.0]  // Sandy ground
1: [0.54, 0.50, 0.44, 1.0]  // Rock face
2: [0.39, 0.40, 0.37, 1.0]  // Dark rock
3: [0.35, 0.50, 0.25, 1.0]  // Alpine grass
4: [0.18, 0.35, 0.11, 1.0]  // Pine tree
5: [0.94, 0.95, 1.00, 1.0]  // Snow
6: [0.67, 0.67, 0.67, 1.0]  // Reserved
7: [0.47, 0.47, 0.47, 1.0]  // Reserved
```

### 3. City skyline

Column height from noise, buildings taller near center. Dark modules = buildings, light = roads.

- Building height: `h = 2 + round(noise(col*0.5, row*0.5) * maxLayers * centralBoost)`
- `centralBoost = 1 + (1 - dist/maxDist) * 1.5`
- Top block of tall buildings (height > 70% max): add antenna (blockType 5, 1 block)
- Light modules: ROAD (blockType 0, dark gray)
- Block types: 0=road, 1=glass tower, 2=brick building, 3=concrete, 4=rooftop, 5=antenna

### 4. Ocean waves

Use sinusoidal height variation. Light modules = sandy beach, dark = water at varying depths.

- `waveH = sin(col * 0.8 + phaseOffset) * cos(row * 0.6) * 0.5 + 0.5`
- `stackHeight = max(1, round(waveH * 4))`
- Top block: white foam (blockType 5) if waveH > 0.75
- Light modules near edges: SAND (blockType 0), elsewhere SHALLOW (blockType 1)
- Dark modules: DEEP (blockType 2), foam cap on peaks

---

## GPU rendering

### Instance buffer

Pack all BlockDescriptors into a `Float32Array`. Per-instance stride = 8 floats:

```
[posX, posY, posZ, blockType (as float), layerIndex, colorNoise, pad, pad]
```

One instanced draw call renders all blocks. Rebuild this buffer when QR text or theme changes.

### Palette uniform buffer

```wgsl
struct PaletteUniform {
  colors: array<vec4<f32>, 8>,
}
```

128 bytes total. Re-upload only when theme changes or user overrides a slot color. No pipeline rebuild.

### Camera uniform buffer

```wgsl
struct CameraUniform {
  viewProj: mat4x4<f32>,
  sunDir: vec3<f32>,
  progress: f32,    // 0 = isometric, 1 = flat top-down
  time: f32,
  _pad: vec3<f32>,
}
```

---

## WGSL shaders

Embed as template literals in the TypeScript file.

### Vertex shader

- Receive instance data via `@location()` attributes
- Apply translation (posX, posY, posZ) + uniform cube scale to unit cube
- Multiply by `viewProj`
- Pass to fragment: `worldPos`, `normal`, `blockType`, `layerIndex`, `colorNoise`, `uvFace` (0–1 on each face)

### Fragment shader

Implement this pipeline in order:

1. **Base color**: `palette.colors[u32(blockType)]` with `± colorNoise * 0.1` variation
2. **Sun lighting**: `dot(normal, normalize(vec3(0.6, 1.0, 0.5)))`, warm tint `vec3(1.0, 0.97, 0.88)`, intensity 0.85
3. **Ambient**: 0.25
4. **Column self-shadowing**: `layerRatio = min(layerIndex / 15.0, 1.0)`, AO = `0.65 + layerRatio * 0.35`
5. **Ground shadow**: blocks whose XZ position falls inside the canopy/mountain footprint get `shadow *= 0.7`
6. **Height AO on trunk/columns**: `1.0 at top, 0.7 at base`, lerp by normalized Y
7. **Rounded edge effect**: `edgeDark = 1.0 - smoothstep(0.4, 0.5, max(abs(uvFace.x - 0.5), abs(uvFace.y - 0.5)) * 2.0) * 0.15`. Fade out: `edgeFactor = mix(edgeDark, 1.0, smoothstep(0.7, 0.9, progress))`
8. **ACES tonemap**: `x*(2.51*x+0.03)/(x*(2.43*x+0.59)+0.14)` per channel
9. Output `vec4(color, 1.0)`

---

## Drop shadow pass

Render before main scene. One screen-aligned quad:

```wgsl
let centered = uv - vec2(0.5 + sunOffsetX * (1.0 - progress), 0.48);
let falloff = exp(-dot(centered, centered) * 2.5);
let alpha = 0.08 * falloff * (1.0 - progress * 0.9);
return vec4(0.0, 0.0, 0.0, alpha);
```

`sunOffsetX = 0.06`, use additive blending.

---

## Camera & view transition

- **Isometric**: `angleY = 0.78`, `angleX = -0.55`, orthographic projection
- **Flat/top-down**: `angleY = 0.0`, `angleX = -PI/2`
- On canvas click: toggle `isFlatRef.current`, set `target = isFlat ? 1 : 0`
- Each frame:
  ```typescript
  rawProgressRef.current += (target - rawProgressRef.current) * Math.min(1, 3.5 * dt);
  progressRef.current = easeInOutCubic(rawProgressRef.current);
  // easeInOutCubic: t < 0.5 ? 4t³ : 1 - pow(-2t+2, 3)/2
  ```
- Upload `progressRef.current` to camera uniform every frame

---

## React component structure

```
app/
  page.tsx     — "use client", full implementation (single file)
  layout.tsx   — minimal, viewport meta only
```

### Refs (GPU state — never in React state)
`canvasRef, deviceRef, pipelineRef, instanceBufferRef, paletteBufferRef, uniformBufferRef, depthTextureRef, progressRef, rawProgressRef, isFlatRef, rafRef, blockCountRef`

### State (drives re-renders)
```typescript
const [qrText, setQrText] = useState('https://example.com');
const [themeIndex, setThemeIndex] = useState(0);
const [paletteOverrides, setPaletteOverrides] = useState<Record<number, string>>({});
const [blockCount, setBlockCount] = useState(0);
const [panelOpen, setPanelOpen] = useState(false);
```

### Effect chain
- **Mount**: `initWebGPU()` → `buildScene()` → `startRenderLoop()`
- **`qrText` change**: `rebuildInstanceBuffer()` (no pipeline rebuild)
- **`themeIndex` change**: `reclassify()` → `rebuildInstanceBuffer()` + `uploadPalette()`
- **`paletteOverrides` change**: `uploadPalette()` only (128 bytes, instant)
- **Unmount**: `cancelAnimationFrame(rafRef.current)` + `deviceRef.current?.destroy()`

### Render loop
```typescript
function renderLoop(ts: number) {
  rafRef.current = requestAnimationFrame(renderLoop);
  const dt = Math.min((ts - prevTs) / 1000, 0.05);
  // Update progress lerp
  // Write to uniformBuffer (camera angles, progress, time)
  // Encode drop shadow pass
  // Encode main scene pass
  // Submit
}
```

---

## UI layout

All positioned absolutely over the full-viewport canvas (black background):

**Top-center** — `"Tap to toggle view"` badge, fades with CSS opacity after 3 seconds

**Bottom-left panel** — semi-transparent, backdrop-blur:
- Text `<input>` for QR content (onInput triggers rebuild)
- Gray caption: `{blockCount.toLocaleString()} blocks`

**Bottom-right panel** — semi-transparent, backdrop-blur:
- Theme icons in a row (🌸 ⛰️ 🏙️ 🌊), active highlighted
- Expand button opens color overrides section
- Color override section: 8 labeled color pickers, one per block slot
  - Label = slot name from active theme (e.g. "Cherry blossom")
  - `<input type="color">` pre-filled with current palette hex
  - On change: `setPaletteOverrides(prev => ({...prev, [slotIndex]: newHex}))`
- "Reset colors" button clears overrides

**WebGPU unsupported fallback** — if `!navigator.gpu`, render a centered message instead of canvas

---

## Seeded noise helper

Use a deterministic hash for per-instance color variation so it's stable across re-renders:

```typescript
function seededNoise(row: number, col: number, layer: number): number {
  const n = Math.sin(row * 127.1 + col * 311.7 + layer * 74.3) * 43758.5453;
  return (n - Math.floor(n)) * 2 - 1;  // -1 to 1
}
```

---

## What to deliver

A single complete `app/page.tsx` that is copy-paste runnable after:

```bash
npm install qrcode-generator simplex-noise
npm install -D @types/webgpu
```

Include: all four Theme objects, all WGSL shader source, all buffer layouts, all React hooks, the full render loop, QR builder, seeded noise helper, and the full UI. Do not split into multiple files. Do not use external CSS.
