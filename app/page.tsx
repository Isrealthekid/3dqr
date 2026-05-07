"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import qrcode from "qrcode-generator";
import { createNoise2D } from "simplex-noise";

// ============================================================
// Constants
// ============================================================
const CUBE_HEIGHT = 0.35;
const MAX_LAYERS = 14;
const CANOPY_BASE_HEIGHT = CUBE_HEIGHT * 6;

// ============================================================
// Types
// ============================================================
interface BlockDescriptor {
  blockType: number;
  y: number;
  colorNoise: number;
}

interface Theme {
  name: string;
  icon: string;
  palette: [number, number, number, number][];
  slotNames: string[];
  classify(
    row: number,
    col: number,
    isDark: boolean,
    matrix: boolean[][],
    gridSize: number,
  ): BlockDescriptor[];
}

// ============================================================
// Seeded noise (stable across re-renders)
// ============================================================
function seededNoise(row: number, col: number, layer: number): number {
  const n =
    Math.sin(row * 127.1 + col * 311.7 + layer * 74.3) * 43758.5453;
  return (n - Math.floor(n)) * 2 - 1;
}

// ============================================================
// Theme: Sakura tree
// ============================================================
const sakuraTheme: Theme = {
  name: "Sakura",
  icon: "🌸",
  slotNames: [
    "Path / dirt",
    "Cherry blossom",
    "Trunk",
    "Grass",
    "Fallen petals",
    "Snow accent",
    "Reserved A",
    "Reserved B",
  ],
  // Tuned for QR scannability: every "light" slot has high luminance,
  // every "dark" slot has low luminance, so the cells above the canopy
  // (blossoms) and outside it (grass) read clearly different from the
  // dirt/petals on light cells.
  palette: [
    [0.97, 0.93, 0.8, 1.0], // dirt — bright cream
    [0.62, 0.22, 0.38, 1.0], // cherry blossom — deep rose (dark)
    [0.32, 0.2, 0.12, 1.0], // trunk — dark wood
    [0.2, 0.42, 0.18, 1.0], // grass — deep green (dark)
    [0.9, 0.78, 0.65, 1.0], // fallen petals — light peach
    [0.95, 0.96, 1.0, 1.0], // snow accent
    [0.67, 0.67, 0.67, 1.0],
    [0.47, 0.47, 0.47, 1.0],
  ],
  classify(row, col, isDark, _matrix, gridSize) {
    const center = (gridSize - 1) / 2;
    const dy = row - center;
    const dx = col - center;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const trunkRadius = 2;
    const canopyOuterRadius = gridSize * 0.4;

    const blocks: BlockDescriptor[] = [];

    if (!isDark) {
      // Light cells in the petal zone get fallen petals (tan, still light);
      // everywhere else, plain cream dirt. Both read as "light" from above
      // and below so the QR remains scannable.
      const inPetalZone =
        dist > canopyOuterRadius && dist <= canopyOuterRadius * 1.3;
      blocks.push({
        blockType: inPetalZone ? 4 : 0,
        y: 0,
        colorNoise: seededNoise(row, col, 0) * 0.5,
      });
      return blocks;
    }

    if (dist <= trunkRadius) {
      const trunkHeight = 6;
      for (let i = 0; i < trunkHeight; i++) {
        blocks.push({
          blockType: 2,
          y: i * CUBE_HEIGHT,
          colorNoise: seededNoise(row, col, i) * 0.4,
        });
      }
    } else if (dist <= canopyOuterRadius) {
      const t = 1 - dist / canopyOuterRadius;
      const layersHere = Math.max(
        3,
        Math.round(MAX_LAYERS * (0.25 + 0.75 * t * t)),
      );
      const domeOffset = Math.floor(t * 3) * CUBE_HEIGHT;
      const baseY = CANOPY_BASE_HEIGHT + domeOffset;
      for (let i = 0; i < layersHere; i++) {
        blocks.push({
          blockType: 1,
          y: baseY + i * CUBE_HEIGHT,
          colorNoise: seededNoise(row, col, i),
        });
      }
      const noiseVal = (seededNoise(row, col, 999) + 1) / 2;
      const extraN = Math.floor(noiseVal * 3);
      for (let e = 0; e < extraN; e++) {
        blocks.push({
          blockType: 1,
          y: baseY + (layersHere + e) * CUBE_HEIGHT,
          colorNoise: seededNoise(row, col, 1000 + e),
        });
      }
    } else {
      blocks.push({
        blockType: 3,
        y: 0,
        colorNoise: seededNoise(row, col, 0),
      });
    }

    return blocks;
  },
};

// ============================================================
// Theme: Mountains + pine trees
// ============================================================
const mountainNoise = createNoise2D(() => 0.42);
function mountainHeight(nx: number, ny: number): number {
  return (
    (mountainNoise(nx * 3, ny * 3) * 0.6 +
      mountainNoise(nx * 7, ny * 7) * 0.4 +
      1) /
    2
  );
}

