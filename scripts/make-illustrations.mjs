// Draws the placeholder product illustrations.
//
// There is no approved photography yet, so the gallery uses vector drawings.
// This script models the ring once, as a simple 3D shape, and views it from a
// few fixed angles. Every color therefore gets the same angle, the same light
// and the same proportions. The drawings are guides to the shape described in
// the project brief. They are not measurements and they are not photographs.
//
// Run with: npm run illustrations
// Output:   src/assets/illustrations/*.svg
//
// When real photos arrive, delete this file, the npm script and the SVG folder.

import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const OUT_DIR = fileURLToPath(new URL('../src/assets/illustrations/', import.meta.url));
const WIDTH = 1000;
const HEIGHT = 800;

// ---------------------------------------------------------------------------
// Colors. Each ramp runs from deepest shade to brightest highlight.

const FINISHES = {
  lavender: {
    ramp: ['#6f6096', '#9585bd', '#b6a7d9', '#cdc1ea', '#e4dcf7', '#fbf9ff'],
    panel: ['#a596cb', '#bdafdf'],
  },
  'pale-blue': {
    ramp: ['#557493', '#7d9dbd', '#a0bfdb', '#bcd5ea', '#d9e9f6', '#f8fcff'],
    panel: ['#8fb0cf', '#abc8e0'],
  },
  black: {
    ramp: ['#100e14', '#1d1a22', '#2c2832', '#3f3a46', '#655f6e', '#b9b3c1'],
    panel: ['#1a171f', '#28242e'],
  },
  peach: {
    ramp: ['#a3654f', '#cc8c74', '#e8b09a', '#f3c8b6', '#fadfd3', '#fffaf7'],
    panel: ['#dba18a', '#ecb9a5'],
  },
};

const SKIN = ['#9c7f77', '#c3a59b', '#dbc3b9', '#e9d7ce', '#f3e7e0', '#fefaf7'];

// ---------------------------------------------------------------------------
// Small vector helpers.

const add = (a, b) => a.map((v, i) => v + b[i]);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const mul = (a, k) => a.map((v) => v * k);
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const len = (a) => Math.hypot(...a);
const unit = (a) => mul(a, 1 / (len(a) || 1));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const rad = (degrees) => (degrees * Math.PI) / 180;
const num = (v) => String(Math.round(v * 10) / 10);
const short = (v) => String(v).replace(/^(-?)0\./, '$1.');
const pt = ([x, y]) => `${num(x)} ${num(y)}`;

function mixHex(a, b, t) {
  const channel = (hex, i) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2]
    .map((i) => Math.round(channel(a, i) + (channel(b, i) - channel(a, i)) * t))
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')}`;
}

function tone(ramp, t) {
  const position = clamp(t) * (ramp.length - 1);
  const index = Math.min(ramp.length - 2, Math.floor(position));
  return mixHex(ramp[index], ramp[index + 1], position - index);
}

// ---------------------------------------------------------------------------
// Camera. World axes: x right, y up, z toward the viewer. Orthographic.

function createCamera({ yaw = 0, pitch = 0, scale, center = [0, 0, 0], at = [WIDTH / 2, HEIGHT / 2] }) {
  const [sy, cy, sp, cp] = [Math.sin(rad(yaw)), Math.cos(rad(yaw)), Math.sin(rad(pitch)), Math.cos(rad(pitch))];
  const direction = ([x, y, z]) => {
    const rx = x * cy - z * sy;
    const rz = x * sy + z * cy;
    return [rx, y * cp - rz * sp, y * sp + rz * cp];
  };
  const project = (point) => {
    const v = direction(sub(point, center));
    return [at[0] + v[0] * scale, at[1] - v[1] * scale, v[2]];
  };
  return { direction, project, scale };
}

// ---------------------------------------------------------------------------
// Light. A broad window from the upper left, a weak fill and a soft highlight.

const KEY = unit([-0.42, 0.78, 0.62]);
const FILL = unit([0.9, 0.1, 0.45]);

function light(normal, viewDirection, occlusion = 1) {
  const key = Math.pow(clamp(dot(normal, KEY) * 0.5 + 0.5), 1.7);
  const fill = clamp(dot(normal, FILL)) * 0.13;
  const half = unit(add(KEY, viewDirection));
  const shine = Math.pow(clamp(dot(normal, half)), 26) * 0.2;
  return clamp((0.04 + key * 0.8 + fill) * occlusion + shine);
}

