/**
 * The start page's foreground (D-107): a planet with a glowing atmosphere curving across the
 * lower left, two small moons, drifting asteroids, and a sleek ship with blue engine trails,
 * set before the galaxy as in the owner's `start-page-mockup.png`. All of it our own, built here in code.
 *
 * It lives in the camera's own space: each frame the group takes the camera's place and turn, and
 * every object stands at a point of the screen (normalised device coordinates) at a depth, so the
 * composition holds at every window size and under the lens shift. `intro` runs from 1 (the start
 * page) to 0 (the galaxy): as it falls the ship speeds away toward the galaxy, the planet slides
 * down and past, and the asteroids stream by; at 0 nothing here is drawn at all.
 *
 * Every material is unlit (ARCHITECTURE.md 3.8): light is a direction in camera space, from the
 * galaxy, worked out in the shaders.
 */

import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  type Material,
  type Object3D,
  type PerspectiveCamera,
  type ShaderMaterialParameters,
} from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { getShip, isShipArrivalHeld, type ShipClass } from "@/lib/ship";
import { getMotion } from "@/lib/motion";
import { getStartCharge } from "../../host/store";
import { mix, sstep } from "./model";
import { buildShip, FLAME, type ShipModel, type Vec3 as ShipPoint } from "./ships";

// ---------- shaders ----------