const mountainsTheme: Theme = {
  name: "Mountains",
  icon: "⛰️",
  slotNames: [
    "Sandy ground",
    "Rock face",
    "Dark rock",
    "Alpine grass",
    "Pine tree",
    "Snow cap",
    "Reserved A",
    "Reserved B",
  ],
  palette: [
    [0.95, 0.88, 0.65, 1.0], // sand (LIGHT)
    [0.42, 0.4, 0.36, 1.0], // rock face (dark)
    [0.22, 0.22, 0.21, 1.0], // dark rock (very dark)
    [0.55, 0.72, 0.4, 1.0], // alpine grass (medium-light)
    [0.13, 0.25, 0.1, 1.0], // pine (very dark)
    [0.95, 0.96, 1.0, 1.0], // snow (LIGHT)
    [0.67, 0.67, 0.67, 1.0],
    [0.47, 0.47, 0.47, 1.0],
  ],
  classify(row, col, isDark, _matrix, gridSize) {
    const nx = col / gridSize;
    const ny = row / gridSize;
    const h = mountainHeight(nx, ny);
    const blocks: BlockDescriptor[] = [];

    if (!isDark) {
      // Light cells: low rolling sandy hills with snow caps — top and
      // bottom faces are always sand or snow, both read "light" to scanners.
      const stackHeight = Math.max(1, Math.round(h * MAX_LAYERS * 0.5));
      for (let i = 0; i < stackHeight; i++) {
        const isPeak = i > stackHeight * 0.7;
        blocks.push({
          blockType: isPeak ? 5 : 0,
          y: i * CUBE_HEIGHT,
          colorNoise: seededNoise(row, col, i),
        });
      }
      return blocks;
    }

    // Dark cells: tall rocky mountains. Bottom = rock face, top = dark rock.
    const stackHeight = Math.max(2, Math.round(h * MAX_LAYERS));
    for (let i = 0; i < stackHeight; i++) {
      const isHigh = i > stackHeight * 0.55;
      blocks.push({
        blockType: isHigh ? 2 : 1,
        y: i * CUBE_HEIGHT,
        colorNoise: seededNoise(row, col, i),
      });
    }

    let isPeak = true;
    for (let dr = -1; dr <= 1 && isPeak; dr++) {
      for (let dc = -1; dc <= 1 && isPeak; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = row + dr;
        const nc = col + dc;
        if (nr < 0 || nr >= gridSize || nc < 0 || nc >= gridSize) continue;
        const nh = mountainHeight(nc / gridSize, nr / gridSize);
        if (nh >= h) isPeak = false;
      }
    }
    if (isPeak && h > 0.35) {
      for (let p = 0; p < 3; p++) {
        blocks.push({
          blockType: 4,
          y: stackHeight * CUBE_HEIGHT + p * CUBE_HEIGHT * 0.7,
          colorNoise: seededNoise(row, col, 100 + p),
        });
      }
    }
    return blocks;
  },
};

// ============================================================
// Theme: City skyline
// ============================================================
const cityNoise = createNoise2D(() => 0.11);
const cityTheme: Theme = {
  name: "City",
  icon: "🏙️",
  slotNames: [
    "Pavement",
    "Glass tower",
    "Brick building",
    "Concrete tower",
    "Rooftop",
    "Accent",
    "Reserved A",
    "Reserved B",
  ],
  // Light slot (0) is now the pavement so light QR cells read light;
  // every building / rooftop slot is dark so dark QR cells read dark
  // from both the top face (rooftop) and the bottom face (base of stack).
  palette: [
    [0.86, 0.85, 0.82, 1.0], // pavement (LIGHT)
    [0.2, 0.3, 0.45, 1.0], // glass tower (dark blue)
    [0.35, 0.18, 0.16, 1.0], // brick building (dark red)
    [0.32, 0.32, 0.34, 1.0], // concrete tower (dark gray)
    [0.1, 0.1, 0.12, 1.0], // rooftop (very dark)
    [0.35, 0.18, 0.16, 1.0], // accent (matches brick — dark)
    [0.67, 0.67, 0.67, 1.0],
    [0.47, 0.47, 0.47, 1.0],
  ],
  classify(row, col, isDark, _matrix, gridSize) {
    if (!isDark) {
      return [
        {
          blockType: 0,
          y: 0,
          colorNoise: seededNoise(row, col, 0) * 0.2,
        },
      ];
    }
    const center = (gridSize - 1) / 2;
    const dist = Math.sqrt(
      (row - center) * (row - center) + (col - center) * (col - center),
    );
    const maxDist = (Math.SQRT2 * gridSize) / 2;
    const centralBoost = 1 + (1 - dist / maxDist) * 1.5;
    const noiseVal = (cityNoise(col * 0.5, row * 0.5) + 1) / 2;
    const h = Math.max(
      2,
      Math.round(2 + noiseVal * MAX_LAYERS * centralBoost * 0.6),
    );
    const buildingType =
      (Math.floor((seededNoise(row, col, 50) + 1) * 1.5) % 3) + 1;
    const blocks: BlockDescriptor[] = [];
    for (let i = 0; i < h; i++) {
      const isTop = i === h - 1;
      blocks.push({
        blockType: isTop ? 4 : buildingType,
        y: i * CUBE_HEIGHT,
        colorNoise: seededNoise(row, col, i) * 0.4,
      });
    }
    return blocks;
  },
};

// ============================================================
// Theme: Ocean waves
// ============================================================
const oceanTheme: Theme = {
  name: "Ocean",
  icon: "🌊",
  slotNames: [
    "Sand",
    "Shallow",
    "Deep water",
    "Mid water",
    "Crest",
    "Foam",
    "Reserved A",
    "Reserved B",
  ],
  palette: [
    [0.95, 0.88, 0.65, 1.0], // sand — bright
    [0.55, 0.85, 0.92, 1.0], // shallow — bright cyan
    [0.08, 0.22, 0.5, 1.0], // deep — very dark blue
    [0.18, 0.4, 0.65, 1.0], // mid water
    [0.65, 0.92, 0.95, 1.0], // crest
    [1.0, 1.0, 1.0, 1.0], // foam
    [0.67, 0.67, 0.67, 1.0],
    [0.47, 0.47, 0.47, 1.0],
  ],
  classify(row, col, isDark, _matrix, gridSize) {
    const waveH =
      Math.sin(col * 0.8) * Math.cos(row * 0.6) * 0.5 + 0.5;
    const stackHeight = Math.max(1, Math.round(waveH * 4));
    const blocks: BlockDescriptor[] = [];

    const edge = Math.min(row, col, gridSize - row - 1, gridSize - col - 1);
    const isEdge = edge < gridSize * 0.15;

    if (!isDark) {
      blocks.push({
        blockType: isEdge ? 0 : 1,
        y: 0,
        colorNoise: seededNoise(row, col, 0) * 0.3,
      });
      return blocks;
    }

    for (let i = 0; i < stackHeight; i++) {
      blocks.push({
        blockType: 2,
        y: i * CUBE_HEIGHT,
        colorNoise: seededNoise(row, col, i) * 0.4,
      });
    }
    return blocks;
  },
};