// Drops gradient stops that a straight blend between neighbors already covers.
function simplify(stops, tolerance = 0.01) {
  if (stops.length < 3) return stops;
  const [first, last] = [stops[0], stops[stops.length - 1]];
  let worst = 0;
  let at = 0;
  stops.forEach((stop, i) => {
    const k = (stop.offset - first.offset) / (last.offset - first.offset || 1);
    const error = Math.abs(stop.value - (first.value + (last.value - first.value) * k));
    if (error > worst) [worst, at] = [error, i];
  });
  if (worst <= tolerance) return [first, last];
  return [...simplify(stops.slice(0, at + 1), tolerance).slice(0, -1), ...simplify(stops.slice(at), tolerance)];
}

// Drops outline points that sit on a straight line between their neighbors.
function thin(points, tolerance = 0.18) {
  if (points.length < 3) return points;
  const [a, b] = [points[0], points[points.length - 1]];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  let worst = 0;
  let at = 0;
  points.forEach((p, i) => {
    const distance = Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / length;
    if (distance > worst) [worst, at] = [distance, i];
  });
  if (worst <= tolerance) return [a, b];
  return [...thin(points.slice(0, at + 1), tolerance).slice(0, -1), ...thin(points.slice(at), tolerance)];
}

// The outline around a set of projected points.
function hull(points) {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const chain = (list) => {
    const kept = [];
    for (const p of list) {
      while (kept.length > 1 && turn(kept[kept.length - 2], kept[kept.length - 1], p) <= 0) kept.pop();
      kept.push(p);
    }
    return kept.slice(0, -1);
  };
  return [...chain(sorted), ...chain(sorted.reverse())];
}

// Writes a closed outline with short relative steps to keep the files small.
function outlinePath(points) {
  const round = (v) => Math.round(v * 10);
  let [px, py] = [round(points[0][0]), round(points[0][1])];
  let d = `M${px / 10} ${py / 10}l`;
  points.slice(1).forEach((point, i) => {
    const [x, y] = [round(point[0]), round(point[1])];
    const dx = short((x - px) / 10);
    const dy = short((y - py) / 10);
    d += `${i > 0 && !dx.startsWith('-') ? ' ' : ''}${dx}${dy.startsWith('-') ? '' : ' '}${dy}`;
    [px, py] = [x, y];
  });
  return `${d}z`;
}

// ---------------------------------------------------------------------------
// Document builder.

