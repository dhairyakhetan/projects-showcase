import {
  ACESFilmicToneMapping,
  BufferAttribute,
  Color,
  DirectionalLight,
  IcosahedronGeometry,
  Mesh,
  MeshPhysicalMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { gloop } from "@/lib/sound";

/**
 * The home page's drop of ferrofluid, in three.js: a glossy black mesh whose
 * spikes rise toward the pointer (the magnet) and sink back when it leaves.
 *
 * Spikes sit on a Fibonacci lattice. Each vertex is tied once, at start, to
 * its nearest spike and how far it is from that spike's tip, so a frame only
 * sets ~160 spike heights and moves every vertex by one multiply. It draws
 * only while something is moving.
 *
 * Building it is the expensive part (the GL context, the lighting, compiling
 * the shaders), and doing that the moment Home mounted made switching to Home
 * stutter for over a second. So it's built once per visit, in small steps
 * whenever the browser is idle, and kept: its canvas moves into the page when
 * Home mounts and out again when it leaves, with nothing rebuilt.
 */

const SPIKES = 160;
const VIEW_HALF = 1.7;
const CAMERA_Z = 6.4;

type SpringState = { x: number; v: number };

/** Critically damped-ish spring step. Returns true once it has settled. */
function spring(state: SpringState, target: number, dt: number, stiffness: number, damping: number) {
  state.v += ((target - state.x) * stiffness - state.v * damping) * dt;
  state.x += state.v * dt;
  return Math.abs(target - state.x) < 0.001 && Math.abs(state.v) < 0.001;
}

const smooth = (edge0: number, edge1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

const accent = () => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#c8f55a";

/** Resolves when the browser has a spare moment, so each step runs between frames, not in them. */
function idle(timeout = 600) {
  return new Promise<void>(resolve => {
    if ("requestIdleCallback" in window) window.requestIdleCallback(() => resolve(), { timeout });
    else setTimeout(resolve, 32);
  });
}

export interface Drop {
  /** Puts the drop in `host` and starts listening; returns the function that takes it out again. */
  attach(host: HTMLElement): () => void;
}

let building: Promise<Drop> | null = null;

/** The one drop for this visit, built the first time it's asked for. */
export function getDrop(): Promise<Drop> {
  building ??= build().catch(error => {
    building = null;
    throw error;
  });
  return building;
}

async function build(): Promise<Drop> {
  await idle();

  const canvas = document.createElement("canvas");
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "A drop of black ferrofluid whose spikes follow the pointer");
  canvas.className = "block h-full w-full";

  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = ACESFilmicToneMapping;
  // If the GPU drops the context, build a fresh drop next time Home asks.
  canvas.addEventListener("webglcontextlost", () => (building = null));

  await idle();

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();

  const camera = new PerspectiveCamera((2 * Math.atan(VIEW_HALF / CAMERA_Z) * 180) / Math.PI, 1, 0.1, 20);
  camera.position.z = CAMERA_Z;

  // A thin rim in the site's accent, from behind and to the left.
  const rim = new DirectionalLight(new Color(accent()), 2.4);
  rim.position.set(-3, 2.2, -2.5);
  scene.add(rim);

  await idle();

  // Icosphere, welded so normals come out smooth rather than faceted. Every
  // frame reshapes each vertex on the CPU, so this is the drop's whole cost:
  // 64 was ~10 ms a frame on a laptop; 40 looks the same and takes under half.
  const detail = window.innerWidth < 640 ? 30 : 40;
  const raw = new IcosahedronGeometry(1, detail);
  raw.deleteAttribute("normal");
  raw.deleteAttribute("uv");
  const geometry = mergeVertices(raw);
  raw.dispose();
  const position = geometry.getAttribute("position") as BufferAttribute;
  const count = position.count;
  const dir = Float32Array.from(position.array as Float32Array);

  const spikes = new Float32Array(SPIKES * 3);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < SPIKES; i++) {
    const y = 1 - (2 * (i + 0.5)) / SPIKES;
    const r = Math.sqrt(1 - y * y);
    spikes[i * 3] = Math.cos(i * golden) * r;
    spikes[i * 3 + 1] = y;
    spikes[i * 3 + 2] = Math.sin(i * golden) * r;
  }

  // Half the lattice spacing, so each cone ends where its neighbour's begins.
  // Tying vertices to spikes is a few million multiplies, so it's done in
  // slices with a breather between them.
  const reach = Math.sqrt((4 * Math.PI) / SPIKES) * 0.5;
  const owner = new Uint16Array(count);
  const falloff = new Float32Array(count);
  for (let from = 0; from < count; from += 4000) {
    await idle();
    for (let v = from; v < Math.min(count, from + 4000); v++) {
      const x = dir[v * 3], y = dir[v * 3 + 1], z = dir[v * 3 + 2];
      let best = -2, index = 0;
      for (let s = 0; s < SPIKES; s++) {
        const d = x * spikes[s * 3] + y * spikes[s * 3 + 1] + z * spikes[s * 3 + 2];
        if (d > best) (best = d), (index = s);
      }
      const t = Math.max(0, 1 - Math.sqrt(Math.max(0, 2 - 2 * best)) / reach);
      owner[v] = index;
      falloff[v] = t * t;
    }
  }

  const material = new MeshPhysicalMaterial({
    color: 0x0a0a0a,
    metalness: 0.35,
    roughness: 0.14,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.25,
  });
  const mesh = new Mesh(geometry, material);
  scene.add(mesh);

  // The clearcoat shaders compile in the background instead of freezing the
  // page on the first render.
  await renderer.compileAsync(scene, camera).catch(() => undefined);

  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pointer = { x: 0, y: 0, has: false, lastMove: 0 };
  const mx = { x: -0.4, v: 0 };
  const my = { x: 0.5, v: 0 };
  const strength = { x: still ? 0.55 : 0, v: 0 };
  const kick = { x: 0, v: 0 };
  const heights = new Float32Array(SPIKES);
  let spin = 0;
  let raf = 0;
  let last = performance.now();
  let visible = false;
  let attached = false;

  function shape(time: number) {
    // The magnet, turned into the mesh's own frame (it spins about y).
    let ax = mx.x, ay = my.x, az = 1.4;
    const len = Math.hypot(ax, ay, az);
    (ax /= len), (ay /= len), (az /= len);
    const c = Math.cos(-spin), s = Math.sin(-spin);
    const lx = c * ax + s * az, lz = -s * ax + c * az, ly = ay;

    const amount = strength.x + kick.x;
    for (let i = 0; i < SPIKES; i++) {
      const facing = smooth(-0.3, 1, spikes[i * 3] * lx + spikes[i * 3 + 1] * ly + spikes[i * 3 + 2] * lz);
      heights[i] = Math.max(0, 0.03 + amount * 0.42 * facing * facing);
    }

    const stretch = 0.03 + 0.14 * Math.max(0, amount);
    const out = position.array as Float32Array;
    for (let v = 0; v < count; v++) {
      const i = v * 3;
      const x = dir[i], y = dir[i + 1], z = dir[i + 2];
      const along = Math.max(0, x * lx + y * ly + z * lz);
      const r =
        1 +
        stretch * along * along * along +
        0.012 * Math.sin(x * 5 + time) * Math.sin(y * 4 - time * 0.8) +
        heights[owner[v]] * falloff[v];
      out[i] = x * r;
      out[i + 1] = y * r;
      out[i + 2] = z * r;
    }
    position.needsUpdate = true;
    geometry.computeVertexNormals();
    mesh.rotation.y = spin;
  }

  function render(time: number) {
    shape(time);
    renderer.render(scene, camera);
  }

  function frame(now: number) {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;

    const rect = canvas.getBoundingClientRect();
    const dx = pointer.x - (rect.left + rect.width / 2);
    const dy = pointer.y - (rect.top + rect.height / 2);
    const near = pointer.has ? smooth(1100, 90, Math.hypot(dx, dy)) : 0;
    const unit = (2 * VIEW_HALF) / Math.max(rect.height, 1);

    const settled = [
      spring(mx, pointer.has ? dx * unit : -0.4, dt, 60, 13),
      spring(my, pointer.has ? -dy * unit : 0.5, dt, 60, 13),
      spring(strength, 0.12 + near * 0.88, dt, 40, 11),
      spring(kick, 0, dt, 90, 7),
    ].every(Boolean);

    spin += dt * 0.1;
    render(now / 1000);

    if (attached && visible && (now - pointer.lastMove < 2500 || !settled)) raf = requestAnimationFrame(frame);
  }

  function wake() {
    if (attached && !raf && visible && !still) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  }

  function resize() {
    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function onMove(event: PointerEvent) {
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.has = true;
    pointer.lastMove = performance.now();
    wake();
  }

  function onDown(event: PointerEvent) {
    const rect = canvas.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) return;
    onMove(event);
    kick.v += 3;
    gloop();
  }

  function onLeave() {
    pointer.has = false;
    pointer.lastMove = performance.now();
    wake();
  }

  return {
    attach(host) {
      host.appendChild(canvas);
      attached = true;
      visible = true;

      const sizes = new ResizeObserver(() => {
        resize();
        render(performance.now() / 1000);
      });
      sizes.observe(canvas);

      const sight = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        if (visible) wake();
      });
      sight.observe(canvas);

      const theme = new MutationObserver(() => {
        rim.color.set(accent());
        render(performance.now() / 1000);
      });
      theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

      resize();
      // The theme may have changed while Home was closed.
      rim.color.set(accent());
      render(performance.now() / 1000);
      // It arrives with a little rise of its spikes, then settles to rest.
      if (!still) kick.v += 1.6;
      pointer.lastMove = performance.now();
      wake();

      window.addEventListener("pointermove", onMove, { passive: true });
      window.addEventListener("pointerdown", onDown, { passive: true });
      document.documentElement.addEventListener("pointerleave", onLeave);

      return () => {
        attached = false;
        cancelAnimationFrame(raf);
        raf = 0;
        sizes.disconnect();
        sight.disconnect();
        theme.disconnect();
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerdown", onDown);
        document.documentElement.removeEventListener("pointerleave", onLeave);
        canvas.remove();
      };
    },
  };
}