const THEMES: Theme[] = [
  sakuraTheme,
  mountainsTheme,
  cityTheme,
  oceanTheme,
];

// ============================================================
// QR matrix builder
// ============================================================
function buildQRMatrix(text: string): { matrix: boolean[][]; size: number } {
  const qr = qrcode(0, "M");
  qr.addData(text || " ");
  qr.make();
  const size = qr.getModuleCount();
  const matrix: boolean[][] = [];
  for (let r = 0; r < size; r++) {
    matrix[r] = [];
    for (let c = 0; c < size; c++) {
      matrix[r][c] = qr.isDark(r, c);
    }
  }
  return { matrix, size };
}

// ============================================================
// mat4 helpers (column-major Float32Array)
// ============================================================
type M4 = Float32Array;

function m4Multiply(out: M4, a: M4, b: M4): M4 {
  const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
  const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
  const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
  const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
  for (let i = 0; i < 4; i++) {
    const b0 = b[i * 4], b1 = b[i * 4 + 1], b2 = b[i * 4 + 2], b3 = b[i * 4 + 3];
    out[i * 4 + 0] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
    out[i * 4 + 1] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
    out[i * 4 + 2] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
    out[i * 4 + 3] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;
  }
  return out;
}

function m4Translate(x: number, y: number, z: number): M4 {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
}

function m4RotateY(angle: number): M4 {
  const c = Math.cos(angle), s = Math.sin(angle);
  return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
}

function m4RotateX(angle: number): M4 {
  const c = Math.cos(angle), s = Math.sin(angle);
  return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
}

function m4Ortho(
  left: number,
  right: number,
  bottom: number,
  top: number,
  near: number,
  far: number,
): M4 {
  const lr = 1 / (left - right);
  const bt = 1 / (bottom - top);
  const nf = 1 / (near - far);
  return new Float32Array([
    -2 * lr, 0, 0, 0,
    0, -2 * bt, 0, 0,
    0, 0, nf, 0,
    (left + right) * lr, (top + bottom) * bt, near * nf, 1,
  ]);
}

function m4LookAt(
  eyeX: number,
  eyeY: number,
  eyeZ: number,
  tX: number,
  tY: number,
  tZ: number,
  upX: number,
  upY: number,
  upZ: number,
): M4 {
  let fx = tX - eyeX;
  let fy = tY - eyeY;
  let fz = tZ - eyeZ;
  const flen = Math.hypot(fx, fy, fz) || 1;
  fx /= flen; fy /= flen; fz /= flen;

  let rx = fy * upZ - fz * upY;
  let ry = fz * upX - fx * upZ;
  let rz = fx * upY - fy * upX;
  const rlen = Math.hypot(rx, ry, rz) || 1;
  rx /= rlen; ry /= rlen; rz /= rlen;

  const ux = ry * fz - rz * fy;
  const uy = rz * fx - rx * fz;
  const uz = rx * fy - ry * fx;

  return new Float32Array([
    rx, ux, -fx, 0,
    ry, uy, -fy, 0,
    rz, uz, -fz, 0,
    -(rx * eyeX + ry * eyeY + rz * eyeZ),
    -(ux * eyeX + uy * eyeY + uz * eyeZ),
    fx * eyeX + fy * eyeY + fz * eyeZ,
    1,
  ]);
}

// pitch: positive = camera above the grid; negative = camera below.
// pitch = +π/2 → flat top-down; pitch = -π/2 → flat bottom-up.
// yaw rotates around the world Y axis.
function buildViewProj(
  yaw: number,
  pitch: number,
  gridSize: number,
  aspect: number,
): M4 {
  const center = (gridSize - 1) / 2;
  const distance = gridSize * 2;
  const dh = distance * Math.cos(pitch);
  const eyeX = center + dh * Math.sin(yaw);
  const eyeY = distance * Math.sin(pitch);
  const eyeZ = center + dh * Math.cos(yaw);

  const view = m4LookAt(
    eyeX, eyeY, eyeZ,
    center, 0, center,
    0, 1, 0,
  );

  const halfExtent = gridSize * 0.7;
  let halfW: number, halfH: number;
  if (aspect >= 1) {
    halfH = halfExtent;
    halfW = halfExtent * aspect;
  } else {
    halfW = halfExtent;
    halfH = halfExtent / aspect;
  }
  const proj = m4Ortho(-halfW, halfW, -halfH, halfH, 0.1, gridSize * 8);

  const viewProj = new Float32Array(16);
  m4Multiply(viewProj, proj, view);
  return viewProj;
}

// ============================================================
// Cube geometry — 36 vertices, 8 floats each (pos3, normal3, uv2)
// ============================================================
function createCubeVertices(): Float32Array {
  const verts: number[][] = [
    // +X
    [0.5, 0, -0.5, 1, 0, 0, 0, 0],
    [0.5, 1, -0.5, 1, 0, 0, 0, 1],
    [0.5, 1, 0.5, 1, 0, 0, 1, 1],
    [0.5, 0, -0.5, 1, 0, 0, 0, 0],
    [0.5, 1, 0.5, 1, 0, 0, 1, 1],
    [0.5, 0, 0.5, 1, 0, 0, 1, 0],
    // -X
    [-0.5, 0, 0.5, -1, 0, 0, 0, 0],
    [-0.5, 1, 0.5, -1, 0, 0, 0, 1],
    [-0.5, 1, -0.5, -1, 0, 0, 1, 1],
    [-0.5, 0, 0.5, -1, 0, 0, 0, 0],
    [-0.5, 1, -0.5, -1, 0, 0, 1, 1],
    [-0.5, 0, -0.5, -1, 0, 0, 1, 0],
    // +Y top
    [-0.5, 1, -0.5, 0, 1, 0, 0, 0],
    [-0.5, 1, 0.5, 0, 1, 0, 0, 1],
    [0.5, 1, 0.5, 0, 1, 0, 1, 1],
    [-0.5, 1, -0.5, 0, 1, 0, 0, 0],
    [0.5, 1, 0.5, 0, 1, 0, 1, 1],
    [0.5, 1, -0.5, 0, 1, 0, 1, 0],
    // -Y bottom
    [-0.5, 0, 0.5, 0, -1, 0, 0, 0],
    [-0.5, 0, -0.5, 0, -1, 0, 0, 1],
    [0.5, 0, -0.5, 0, -1, 0, 1, 1],
    [-0.5, 0, 0.5, 0, -1, 0, 0, 0],
    [0.5, 0, -0.5, 0, -1, 0, 1, 1],
    [0.5, 0, 0.5, 0, -1, 0, 1, 0],
    // +Z front
    [0.5, 0, 0.5, 0, 0, 1, 0, 0],
    [0.5, 1, 0.5, 0, 0, 1, 0, 1],
    [-0.5, 1, 0.5, 0, 0, 1, 1, 1],
    [0.5, 0, 0.5, 0, 0, 1, 0, 0],
    [-0.5, 1, 0.5, 0, 0, 1, 1, 1],
    [-0.5, 0, 0.5, 0, 0, 1, 1, 0],
    // -Z back
    [-0.5, 0, -0.5, 0, 0, -1, 0, 0],
    [-0.5, 1, -0.5, 0, 0, -1, 0, 1],
    [0.5, 1, -0.5, 0, 0, -1, 1, 1],
    [-0.5, 0, -0.5, 0, 0, -1, 0, 0],
    [0.5, 1, -0.5, 0, 0, -1, 1, 1],
    [0.5, 0, -0.5, 0, 0, -1, 1, 0],
  ];
  return new Float32Array(verts.flat());
}