class Drawing {
  constructor(camera, height = HEIGHT) {
    this.camera = camera;
    this.height = height;
    this.defs = [];
    this.body = [];
    this.ids = 0;
    // The direction that points from the scene to the viewer, in world space.
    const axis = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ].map((v) => camera.direction(v)[2]);
    this.toViewer = unit(axis);
  }

  id(prefix) {
    this.ids += 1;
    return `${prefix}${this.ids}`;
  }

  // Sweeps a rounded cross-section along a path. Each short length of the path
  // becomes one outline with one gradient, so the result stays a real vector.
  sweep(stations, profile, ramp, { closed = false, occlude = () => 1, id = '', convex = false } = {}) {
    const pieces = [];
    const edges = stations.flatMap((station) => this.edge(station, profile).map((s) => s.screen.slice(0, 2)));
    const count = closed ? stations.length : stations.length - 1;
    for (let i = 0; i < count; i += 1) {
      const a = stations[i];
      const b = stations[(i + 1) % stations.length];
      const edgeA = this.edge(a, profile);
      const edgeB = this.edge(b, profile);
      const middle = {
        point: mul(add(a.point, b.point), 0.5),
        out: unit(add(a.out, b.out)),
        side: unit(add(a.side, b.side)),
        size: mul(add(a.size ?? [1, 1], b.size ?? [1, 1]), 0.5),
        tilt: ((a.tilt ?? 0) + (b.tilt ?? 0)) / 2,
      };
      const samples = this.edge(middle, profile);
      const start = this.camera.project(a.point);
      const end = this.camera.project(b.point);
      const along = unit(sub(end.slice(0, 2), start.slice(0, 2)));
      const across = [-along[1], along[0]];
      const place = (s) => dot(s.screen.slice(0, 2), across);
      const first = place(samples[0]);
      const last = place(samples[samples.length - 1]);
      const origin = this.camera.project(middle.point).slice(0, 2);
      const base = dot(origin, across);
      const gradient = this.id('s');
      const [x1, y1] = add(origin, mul(across, first - base));
      const [x2, y2] = add(origin, mul(across, last - base));
      const shades = samples.map((s) => ({
        offset: clamp((place(s) - first) / (last - first || 1)),
        value: light(s.normal, this.toViewer, occlude(s, middle)),
      }));
      const stops = simplify(shades)
        .map((s) => `<stop offset="${Number(s.offset.toFixed(2))}" stop-color="${tone(ramp, s.value)}"/>`)
        .join('');
      this.defs.push(
        `<linearGradient id="${gradient}" gradientUnits="userSpaceOnUse" x1="${num(x1)}" y1="${num(y1)}" x2="${num(x2)}" y2="${num(y2)}">${stops}</linearGradient>`,
      );
      const outline = [...thin(edgeA.map((s) => s.screen)), ...thin(edgeB.map((s) => s.screen)).reverse()];
      pieces.push({
        depth: this.camera.project(middle.point)[2],
        svg: `<path fill="url(#${gradient})" stroke="url(#${gradient})" d="${outlinePath(outline)}"/>`,
      });
    }
    pieces.sort((p, q) => p.depth - q.depth);
    // A plain shape underneath keeps the edge of a rounded limb perfectly smooth.
    if (convex) pieces.unshift({ svg: `<path fill="${tone(ramp, 0.4)}" d="${outlinePath(hull(edges))}"/>` });
    // Blends neighboring pieces into one smooth surface but keeps the outer edge crisp.
    if (!this.smoothing) {
      this.smoothing = this.id('f');
      this.defs.push(
        `<filter id="${this.smoothing}" filterUnits="userSpaceOnUse" x="0" y="0" width="${WIDTH}" height="${this.height}" color-interpolation-filters="sRGB">` +
          `<feGaussianBlur stdDeviation="${num(0.8 * this.camera.scale)}" result="soft"/><feComposite in="soft" in2="SourceAlpha" operator="in" result="kept"/>` +
          `<feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="kept"/></feMerge></filter>`,
      );
    }
    this.body.push(
      `<g stroke-width="1.2" stroke-linejoin="round" filter="url(#${this.smoothing})"${id && ` id="${id}"`}>${pieces.map((p) => p.svg).join('')}</g>`,
    );
  }

  // The half of the cross-section that faces the viewer, edge to edge.
  edge(station, profile) {
    const outward = dot(station.out, this.toViewer);
    const sideways = dot(station.side, this.toViewer);
    const facing = Math.atan2(sideways, outward);
    const steps = 16;
    return Array.from({ length: steps + 1 }, (_, i) => {
      const angle = facing - Math.PI / 2 + (Math.PI * i) / steps;
      const [u, w] = profile(angle);
      const [su, sw] = station.size ?? [1, 1];
      const point = add(station.point, add(mul(station.out, u * su), mul(station.side, w * sw)));
      const around = add(mul(station.out, Math.cos(angle)), mul(station.side, Math.sin(angle)));
      const forward = cross(station.out, station.side);
      const tilt = station.tilt ?? 0;
      const normal = unit(add(mul(around, Math.cos(tilt)), mul(forward, Math.sin(tilt))));
      return { point, normal, angle, screen: this.camera.project(point) };
    });
  }

  add(svg) {
    this.body.push(svg);
  }

  toString(description) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${this.height}" width="${WIDTH}" height="${this.height}" role="img"><title>${description}</title><defs>${this.defs.join('')}</defs>${this.body.join('')}</svg>\n`;
  }
}

// ---------------------------------------------------------------------------
// The ring. Units are arbitrary and only set the proportions.

const RING = { halfWidth: 45, halfHeight: 32, corner: 25, thickness: 9.5, depth: 17 };
const TOP = RING.halfHeight + RING.thickness;
const SIDE = RING.halfWidth + RING.thickness;

