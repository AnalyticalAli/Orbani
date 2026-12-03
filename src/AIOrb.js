import * as THREE from 'three';
import { orbVertex, orbFragment, glowVertex, glowFragment } from './shaders.js';

/** The Figma gradient: [position, colour] */
export const GRADIENT = [
  [0.03, '#FDE3E0'],
  [0.30, '#C4B0F6'],
  [0.55, '#5163FF'],
  [0.92, '#1F31A2'],
];

export const DEFAULTS = {
  size: null,          // px; null = fill the container
  gradient: GRADIENT,
  loopSeconds: 10,     // one seamless cycle (the reference loop is 10 s)
  speed: 1,
  turns: 1,            // full rotations per loop (integer keeps the loop seamless)
  deform: 0.15,
  fold: 0.036,
  noiseScale: 0.76,
  twist: 1.05,
  breath: 0.022,
  colorDepth: 1,
  colorCycles: null,   // null = automatic by size
  detail: null,        // null = automatic by size
  swirl: null,         // null = automatic by size
  gloss: 1,
  fresnel: 1,
  softness: null,      // null = automatic by size
  glow: 0.42,
  maxPixelRatio: 2,
};

const COMPACT_BELOW = 180; // px

// Colours are handed to the shader as raw sRGB, matching what Figma shows.
function srgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return new THREE.Vector3((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255);
}

/**
 * Mount a real-time orb inside `container`.
 * Returns { set(options), play(), pause(), renderAt(seconds), destroy() }.
 */