// ============================================================
// WGSL shaders
// ============================================================
const SCENE_SHADER = /* wgsl */ `
struct CameraUniform {
  viewProj: mat4x4<f32>,
  sunDir: vec4<f32>,
  params: vec4<f32>,
};
struct PaletteUniform {
  colors: array<vec4<f32>, 8>,
};

@group(0) @binding(0) var<uniform> camera: CameraUniform;
@group(0) @binding(1) var<uniform> palette: PaletteUniform;

struct VOut {
  @builtin(position) position: vec4<f32>,
  @location(0) worldPos: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) uvFace: vec2<f32>,
  @location(3) blockType: f32,
  @location(4) layerIndex: f32,
  @location(5) colorNoise: f32,
};

@vertex
fn vs_main(
  @location(0) position: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) uvFace: vec2<f32>,
  @location(3) instancePos: vec3<f32>,
  @location(4) instanceData: vec3<f32>,
) -> VOut {
  let scaled = vec3<f32>(position.x, position.y * 0.35, position.z);
  let worldPos = scaled + instancePos;

  var out: VOut;
  out.position = camera.viewProj * vec4<f32>(worldPos, 1.0);
  out.worldPos = worldPos;
  out.normal = normal;
  out.uvFace = uvFace;
  out.blockType = instanceData.x;
  out.layerIndex = instanceData.y;
  out.colorNoise = instanceData.z;
  return out;
}

fn aces(x: vec3<f32>) -> vec3<f32> {
  let a = 2.51;
  let b = 0.03;
  let c = 2.43;
  let d = 0.59;
  let e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), vec3<f32>(0.0), vec3<f32>(1.0));
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4<f32> {
  let progress = camera.params.x;
  let idx = u32(clamp(in.blockType, 0.0, 7.0));
  var base = palette.colors[idx].rgb + vec3<f32>(in.colorNoise * 0.1);
  base = max(base, vec3<f32>(0.0));

  // Sun lighting
  let sunDir = normalize(vec3<f32>(0.6, 1.0, 0.5));
  let nDotL = max(dot(normalize(in.normal), sunDir), 0.0);
  let warm = vec3<f32>(1.0, 0.97, 0.88);
  let lit = base * (vec3<f32>(0.25) + warm * nDotL * 0.85);

  // Column self-shadowing — layerIndex now arrives as a fraction in
  // [0, 1] where 0 is the bottom of a stack and 1 is the top (or a
  // single-block cell). This keeps single ground blocks fully lit so
  // light QR cells stay bright next to dark ones.
  let layerFrac = clamp(in.layerIndex, 0.0, 1.0);
  let ao = mix(0.7, 1.0, layerFrac);
  var color = lit * ao;

  // Subtle height shading for tall structures only.
  let yNorm = clamp(in.worldPos.y / 5.0, 0.0, 1.0);
  let isElevated = step(0.05, in.worldPos.y);
  let hAO = mix(1.0, mix(0.88, 1.0, yNorm), isElevated);
  color = color * hAO;

  // Rounded edge effect (fades out at flat top-down)
  let edgeMax = max(abs(in.uvFace.x - 0.5), abs(in.uvFace.y - 0.5)) * 2.0;
  let edgeDark = 1.0 - smoothstep(0.4, 0.5, edgeMax) * 0.15;
  let edgeFactor = mix(edgeDark, 1.0, smoothstep(0.7, 0.9, progress));
  color = color * edgeFactor;

  color = aces(color);
  return vec4<f32>(color, 1.0);
}
`;

const SHADOW_SHADER = /* wgsl */ `
struct CameraUniform {
  viewProj: mat4x4<f32>,
  sunDir: vec4<f32>,
  params: vec4<f32>,
};
@group(0) @binding(0) var<uniform> camera: CameraUniform;

struct VOut {
  @builtin(position) position: vec4<f32>,
  @location(0) uv: vec2<f32>,
};

@vertex
fn vs_main(@builtin(vertex_index) i: u32) -> VOut {
  var positions = array<vec2<f32>, 6>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>( 1.0, -1.0),
    vec2<f32>( 1.0,  1.0),
    vec2<f32>(-1.0, -1.0),
    vec2<f32>( 1.0,  1.0),
    vec2<f32>(-1.0,  1.0),
  );
  var out: VOut;
  let p = positions[i];
  out.position = vec4<f32>(p, 0.999, 1.0);
  out.uv = p * 0.5 + vec2<f32>(0.5);
  return out;
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4<f32> {
  let progress = camera.params.x;
  let sunOffsetX = 0.06;
  let centered = in.uv - vec2<f32>(0.5 + sunOffsetX * (1.0 - progress), 0.48);
  let falloff = exp(-dot(centered, centered) * 2.5);
  let alpha = 0.08 * falloff * (1.0 - progress * 0.9);
  return vec4<f32>(0.0, 0.0, 0.0, alpha);
}
`;