// A softly squared cross-section, addressed by the direction it faces.
function squircle(halfOut, halfSide, power) {
  return (angle) => {
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const u = Math.sign(c) * Math.pow(Math.abs(c) * halfOut, 1 / (power - 1));
    const w = Math.sign(s) * Math.pow(Math.abs(s) * halfSide, 1 / (power - 1));
    const k = Math.pow(Math.pow(Math.abs(u), power) + Math.pow(Math.abs(w), power), 1 / power);
    return [(u / k) * halfOut, (w / k) * halfSide];
  };
}

const ringProfile = squircle(RING.thickness, RING.depth, 3.1);

function ringStations(steps = 20) {
  const { halfWidth, halfHeight, corner } = RING;
  const stations = [];
  const corners = [
    [halfWidth - corner, halfHeight - corner, 0],
    [-(halfWidth - corner), halfHeight - corner, 90],
    [-(halfWidth - corner), -(halfHeight - corner), 180],
    [halfWidth - corner, -(halfHeight - corner), 270],
  ];
  for (const [cx, cy, from] of corners) {
    for (let i = 0; i <= steps; i += 1) {
      const angle = rad(from + (90 * i) / steps);
      const out = [Math.cos(angle), Math.sin(angle), 0];
      stations.push({ point: [cx + out[0] * corner, cy + out[1] * corner, 0], out, side: [0, 0, 1] });
    }
  }
  return stations;
}

// Surfaces that face the opening see less light.
const insideShade = (sample) => 1 - 0.2 * clamp(-Math.cos(sample.angle));

function drawRing(drawing, ramp) {
  drawing.sweep(ringStations(), ringProfile, ramp, { closed: true, occlude: insideShade });
}

// A spot on the outer top edge, following the curve into the corners.
function topEdge(distance) {
  const flat = RING.halfWidth - RING.corner;
  const outer = RING.corner + RING.thickness;
  const past = Math.max(0, Math.abs(distance) - flat) / outer;
  const lean = past * Math.sign(distance);
  const normal = [Math.sin(lean), Math.cos(lean), 0];
  const pivot = [Math.sign(distance) * Math.min(Math.abs(distance), flat), RING.halfHeight - RING.corner, 0];
  return { point: add(pivot, mul(normal, outer)), normal, along: [normal[1], -normal[0], 0] };
}

// Raised massage nodes: shallow domes along the top edge.
function drawNodes(drawing, ramp, { spacing = 15.2, count = 5 } = {}) {
  const { camera, toViewer } = drawing;
  const radius = 7.2;
  const sunk = 2.6;
  const reach = Math.acos(sunk / radius);
  const basis = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ].map((axis) => camera.direction(axis));
  const toWorld = (view) => basis.map((axis) => dot(axis, view));
  const keyOnScreen = camera.direction(KEY);
  const across = unit([keyOnScreen[0], -keyOnScreen[1]]);
  const highlight = 0.42;
  const soft = drawing.id('n');
  drawing.defs.push(
    `<filter id="${soft}" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="${num(0.45 * camera.scale)}"/></filter>`,
  );
  const spots = Array.from({ length: count }, (_, i) => topEdge((i - (count - 1) / 2) * spacing)).sort(
    (a, b) => camera.project(a.point)[2] - camera.project(b.point)[2],
  );

  for (const spot of spots) {
    const middle = sub(spot.point, mul(spot.normal, sunk));
    // A point on a dome around this spot: `lift` from the pole, `turn` around it.
    const surface = (lift, turn, size) => {
      const flat = Math.sin(lift) * size;
      const sideways = add(mul(spot.along, Math.cos(turn) * flat), [0, 0, Math.sin(turn) * flat]);
      return camera.project(add(middle, add(mul(spot.normal, Math.cos(lift) * radius), sideways))).slice(0, 2);
    };
    const turns = Array.from({ length: 48 }, (_, i) => (2 * Math.PI * i) / 48);

    const contact = turns.map((turn) => surface(reach, turn, radius * 1.1));
    drawing.add(
      `<path d="${outlinePath(hull(contact))}" fill="${tone(ramp, 0)}" opacity=".42" filter="url(#${soft})"/>`,
    );

    // Shade the dome along the line that runs from the light to the far edge.
    const center = camera.project(middle);
    const r = radius * camera.scale;
    const shades = Array.from({ length: 13 }, (_, i) => {
      const offset = i / 12;
      const along = clamp(highlight - offset * (1 + highlight), -0.995, 1);
      const normal = unit(toWorld([across[0] * along, -across[1] * along, Math.sqrt(1 - along ** 2)]));
      return { offset, value: light(normal, toViewer, 0.93) };
    });
    const stops = simplify(shades)
      .map((s) => `<stop offset="${Number(s.offset.toFixed(2))}" stop-color="${tone(ramp, s.value)}"/>`)
      .join('');
    const dome = drawing.id('n');
    const [fx, fy] = add(center.slice(0, 2), mul(across, r * highlight));
    drawing.defs.push(
      `<radialGradient id="${dome}" gradientUnits="userSpaceOnUse" cx="${num(fx)}" cy="${num(fy)}" r="${num(r * (1 + highlight))}">${stops}</radialGradient>`,
    );
    const points = [];
    for (let ring = 0; ring <= 10; ring += 1) {
      points.push(...turns.map((turn) => surface((reach * ring) / 10, turn, radius)));
    }
    drawing.add(`<path fill="url(#${dome})" d="${outlinePath(hull(points))}"/>`);
  }
}