export function createAIOrb(container, options = {}) {
  const opts = { ...DEFAULTS, ...options };

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'low-power' });
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.style.cssText = 'display:block;width:100%;height:100%;background:transparent';
  canvas.setAttribute('aria-hidden', 'true');
  if (opts.size) { container.style.width = container.style.height = `${opts.size}px`; }
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 30);
  camera.position.set(0, 0, 7);

  const shared = {
    uPhase: { value: 0 },
    uPixel: { value: 1.4 / 255 },
    uC0: { value: new THREE.Vector3() }, uC1: { value: new THREE.Vector3() },
    uC2: { value: new THREE.Vector3() }, uC3: { value: new THREE.Vector3() },
  };
  const orbUniforms = {
    ...shared,
    uStops: { value: new THREE.Vector4() },
    uDeform: { value: 0 }, uFold: { value: 0 }, uNoiseScale: { value: 1 }, uTwist: { value: 0 }, uBreath: { value: 0 },
    uColorCycles: { value: 1 }, uColorDepth: { value: 1 }, uGloss: { value: 1 }, uFresnel: { value: 1 }, uSoftness: { value: 0.1 },
    uDetail: { value: 0.6 }, uSwirl: { value: 0 },
  };
  const glowUniforms = { ...shared, uGlow: { value: 0 }, uRadius: { value: 0.64 } };

  const premultiplied = { transparent: true, premultipliedAlpha: true };
  const glowMat = new THREE.ShaderMaterial({ vertexShader: glowVertex, fragmentShader: glowFragment, uniforms: glowUniforms, depthTest: false, depthWrite: false, ...premultiplied });
  const glowGeo = new THREE.PlaneGeometry(2, 2);
  const glow = new THREE.Mesh(glowGeo, glowMat);
  glow.frustumCulled = false;
  glow.renderOrder = 0;

  const orbMat = new THREE.ShaderMaterial({ vertexShader: orbVertex, fragmentShader: orbFragment, uniforms: orbUniforms, ...premultiplied });
  const orb = new THREE.Mesh(new THREE.BufferGeometry(), orbMat);
  orb.frustumCulled = false;
  orb.renderOrder = 1;

  // Depth-only pre-pass: stops hidden folds showing through the feathered edge.
  const depthMat = new THREE.ShaderMaterial({ vertexShader: orbVertex, fragmentShader: 'void main(){gl_FragColor=vec4(0.0);}', uniforms: orbUniforms, colorWrite: false });
  const depth = new THREE.Mesh(orb.geometry, depthMat);
  depth.frustumCulled = false;
  orb.add(depth);
  depth.renderOrder = 0.5;
  depthMat.transparent = true; // same render list as the orb, so renderOrder applies
  depthMat.polygonOffset = true; // avoids speckling between the two passes
  depthMat.polygonOffsetFactor = depthMat.polygonOffsetUnits = 1;
  orbMat.depthFunc = THREE.LessEqualDepth;

  scene.add(glow, orb);

  let cssSize = 0;
  let segments = 0;
  let time = 0;
  let last = null;
  let raf = 0;
  let visible = true;
  let paused = false;
  let destroyed = false;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');

  function apply() {
    const compact = cssSize > 0 && cssSize < COMPACT_BELOW;
    opts.gradient.forEach(([, hex], i) => shared[`uC${i}`].value.copy(srgb(hex)));
    orbUniforms.uStops.value.set(...opts.gradient.map(([p]) => p));
    orbUniforms.uDeform.value = opts.deform * (compact ? 0.66 : 1);
    orbUniforms.uFold.value = opts.fold * (compact ? 0.35 : 1);
    orbUniforms.uNoiseScale.value = opts.noiseScale * (compact ? 0.92 : 1);
    orbUniforms.uTwist.value = opts.twist;
    orbUniforms.uBreath.value = opts.breath * (compact ? 1.35 : 1);
    // At chat size the colour has to carry the motion: richer, softer, faster.
    orbUniforms.uColorCycles.value = Math.round(opts.colorCycles ?? (compact ? 4 : 1));
    orbUniforms.uColorDepth.value = opts.colorDepth * (compact ? 1.1 : 1);
    orbUniforms.uSoftness.value = opts.softness ?? (compact ? 0.46 : 0.13);
    orbUniforms.uGloss.value = opts.gloss * (compact ? 0.7 : 1);
    orbUniforms.uDetail.value = opts.detail ?? (compact ? 0.3 : 0.62);
    orbUniforms.uSwirl.value = opts.swirl ?? (compact ? 0.95 : 0.14);
    orbUniforms.uFresnel.value = opts.fresnel * (compact ? 0.8 : 1);
    glowUniforms.uGlow.value = opts.glow;
  }

  function resize() {
    const s = Math.max(1, Math.round(Math.min(container.clientWidth, container.clientHeight)));
    cssSize = s;
    const dpr = window.devicePixelRatio || 1;
    // Chat-size orbs are cheap, so supersample them to keep the silhouette clean on 1x screens.
    renderer.setPixelRatio(Math.min(s < COMPACT_BELOW ? Math.max(dpr, 2) : dpr, opts.maxPixelRatio));
    renderer.setSize(s, s, false);
    const wanted = s < COMPACT_BELOW ? 96 : s < 420 ? 144 : 192;
    if (wanted !== segments) {
      segments = wanted;
      const old = orb.geometry;
      orb.geometry = depth.geometry = new THREE.SphereGeometry(1, wanted, Math.round(wanted * 0.75));
      old.dispose();
    }
    apply();
    draw();
  }

  function draw() {
    if (destroyed) return;
    const phase = ((time / opts.loopSeconds) % 1) * Math.PI * 2;
    shared.uPhase.value = phase;
    // Multi-axis motion; every term returns to its start after one loop.
    orb.rotation.set(
      0.38 * Math.sin(phase) + 0.10 * Math.sin(phase * 2 + 1.7),
      phase * Math.round(opts.turns),
      0.26 * Math.sin(phase * 2 + 0.6),
    );
    orb.position.y = 0.035 * Math.sin(phase * 2);
    renderer.render(scene, camera);
  }

  function frame(now) {
    raf = 0;
    if (last !== null) {
      const dt = Math.min((now - last) / 1000, 0.05); // no jump after a stall
      time += dt * opts.speed * (reduced?.matches ? 0.25 : 1);
    }
    last = now;
    draw();
    schedule();
  }
  function schedule() {
    if (!raf && !paused && !destroyed && visible && !document.hidden) raf = requestAnimationFrame(frame);
  }
  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
    last = null;
  }

  const ro = new ResizeObserver(resize);
  ro.observe(container);
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; visible ? schedule() : stop(); });
  io.observe(container);
  const onVisibility = () => (document.hidden ? stop() : schedule());
  document.addEventListener('visibilitychange', onVisibility);
  const onLost = (e) => { e.preventDefault(); stop(); };
  const onRestored = () => { draw(); schedule(); };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  resize();
  schedule();

  return {
    canvas,
    set(next) {
      Object.assign(opts, next);
      if (next.size) container.style.width = container.style.height = `${next.size}px`;
      apply();
      draw();
    },
    play() { paused = false; schedule(); },
    pause() { paused = true; stop(); },
    renderAt(seconds) { time = seconds; draw(); },
    destroy() {
      if (destroyed) return;
      stop();
      destroyed = true;
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      orb.geometry.dispose();
      glowGeo.dispose();
      orbMat.dispose();
      depthMat.dispose();
      glowMat.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}

/** Optional declarative use: <ai-orb size="110"></ai-orb> */
export function defineAIOrbElement(tag = 'ai-orb') {
  if (customElements.get(tag)) return;
  customElements.define(tag, class extends HTMLElement {
    connectedCallback() {
      this.style.display ||= 'inline-block';
      const size = Number(this.getAttribute('size')) || null;
      this.orb = createAIOrb(this, { size });
    }
    disconnectedCallback() { this.orb?.destroy(); this.orb = null; }
  });
}