// ============================================================
// Color helpers
// ============================================================
function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [
    parseInt(h.slice(0, 2), 16) / 255,
    parseInt(h.slice(2, 4), 16) / 255,
    parseInt(h.slice(4, 6), 16) / 255,
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toCh = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v * 255)))
      .toString(16)
      .padStart(2, "0");
  return `#${toCh(r)}${toCh(g)}${toCh(b)}`;
}

// ============================================================
// Page component
// ============================================================
export default function Page() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // GPU state — refs (never in React state)
  const deviceRef = useRef<GPUDevice | null>(null);
  const contextRef = useRef<GPUCanvasContext | null>(null);
  const formatRef = useRef<GPUTextureFormat | null>(null);

  const scenePipelineRef = useRef<GPURenderPipeline | null>(null);
  const shadowPipelineRef = useRef<GPURenderPipeline | null>(null);
  const sceneBindGroupRef = useRef<GPUBindGroup | null>(null);
  const shadowBindGroupRef = useRef<GPUBindGroup | null>(null);

  const cubeBufferRef = useRef<GPUBuffer | null>(null);
  const instanceBufferRef = useRef<GPUBuffer | null>(null);
  const cameraBufferRef = useRef<GPUBuffer | null>(null);
  const paletteBufferRef = useRef<GPUBuffer | null>(null);
  const depthTextureRef = useRef<GPUTexture | null>(null);

  const blockCountRef = useRef(0);
  const gridSizeRef = useRef(21);

  // Free orbit camera. pitch > 0 = above the grid, pitch < 0 = below.
  const yawRef = useRef(0.78);
  const pitchRef = useRef(0.55);
  const animTargetRef = useRef<{ yaw: number; pitch: number } | null>(null);
  const isDraggingRef = useRef(false);
  const lastPointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const rafRef = useRef<number>(0);
  const prevTsRef = useRef<number>(0);

  // React state — drives re-renders
  const [supported, setSupported] = useState(true);
  const [qrText, setQrText] = useState("https://example.com");
  const [themeIndex, setThemeIndex] = useState(0);
  const [paletteOverrides, setPaletteOverrides] = useState<
    Record<number, string>
  >({});
  const [blockCount, setBlockCount] = useState(0);
  const [panelOpen, setPanelOpen] = useState(false);
  const [showHint, setShowHint] = useState(true);
  const [ready, setReady] = useState(false);

  // Mirror the latest value of changing inputs into refs the GPU build
  // functions read (avoids stale closures in the rAF loop).
  const themeIndexRef = useRef(themeIndex);
  themeIndexRef.current = themeIndex;
  const overridesRef = useRef(paletteOverrides);
  overridesRef.current = paletteOverrides;
  const qrTextRef = useRef(qrText);
  qrTextRef.current = qrText;

  const buildScene = useCallback(() => {
    const device = deviceRef.current;
    if (!device) return;

    const { matrix, size } = buildQRMatrix(qrTextRef.current);
    gridSizeRef.current = size;
    const theme = THEMES[themeIndexRef.current];

    const data: number[] = [];
    let count = 0;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const blocks = theme.classify(r, c, matrix[r][c], matrix, size);
        const N = blocks.length;
        for (let i = 0; i < N; i++) {
          const b = blocks[i];
          // layerFrac: 0 at the bottom of a stack, 1 at the top. Single
          // blocks get 1 so they aren't shaded as if they were the bottom
          // of a column. Used by the shader for column self-shadowing.
          const layerFrac = N === 1 ? 1.0 : i / (N - 1);
          // [posX, posY, posZ, blockType, layerFrac, colorNoise, pad, pad]
          data.push(c, b.y, r);
          data.push(b.blockType, layerFrac, b.colorNoise);
          data.push(0, 0);
          count++;
        }
      }
    }

    const arr = new Float32Array(data);
    const requiredSize = Math.max(32, arr.byteLength);

    let buf = instanceBufferRef.current;
    if (!buf || buf.size < requiredSize) {
      buf?.destroy();
      buf = device.createBuffer({
        size: requiredSize,
        usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
        label: "instance buffer",
      });
      instanceBufferRef.current = buf;
    }
    if (arr.byteLength > 0) {
      device.queue.writeBuffer(
        buf,
        0,
        arr.buffer as ArrayBuffer,
        arr.byteOffset,
        arr.byteLength,
      );
    }
    blockCountRef.current = count;
    setBlockCount(count);
  }, []);

  const uploadPalette = useCallback(() => {
    const device = deviceRef.current;
    const buf = paletteBufferRef.current;
    if (!device || !buf) return;
    const theme = THEMES[themeIndexRef.current];
    const arr = new Float32Array(8 * 4);
    const overrides = overridesRef.current;
    for (let i = 0; i < 8; i++) {
      if (overrides[i]) {
        const [r, g, b] = hexToRgb(overrides[i]);
        arr[i * 4 + 0] = r;
        arr[i * 4 + 1] = g;
        arr[i * 4 + 2] = b;
        arr[i * 4 + 3] = 1;
      } else {
        const [r, g, b, a] = theme.palette[i];
        arr[i * 4 + 0] = r;
        arr[i * 4 + 1] = g;
        arr[i * 4 + 2] = b;
        arr[i * 4 + 3] = a;
      }
    }
    device.queue.writeBuffer(buf, 0, arr.buffer as ArrayBuffer);
  }, []);

  const ensureDepthTexture = useCallback(() => {
    const canvas = canvasRef.current;
    const device = deviceRef.current;
    if (!canvas || !device) return;
    const w = Math.max(1, canvas.width);
    const h = Math.max(1, canvas.height);
    const cur = depthTextureRef.current;
    if (cur && cur.width === w && cur.height === h) return;
    cur?.destroy();
    depthTextureRef.current = device.createTexture({
      size: { width: w, height: h, depthOrArrayLayers: 1 },
      format: "depth24plus",
      usage: GPUTextureUsage.RENDER_ATTACHMENT,
      label: "depth",
    });
  }, []);

  const resizeCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width * dpr));
    const h = Math.max(1, Math.floor(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ensureDepthTexture();
  }, [ensureDepthTexture]);

  const renderFrame = useCallback((ts: number) => {
    rafRef.current = requestAnimationFrame(renderFrame);

    const device = deviceRef.current;
    const ctx = contextRef.current;
    const canvas = canvasRef.current;
    const scenePipeline = scenePipelineRef.current;
    const shadowPipeline = shadowPipelineRef.current;
    const cubeBuf = cubeBufferRef.current;
    const instBuf = instanceBufferRef.current;
    const camBuf = cameraBufferRef.current;
    const sceneBG = sceneBindGroupRef.current;
    const shadowBG = shadowBindGroupRef.current;
    const depth = depthTextureRef.current;

    if (
      !device || !ctx || !canvas ||
      !scenePipeline || !shadowPipeline ||
      !cubeBuf || !instBuf || !camBuf ||
      !sceneBG || !shadowBG || !depth
    ) return;

    const dt = Math.min((ts - (prevTsRef.current || ts)) / 1000, 0.05);
    prevTsRef.current = ts;

    // Animate yaw/pitch toward target (e.g. when the reset button is pressed).
    const target = animTargetRef.current;
    if (target) {
      const k = Math.min(1, 6 * dt);
      yawRef.current += (target.yaw - yawRef.current) * k;
      pitchRef.current += (target.pitch - pitchRef.current) * k;
      if (
        Math.abs(target.yaw - yawRef.current) < 0.001 &&
        Math.abs(target.pitch - pitchRef.current) < 0.001
      ) {
        yawRef.current = target.yaw;
        pitchRef.current = target.pitch;
        animTargetRef.current = null;
      }
    }

    // "Flatness" goes 0 at the iso pitch and 1 when the camera is at either
    // flat top-down or flat bottom-up. Used by the shader to fade the rounded
    // edge highlight and to dim the drop shadow when the QR is being scanned.
    const flatness = Math.max(
      0,
      Math.min(
        1,
        (Math.abs(pitchRef.current) - 0.55) / (Math.PI / 2 - 0.55),
      ),
    );

    const aspect = canvas.width / canvas.height;
    const vp = buildViewProj(
      yawRef.current,
      pitchRef.current,
      gridSizeRef.current,
      aspect,
    );

    // 16 floats viewProj + 4 sunDir + 4 params = 24 floats = 96 bytes
    const cam = new Float32Array(24);
    cam.set(vp, 0);
    cam[16] = 0.6; cam[17] = 1.0; cam[18] = 0.5; cam[19] = 0;
    cam[20] = flatness;
    cam[21] = ts / 1000;
    cam[22] = 0; cam[23] = 0;
    device.queue.writeBuffer(camBuf, 0, cam.buffer as ArrayBuffer);

    const view = ctx.getCurrentTexture().createView();
    const encoder = device.createCommandEncoder();

    // Drop shadow pass — clear color, no depth
    {
      const pass = encoder.beginRenderPass({
        colorAttachments: [{
          view,
          clearValue: { r: 0.04, g: 0.05, b: 0.07, a: 1 },
          loadOp: "clear",
          storeOp: "store",
        }],
      });
      pass.setPipeline(shadowPipeline);
      pass.setBindGroup(0, shadowBG);
      pass.draw(6);
      pass.end();
    }

    // Main scene pass — load color, clear depth
    {
      const pass = encoder.beginRenderPass({
        colorAttachments: [{
          view,
          loadOp: "load",
          storeOp: "store",
        }],
        depthStencilAttachment: {
          view: depth.createView(),
          depthClearValue: 1.0,
          depthLoadOp: "clear",
          depthStoreOp: "store",
        },
      });
      pass.setPipeline(scenePipeline);
      pass.setBindGroup(0, sceneBG);
      pass.setVertexBuffer(0, cubeBuf);
      pass.setVertexBuffer(1, instBuf);
      if (blockCountRef.current > 0) {
        pass.draw(36, blockCountRef.current);
      }
      pass.end();
    }

    device.queue.submit([encoder.finish()]);
  }, []);

  // Mount: init WebGPU, build scene, start loop
  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.gpu) {
      setSupported(false);
      return;
    }

    let cancelled = false;
    let removeResize: (() => void) | null = null;

    (async () => {
      try {
        const adapter = await navigator.gpu.requestAdapter();
        if (!adapter) {
          setSupported(false);
          return;
        }
        if (cancelled) return;
        const device = await adapter.requestDevice();
        if (cancelled) return;
        const canvas = canvasRef.current;
        if (!canvas) return;

        const context = canvas.getContext("webgpu") as GPUCanvasContext;
        const format = navigator.gpu.getPreferredCanvasFormat();
        context.configure({ device, format, alphaMode: "premultiplied" });

        deviceRef.current = device;
        contextRef.current = context;
        formatRef.current = format;

        // Cube vertex buffer
        const cubeData = createCubeVertices();
        const cubeBuf = device.createBuffer({
          size: cubeData.byteLength,
          usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
          label: "cube vertices",
        });
        device.queue.writeBuffer(
          cubeBuf,
          0,
          cubeData.buffer as ArrayBuffer,
          cubeData.byteOffset,
          cubeData.byteLength,
        );
        cubeBufferRef.current = cubeBuf;

        // Camera uniform
        const camBuf = device.createBuffer({
          size: 96,
          usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
          label: "camera uniform",
        });
        cameraBufferRef.current = camBuf;

        // Palette uniform
        const palBuf = device.createBuffer({
          size: 128,
          usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
          label: "palette uniform",
        });
        paletteBufferRef.current = palBuf;

        // Bind group layouts
        const sceneBGL = device.createBindGroupLayout({
          entries: [
            {
              binding: 0,
              visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
              buffer: { type: "uniform" },
            },
            {
              binding: 1,
              visibility: GPUShaderStage.FRAGMENT,
              buffer: { type: "uniform" },
            },
          ],
        });
        const shadowBGL = device.createBindGroupLayout({
          entries: [
            {
              binding: 0,
              visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
              buffer: { type: "uniform" },
            },
          ],
        });

        // Scene pipeline
        const sceneShader = device.createShaderModule({ code: SCENE_SHADER });
        const scenePipeline = device.createRenderPipeline({
          label: "scene pipeline",
          layout: device.createPipelineLayout({ bindGroupLayouts: [sceneBGL] }),
          vertex: {
            module: sceneShader,
            entryPoint: "vs_main",
            buffers: [
              {
                arrayStride: 32,
                stepMode: "vertex",
                attributes: [
                  { shaderLocation: 0, offset: 0, format: "float32x3" },
                  { shaderLocation: 1, offset: 12, format: "float32x3" },
                  { shaderLocation: 2, offset: 24, format: "float32x2" },
                ],
              },
              {
                arrayStride: 32,
                stepMode: "instance",
                attributes: [
                  { shaderLocation: 3, offset: 0, format: "float32x3" },
                  { shaderLocation: 4, offset: 12, format: "float32x3" },
                ],
              },
            ],
          },
          fragment: {
            module: sceneShader,
            entryPoint: "fs_main",
            targets: [{ format }],
          },
          primitive: {
            topology: "triangle-list",
            cullMode: "back",
            frontFace: "ccw",
          },
          depthStencil: {
            format: "depth24plus",
            depthCompare: "less",
            depthWriteEnabled: true,
          },
        });
        scenePipelineRef.current = scenePipeline;

        // Shadow pipeline
        const shadowShader = device.createShaderModule({ code: SHADOW_SHADER });
        const shadowPipeline = device.createRenderPipeline({
          label: "shadow pipeline",
          layout: device.createPipelineLayout({ bindGroupLayouts: [shadowBGL] }),
          vertex: { module: shadowShader, entryPoint: "vs_main" },
          fragment: {
            module: shadowShader,
            entryPoint: "fs_main",
            targets: [{
              format,
              blend: {
                color: {
                  srcFactor: "src-alpha",
                  dstFactor: "one-minus-src-alpha",
                  operation: "add",
                },
                alpha: {
                  srcFactor: "one",
                  dstFactor: "one-minus-src-alpha",
                  operation: "add",
                },
              },
            }],
          },
          primitive: { topology: "triangle-list" },
        });
        shadowPipelineRef.current = shadowPipeline;

        sceneBindGroupRef.current = device.createBindGroup({
          layout: sceneBGL,
          entries: [
            { binding: 0, resource: { buffer: camBuf } },
            { binding: 1, resource: { buffer: palBuf } },
          ],
        });
        shadowBindGroupRef.current = device.createBindGroup({
          layout: shadowBGL,
          entries: [{ binding: 0, resource: { buffer: camBuf } }],
        });

        resizeCanvas();
        uploadPalette();
        buildScene();
        setReady(true);

        rafRef.current = requestAnimationFrame(renderFrame);

        const onResize = () => resizeCanvas();
        window.addEventListener("resize", onResize);
        removeResize = () => window.removeEventListener("resize", onResize);
      } catch (err) {
        console.error("WebGPU init failed", err);
        setSupported(false);
      }
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafRef.current);
      removeResize?.();
      depthTextureRef.current?.destroy();
      depthTextureRef.current = null;
      instanceBufferRef.current?.destroy();
      instanceBufferRef.current = null;
      cubeBufferRef.current?.destroy();
      cubeBufferRef.current = null;
      cameraBufferRef.current?.destroy();
      cameraBufferRef.current = null;
      paletteBufferRef.current?.destroy();
      paletteBufferRef.current = null;
      deviceRef.current?.destroy();
      deviceRef.current = null;
    };
  }, [renderFrame, resizeCanvas, buildScene, uploadPalette]);

  // QR text change — rebuild instance buffer
  useEffect(() => {
    if (!ready) return;
    buildScene();
  }, [qrText, ready, buildScene]);

  // Theme change — reclassify + repaint palette
  useEffect(() => {
    if (!ready) return;
    buildScene();
    uploadPalette();
  }, [themeIndex, ready, buildScene, uploadPalette]);

  // Palette overrides — palette upload only
  useEffect(() => {
    if (!ready) return;
    uploadPalette();
  }, [paletteOverrides, ready, uploadPalette]);

  // Hide hint after 3s
  useEffect(() => {
    const t = setTimeout(() => setShowHint(false), 3000);
    return () => clearTimeout(t);
  }, []);

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    isDraggingRef.current = true;
    lastPointerRef.current = { x: e.clientX, y: e.clientY };
    animTargetRef.current = null;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore — happens if the pointer is already released
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDraggingRef.current) return;
    const dx = e.clientX - lastPointerRef.current.x;
    const dy = e.clientY - lastPointerRef.current.y;
    lastPointerRef.current = { x: e.clientX, y: e.clientY };

    const sensitivity = 0.005;
    yawRef.current += dx * sensitivity;
    // Drag up → camera rises (more above); drag down → camera lowers.
    pitchRef.current -= dy * sensitivity;

    // Pin slightly inside ±π/2 to avoid lookAt's up-vector singularity.
    const lim = Math.PI / 2 - 0.001;
    if (pitchRef.current > lim) pitchRef.current = lim;
    if (pitchRef.current < -lim) pitchRef.current = -lim;
  };

  const onPointerEnd = (e: React.PointerEvent<HTMLCanvasElement>) => {
    isDraggingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const resetToFlat = useCallback(() => {
    animTargetRef.current = { yaw: 0, pitch: Math.PI / 2 - 0.001 };
  }, []);

  if (!supported) {
    return (
      <div
        style={{
          position: "fixed",
          inset: 0,
          display: "grid",
          placeItems: "center",
          color: "#aaa",
          fontSize: 16,
          padding: 32,
          textAlign: "center",
          background: "#000",
        }}
      >
        <div>
          <div style={{ fontSize: 28, marginBottom: 12, color: "#fff" }}>
            WebGPU not available
          </div>
          <div>
            Try the latest Chrome or Edge, or enable WebGPU in your browser.
          </div>
        </div>
      </div>
    );
  }

  const activeTheme = THEMES[themeIndex];
  const slotColor = (i: number): string => {
    if (paletteOverrides[i]) return paletteOverrides[i];
    const [r, g, b] = activeTheme.palette[i];
    return rgbToHex(r, g, b);
  };

  return (
    <div style={{ position: "fixed", inset: 0, background: "#000" }}>
      <canvas
        ref={canvasRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        style={{
          display: "block",
          width: "100vw",
          height: "100vh",
          cursor: "grab",
          touchAction: "none",
          userSelect: "none",
        }}
      />

      {/* Top-center hint */}
      <div
        style={{
          position: "absolute",
          top: 24,
          left: "50%",
          transform: "translateX(-50%)",
          padding: "8px 14px",
          background: "rgba(255,255,255,0.10)",
          backdropFilter: "blur(8px)",
          WebkitBackdropFilter: "blur(8px)",
          borderRadius: 999,
          color: "rgba(255,255,255,0.85)",
          fontSize: 13,
          opacity: showHint ? 1 : 0,
          transition: "opacity 0.6s",
          pointerEvents: "none",
          userSelect: "none",
          letterSpacing: 0.2,
        }}
      >
        Drag to rotate · use the button to flatten
      </div>

      {/* Top-right: reset to flat top-down */}
      <button
        onClick={resetToFlat}
        title="Flatten to top-down"
        aria-label="Flatten to top-down view"
        style={{
          position: "absolute",
          top: 24,
          right: 24,
          width: 40,
          height: 40,
          background: "rgba(20,20,22,0.55)",
          backdropFilter: "blur(10px)",
          WebkitBackdropFilter: "blur(10px)",
          border: "1px solid rgba(255,255,255,0.10)",
          borderRadius: 10,
          color: "#fff",
          cursor: "pointer",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 0,
        }}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="4" y="4" width="16" height="16" rx="2" />
          <path d="M9 4 V20 M15 4 V20 M4 9 H20 M4 15 H20" />
        </svg>
      </button>

      {/* Bottom-left QR input */}
      <div
        style={{
          position: "absolute",
          bottom: 24,
          left: 24,
          padding: 14,
          background: "rgba(20,20,22,0.55)",
          backdropFilter: "blur(10px)",
          WebkitBackdropFilter: "blur(10px)",
          borderRadius: 14,
          border: "1px solid rgba(255,255,255,0.08)",
          minWidth: 240,
          maxWidth: "calc(100vw - 48px)",
          color: "#fff",
        }}
      >
        <input
          type="text"
          value={qrText}
          onChange={(e) => setQrText(e.target.value)}
          placeholder="Type any text or URL"
          spellCheck={false}
          style={{
            width: "100%",
            padding: "8px 10px",
            fontSize: 14,
            background: "rgba(255,255,255,0.05)",
            color: "#fff",
            border: "1px solid rgba(255,255,255,0.10)",
            borderRadius: 8,
            outline: "none",
            boxSizing: "border-box",
          }}
        />
        <div style={{ marginTop: 6, color: "#888", fontSize: 11 }}>
          {blockCount.toLocaleString()} blocks
        </div>
      </div>

      {/* Bottom-right theme + override panel */}
      <div
        style={{
          position: "absolute",
          bottom: 24,
          right: 24,
          padding: 12,
          background: "rgba(20,20,22,0.55)",
          backdropFilter: "blur(10px)",
          WebkitBackdropFilter: "blur(10px)",
          borderRadius: 14,
          border: "1px solid rgba(255,255,255,0.08)",
          color: "#fff",
          maxWidth: "calc(100vw - 48px)",
        }}
      >
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          {THEMES.map((t, i) => (
            <button
              key={t.name}
              onClick={() => setThemeIndex(i)}
              title={t.name}
              style={{
                width: 36,
                height: 36,
                fontSize: 18,
                background:
                  i === themeIndex
                    ? "rgba(255,255,255,0.18)"
                    : "transparent",
                border:
                  i === themeIndex
                    ? "1px solid rgba(255,255,255,0.35)"
                    : "1px solid rgba(255,255,255,0.06)",
                borderRadius: 8,
                cursor: "pointer",
                color: "#fff",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                lineHeight: 1,
                padding: 0,
              }}
            >
              {t.icon}
            </button>
          ))}
          <button
            onClick={() => setPanelOpen((o) => !o)}
            title="Customize colors"
            style={{
              width: 36,
              height: 36,
              fontSize: 14,
              marginLeft: 4,
              background: "rgba(255,255,255,0.05)",
              border: "1px solid rgba(255,255,255,0.10)",
              borderRadius: 8,
              cursor: "pointer",
              color: "#fff",
            }}
          >
            {panelOpen ? "▾" : "▸"}
          </button>
        </div>

        {panelOpen && (
          <div style={{ marginTop: 12, display: "grid", gap: 8 }}>
            {activeTheme.slotNames.map((slotName, i) => (
              <label
                key={i}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  fontSize: 12,
                }}
              >
                <input
                  type="color"
                  value={slotColor(i)}
                  onChange={(e) =>
                    setPaletteOverrides((prev) => ({
                      ...prev,
                      [i]: e.target.value,
                    }))
                  }
                  style={{
                    width: 28,
                    height: 28,
                    border: "none",
                    background: "transparent",
                    cursor: "pointer",
                    padding: 0,
                  }}
                />
                <span style={{ color: "#ccc" }}>{slotName}</span>
              </label>
            ))}
            <button
              onClick={() => setPaletteOverrides({})}
              style={{
                marginTop: 4,
                padding: "6px 10px",
                fontSize: 12,
                background: "rgba(255,255,255,0.05)",
                border: "1px solid rgba(255,255,255,0.10)",
                borderRadius: 8,
                cursor: "pointer",
                color: "#fff",
              }}
            >
              Reset colors
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