// The control strip sits on the outer face of the right-hand short side.
function drawControls(drawing, finish) {
  const { camera } = drawing;
  const origin = camera.project([SIDE - 0.15, 0, 0]);
  const u = camera.project([SIDE - 0.15, 0, -1]);
  const v = camera.project([SIDE - 0.15, -1, 0]);
  const matrix = [u[0] - origin[0], u[1] - origin[1], v[0] - origin[0], v[1] - origin[1], origin[0], origin[1]]
    .map((value) => value.toFixed(3))
    .join(' ');
  const [deep, soft] = finish.panel;
  const edge = tone(finish.ramp, 0.12);
  const bright = tone(finish.ramp, 0.86);
  const strip = drawing.id('c');
  const glass = drawing.id('c');
  const button = drawing.id('c');
  drawing.defs.push(
    `<linearGradient id="${strip}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${deep}"/><stop offset="1" stop-color="${soft}"/></linearGradient>`,
    `<linearGradient id="${glass}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4a4157"/><stop offset=".5" stop-color="#2b2436"/><stop offset="1" stop-color="#1f1a28"/></linearGradient>`,
    `<linearGradient id="${button}" x1="0" y1="0" x2=".7" y2="1"><stop offset="0" stop-color="${bright}"/><stop offset="1" stop-color="${tone(finish.ramp, 0.42)}"/></linearGradient>`,
  );
  const buttons = [0.6, 10.6]
    .map(
      (y) =>
        `<circle cx=".35" cy="${y + 0.5}" r="4.1" fill="${edge}" opacity=".4"/><circle cx="0" cy="${y}" r="3.9" fill="url(#${button})"/>`,
    )
    .join('');
  const mark = tone(finish.ramp, finish === FINISHES.black ? 1 : 0.04);
  drawing.add(
    `<g transform="matrix(${matrix})">` +
      `<rect x="-8" y="-19" width="16" height="38" rx="8" fill="${bright}" opacity=".75"/>` +
      `<rect x="-8.2" y="-19.3" width="16" height="38" rx="8" fill="${edge}" opacity=".55"/>` +
      `<rect x="-7.8" y="-18.8" width="15.6" height="37.6" rx="7.8" fill="url(#${strip})"/>` +
      `<rect x="-5" y="-14.8" width="10" height="9.4" rx="3" fill="url(#${glass})"/>` +
      `<path d="M-3.4 -13.4h4.4l-4.6 6.4v-5.2q0-1.2 .2-1.2z" fill="#fff" opacity=".1"/>` +
      buttons +
      `<path d="M-1.15 -.55a1.75 1.75 0 1 0 2.3 0M0 -1.5v1.9" fill="none" stroke="${mark}" stroke-width=".5" stroke-linecap="round" opacity=".75"/>` +
      `</g>`,
  );
}