const BODY_VERTEX = /* glsl */ `
attribute float aPart;
attribute float aLit;
varying vec3 vN;
varying vec3 vV;
varying vec3 vO;
varying vec3 vNo;
varying float vPart;
varying float vLit;
void main(){
  vec4 local = vec4(position, 1.0);
  vec3 n = normal;
#ifdef USE_INSTANCING
  local = instanceMatrix * local;
  n = mat3(instanceMatrix) * n;
#endif
  vO = position;
  vNo = normal;
  vPart = aPart;
  vLit = aLit;
  vec4 mv = modelViewMatrix * local;
  vN = normalize(normalMatrix * n);
  vV = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

const NOISE = /* glsl */ `
float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x){
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
// D-206: the octave count is a uniform (always 5) so the loop is not unrolled into a huge program (see BODY_FRAGMENT)
uniform int uOctaves;
float fbm3(vec3 p){ float s = 0.0, w = 0.5; for (int i = 0; i < uOctaves; i++){ s += w * n3(p); p = p * 2.07 + 1.7; w *= 0.5; } return s / 0.96875; }
`;

/*
  KIND 0 the planet, 1 a moon, 2 a rock, 3 the ship (aPart and aLit: see ships.ts), 4 the great rock.
  D-206: each kind is its own program, picked by the preprocessor, not one program branching on a
  uniform. As one program it held some twenty noise sums, and Windows' shader compiler (Chrome's
  ANGLE on Direct3D) took about 18 s over it, twice (plain and instanced), with the page frozen on
  a first visit until Chrome had cached the result.
*/
const BODY_FRAGMENT = /* glsl */ `
uniform vec3 uLight;
uniform float uTime;
uniform float uAlpha;
varying vec3 vN;
varying vec3 vV;
varying vec3 vO;
varying vec3 vNo;
varying float vPart;
varying float vLit;
${NOISE}
void main(){
  vec3 n = normalize(vN), v = normalize(vV), L = normalize(uLight);
  float ndl = dot(n, L);
  float diff = max(ndl, 0.0);
  float wrap = clamp(ndl * 0.5 + 0.5, 0.0, 1.0);
  float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  float spec = pow(max(dot(reflect(-L, n), v), 0.0), 36.0);
  // the galaxy's coloured light fills the shadows a little: violet from below, azure from the side
  vec3 fill = mix(vec3(0.22, 0.12, 0.42), vec3(0.12, 0.22, 0.48), n.x * 0.5 + 0.5) * 0.18;
  vec3 col;
#if KIND == 0
  {
    // D-205: an ocean world under cloud, as in the owner's start-page-mockup.png: no land, no city
    // lights. Deep navy sea, banded cloud lit warm by the galaxy along the horizon and cooling to
    // blue-white deeper in, and a bright line of air. Only a thin cap of so huge a planet shows,
    // every point of it seen at a low angle, so "toward the horizon" is measured on that cap
    // (g, 0 at the horizon to 1 deep in the cap; D-199).
    vec3 p = normalize(vO);
    float g = clamp(dot(n, v) / 0.55, 0.0, 1.0);
    float lit = 1.0 - smoothstep(0.0, 1.15, g);      // the light comes from beyond the horizon
    vec3 w = vec3(fbm3(p * 6.0 + 3.0), fbm3(p * 6.0 + 9.0), fbm3(p * 6.0 + 15.0)) - 0.5;
    float depth = fbm3(p * 9.0 + w * 1.6 + 1.3);
    vec3 sea = mix(vec3(0.008, 0.025, 0.1), vec3(0.04, 0.13, 0.38), smoothstep(0.3, 0.7, depth));
    sea *= 0.75 + 1.1 * lit;
    sea += vec3(0.22, 0.45, 0.9) * pow(lit, 2.5) * 0.55;          // the sea's sheen toward the light
    // cloud: broad swirls, and long streaks stretched along the planet's turn
    vec3 cp = p; // D-205: the planet and its clouds hold still
    vec3 cw = vec3(fbm3(cp * 7.0 + 21.0), fbm3(cp * 7.0 + 31.0), 0.0) - 0.5;
    float cloud = smoothstep(0.5, 0.78, fbm3(cp * 12.0 + cw * 2.4 + 40.0));
    float streak = smoothstep(0.52, 0.82, fbm3(cp * vec3(8.0, 30.0, 8.0) + cw * 3.0 + 70.0));
    cloud = clamp(cloud + streak * 0.75 * (1.0 - cloud), 0.0, 1.0);
    cloud = clamp(cloud + smoothstep(0.62, 0.86, fbm3(cp * 45.0 + cw * 3.0 + 50.0)) * 0.4 * (1.0 - cloud), 0.0, 1.0);
    vec3 cool = vec3(0.62, 0.7, 0.9);
    vec3 warm = vec3(1.0, 0.74, 0.5);
    vec3 cloudCol = mix(cool, warm, pow(lit, 2.2)) * (0.55 + 1.05 * lit);
    col = mix(sea, cloudCol, cloud * 0.92);
    // the sunset glow on the cloud tops nearest the horizon
    col += vec3(1.0, 0.52, 0.24) * pow(lit, 4.0) * cloud * 0.7;
    col += fill * 0.15;
    // the air: a thin bright line at the very horizon, a faint blue haze just inside it
    float limb = pow(1.0 - g, 60.0);
    float haze = pow(1.0 - g, 6.0);
    col = mix(col, vec3(0.35, 0.65, 1.0) * 0.7, haze * 0.4);
    col += vec3(0.5, 0.78, 1.0) * limb * 1.6;
    col += vec3(1.0, 0.6, 0.35) * haze * cloud * 0.25;
  }
#elif KIND == 1
  {
    vec3 p = normalize(vO);
    float rock = fbm3(p * 4.0);
    float crater = smoothstep(0.62, 0.7, fbm3(p * 9.0 + 4.0));
    vec3 grey = mix(vec3(0.32, 0.31, 0.34), vec3(0.6, 0.58, 0.6), rock) * (1.0 - crater * 0.35);
    col = grey * (0.04 + 1.0 * diff) + fill + vec3(0.5, 0.6, 1.0) * fres * wrap * 0.35;
  }
#elif KIND == 4
  {
    // D-200: the great rock in the corner: craggy, pitted, warm brown, its upper edges lit by the
    // galaxy and rimmed in its violet-blue glow
    float grain = fbm3(vO * 3.0);
    float fine = fbm3(vO * 14.0);
    float pits = smoothstep(0.62, 0.78, fbm3(vO * 7.0 + 5.0));
    vec3 stone = mix(vec3(0.13, 0.095, 0.085), vec3(0.5, 0.36, 0.28), grain) * (0.65 + 0.7 * fine) * (1.0 - 0.6 * pits);
    // craggy relief too fine for its mesh: the normal roughened at two scales
    vec3 bump = vec3(fbm3(vO * 9.0), fbm3(vO * 9.0 + 3.0), fbm3(vO * 9.0 + 7.0)) - 0.5;
    bump += (vec3(fbm3(vO * 26.0), fbm3(vO * 26.0 + 5.0), fbm3(vO * 26.0 + 9.0)) - 0.5) * 0.6;
    vec3 nb = normalize(n + bump * 1.1);
    vec3 Lc = normalize(vec3(-0.45, 0.75, 0.5));   // the galaxy is up and to its left
    float lit = max(dot(nb, Lc), 0.0);
    float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
    col = stone * (0.05 + 1.25 * pow(lit, 1.8)) + fill * 0.6;
    col += mix(vec3(1.0, 0.72, 0.5), vec3(0.6, 0.7, 1.0), 0.5) * rim * (0.3 + 0.9 * clamp(dot(n, Lc) * 0.5 + 0.5, 0.0, 1.0)) * 0.6;
  }
#elif KIND == 2
  {
    float grain = fbm3(vO * 5.0);
    vec3 stone = mix(vec3(0.18, 0.14, 0.12), vec3(0.42, 0.33, 0.27), grain);
    col = stone * (0.05 + 1.1 * diff) + fill * 0.8 + vec3(1.0, 0.7, 0.45) * pow(1.0 - max(dot(n, v), 0.0), 4.0) * wrap * 0.35;
  }
#else
  {
    // the fleet (D-120): ids in ships.ts
    float id = floor(vPart + 0.5);
    if (id == 5.0 || id == 6.0 || id == 13.0 || id == 16.0) {
      // lights: blue running strips, red wingtip lights, the soft blue glow of a deflector or a
      // nacelle cap, and the Discovery's amber intakes and lamps
      col = id == 5.0 ? vec3(0.45, 0.8, 1.0) * 2.3 : id == 6.0 ? vec3(1.0, 0.25, 0.2) * 2.0
        : id == 16.0 ? vec3(1.0, 0.48, 0.1) * (1.4 + fres * 1.2)
        : vec3(0.35, 0.7, 1.0) * (1.6 + fres * 1.4);
    } else if (id == 1.0) {
      // glass: dark, catching the light and the sky
      col = vec3(0.04, 0.08, 0.16) + vec3(0.5, 0.85, 1.0) * (spec * 1.6 + fres * 0.6);
    } else if (id == 2.0 || id == 17.0) {
      // engine housings: dark, the faces turned back glowing blue (amber on the Discovery)
      float rim = smoothstep(0.2, 0.85, -normalize(vNo).x);
      col = vec3(0.16, 0.17, 0.22) * (0.15 + diff) + fill + (id == 17.0 ? vec3(1.0, 0.5, 0.15) : vec3(0.3, 0.7, 1.0)) * rim * 2.2;
    } else {
      // hull: silver, gold, gunmetal, pearl, blue paint, white paint, steel, deep navy or graphite
      vec3 base = id == 0.0 ? vec3(0.76, 0.79, 0.86)
        : id == 3.0 ? vec3(0.98, 0.74, 0.34)
        : id == 4.0 ? vec3(0.27, 0.29, 0.34)
        : id == 7.0 ? vec3(0.86, 0.84, 0.8)
        : id == 8.0 ? vec3(0.22, 0.42, 0.86)
        : id == 9.0 ? vec3(0.9, 0.92, 0.95)
        : id == 10.0 ? vec3(0.58, 0.62, 0.7)
        : id == 11.0 ? vec3(0.13, 0.17, 0.3)
        : id == 14.0 ? vec3(0.96, 0.9, 0.77)
        : id == 15.0 ? vec3(0.96, 0.56, 0.14)
        : id == 18.0 ? vec3(0.36, 0.36, 0.37)
        : vec3(0.15, 0.16, 0.19);
      // how mirror-like: gold and the metals reflect, paint and pearl are softer
      float metalness = id == 3.0 ? 0.9 : id == 0.0 || id == 10.0 ? 0.55 : id == 4.0 || id == 12.0 || id == 11.0 ? 0.45 : 0.2;
      float shine = id == 3.0 ? 1.6 : id == 7.0 || id == 9.0 || id == 14.0 ? 0.8 : 0.9;
      // plating: staggered rows of plates of two sizes, fine dark seams, each plate a shade of its
      // own, a few darker access hatches, and a faint grime over the whole hull
      vec3 q = vO * vec3(24.0, 30.0, 17.0);
      q.x += step(0.5, fract(floor(q.z) * 0.5)) * 0.5;          // every other row is offset, like brickwork
      vec3 cell = floor(q);
      vec3 f = fract(q);
      float seams = smoothstep(0.0, 0.07, f.x) * smoothstep(1.0, 0.93, f.x) * smoothstep(0.0, 0.08, f.z) * smoothstep(1.0, 0.92, f.z);
      float tone = h3(cell);
      float hatch = step(0.93, h3(cell + 7.0));
      float grime = 0.9 + 0.12 * fbm3(vO * 7.0);
      // pearl is poured, not plated: no seams, only the faintest shading
      float panel = id == 7.0 ? 0.97 + 0.03 * tone : (0.86 + 0.14 * tone) * mix(0.62, 1.0, seams) * (1.0 - 0.28 * hatch) * grime;
      vec3 albedo = base * panel;
      // what the hull mirrors: the violet and azure of the sky, and the galaxy's warm light
      vec3 r = reflect(-v, n);
      vec3 env = mix(vec3(0.05, 0.03, 0.12), vec3(0.2, 0.3, 0.6), r.y * 0.5 + 0.5) + vec3(1.0, 0.82, 0.62) * pow(max(dot(r, L), 0.0), 10.0) * 0.8;
      col = albedo * (0.1 + 0.9 * diff) * (1.0 - metalness * 0.45) + fill * 1.2 + albedo * env * metalness * 1.4;
      col += mix(vec3(0.9), base, id == 3.0 ? 0.8 : 0.4) * spec * shine * (0.6 + 0.8 * tone) * (id == 7.0 ? 1.0 : seams) + vec3(0.45, 0.7, 1.0) * fres * 0.45;
      // pearl: a soft rose-to-azure sheen toward the edges
      if (id == 7.0) col += mix(vec3(1.0, 0.7, 0.85), vec3(0.6, 0.8, 1.0), fres) * fres * 0.35;
      // windows: rows of small lights on the windowed hull's sides, warm on pale hulls, blue on dark ones
      if (vLit > 0.5 && abs(normalize(vNo).y) < 0.55) {
        vec2 w = vec2(vO.x * 85.0, vO.y * 80.0);
        float lit = step(0.5, fract(w.x)) * step(0.55, fract(w.y)) * step(0.45, h3(vec3(floor(w), floor(vO.z * 4.0))));
        vec3 glow = dot(base, vec3(0.33)) > 0.4 ? vec3(1.0, 0.86, 0.62) : vec3(0.55, 0.8, 1.0);
        col += glow * lit * 1.5;
      }
    }
  }
#endif
  gl_FragColor = vec4(col, uAlpha);
}
`;

/* the air around the planet, seen past its edge: a soft blue halo on the lit side */
const HALO_FRAGMENT = /* glsl */ `
uniform vec3 uLight;
uniform float uAlpha;
varying vec3 vN;
varying vec3 vV;
void main(){
  vec3 n = normalize(vN), v = normalize(vV);
  float edge = pow(clamp(1.0 + dot(n, v) * 1.25, 0.0, 1.0), 2.5);
  float lit = clamp(dot(n, normalize(uLight)) * 0.6 + 0.6, 0.0, 1.0);
  gl_FragColor = vec4(vec3(0.3, 0.6, 1.0) * edge * (0.25 + lit) * uAlpha, 1.0);
}
`;

/* the engines' light: a hot glow at each nozzle and a long trail behind it (uv.x along, uv.y across) */
const ENGINE_VERTEX = /* glsl */ `
attribute vec2 aUv;
attribute float aKind;
varying vec2 vUv;
varying float vKind;
void main(){ vUv = aUv; vKind = aKind; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

const ENGINE_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uPower;
uniform float uAlpha;
uniform vec3 uFlame;
varying vec2 vUv;
varying float vKind;
void main(){
  vec3 light;
  if (vKind < 0.5) {
    float across = exp(-pow((vUv.y - 0.5) * 4.2, 2.0));
    float core = exp(-pow((vUv.y - 0.5) * 11.0, 2.0));
    float along = pow(1.0 - vUv.x, 1.6);
    float flicker = 0.88 + 0.12 * sin(uTime * 23.0 + vUv.x * 30.0);
    light = (uFlame * across + mix(uFlame, vec3(1.0), vec3(0.8125, 0.9, 0.9)) * core * (1.0 - vUv.x)) * along * flicker;
  } else {
    float r = length(vUv - 0.5) * 2.0;
    light = mix(uFlame, vec3(1.0), vec3(0.5, 0.7, 0.5)) * exp(-r * r * 6.0) * 1.4 + vec3(1.0) * exp(-r * r * 40.0);
  }
  gl_FragColor = vec4(light * uPower * uAlpha, 1.0);
}
`;

// ---------- geometry ----------

function rand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Engine glows and trails drawn at most: the Celestial has eight (D-210, D-217). */
const ENGINES = 8;

/** How far the ship rolls about its heading: enough to show its top, wings spread (D-109). */
const SHIP_BANK = 1.0;
/** D-217: how long a newly chosen ship takes to warp in to its place (s). */
const WARP_IN_S = 1.4;

/** A rock: an icosahedron pushed in and out by a few waves, so it is lumpy and faceted. */
function rockGeometry(): BufferGeometry {
  let g: BufferGeometry = new IcosahedronGeometry(1, 3);
  g.deleteAttribute("normal");
  g.deleteAttribute("uv");
  g = mergeVertices(g);
  const p = g.getAttribute("position");
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 1 + 0.24 * Math.sin(v.x * 3.1 + v.y * 1.7) * Math.cos(v.z * 2.3 - v.x) + 0.1 * Math.sin(v.y * 7.0 + v.z * 5.0) + 0.05 * Math.sin(v.x * 13.0 - v.z * 11.0);
    v.multiplyScalar(k);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  g.setAttribute("aPart", new BufferAttribute(new Float32Array(p.count), 1));
  return g;
}

/** D-200: the great rock in the lower right corner, from the mockup: a big, craggy, lumpy boulder. */
function cragGeometry(): BufferGeometry {
  let g: BufferGeometry = new IcosahedronGeometry(1, 7); // fine enough that no facet shows this close
  g.deleteAttribute("normal");
  g.deleteAttribute("uv");
  g = mergeVertices(g);
  const p = g.getAttribute("position");
  const v = new Vector3();
  const ridge = (x: number) => 1 - Math.abs(Math.sin(x));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // broad lumps, then sharp ridges and knobs at three scales, so its outline is jagged
    let k = 1 + 0.22 * Math.sin(v.x * 2.1 + v.y * 1.3) * Math.cos(v.z * 1.7 - v.x * 0.6);
    k += 0.12 * ridge(v.x * 4.3 + v.z * 2.9 + 1.1) * ridge(v.y * 3.7 - v.x * 2.2);
    k += 0.09 * ridge(v.y * 9.1 + v.z * 7.3) * ridge(v.x * 6.7 - v.z * 5.1) + 0.05 * Math.sin(v.x * 17.0 + v.y * 13.0 - v.z * 11.0);
    k += 0.03 * ridge(v.x * 31.0 - v.y * 27.0 + v.z * 23.0) + 0.015 * Math.sin(v.y * 53.0 + v.z * 47.0);
    v.multiplyScalar(k);
    v.x *= 1.5; // long, lying along the corner
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  g.setAttribute("aPart", new BufferAttribute(new Float32Array(p.count), 1));
  return g;
}

function sphere(segments: number): BufferGeometry {
  const g = new SphereGeometry(1, segments, Math.round(segments * 0.66));
  g.setAttribute("aPart", new BufferAttribute(new Float32Array(g.getAttribute("position").count), 1));
  return g;
}

// ---------- the props ----------

interface Rock {
  x: number;
  y: number;
  depth: number;
  size: number;
  axis: Vector3;
  spin: number;
  phase: number;
}

const LIGHT = new Vector3(0.62, 0.55, 0.25).normalize(); // from the galaxy, upper right, in camera space
const ROCKS = 26;

export class StartProps {
  readonly root = new Group();
  private readonly materials: ShaderMaterial[] = [];
  private readonly planet: Mesh;
  private readonly halo: Mesh;
  private readonly moons: InstancedMesh;
  private readonly rocks: InstancedMesh;
  private readonly crag: Mesh;
  private readonly ship: Mesh;
  /** The class on show and its engine nozzles (D-118): the visitor may switch it on the start page. */
  private shipClass: ShipClass;
  private disposed = false;
  private nozzles: ShipPoint[];
  private glow: number;
  private shipSize: number;
  private shipReach: number;
  private readonly engines: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly rockList: Rock[] = [];
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly v = new Vector3();
  private readonly w = new Vector3();
  private readonly s = new Vector3();
  /** D-208: how powered up the ship is, eased toward Begin's charge (1 under the pointer). */
  private charge = 0;
  private lastT: number | null = null;
  /** D-217: a newly chosen ship warps in; `arriveAt` is when its warp-in began (scene seconds). */
  private arriving = false;
  private arriveAt = Number.NEGATIVE_INFINITY;
  /** The ship's scale before any warp-in stretch (engine glows keep to it). */
  private shipScale = 1;

  constructor(private readonly narrow: boolean) {
    const body = (kind: number, extra: ShaderMaterialParameters = {}) => {
      const material = new ShaderMaterial({
        vertexShader: BODY_VERTEX,
        fragmentShader: BODY_FRAGMENT,
        defines: { KIND: kind },
        uniforms: { uLight: { value: LIGHT }, uTime: { value: 0 }, uAlpha: { value: 1 }, uOctaves: { value: 5 } },
        transparent: true,
        depthTest: true,
        depthWrite: true,
        ...extra,
      });
      this.materials.push(material);
      return material;
    };

    this.planet = new Mesh(sphere(96), body(0));
    const haloMaterial = new ShaderMaterial({
      vertexShader: BODY_VERTEX,
      fragmentShader: HALO_FRAGMENT,
      uniforms: { uLight: { value: LIGHT }, uAlpha: { value: 1 } },
      side: BackSide,
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    this.materials.push(haloMaterial);
    this.halo = new Mesh(sphere(64), haloMaterial);

    this.moons = new InstancedMesh(sphere(40), body(1), 2);
    this.rocks = new InstancedMesh(rockGeometry(), body(2), ROCKS);
    this.rocks.instanceMatrix.setUsage(DynamicDrawUsage);
    this.crag = new Mesh(cragGeometry(), body(4));
    this.shipClass = getShip();
    const model = buildShip(this.shipClass);
    this.nozzles = model.nozzles;
    this.glow = model.glow;
    this.shipSize = model.size;
    this.shipReach = model.narrowReach ?? 30;
    this.ship = new Mesh(model.geometry, body(3));

    const engineMaterial = new ShaderMaterial({
      vertexShader: ENGINE_VERTEX,
      fragmentShader: ENGINE_FRAGMENT,
      uniforms: { uTime: { value: 0 }, uPower: { value: 1 }, uAlpha: { value: 1 }, uFlame: { value: new Vector3(...(model.flame ?? FLAME)) } },
      blending: AdditiveBlending,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.materials.push(engineMaterial);
    const engineGeometry = new BufferGeometry();
    // two quads per engine: the trails first, then their nozzle glows; positions are written each frame
    engineGeometry.setAttribute("position", new BufferAttribute(new Float32Array(ENGINES * 2 * 6 * 3), 3).setUsage(DynamicDrawUsage));
    const uv: number[] = [];
    const kind: number[] = [];
    for (let quad = 0; quad < ENGINES * 2; quad++) {
      uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
      for (let i = 0; i < 6; i++) kind.push(quad < ENGINES ? 0 : 1);
    }
    engineGeometry.setAttribute("aUv", new BufferAttribute(new Float32Array(uv), 2));
    engineGeometry.setAttribute("aKind", new BufferAttribute(new Float32Array(kind), 1));
    this.engines = new Mesh(engineGeometry, engineMaterial);
    this.awaitModel(model, this.shipClass);

    for (const object of [this.planet, this.halo, this.moons, this.rocks, this.crag, this.ship, this.engines] as Object3D[]) {
      object.frustumCulled = false;
      this.root.add(object);
    }
    // drawn after the galaxy and the sky, over them: the planet, its air, the moons, the rocks, the ship, its light
    this.planet.renderOrder = 20;
    this.halo.renderOrder = 21;
    this.moons.renderOrder = 20;
    this.rocks.renderOrder = 22;
    this.crag.renderOrder = 22;
    this.ship.renderOrder = 23;
    this.engines.renderOrder = 24;

    const r = rand(7);
    for (let i = 0; i < ROCKS; i++) {
      // most in the lower left over the planet's edge and the lower right; a few higher, far off
      const zone = r();
      // D-200: the lower right ones keep clear of the great rock in the corner
      const x = zone < 0.35 ? mix(-1.15, -0.75, r()) : zone < 0.8 ? mix(0.3, 1.1, r()) : mix(-0.6, 0.3, r());
      const y = zone < 0.35 ? mix(-1.05, -0.7, r()) : zone < 0.8 ? mix(-0.9, -0.15, r()) : mix(0.45, 0.72, r());
      const depth = mix(4, 18, r() * r());
      this.rockList.push({
        x,
        y,
        depth,
        size: mix(0.018, 0.075, r() ** 2.5) * depth * 0.32,
        axis: new Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(),
        spin: mix(0.05, 0.35, r()),
        phase: r() * 6.28,
      });
    }
  }

  /** A point in camera space that the camera, as it is now, draws at screen point (nx, ny), `depth` ahead. */
  private at(camera: PerspectiveCamera, nx: number, ny: number, depth: number, out: Vector3): Vector3 {
    const e = camera.projectionMatrix.elements;
    return out.set(((nx + e[8]) * depth) / e[0], ((ny + e[9]) * depth) / e[5], -depth);
  }

  /** A length in camera space that is `ny` of the screen's half-height at `depth`. */
  private size(camera: PerspectiveCamera, ny: number, depth: number): number {
    return (ny * depth) / camera.projectionMatrix.elements[5];
  }

  frame(camera: PerspectiveCamera, t: number, intro: number): void {
    const visible = intro > 0.001;
    this.root.visible = visible;
    if (!visible) return;
    // the visitor chose another class of ship on the start page (D-118): build it
    const wanted = getShip();
    if (wanted !== this.shipClass) {
      const model = buildShip(wanted);
      this.ship.geometry.dispose();
      this.ship.geometry = model.geometry;
      this.nozzles = model.nozzles;
      this.glow = model.glow;
      this.shipSize = model.size;
      this.shipReach = model.narrowReach ?? 30;
      this.shipClass = wanted;
      (this.engines.material.uniforms.uFlame.value as Vector3).set(...(model.flame ?? FLAME));
      this.awaitModel(model, wanted);
      this.arriving = getMotion() === "on";
    }
    this.root.position.copy(camera.position);
    this.root.quaternion.copy(camera.quaternion);
    this.root.updateMatrixWorld(true);

    const go = 1 - intro; // how far into the flight
    const fade = sstep(0.0, 0.35, intro);
    for (const material of this.materials) {
      material.uniforms.uAlpha.value = fade;
      if (material.uniforms.uTime) material.uniforms.uTime.value = t;
    }
    const narrow = this.narrow;

    // the planet: a great arc across the lower left; in flight it falls away below and grows
    const pd = 30;
    const pr = (narrow ? 1.6 : 3.4) * (1 + go * 0.8); // D-199: larger (3.05), a flatter horizon
    this.at(camera, narrow ? -0.35 : -1.3, (narrow ? -2.42 : -3.78) - go * 2.2, pd, this.planet.position); // D-199: lower (-3.3)
    this.planet.scale.setScalar(this.size(camera, pr, pd));
    this.planet.rotation.set(0.35, 0, 0.2); // D-205: held still, as in the mockup
    this.halo.position.copy(this.planet.position);
    this.halo.scale.setScalar(this.planet.scale.x * 1.008); // D-199: a thin shell of air (was 1.045)

    // the moons: one small beyond the planet's limb, one further off to the right
    const moon = (i: number, nx: number, ny: number, depth: number, radius: number) => {
      this.at(camera, nx - go * 0.6 * Math.sign(nx || 1), ny - go * 0.8, depth, this.v);
      this.s.setScalar(this.size(camera, radius, depth));
      this.q.setFromAxisAngle(this.w.set(0, 1, 0), t * 0.02 + i);
      this.moons.setMatrixAt(i, this.m.compose(this.v, this.q, this.s));
    };
    moon(0, narrow ? -0.6 : -0.62, narrow ? 0.62 : 0.66, 40, narrow ? 0.05 : 0.045);
    moon(1, narrow ? 0.62 : 0.5, narrow ? -0.42 : -0.38, 26, narrow ? 0.09 : 0.11);
    this.moons.instanceMatrix.needsUpdate = true;

    // the rocks drift and tumble; in flight they stream outward past the camera
    for (let i = 0; i < this.rockList.length; i++) {
      const rock = this.rockList[i];
      const out = 1 + go * go * 2.5;
      const depth = rock.depth * (1 - go * 0.85);
      const drift = Math.sin(t * 0.05 + rock.phase) * 0.02;
      this.at(camera, rock.x * out + drift, rock.y * out, depth, this.v);
      this.q.setFromAxisAngle(rock.axis, t * rock.spin + rock.phase);
      this.s.setScalar(rock.size * (1 - go * 0.6));
      this.rocks.setMatrixAt(i, this.m.compose(this.v, this.q, this.s));
    }
    this.rocks.instanceMatrix.needsUpdate = true;

    // D-200: the great rock in the lower right corner, close, turning very slowly; in flight it sweeps
    // off past the corner
    const cd = 6 * (1 - go * 0.6);
    this.at(camera, (narrow ? 0.98 : 1.04) + go * 1.2, (narrow ? -1.05 : -1.06) - go * 1.0, cd, this.crag.position);
    this.crag.scale.setScalar(this.size(camera, narrow ? 0.2 : 0.46, 6));
    this.crag.rotation.set(0.5, -0.4 + t * 0.006, 0.35);

    // the ship: crossing toward the galaxy; in flight it speeds away into the distance
    const sd = 7 + go * go * 260;
    const sx = mix(narrow ? 0.28 : 0.02, 0.1, sstep(0, 1, go));
    const sy = mix(narrow ? 0.02 : -0.3, 0.04, sstep(0, 1, go));
    const bob = Math.sin(t * 0.6) * 0.008;
    this.at(camera, sx, sy + bob, sd, this.ship.position);
    this.at(camera, sx + 0.9, sy + 0.32, sd + (narrow ? this.shipReach : 30), this.v); // where it is heading
    this.w.subVectors(this.v, this.ship.position).normalize();
    this.ship.quaternion.setFromUnitVectors(this.s.set(1, 0, 0), this.w);
    this.q.setFromAxisAngle(this.w, SHIP_BANK + Math.sin(t * 0.4) * 0.05); // rolled so its top faces the viewer
    this.ship.quaternion.premultiply(this.q);
    // D-217: a newly chosen ship warps in. Held (and hidden) while a cutscene covers the scene or
    // its model loads, then it streaks in along its heading, stretched, and settles as it slows.
    // The warp-in starts on the first frame that is no longer held (the loop rests during a cutscene).
    const held = this.arriving && (isShipArrivalHeld() || !this.ship.visible);
    if (this.arriving && !held) {
      this.arriveAt = t;
      this.arriving = false;
    }
    const rest = (1 - Math.min(1, Math.max(0, (t - this.arriveAt) / WARP_IN_S))) ** 4; // 1 at the start, 0 in place
    this.ship.position.addScaledVector(this.w, -rest * 1.3);
    const scale = (narrow ? 0.62 : 0.92) * this.shipSize * (held ? 0 : 1);
    this.ship.scale.set(scale * (1 + 5 * rest), scale * (1 - 0.5 * rest), scale * (1 - 0.5 * rest));
    this.shipScale = scale;
    this.ship.updateMatrixWorld();

    // its engines: a glow at each nozzle and a trail behind, longer and brighter in flight, and
    // (D-208) brighter and longer while Begin is pointed at, as if powering up for the jump
    const dt = this.lastT === null ? 0 : Math.min(0.1, Math.max(0, t - this.lastT));
    this.lastT = t;
    this.charge += (getStartCharge() * (1 - go) - this.charge) * (dt > 0 ? Math.min(1, dt * 4) : 1);
    const material = this.engines.material;
    material.uniforms.uPower.value = (1 + go * 1.5) * (1 + 0.9 * this.charge) * (1 + 3 * rest);
    const positions = this.engines.geometry.getAttribute("position") as BufferAttribute;
    const back = this.w.clone().negate();
    const trail = (0.9 + go * 2.5 + this.charge * 0.9) * this.ship.scale.x;
    const quad = (index: number, from: Vector3, to: Vector3, w0: number, w1: number) => {
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const len = Math.hypot(dx, dy) || 1;
      const px = -dy / len;
      const py = dx / len;
      const a = [from.x + px * w0, from.y + py * w0, from.z];
      const b = [to.x + px * w1, to.y + py * w1, to.z];
      const c = [to.x - px * w1, to.y - py * w1, to.z];
      const d = [from.x - px * w0, from.y - py * w0, from.z];
      // uv (0,0) (1,0) (1,1) / (0,0) (1,1) (0,1): x along, y across
      const corners = [d, c, b, d, b, a];
      corners.forEach((corner, i) => positions.setXYZ(index * 6 + i, corner[0], corner[1], corner[2]));
    };
    for (let i = 0; i < ENGINES; i++) {
      const at = this.nozzles[i];
      if (!at) {
        // a ship with fewer engines: this pair of quads folds to nothing
        const none = new Vector3(0, 0, -1e3);
        quad(i, none, none, 0, 0);
        quad(i + ENGINES, none, none, 0, 0);
        continue;
      }
      const nozzle = new Vector3(at[0], at[1], at[2]).applyMatrix4(this.ship.matrix);
      const end = nozzle.clone().addScaledVector(back, trail);
      const w = 0.035 * this.glow * this.shipScale * (1 + go);
      quad(i, nozzle, end, w * 1.4, w * 0.3);
      const g = 0.09 * this.glow * this.shipScale * (1 + go * 0.5);
      quad(i + ENGINES, nozzle.clone().add(new Vector3(-g, 0, 0)), nozzle.clone().add(new Vector3(g, 0, 0)), g, g);
    }
    positions.needsUpdate = true;
  }

  /**
   * A ship modelled in Blender (D-216) arrives as an empty geometry and a loader: the ship and its
   * engines stay hidden until the model has loaded, then it takes the ship's place, unless the
   * visitor has chosen another class meanwhile or the scene has gone. If it fails, the ship stays
   * hidden and the page goes on.
   */
  private awaitModel(model: ShipModel, ship: ShipClass): void {
    const ready = !model.load;
    this.ship.visible = ready;
    this.engines.visible = ready;
    if (!model.load) return;
    model
      .load()
      .then((geometry) => {
        if (this.disposed || this.shipClass !== ship) {
          geometry.dispose();
          return;
        }
        this.ship.geometry.dispose();
        this.ship.geometry = geometry;
        this.ship.visible = true;
        this.engines.visible = true;
      })
      .catch(() => {});
  }

  dispose(): void {
    this.disposed = true;
    this.root.traverse((object: Object3D) => {
      const mesh = object as Partial<Mesh>;
      mesh.geometry?.dispose();
      const material = mesh.material as Material | Material[] | undefined;
      if (Array.isArray(material)) material.forEach((m) => m.dispose());
      else material?.dispose();
    });
  }
}