// A soft shadow on the surface the ring stands on, with light through the opening.
function drawShadow(drawing) {
  const { camera } = drawing;
  const floor = -TOP;
  // Overhead light keeps the shadow short and inside the frame.
  const sun = unit([-0.13, 1, 0.24]);
  const cast = (point) => sub(point, mul(sun, (point[1] - floor) / sun[1]));
  const blur = drawing.id('b');
  const tight = drawing.id('b');
  drawing.defs.push(
    `<filter id="${blur}" filterUnits="userSpaceOnUse" x="-200" y="-200" width="1400" height="1400"><feGaussianBlur stdDeviation="${num(2.4 * camera.scale)}"/></filter>`,
    `<filter id="${tight}" filterUnits="userSpaceOnUse" x="-200" y="-200" width="1400" height="1400"><feGaussianBlur stdDeviation="${num(0.9 * camera.scale)}"/></filter>`,
  );
  const loops = [];
  for (let z = -13; z <= 13; z += 6.5) {
    const line = ringStations(6).map((s) => pt(camera.project(cast([s.point[0], s.point[1], z]))));
    loops.push(`<path d="M${line.join('L')}Z"/>`);
  }
  const width = num(RING.thickness * 1.5 * camera.scale);
  drawing.add(
    `<g fill="none" stroke="#3b2f55" stroke-width="${width}" stroke-linejoin="round" opacity=".13" filter="url(#${blur})">${loops.join('')}</g>`,
  );
  const reach = RING.halfWidth - RING.corner + 9;
  const foot = [
    [-reach, 11],
    [reach, 11],
    [reach + 3, -9],
    [-reach + 3, -9],
  ]
    .map(([x, z]) => pt(camera.project([x, floor, z])))
    .join('L');
  drawing.add(`<path d="M${foot}Z" fill="#2c2140" opacity=".42" filter="url(#${tight})"/>`);
}

// ---------------------------------------------------------------------------
// Views.

function threeQuarter(finish) {
  const drawing = new Drawing(createCamera({ yaw: 36, pitch: 19, scale: 6.7, center: [2, 3, 0], at: [482, 380] }));
  drawShadow(drawing);
  drawRing(drawing, finish.ramp);
  drawNodes(drawing, finish.ramp);
  drawControls(drawing, finish);
  return drawing;
}

function front(finish) {
  const drawing = new Drawing(createCamera({ yaw: 0, pitch: 10, scale: 6.7, center: [0, 2, 0], at: [500, 380] }));
  drawShadow(drawing);
  drawRing(drawing, finish.ramp);
  drawNodes(drawing, finish.ramp);
  return drawing;
}

function nodes(finish) {
  const drawing = new Drawing(createCamera({ yaw: 28, pitch: 48, scale: 11.4, center: [4, TOP, 0], at: [520, 300] }));
  drawShadow(drawing);
  drawRing(drawing, finish.ramp);
  drawNodes(drawing, finish.ramp);
  drawControls(drawing, finish);
  return drawing;
}

function controls(finish) {
  const drawing = new Drawing(createCamera({ yaw: 62, pitch: 12, scale: 12, center: [SIDE, 0, 0], at: [560, 400] }));
  drawShadow(drawing);
  drawRing(drawing, finish.ramp);
  drawNodes(drawing, finish.ramp);
  drawControls(drawing, finish);
  return drawing;
}

// ---------------------------------------------------------------------------
// The ring in a hand, for the section about the grip.

const circle = (radius) => (angle) => [Math.cos(angle) * radius, Math.sin(angle) * radius];

// A smooth curve through every given point.
function spline(points, steps) {
  const dense = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const at = (offset) => points[Math.min(points.length - 1, Math.max(0, i + offset))];
    const [p0, p1, p2, p3] = [at(-1), at(0), at(1), at(2)];
    for (let k = 0; k < steps; k += 1) {
      const t = k / steps;
      dense.push(
        p1.map((v, axis) => {
          const [a, c, d] = [p0[axis], p2[axis], p3[axis]];
          return 0.5 * (2 * v + (c - a) * t + (2 * a - 5 * v + 4 * c - d) * t ** 2 + (3 * v - a - 3 * c + d) * t ** 3);
        }),
      );
    }
  }
  return [...dense, points[points.length - 1]];
}

// A rounded limb along a line of points, with a radius given for each point.
function limb(path, { steps = 4, capSteps = 6 } = {}) {
  const dense = spline(path, steps);
  const frame = (point, tangent, radius, tilt = 0) => {
    const out = unit(cross(tangent, [0, 0, 1]));
    return { point, out, side: unit(cross(tangent, out)), size: [radius, radius], tilt };
  };
  const tangentAt = (i) =>
    unit(sub(dense[Math.min(dense.length - 1, i + 1)].slice(0, 3), dense[Math.max(0, i - 1)].slice(0, 3)));
  const stations = dense.map((p, i) => frame(p.slice(0, 3), tangentAt(i), p[3]));
  const cap = (point, tangent, radius, direction) =>
    Array.from({ length: capSteps }, (_, i) => {
      const angle = ((i + 1) / capSteps) * (Math.PI / 2) * 0.995;
      return frame(
        add(point, mul(tangent, direction * Math.sin(angle) * radius)),
        tangent,
        Math.cos(angle) * radius,
        direction * angle,
      );
    });
  const first = dense[0];
  const last = dense[dense.length - 1];
  return [
    ...cap(first.slice(0, 3), tangentAt(0), first[3], -1).reverse(),
    ...stations,
    ...cap(last.slice(0, 3), tangentAt(dense.length - 1), last[3], 1),
  ];
}

function grip(finish) {
  const camera = createCamera({ yaw: 15, pitch: 8, scale: 6.1, center: [2, -25, 0], at: [500, 500] });
  const drawing = new Drawing(camera, 1000);
  const one = circle(1);
  const soft = drawing.id('h');
  const fade = drawing.id('h');
  const blend = drawing.id('h');
  const [mx, my] = camera.project([24, -92, 0]);
  drawing.defs.push(
    `<filter id="${soft}" filterUnits="userSpaceOnUse" x="-100" y="-100" width="1200" height="1200"><feGaussianBlur stdDeviation="${num(1.4 * camera.scale)}"/></filter>`,
    `<radialGradient id="${fade}" gradientUnits="userSpaceOnUse" cx="${num(mx)}" cy="${num(my)}" r="${num(35 * camera.scale)}"><stop offset=".3" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient>`,
    `<mask id="${blend}" maskUnits="userSpaceOnUse" x="0" y="0" width="1000" height="1000"><path d="M0 0h1000v1000H0z" fill="url(#${fade})"/></mask>`,
  );

  // Wrist and heel of the hand, behind the ring: height, center, half width, half depth.
  const palm = spline(
    [
      [-150, 4, 25.5, 18],
      [-124, 4, 25, 18],
      [-104, 4.5, 27, 19],
      [-86, 4, 33, 21],
      [-68, 2.5, 36.5, 21],
      [-50, 0, 36, 20],
      [-24, -1, 33, 15],
    ],
    5,
  ).map(([y, x, w, d]) => ({ point: [x, y, -14], out: [1, 0, 0], side: [0, 0, 1], size: [w, d] }));
  drawing.sweep(palm, one, SKIN, { id: 'palm' });

  // The ring's soft shadow on the palm.
  const under = [
    [-23, -45],
    [23, -45],
  ]
    .map(([x, y]) => pt(camera.project([x, y, 6])))
    .join('L');
  drawing.add(
    `<path d="M${under}" fill="none" stroke="#5b4350" stroke-width="${num(9 * camera.scale)}" stroke-linecap="round" opacity=".32" filter="url(#${soft})"/>`,
  );

  drawRing(drawing, finish.ramp);
  drawNodes(drawing, finish.ramp);
  drawControls(drawing, finish);

  const fingers = [
    { x: -25, r: 6.8, tip: -41 },
    { x: -10.7, r: 7.6, tip: -46.5 },
    { x: 4.9, r: 8.05, tip: -48.5 },
    { x: 20.4, r: 7.8, tip: -45.5 },
  ];
  const strokes = fingers.map(({ x, r, tip }) => {
    const [a, b] = [camera.project([x, -14, 22]), camera.project([x, tip + r, 22])];
    return `<path d="M${pt(a)}L${pt(b)}" stroke-width="${num(r * 2 * camera.scale)}"/>`;
  });
  drawing.add(
    `<g fill="none" stroke="#4b3c63" stroke-linecap="round" opacity=".42" transform="translate(${num(0.9 * camera.scale)} ${num(1.7 * camera.scale)})" filter="url(#${soft})">${strokes.join('')}</g>`,
  );
  for (const { x, r, tip } of fingers) {
    const length = -14.5 - (tip + r);
    const path = [
      [x, -14.5, 20, r * 0.98],
      [x + 0.1, -14.5 - length * 0.35, 24.5, r],
      [x + 0.3, -14.5 - length * 0.68, 25, r * 0.97],
      [x + 0.5, tip + r, 22.5, r * 0.87],
    ];
    drawing.sweep(limb(path), one, SKIN, { convex: true });
    drawNail(drawing, [x + 0.7, tip + r + 0.8, 22.5 + r * 0.87], r * 0.56, r * 0.76);
  }

  const thumb = [
    [22, -96, 2, 13],
    [36, -78, 6, 13],
    [51, -58, 10, 11],
    [60.5, -38, 11, 8.9],
    [63.6, -20, 9, 8.6],
    [62.6, -10.5, 7, 7.7],
  ];
  drawing.sweep(limb(thumb), one, SKIN);
  // Fade the palm back over the base of the thumb so the two join smoothly.
  drawing.add(`<use href="#palm" mask="url(#${blend})"/>`);
  return drawing;
}

function drawNail(drawing, at, halfWidth, halfHeight) {
  const [cx, cy] = drawing.camera.project(at);
  const [w, h] = [halfWidth * drawing.camera.scale, halfHeight * drawing.camera.scale];
  const fill = drawing.id('l');
  drawing.defs.push(
    `<linearGradient id="${fill}" x1="0" y1="0" x2=".5" y2="1"><stop offset="0" stop-color="#fbeeea"/><stop offset="1" stop-color="#e9cdc6"/></linearGradient>`,
  );
  drawing.add(
    `<path d="M${num(cx - w)} ${num(cy - h * 0.35)}Q${num(cx - w * 0.95)} ${num(cy - h)} ${num(cx)} ${num(cy - h)}T${num(cx + w)} ${num(cy - h * 0.35)}L${num(cx + w * 0.94)} ${num(cy + h * 0.35)}Q${num(cx + w * 0.7)} ${num(cy + h)} ${num(cx)} ${num(cy + h)}T${num(cx - w * 0.94)} ${num(cy + h * 0.35)}Z" fill="url(#${fill})" stroke="#c9a79e" stroke-width="1" stroke-opacity=".6"/>`,
  );
}

// Shown when a color has no picture of its own. It has no fill, so it never
// suggests the wrong color.
function placeholder() {
  const nodes = [384, 442, 500, 558, 616].map((x) => `<path d="M${x - 21} 190a21 21 0 0 1 42 0"/>`).join('');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}" role="img">` +
    `<title>Outline drawing of the Lindy ring</title><g fill="none" stroke="#8b8299" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">` +
    `<rect x="210" y="190" width="580" height="430" rx="180"/><rect x="306" y="286" width="388" height="238" rx="92"/>${nodes}</g></svg>\n`
  );
}

// Every color gets the gallery views. The grip drawing is only shown in Lavender.
const GALLERY = { 'three-quarter': threeQuarter, front, nodes, controls };
const STORY = { grip };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await mkdir(OUT_DIR, { recursive: true });
  const jobs = [
    ...Object.entries(GALLERY).flatMap(([view, draw]) => Object.keys(FINISHES).map((color) => ({ view, draw, color }))),
    ...Object.entries(STORY).map(([view, draw]) => ({ view, draw, color: 'lavender' })),
  ];
  await writeFile(path.join(OUT_DIR, 'no-picture-yet.svg'), placeholder());
  for (const { view, draw, color } of jobs) {
    const svg = draw(FINISHES[color]).toString(`Illustration of the Lindy ring in ${color.replace('-', ' ')}`);
    await writeFile(path.join(OUT_DIR, `${color}-${view}.svg`), svg);
    console.log(`${color}-${view}.svg  ${(svg.length / 1024).toFixed(1)} KB`);
  }
}
