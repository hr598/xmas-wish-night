// 雪夜圣诞树 3D 场景：星空、雪地、真实树模型、彩灯、树顶星、风铃、飘雪、粒子与后处理
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const TAU = Math.PI * 2;
const TREE_SCALE = 2.15;
const TREE_H = 2.15;
const TREE_BASE_Y = 0.08;
const BLOOM_BASE = 0.3;

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const damp = (cur, target, lambda, dt) => lerp(cur, target, 1 - Math.exp(-lambda * dt));

function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
function vnoise(x, y) {
  const ix = Math.floor(x); const iy = Math.floor(y);
  const fx = x - ix; const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx); const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy); const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1); const d = hash2(ix + 1, iy + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}
function fbm2(x, y) {
  return vnoise(x, y) * 0.55 + vnoise(x * 2.03 + 4.1, y * 2.03 - 1.7) * 0.28 + vnoise(x * 4.1, y * 4.1) * 0.17;
}

function canvasTexture(size, draw) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeGlowTexture() {
  return canvasTexture(128, (ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.16, 'rgba(255,255,255,0.96)');
    g.addColorStop(0.36, 'rgba(255,255,255,0.42)');
    g.addColorStop(0.68, 'rgba(255,255,255,0.10)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
  });
}

function makeFlakeTexture() {
  return canvasTexture(96, (ctx, s) => {
    const c = s / 2;
    const g = ctx.createRadialGradient(c, c, 0, c, c, c);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.3, 'rgba(255,255,255,0.92)');
    g.addColorStop(0.62, 'rgba(255,255,255,0.34)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i += 1) {
      const a = (i / 3) * Math.PI;
      ctx.beginPath();
      ctx.moveTo(c - Math.cos(a) * c * 0.58, c - Math.sin(a) * c * 0.58);
      ctx.lineTo(c + Math.cos(a) * c * 0.58, c + Math.sin(a) * c * 0.58);
      ctx.stroke();
    }
  });
}

function makeFlareTexture() {
  return canvasTexture(256, (ctx, s) => {
    const c = s / 2;
    ctx.clearRect(0, 0, s, s);
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(c, c, 0, c, c, c);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.1, 'rgba(255,246,220,0.75)');
    g.addColorStop(0.3, 'rgba(255,220,150,0.22)');
    g.addColorStop(0.62, 'rgba(255,200,120,0.06)');
    g.addColorStop(1, 'rgba(255,190,90,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
    // 十字星芒
    const ray = (len, thick, alpha, rot = 0) => {
      ctx.save();
      ctx.translate(c, c); ctx.rotate(rot);
      const lg = ctx.createLinearGradient(-len, 0, len, 0);
      lg.addColorStop(0, 'rgba(255,235,190,0)');
      lg.addColorStop(0.42, `rgba(255,244,214,${alpha * 0.65})`);
      lg.addColorStop(0.5, `rgba(255,255,255,${alpha})`);
      lg.addColorStop(0.58, `rgba(255,244,214,${alpha * 0.65})`);
      lg.addColorStop(1, 'rgba(255,235,190,0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.moveTo(-len, 0); ctx.lineTo(0, -thick); ctx.lineTo(len, 0); ctx.lineTo(0, thick); ctx.closePath();
      ctx.fill();
      ctx.restore();
    };
    ray(c * 0.95, 5.5, 0.95, 0);
    ray(c * 0.95, 5.5, 0.95, Math.PI / 2);
    ray(c * 0.55, 3.2, 0.7, Math.PI / 4);
    ray(c * 0.55, 3.2, 0.7, -Math.PI / 4);
  });
}

function makeMoonTexture() {
  return canvasTexture(256, (ctx, s) => {
    const c = s / 2;
    ctx.clearRect(0, 0, s, s);
    const halo = ctx.createRadialGradient(c, c, s * 0.2, c, c, c);
    halo.addColorStop(0, 'rgba(226,236,255,0.35)');
    halo.addColorStop(0.45, 'rgba(190,212,255,0.14)');
    halo.addColorStop(1, 'rgba(170,195,255,0)');
    ctx.fillStyle = halo; ctx.fillRect(0, 0, s, s);
    const r = s * 0.22;
    const disc = ctx.createRadialGradient(c - r * 0.35, c - r * 0.35, r * 0.1, c, c, r);
    disc.addColorStop(0, '#fffdf2');
    disc.addColorStop(0.55, '#f4ead2');
    disc.addColorStop(1, '#d8cdb6');
    ctx.beginPath(); ctx.arc(c, c, r, 0, TAU); ctx.fillStyle = disc; ctx.fill();
    // 月海
    ctx.globalCompositeOperation = 'source-atop';
    const maria = [[-0.3, -0.15, 0.28], [0.18, 0.22, 0.22], [-0.05, 0.38, 0.16], [0.32, -0.28, 0.14], [-0.45, 0.25, 0.13]];
    for (const [dx, dy, rr] of maria) {
      const mg = ctx.createRadialGradient(c + dx * r, c + dy * r, 0, c + dx * r, c + dy * r, rr * r);
      mg.addColorStop(0, 'rgba(150,160,182,0.30)');
      mg.addColorStop(1, 'rgba(150,160,182,0)');
      ctx.fillStyle = mg;
      ctx.beginPath(); ctx.arc(c + dx * r, c + dy * r, rr * r, 0, TAU); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  });
}

function makePoolTexture() {
  return canvasTexture(512, (ctx, s) => {
    const c = s / 2;
    const g = ctx.createRadialGradient(c, c, 0, c, c, c);
    g.addColorStop(0, 'rgba(255,196,128,0.62)');
    g.addColorStop(0.24, 'rgba(255,170,104,0.36)');
    g.addColorStop(0.55, 'rgba(255,140,110,0.12)');
    g.addColorStop(1, 'rgba(255,120,120,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
  });
}

function makeStreakTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 32;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 256, 0);
  g.addColorStop(0, 'rgba(210,230,255,0)');
  g.addColorStop(0.55, 'rgba(210,230,255,0.28)');
  g.addColorStop(0.88, 'rgba(255,250,235,0.95)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, 16); ctx.lineTo(238, 11); ctx.lineTo(256, 16); ctx.lineTo(238, 21); ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStarGeometry(outer = 0.2, inner = 0.085, depth = 0.036) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = Math.cos(a) * r; const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.012, bevelSegments: 2, curveSegments: 2,
  });
  geo.center();
  return geo;
}


function makeFlagTexture() {
  const c = document.createElement('canvas');
  c.width = 900; c.height = 600;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#de2910'; ctx.fillRect(0, 0, 900, 600);
  ctx.fillStyle = '#ffde00';
  const star = (cx, cy, R, rot) => {
    ctx.beginPath();
    for (let i = 0; i < 10; i += 1) {
      const r = i % 2 === 0 ? R : R * 0.382;
      const a = rot + (i * Math.PI) / 5;
      const x = cx + Math.cos(a) * r; const y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath(); ctx.fill();
  };
  // 标准 30×20 旗面：大星 (5,5) 半径 3；四颗小星 (10,2)(12,4)(12,7)(10,9) 半径 1，各有一角朝向大星
  star(150, 150, 90, -Math.PI / 2);
  for (const [sx, sy] of [[300, 60], [360, 120], [360, 210], [300, 270]]) {
    star(sx, sy, 30, Math.atan2(150 - sy, 150 - sx));
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function treeRadius(t) {
  return 0.86 * Math.pow(Math.max(0.001, 1 - t), 0.78) + 0.03;
}

export class ChristmasScene {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.opts = opts;
    this.onStarFull = opts.onStarFull || (() => {});
    this.onProgress = opts.onProgress || (() => {});
    this.time = 0;
    this.isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || window.innerWidth < 720;
    this.treeGroup = null;
    this.modelLoaded = false;

    this.state = {
      lightsTarget: 0,
      lightsReveal: 0,
      lightWaveStart: -100,
      starTarget: 0.12,
      starLevel: 0.12,
      finaleDone: false,
      finalePulse: 0,
      windEnergy: 0,
      snowBoost: 0,
      handX: 0,
      handPresent: 0,
      handRot: 0,
      shootingAt: -100,
      shootTimer: 5,
      saluteStart: -100,
      dpr: 1,
    };

    this.drag = { active: false, x: 0, y: 0, targetYaw: 0, targetPitch: 0, yaw: 0, pitch: 0 };
    this._tmp = new THREE.Vector3();
    this._tmpColor = new THREE.Color();
    this._frame = this._frame.bind(this);
  }

  async init() {
    const { canvas } = this;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x1d1a3c, 0.038);

    this.camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 220);
    this.scene.add(this.camera);

    this.renderer = new THREE.WebGLRenderer({
      canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.setClearColor(0x03050f, 1);

    this._buildSky();
    this._buildMoon();
    this._buildLights();
    this._buildGround();
    this._buildGifts();
    this._buildSnow();
    this._buildSparkles();
    this._buildShootingStar();
    this._setupPost();
    this._bindControls();

    await this._loadTree();
    this._buildFairyLights();
    this._buildStarTopper();
    this._buildBells();
    this._buildFlag();
    this._buildOrbitSparkles();
    this._buildWindStreaks();

    this.state.lightsTarget = 0.24;
    this.state.lightsReveal = 0.24;

    this.resize();
    window.addEventListener('resize', () => this.resize());
    this._last = performance.now();
    this.renderer.setAnimationLoop(this._frame);
    return this;
  }

  // ---------- 天空 / 星空 / 月亮 ----------
  _buildSky() {
    const geo = new THREE.SphereGeometry(90, 32, 24);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uTime: { value: 0 } },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        varying vec3 vDir;
        uniform float uTime;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        float noise(vec2 p){
          vec2 i = floor(p); vec2 f = fract(p);
          f = f*f*(3.0-2.0*f);
          return mix(mix(hash(i), hash(i+vec2(1.0,0.0)), f.x), mix(hash(i+vec2(0.0,1.0)), hash(i+vec2(1.0,1.0)), f.x), f.y);
        }
        float fbm(vec2 p){
          float v = 0.0; float a = 0.5;
          for(int i=0;i<4;i++){ v += a*noise(p); p = p*2.03 + vec2(1.7, 9.2); a *= 0.5; }
          return v;
        }
        void main(){
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 top = vec3(0.0012, 0.0024, 0.0105);
          vec3 mid = vec3(0.0045, 0.010, 0.034);
          vec3 hor = vec3(0.011, 0.017, 0.047);
          vec3 col = mix(hor, mid, smoothstep(-0.03, 0.30, h));
          col = mix(col, top, smoothstep(0.22, 0.86, h));
          float back = smoothstep(-0.1, -1.0, d.z);
          col += vec3(0.030, 0.009, 0.022) * exp(-abs(h - 0.02) * 9.0) * (0.4 + 0.6 * back);
          vec2 uv = vec2(atan(d.x, -d.z) * 1.15, h * 1.9);
          float n = fbm(uv * 2.1 + vec2(uTime * 0.007, 0.0));
          col += mix(vec3(0.007, 0.011, 0.030), vec3(0.022, 0.007, 0.030), n) * smoothstep(0.42, 0.90, n) * smoothstep(0.07, 0.48, h) * 0.55;
          // 极光带
          float band = fbm(vec2(uv.x * 1.5 + uTime * 0.030, uTime * 0.012));
          float wave = sin(uv.x * 3.4 + band * 3.2 + uTime * 0.055) * 0.5 + 0.5;
          float a = smoothstep(0.52, 0.96, wave) * smoothstep(0.20, 0.34, h) * (1.0 - smoothstep(0.58, 0.88, h));
          vec3 acol = mix(vec3(0.03, 0.22, 0.21), vec3(0.18, 0.10, 0.32), smoothstep(0.2, 0.8, h));
          col += acol * a * (0.07 + 0.11 * band) * smoothstep(0.0, -0.4, d.z);
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    this.sky = new THREE.Mesh(geo, mat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    this.scene.add(this.sky);
    this.skyMat = mat;

    // 星空
    const COUNT = 720;
    const pos = new Float32Array(COUNT * 3);
    const col = new Float32Array(COUNT * 3);
    const size = new Float32Array(COUNT);
    const phase = new Float32Array(COUNT);
    const speed = new Float32Array(COUNT);
    const palette = [
      [1.0, 1.0, 1.0], [0.80, 0.88, 1.0], [1.0, 0.92, 0.78], [1.0, 0.80, 0.92], [0.66, 0.84, 1.0],
    ];
    for (let i = 0; i < COUNT; i += 1) {
      const theta = Math.random() * TAU;
      const y = 0.035 + Math.pow(Math.random(), 0.72) * 0.965;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const R = 72;
      pos[i * 3] = Math.cos(theta) * r * R;
      pos[i * 3 + 1] = y * R;
      pos[i * 3 + 2] = Math.sin(theta) * r * R;
      const c = palette[Math.floor(Math.random() * palette.length)];
      const bright = 0.9 + Math.random() * 1.9;
      col[i * 3] = c[0] * bright; col[i * 3 + 1] = c[1] * bright; col[i * 3 + 2] = c[2] * bright;
      size[i] = 0.8 + Math.pow(Math.random(), 2.2) * 3.4;
      phase[i] = Math.random() * TAU;
      speed[i] = 0.35 + Math.random() * 1.8;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    starGeo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    starGeo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    starGeo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    starGeo.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
    this.starMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false,
      uniforms: { uTime: { value: 0 }, uPixelRatio: { value: 1 } },
      vertexShader: `
        attribute vec3 aColor; attribute float aSize; attribute float aPhase; attribute float aSpeed;
        uniform float uTime; uniform float uPixelRatio;
        varying vec3 vColor; varying float vTw;
        void main(){
          vec4 mv = viewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          float tw = 0.56 + 0.44 * sin(uTime * aSpeed + aPhase * 17.0);
          vTw = tw;
          gl_PointSize = aSize * uPixelRatio * (0.72 + 0.42 * tw) * (150.0 / -mv.z);
          vColor = aColor;
        }`,
      fragmentShader: `
        varying vec3 vColor; varying float vTw;
        void main(){
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float core = smoothstep(0.5, 0.0, d);
          float glow = pow(core, 3.0) * 0.55 + pow(core, 9.0) * 1.4;
          gl_FragColor = vec4(vColor * glow * (0.55 + 0.6 * vTw), 1.0);
        }`,
    });
    this.starField = new THREE.Points(starGeo, this.starMat);
    this.starField.frustumCulled = false;
    this.starField.renderOrder = -9;
    this.scene.add(this.starField);
    this.glowTex = makeGlowTexture();
    this.flareTex = makeFlareTexture();
  }

  _buildMoon() {
    const group = new THREE.Group();
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.glowTex, color: 0x9fbdfc, transparent: true, opacity: 0.35,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    }));
    halo.scale.set(6.4, 6.4, 1);
    const disc = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeMoonTexture(), color: 0xffffff, transparent: true, opacity: 0.98, depthWrite: false, fog: false,
    }));
    disc.scale.set(1.2, 1.2, 1);
    group.add(halo, disc);
    group.position.set(0, 0, -32);
    this.camera.add(group);
    this.moonGroup = group;
  }

  // ---------- 灯光 ----------
  _buildLights() {
    const hemi = new THREE.HemisphereLight(0x7f9cf0, 0x141c36, 0.82);
    this.scene.add(hemi);
    this.hemiLight = hemi;

    const key = new THREE.SpotLight(0xffe2bf, 178, 40, 0.6, 0.9, 2);
    key.position.set(3.4, 5.6, 5.2);
    key.target.position.set(0, 1.25, 0);
    this.scene.add(key, key.target);
    this.keyLight = key;

    const fill = new THREE.PointLight(0x6f9bff, 23, 30, 2);
    fill.position.set(-3.8, 2.8, 4.0);
    this.scene.add(fill);
    this.fillLight = fill;

    const rim = new THREE.PointLight(0x8ab8ff, 42, 25, 2);
    rim.position.set(-2.2, 3.2, -2.8);
    this.scene.add(rim);
    this.rimLight = rim;

    const front = new THREE.PointLight(0xffc18a, 3, 12, 2);
    front.position.set(0, 1.1, 2.6);
    this.scene.add(front);
    this.frontLight = front;

    this.colorLights = [
      { light: new THREE.PointLight(0xff6d7f, 0, 6, 2), pos: [0.9, 1.35, 1.0], phase: 0.0 },
      { light: new THREE.PointLight(0xffc36a, 0, 6, 2), pos: [-0.85, 0.92, 1.0], phase: 2.1 },
      { light: new THREE.PointLight(0x78d8ff, 0, 6, 2), pos: [0.15, 2.05, 0.85], phase: 4.2 },
      { light: new THREE.PointLight(0xff9fd5, 0, 6, 2), pos: [-0.2, 0.55, 1.25], phase: 5.4 },
    ];
    for (const item of this.colorLights) {
      item.light.position.set(...item.pos);
      this.scene.add(item.light);
    }
  }

  // ---------- 地面 / 雪堆 / 光斑 ----------
  _buildGround() {
    const geo = new THREE.PlaneGeometry(96, 96, 150, 150);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i); const z = pos.getZ(i);
      const r = Math.hypot(x, z);
      const open = smoothstep(2.0, 5.5, r);
      const n = fbm2(x * 0.26 + 3.1, z * 0.26 - 1.7) * 0.7 + fbm2(x * 0.85 + 1.3, z * 0.85 + 7.2) * 0.3;
      const y = (n - 0.48) * 0.85 * open - Math.max(0, r - 6) * 0.035;
      pos.setY(i, y);
    }
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      color: 0x9db0d6, roughness: 0.88, metalness: 0.02, emissive: 0x08122c, emissiveIntensity: 0.35,
    });
    this.ground = new THREE.Mesh(geo, mat);
    this.scene.add(this.ground);

    const snowMat = new THREE.MeshStandardMaterial({
      color: 0xb9c9ea, roughness: 0.84, metalness: 0.02, emissive: 0x091430, emissiveIntensity: 0.35,
    });
    const mound = new THREE.Mesh(new THREE.SphereGeometry(1.58, 56, 22, 0, TAU, 0, Math.PI / 2), snowMat);
    mound.scale.set(1, 0.19, 0.95);
    this.scene.add(mound);
    this.snowMat = snowMat;

    // 暖色地面光斑
    const pool = new THREE.Mesh(
      new THREE.PlaneGeometry(8.2, 8.2),
      new THREE.MeshBasicMaterial({
        map: makePoolTexture(), transparent: true, opacity: 0.62, depthWrite: false,
        blending: THREE.AdditiveBlending, fog: false,
      }),
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = 0.022;
    pool.renderOrder = 1;
    this.scene.add(pool);
    this.pool = pool;

    // 地面细碎雪光
    const N = 200;
    const p = new Float32Array(N * 3); const c = new Float32Array(N * 3);
    for (let i = 0; i < N; i += 1) {
      const a = Math.random() * TAU; const r = 1.0 + Math.pow(Math.random(), 0.7) * 2.1;
      p[i * 3] = Math.cos(a) * r; p[i * 3 + 1] = 0.04 + Math.random() * 0.22; p[i * 3 + 2] = Math.sin(a) * r * 0.9 + 0.15;
      const warm = Math.random();
      c[i * 3] = 1.3 + warm * 0.5; c[i * 3 + 1] = 1.1 + warm * 0.35; c[i * 3 + 2] = 0.85 + (1 - warm) * 0.4;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    this.groundSparkMat = new THREE.PointsMaterial({
      size: 0.052, map: this.glowTex, vertexColors: true, transparent: true, opacity: 0.7,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, sizeAttenuation: true,
    });
    const pts = new THREE.Points(g, this.groundSparkMat);
    this.scene.add(pts);
    this.groundSparkles = pts;
  }

  _buildGifts() {
    const gold = new THREE.MeshStandardMaterial({ color: 0xe9b85c, metalness: 0.65, roughness: 0.3, emissive: 0x5a3b0c, emissiveIntensity: 0.5 });
    const make = (w, h, d, color, x, z, rot, baseY) => {
      const group = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.58, metalness: 0.04, emissive: color, emissiveIntensity: 0.06 });
      const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      group.add(box);
      const r1 = new THREE.Mesh(new THREE.BoxGeometry(w + 0.014, h + 0.014, 0.042), gold);
      const r2 = new THREE.Mesh(new THREE.BoxGeometry(0.042, h + 0.014, d + 0.014), gold);
      group.add(r1, r2);
      const bowGeo = new THREE.TorusGeometry(0.05, 0.017, 8, 18);
      const b1 = new THREE.Mesh(bowGeo, gold); b1.position.set(-0.045, h / 2 + 0.045, 0); b1.rotation.set(Math.PI / 2, 0, 0.5);
      const b2 = new THREE.Mesh(bowGeo, gold); b2.position.set(0.045, h / 2 + 0.045, 0); b2.rotation.set(Math.PI / 2, 0, -0.5);
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 10), gold); knot.position.set(0, h / 2 + 0.04, 0);
      group.add(b1, b2, knot);
      group.position.set(x, baseY + h / 2, z);
      group.rotation.y = rot;
      this.scene.add(group);
    };
    // baseY 取自雪堆表面高度，让礼盒陷进雪里一点
    const domeY = (x, z) => 0.19 * Math.sqrt(Math.max(0.05, 1 - (x * x + z * z) / (1.58 * 1.58)));
    make(0.36, 0.25, 0.32, 0x9e1f32, -1.04, 0.42, 0.38, domeY(-1.04, 0.42) - 0.02);
    make(0.3, 0.2, 0.28, 0x14584a, 1.02, 0.46, -0.32, domeY(1.02, 0.46) - 0.02);
    make(0.24, 0.16, 0.22, 0xd8c39a, -0.82, 0.76, 0.72, domeY(-0.82, 0.76) - 0.015);
    make(0.2, 0.15, 0.2, 0x7a2440, 0.78, 0.8, -0.62, domeY(0.78, 0.8) - 0.015);
  }

  // ---------- 雪花 / 粒子 ----------
  _buildSnow() {
    this.flakeTex = makeFlakeTexture();
    this.snowLayers = [];
    const addLayer = (count, zMin, zMax, size, opacity) => {
      const pos = new Float32Array(count * 3);
      const data = [];
      for (let i = 0; i < count; i += 1) {
        pos[i * 3] = -11.5 + Math.random() * 23;
        pos[i * 3 + 1] = -0.1 + Math.random() * 11;
        pos[i * 3 + 2] = zMin + Math.random() * (zMax - zMin);
        data.push({
          speed: 0.42 + Math.random() * 0.62,
          drift: 0.35 + Math.random() * 0.8,
          sway: 0.16 + Math.random() * 0.42,
          swaySpeed: 0.5 + Math.random() * 1.3,
          phase: Math.random() * TAU,
        });
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.PointsMaterial({
        size, map: this.flakeTex, color: 0xe8efff, transparent: true, opacity,
        depthWrite: false, depthTest: true, sizeAttenuation: true, blending: THREE.NormalBlending, fog: false,
      });
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      this.scene.add(pts);
      this.snowLayers.push({ pts, pos, data, count, zMin, zMax, attr: geo.attributes.position });
    };
    addLayer(1250, -5.5, 4.4, 0.042, 0.78);
    addLayer(170, 0.7, 4.6, 0.072, 0.9);
  }

  _buildSparkles() {
    const N = 260;
    this.sparkles = {
      count: N, cursor: 0,
      pos: new Float32Array(N * 3), col: new Float32Array(N * 3), base: new Float32Array(N * 3),
      vel: new Float32Array(N * 3), life: new Float32Array(N), maxLife: new Float32Array(N),
      gravity: new Float32Array(N), drag: new Float32Array(N),
    };
    for (let i = 0; i < N; i += 1) this.sparkles.pos[i * 3 + 1] = -999;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.sparkles.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.sparkles.col, 3));
    this.sparkMat = new THREE.PointsMaterial({
      size: 0.075, map: this.glowTex, vertexColors: true, transparent: true, opacity: 1,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, sizeAttenuation: true, fog: false,
    });
    const pts = new THREE.Points(geo, this.sparkMat);
    pts.frustumCulled = false;
    pts.renderOrder = 3;
    this.scene.add(pts);
    this.sparkPts = pts;
  }

  emitSparkles(origin, count, opts = {}) {
    const {
      speed = 0.6, up = 0.35, spread = 0.4, gravity = 0.35, life = 1.8, drag = 1.4, colors = [0xffd27a, 0xfff2cc, 0xff9fc8],
    } = opts;
    const s = this.sparkles;
    const cols = colors.map((h) => new THREE.Color(h));
    for (let n = 0; n < count; n += 1) {
      const i = s.cursor; s.cursor = (s.cursor + 1) % s.count;
      s.pos[i * 3] = origin.x + (Math.random() - 0.5) * 0.08;
      s.pos[i * 3 + 1] = origin.y + (Math.random() - 0.5) * 0.08;
      s.pos[i * 3 + 2] = origin.z + (Math.random() - 0.5) * 0.08;
      const a = Math.random() * TAU; const rr = Math.sqrt(Math.random()) * spread * speed;
      s.vel[i * 3] = Math.cos(a) * rr;
      s.vel[i * 3 + 1] = up * speed * (0.35 + Math.random() * 0.95);
      s.vel[i * 3 + 2] = Math.sin(a) * rr * 0.8;
      const c = cols[Math.floor(Math.random() * cols.length)];
      const b = 1.5 + Math.random() * 1.9;
      s.base[i * 3] = c.r * b; s.base[i * 3 + 1] = c.g * b; s.base[i * 3 + 2] = c.b * b;
      s.life[i] = life * (0.65 + Math.random() * 0.6); s.maxLife[i] = s.life[i];
      s.gravity[i] = gravity; s.drag[i] = drag;
    }
  }

  _buildShootingStar() {
    this.shoot = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeStreakTexture(), color: 0xe6f0ff, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: false,
    }));
    this.shoot.scale.set(3.4, 0.28, 1);
    this.shoot.position.set(0, 8, -24);
    this.shoot.renderOrder = 2;
    this.scene.add(this.shoot);
  }

  // ---------- 后处理 / 镜头控制 ----------
  _setupPost() {
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), BLOOM_BASE, 0.5, 0.88);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
  }

  _bindControls() {
    const el = this.canvas;
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      this.drag.active = true; this.drag.x = e.clientX; this.drag.y = e.clientY;
      el.setPointerCapture?.(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      if (!this.drag.active) return;
      const dx = e.clientX - this.drag.x; const dy = e.clientY - this.drag.y;
      this.drag.x = e.clientX; this.drag.y = e.clientY;
      this.drag.targetYaw = Math.max(-0.5, Math.min(0.5, this.drag.targetYaw - dx * 0.003));
      this.drag.targetPitch = Math.max(-0.06, Math.min(0.13, this.drag.targetPitch - dy * 0.0016));
    });
    const end = (e) => { this.drag.active = false; el.releasePointerCapture?.(e.pointerId); };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  // ---------- 模型 ----------
  async _loadTree() {
    const draco = new DRACOLoader();
    draco.setDecoderPath('./vendor/three/draco/');
    const loader = new GLTFLoader();
    loader.setDRACOLoader(draco);
    const gltf = await new Promise((resolve, reject) => {
      loader.load('assets/tree.glb', resolve, (ev) => {
        if (ev && ev.total) this.onProgress(clamp01(ev.loaded / ev.total));
        else if (ev && ev.loaded) this.onProgress(Math.min(0.92, ev.loaded / 3400000));
      }, reject);
    });
    const model = gltf.scene;
    model.scale.setScalar(TREE_SCALE);
    model.traverse((o) => {
      if (o.isMesh) {
        o.frustumCulled = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (!m) continue;
          m.roughness = 1.0;
          m.metalness = 0.75;
          if (m.normalScale) m.normalScale.set(0.85, 0.85);
          m.envMapIntensity = 0.8;
        }
      }
    });
    this.treeGroup = new THREE.Group();
    this.treeGroup.position.y = TREE_BASE_Y;
    this.treeGroup.add(model);
    this.scene.add(this.treeGroup);
    this.treeModel = model;
    this.modelLoaded = true;
    this.onProgress(1);
  }

  // ---------- 彩灯 ----------
  _buildFairyLights() {
    const STRANDS = 6; const PER = 32; const N = STRANDS * PER;
    const paletteHex = [0xffd27a, 0xff5d70, 0xffa3d4, 0x8fe3ff, 0x9dffb0, 0xffb45e, 0xfff1cf, 0xcdb4ff];
    const palette = paletteHex.map((h) => new THREE.Color(h));
    const data = [];
    const group = new THREE.Group();
    this.treeGroup.add(group);
    this.fairyGroup = group;

    const wireMat = new THREE.LineBasicMaterial({ color: 0x3a2f21, transparent: true, opacity: 0.4 });
    const positions = new Float32Array(N * 3);
    let idx = 0;
    for (let s = 0; s < STRANDS; s += 1) {
      const baseAngle = (s / STRANDS) * TAU + 0.35;
      const turns = 1.55;
      const wirePts = [];
      for (let j = 0; j <= 34; j += 1) {
        const t = lerp(0.965, 0.045, j / 34);
        const a = baseAngle + (0.965 - t) * TAU * turns;
        const r = treeRadius(t) * 1.0;
        wirePts.push(new THREE.Vector3(Math.cos(a) * r, t * TREE_H, Math.sin(a) * r));
      }
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(wirePts), wireMat);
      line.frustumCulled = false;
      group.add(line);

      for (let i = 0; i < PER; i += 1) {
        const t = clamp01(lerp(0.935, 0.07, i / (PER - 1)) + (Math.random() - 0.5) * 0.016);
        const a = baseAngle + (0.965 - t) * TAU * turns + (Math.random() - 0.5) * 0.15;
        const r = treeRadius(t) * (1.0 + Math.random() * 0.1);
        positions[idx * 3] = Math.cos(a) * r;
        positions[idx * 3 + 1] = t * TREE_H;
        positions[idx * 3 + 2] = Math.sin(a) * r;
        const base = palette[(i * 1 + s * 3 + (i % 5 === 0 ? 2 : 0)) % palette.length];
        data.push({
          r: base.r, g: base.g, b: base.b,
          delay: clamp01((1 - t) * 0.46 + s * 0.04 + Math.random() * 0.045),
          phase: Math.random() * TAU,
          speed: 1.0 + Math.random() * 2.2,
        });
        idx += 1;
      }
    }
    this.bulbData = data;
    this.bulbPos = positions;

    const geoHalo = new THREE.BufferGeometry();
    geoHalo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.haloColors = new Float32Array(N * 3);
    geoHalo.setAttribute('color', new THREE.BufferAttribute(this.haloColors, 3));
    const matHalo = new THREE.PointsMaterial({
      size: 0.175, map: this.glowTex, vertexColors: true, transparent: true, opacity: 0.98,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, sizeAttenuation: true, fog: false,
    });
    this.bulbHalo = new THREE.Points(geoHalo, matHalo);
    this.bulbHalo.frustumCulled = false;
    this.bulbHalo.renderOrder = 2;
    group.add(this.bulbHalo);

    const geoCore = new THREE.BufferGeometry();
    geoCore.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.coreColors = new Float32Array(N * 3);
    geoCore.setAttribute('color', new THREE.BufferAttribute(this.coreColors, 3));
    const matCore = new THREE.PointsMaterial({
      size: 0.062, map: this.glowTex, vertexColors: true, transparent: true, opacity: 1,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, sizeAttenuation: true, fog: false,
    });
    this.bulbCore = new THREE.Points(geoCore, matCore);
    this.bulbCore.frustumCulled = false;
    this.bulbCore.renderOrder = 2;
    group.add(this.bulbCore);
  }

  // ---------- 树顶星 ----------
  _buildStarTopper() {
    this.starHolder = new THREE.Group();
    this.starHolder.position.set(0, TREE_H + 0.03, 0.02);
    this.treeGroup.add(this.starHolder);

    this.starMesh = new THREE.Mesh(makeStarGeometry(), new THREE.MeshStandardMaterial({
      color: 0xffe08c, emissive: 0xffb43c, emissiveIntensity: 2.2, metalness: 0.55, roughness: 0.24,
    }));
    this.starMesh.rotation.z = Math.PI; // 让一个尖角朝上
    this.starSpin = new THREE.Group();
    this.starSpin.add(this.starMesh);
    this.starHolder.add(this.starSpin);

    this.starHalo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.glowTex, color: 0xffc45e, transparent: true, opacity: 0.5,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, fog: false,
    }));
    this.starHalo.renderOrder = 4;
    this.starHolder.add(this.starHalo);

    this.starFlare = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.flareTex, color: 0xffe4a8, transparent: true, opacity: 0.5,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, fog: false,
    }));
    this.starFlare.renderOrder = 4;
    this.starHolder.add(this.starFlare);

    this.starLight = new THREE.PointLight(0xffcf86, 8, 9, 2);
    this.starLight.position.set(0, TREE_BASE_Y + TREE_H + 0.32, 0.15);
    this.scene.add(this.starLight);
  }

  _buildOrbitSparkles() {
    const N = 16;
    this.orbit = { count: N, phase: [], radius: [], speed: [], tilt: [] };
    for (let i = 0; i < N; i += 1) {
      this.orbit.phase.push(Math.random() * TAU);
      this.orbit.radius.push(0.26 + Math.random() * 0.2);
      this.orbit.speed.push(0.5 + Math.random() * 0.8);
      this.orbit.tilt.push((Math.random() - 0.5) * 0.35);
    }
    const pos = new Float32Array(N * 3);
    const col = new Float32Array(N * 3);
    for (let i = 0; i < N; i += 1) {
      const warm = Math.random();
      col[i * 3] = 2.2 + warm; col[i * 3 + 1] = 1.7 + warm * 0.5; col[i * 3 + 2] = 0.9 + (1 - warm) * 0.7;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.075, map: this.glowTex, vertexColors: true, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, sizeAttenuation: true, fog: false,
    });
    this.orbit.pts = new THREE.Points(geo, mat);
    this.orbit.pts.frustumCulled = false;
    this.orbit.pts.renderOrder = 3;
    this.orbit.pos = pos;
    this.orbit.attr = geo.attributes.position;
    this.treeGroup.add(this.orbit.pts);
  }

  // ---------- 长津湖战役胜利 · 国旗与致敬红光 ----------
  _buildFlag() {
    const geo = new THREE.PlaneGeometry(1.25, 0.833, 30, 14);
    this.flagMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
      uniforms: { uMap: { value: makeFlagTexture() }, uTime: { value: 0 }, uOpacity: { value: 0 } },
      vertexShader: `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 p = position;
          float amp = (p.x + 0.625) / 1.25;
          p.z += (sin(p.x * 5.0 - uTime * 5.4) * 0.07 + sin(p.y * 4.2 - uTime * 4.0) * 0.022) * amp;
          p.y += sin(p.x * 3.8 - uTime * 4.6) * 0.02 * amp;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          vec4 c = texture2D(uMap, vUv);
          float shade = 0.86 + 0.14 * sin(vUv.x * 24.0 + vUv.y * 5.0);
          gl_FragColor = vec4(c.rgb * shade, c.a * uOpacity);
        }`,
    });
    const group = new THREE.Group();
    group.position.set(0.44, 3.22, -1.15);
    group.rotation.y = -0.1;
    const flag = new THREE.Mesh(geo, this.flagMat);
    flag.renderOrder = 4;
    flag.frustumCulled = false;
    group.add(flag);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xe6bf74, metalness: 0.75, roughness: 0.3, emissive: 0x6b4310, emissiveIntensity: 0.5 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.016, 1.5, 8), poleMat);
    pole.position.set(-0.635, -0.08, 0.01);
    group.add(pole);
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 10), poleMat);
    finial.position.set(-0.635, 0.69, 0.01);
    group.add(finial);
    group.visible = false;
    this.scene.add(group);
    this.flagGroup = group;

    this.saluteLight = new THREE.PointLight(0xff5a3c, 0, 11, 2);
    this.saluteLight.position.set(0.55, 2.5, 1.3);
    this.scene.add(this.saluteLight);
  }

  // ---------- 风铃 / 铃铛 ----------
  _buildBells() {
    // 钟形轮廓（LatheGeometry，单位：米），从顶部到底部铃口
    const profile = [
      new THREE.Vector2(0.012, 0.05), new THREE.Vector2(0.028, 0.044), new THREE.Vector2(0.046, 0.024),
      new THREE.Vector2(0.056, -0.006), new THREE.Vector2(0.066, -0.044), new THREE.Vector2(0.08, -0.074),
      new THREE.Vector2(0.088, -0.084),
    ];
    const bellGeo = new THREE.LatheGeometry(profile, 20);
    const clapperGeo = new THREE.SphereGeometry(0.019, 10, 8);
    const stringGeo = new THREE.CylinderGeometry(0.0055, 0.0055, 0.11, 6);
    const knotGeo = new THREE.SphereGeometry(0.02, 10, 8);
    const knotMat = new THREE.MeshStandardMaterial({ color: 0xffd884, emissive: 0x7a4a10, emissiveIntensity: 0.8, metalness: 0.6, roughness: 0.3 });
    const stringMat = new THREE.MeshBasicMaterial({ color: 0xe9c47a, transparent: true, opacity: 0.75 });

    const spots = [
      [-0.2, 0.795, 0.25], [0.25, 0.76, 0.21],
      [0.22, 0.57, 0.42], [-0.43, 0.55, 0.2],
      [-0.3, 0.35, 0.55], [0.58, 0.31, 0.22],
      [0.36, 0.2, 0.62],
    ];
    this.bells = [];
    spots.forEach(([x, t, z], i) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, t * TREE_H, z);
      pivot.rotation.y = Math.random() * TAU;
      const knot = new THREE.Mesh(knotGeo, knotMat);
      pivot.add(knot);
      const str = new THREE.Mesh(stringGeo, stringMat);
      str.position.y = -0.055;
      pivot.add(str);
      const mat = new THREE.MeshStandardMaterial({
        color: 0xf4c262, emissive: 0xffb648, emissiveIntensity: 0.4, metalness: 0.82, roughness: 0.26, side: THREE.DoubleSide,
      });
      const body = new THREE.Mesh(bellGeo, mat);
      body.position.y = -0.16;
      const baseScale = 0.88 + (i % 3) * 0.07;
      body.scale.setScalar(baseScale);
      pivot.add(body);
      const clapper = new THREE.Mesh(clapperGeo, new THREE.MeshStandardMaterial({ color: 0xffe1a0, emissive: 0xffb648, emissiveIntensity: 0.6, metalness: 0.7, roughness: 0.3 }));
      clapper.position.y = -0.245;
      pivot.add(clapper);
      this.treeGroup.add(pivot);
      this.bells.push({
        pivot, body, clapper, mat, baseScale,
        phase: i * 1.37 + Math.random() * 0.4, ring: 0,
        local: new THREE.Vector3(x, t * TREE_H - 0.2, z),
      });
    });
    this.bellWorld = (bell) => this.treeGroup.localToWorld(bell.local.clone());
  }

  _buildWindStreaks() {
    const N = 26;
    this.windStreaks = { N, pos: new Float32Array(N * 6), data: [] };
    for (let i = 0; i < N; i += 1) {
      this.windStreaks.data.push({
        x: -9 + Math.random() * 16, y: 0.25 + Math.random() * 4.0, z: -2.5 + Math.random() * 6.0,
        len: 0.5 + Math.random() * 0.9, speed: 7 + Math.random() * 7,
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.windStreaks.pos, 3));
    this.windMat = new THREE.LineBasicMaterial({
      color: 0xcfe4ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    });
    this.windLines = new THREE.LineSegments(geo, this.windMat);
    this.windLines.frustumCulled = false;
    this.scene.add(this.windLines);
  }

  // ---------- 魔法动作 ----------
  magicLights() {
    this.state.lightsTarget = 1;
    this.state.lightWaveStart = this.time;
    if (!this.modelLoaded) return;
    const starBase = this.treeGroup.localToWorld(new THREE.Vector3(0.8, 0.75, 0.4));
    this.emitSparkles(starBase, 14, { speed: 0.7, up: 0.35, spread: 0.5, colors: [0xffd27a, 0xff9fc8, 0x8fe3ff, 0xfff2cc], life: 1.6 });
  }

  magicWind() {
    this.state.windEnergy = 1;
    if (!this.modelLoaded) return;
    this.scene.updateMatrixWorld(true);
    for (const bell of this.bells) {
      bell.ring = Math.max(bell.ring, 0.75 + Math.random() * 0.35);
      if (Math.random() < 0.7) {
        const w = this.bellWorld(bell);
        this.emitSparkles(w, 5, { speed: 0.42, up: 0.3, spread: 0.3, colors: [0xffd27a, 0xfff2cc, 0xffc060], life: 1.3 });
      }
    }
  }

  magicSnow() {
    this.state.snowBoost = 1;
    if (!this.modelLoaded) return;
    const top = this.treeGroup.localToWorld(new THREE.Vector3(0, TREE_H + 0.15, 0.2));
    this.emitSparkles(top, 34, { speed: 1.1, up: 0.5, spread: 0.9, gravity: 0.5, colors: [0xffffff, 0xffd6e8, 0xcfe4ff, 0xfff0c4], life: 2.9, drag: 1.2 });
    for (let i = 0; i < 3; i += 1) {
      this.emitSparkles(new THREE.Vector3((Math.random() - 0.5) * 2.2, 3.6 + Math.random() * 0.9, 0.8 + Math.random() * 0.9), 13, {
        speed: 0.7, up: 0.25, spread: 0.85, gravity: 0.55, colors: [0xffffff, 0xffd6e8, 0xd6e8ff], life: 2.6, drag: 0.9,
      });
    }
  }

  /** 长津湖战役胜利 · 致敬：国旗展开、红光与金红雪光 */
  magicSalute() {
    this.state.saluteStart = this.time;
    this.state.lightsTarget = 1;
    this.state.lightWaveStart = this.time;
    this.state.windEnergy = Math.max(this.state.windEnergy, 0.5);
    this.state.snowBoost = Math.max(this.state.snowBoost, 0.62);
    if (!this.modelLoaded) return;
    this.emitSparkles(new THREE.Vector3(0.32, 3.15, -0.95), 52, {
      speed: 1.25, up: 0.55, spread: 1.0, gravity: 0.32, colors: [0xffd45e, 0xff5a46, 0xfff2d6, 0xffb347], life: 3.2, drag: 1.15,
    });
    const base = this.treeGroup.localToWorld(new THREE.Vector3(0, 1.15, 0.2));
    this.emitSparkles(base, 34, {
      speed: 1.5, up: 0.85, spread: 0.85, gravity: 0.35, colors: [0xff5a46, 0xffd45e, 0xfff2d6], life: 2.6, drag: 1.0,
    });
  }

  /** 增加星星成长值。返回 true 表示已满。 */
  magicStar(amount) {
    const s = this.state;
    if (s.starTarget >= 0.999) return true;
    s.starTarget = Math.min(1, s.starTarget + amount);
    if (this.modelLoaded && s.starTarget > 0.25) {
      const top = this.treeGroup.localToWorld(new THREE.Vector3(0, TREE_H + 0.3, 0.1));
      this.emitSparkles(top, 3, { speed: 0.38, up: 0.4, spread: 0.35, gravity: 0.05, colors: [0xffd27a, 0xfff2cc], life: 1.2, drag: 1.8 });
    }
    return s.starTarget >= 0.999;
  }

  getStarLevel() { return this.state.starLevel; }
  isStarFull() { return this.state.starTarget >= 0.999; }

  /** 让树朝向手掌方向并轻微互动 */
  setHand(x, present) {
    this.state.handX = Math.max(-1, Math.min(1, x || 0));
    this.state.handPresent = present ? 1 : 0;
  }

  /** 开场问候：星种轻闪 + 一点雪光 */
  greet() {
    if (!this.modelLoaded) return;
    const top = this.treeGroup.localToWorld(new THREE.Vector3(0, TREE_H + 0.12, 0.1));
    this.emitSparkles(top, 12, { speed: 0.42, up: 0.4, spread: 0.35, gravity: 0.08, colors: [0xffd27a, 0xfff2cc], life: 1.6, drag: 1.6 });
    this.state.shootTimer = Math.min(this.state.shootTimer, 2.4);
  }

  _triggerShootingStar() {
    const cam = this.camera;
    const depth = 26;
    const halfH = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * depth;
    const halfW = halfH * cam.aspect;
    const cy = 1.7;
    const sx = halfW * (0.45 + Math.random() * 0.3);
    const sy = cy + halfH * (0.52 + Math.random() * 0.16);
    const ex = -halfW * (0.15 + Math.random() * 0.35);
    const ey = cy + halfH * (0.26 + Math.random() * 0.1);
    this.shootStart = new THREE.Vector3(sx, sy, -20);
    this.shootEnd = new THREE.Vector3(ex, ey, -20);
    this.shoot.material.rotation = Math.atan2(ey - sy, ex - sx);
    this.state.shootingAt = this.time;
  }

  // ---------- 尺寸 / 镜头 ----------
  resize() {
    const w = window.innerWidth; const h = window.innerHeight;
    const aspect = w / h;
    const dpr = Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.75 : 2);
    this.state.dpr = dpr;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(w, h);
    }
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();

    if (aspect < 0.46) this.camDist = 8.15;
    else if (aspect < 0.62) this.camDist = 7.75;
    else if (aspect < 0.78) this.camDist = 7.35;
    else if (aspect < 1.05) this.camDist = 6.8;
    else if (aspect < 1.5) this.camDist = 5.9;
    else this.camDist = 5.65;

    // 依据画面构图调整取景中心：竖屏略低，让树与下方卡片留出空间
    this.camTargetY = aspect < 0.78 ? 1.22 : 1.1;
    this.starMat.uniforms.uPixelRatio.value = dpr;

    // 月亮固定在画面左上方
    if (this.moonGroup) {
      const hh = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * 32;
      this.moonGroup.position.set(-hh * aspect * 0.62, hh * 0.31, -32);
    }
    this._updateCamera(0);
  }

  _updateCamera(dt) {
    const d = this.drag;
    d.yaw = damp(d.yaw, d.targetYaw, 4.5, dt || 0.016);
    d.pitch = damp(d.pitch, d.targetPitch, 4.5, dt || 0.016);
    const idleYaw = Math.sin(this.time * 0.14) * 0.022;
    const theta = d.yaw + idleYaw;
    const elev = 0.075 + d.pitch;
    const dist = this.camDist;
    const ty = this.camTargetY || 1.5;
    this.camera.position.set(
      dist * Math.cos(elev) * Math.sin(theta),
      ty + dist * Math.sin(elev),
      dist * Math.cos(elev) * Math.cos(theta),
    );
    this.camera.lookAt(0, ty, 0);
  }

  // ---------- 每帧更新 ----------
  _frame(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - this._last) / 1000));
    this._last = now;
    if (document.hidden) return;
    this.time += dt;
    const t = this.time;
    const s = this.state;

    // 天空 / 星空
    this.skyMat.uniforms.uTime.value = t;
    this.starMat.uniforms.uTime.value = t;
    this.starField.rotation.y = t * 0.0035;

    // 灯光系统
    s.lightsReveal = damp(s.lightsReveal, s.lightsTarget, 1.6, dt);
    const waveT = clamp01((t - s.lightWaveStart) / 2.1);
    const lightsOn = s.lightsTarget > 0.5;
    const breathe = 0.86 + 0.14 * Math.sin(t * 1.7);
    let waveSum = 0;
    if (this.bulbData) {
      const N = this.bulbData.length;
      const hc = this.haloColors; const cc = this.coreColors;
      for (let i = 0; i < N; i += 1) {
        const b = this.bulbData[i];
        const reveal = lightsOn ? smoothstep(b.delay, b.delay + 0.3, waveT) : 0;
        const level = lightsOn ? lerp(0.24, 1.0, reveal) : 0.24;
        waveSum += level;
        const speed = lightsOn ? b.speed * (0.65 + 0.5 * reveal) : 0.7;
        const tw = 0.74 + 0.26 * Math.sin(t * speed + b.phase);
        const f = level * tw;
        const pulse = 1 + s.finalePulse * 0.5;
        hc[i * 3] = b.r * f * 1.35 * pulse; hc[i * 3 + 1] = b.g * f * 1.35 * pulse; hc[i * 3 + 2] = b.b * f * 1.35 * pulse;
        cc[i * 3] = b.r * f * 5.6 * pulse; cc[i * 3 + 1] = b.g * f * 5.6 * pulse; cc[i * 3 + 2] = b.b * f * 5.6 * pulse;
      }
      this.bulbHalo.geometry.attributes.color.needsUpdate = true;
      this.bulbCore.geometry.attributes.color.needsUpdate = true;
      this.bulbHalo.material.opacity = 0.92 + 0.08 * s.finalePulse;
    }
    const avgLevel = this.bulbData ? waveSum / this.bulbData.length : 0.24;
    // 环境与装饰灯强度
    this.hemiLight.intensity = 0.9 + 0.14 * s.lightsReveal;
    this.frontLight.intensity = 1.9 + 2.6 * s.lightsReveal * avgLevel + s.finalePulse * 1.2;
    this.fillLight.intensity = 22 + 8 * s.lightsReveal;
    this.rimLight.intensity = 40 + 20 * s.lightsReveal;
    this.colorLights.forEach((item, i) => {
      const flick = 0.7 + 0.3 * Math.sin(t * 2.3 + item.phase) * Math.sin(t * 1.1 + item.phase * 1.7);
      item.light.intensity = s.lightsReveal * (0.9 + 0.9 * avgLevel) * flick * (1 + s.finalePulse * 0.4);
    });
    this.pool.material.opacity = 0.22 + 0.20 * s.lightsReveal + 0.15 * s.starLevel + s.finalePulse * 0.12;
    this.groundSparkMat.opacity = 0.55 + 0.25 * Math.sin(t * 1.4) + 0.15 * s.starLevel;

    // 星星
    const prevTarget = s.starLevel;
    s.starLevel = damp(s.starLevel, s.starTarget, 3.2, dt);
    if (s.starTarget >= 0.999 && s.starLevel > 0.992) s.starLevel = 1;
    if (!s.finaleDone && s.starTarget >= 0.999 && s.starLevel > 0.972) {
      s.finaleDone = true;
      s.finalePulse = 1;
      this.magicLights();
      this.magicSnow();
      this.state.shootTimer = Math.min(this.state.shootTimer, 0.9);
      this.onStarFull();
    }
    s.finalePulse = Math.max(0, s.finalePulse - dt * 0.55);

    const starScale = 0.085 + 0.915 * Math.pow(s.starLevel, 0.82);
    const starFlick = 0.93 + 0.07 * Math.sin(t * 2.6);
    if (this.starHolder) {
      this.starHolder.scale.setScalar(starScale);
      this.starHolder.position.y = TREE_H + 0.03 + 0.2 * starScale;
      this.starSpin.rotation.y = Math.sin(t * 0.55) * 0.38 + s.finalePulse * Math.sin(t * 4) * 0.15;
      this.starSpin.rotation.z = Math.sin(t * 0.7) * 0.05;
      this.starMesh.material.emissiveIntensity = (0.95 + 0.62 * s.starLevel + s.finalePulse * 0.12) * starFlick;
      const halo = 0.45 + 0.42 * s.starLevel + s.finalePulse * 0.06;
      this.starHalo.scale.set(halo * (1 + 0.06 * Math.sin(t * 2.8)), halo * (1 + 0.06 * Math.sin(t * 2.8)), 1);
      this.starHalo.material.opacity = (0.07 + 0.075 * s.starLevel + s.finalePulse * 0.025) * starFlick;
      const flare = 0.62 + 0.55 * s.starLevel + s.finalePulse * 0.1;
      this.starFlare.scale.set(flare, flare, 1);
      this.starFlare.material.opacity = (0.05 + 0.075 * s.starLevel + s.finalePulse * 0.03) * (0.82 + 0.18 * Math.sin(t * 3.4));
      this.starFlare.material.rotation = t * 0.12;
      this.starLight.intensity = (0.8 + 2.4 * s.starLevel + s.finalePulse * 0.6) * starFlick;
      this.starLight.distance = 3.5 + 2.0 * s.starLevel;
    }
    if (this.orbit) {
      const op = this.orbit;
      const cy = TREE_H + 0.08 + 0.2 * starScale + 0.04;
      for (let i = 0; i < op.count; i += 1) {
        const a = t * op.speed[i] + op.phase[i];
        const r = op.radius[i] * (0.72 + 0.55 * s.starLevel);
        op.pos[i * 3] = Math.cos(a) * r;
        op.pos[i * 3 + 1] = cy + Math.sin(a * 1.3 + op.phase[i]) * 0.08 + op.tilt[i] * 0.1;
        op.pos[i * 3 + 2] = Math.sin(a) * r * 0.72;
      }
      op.attr.needsUpdate = true;
      op.pts.material.opacity = smoothstep(0.22, 0.55, s.starLevel) * (0.7 + 0.3 * Math.sin(t * 2.2)) + s.finalePulse * 0.3;
    }

    // 长津湖 · 致敬层（国旗 / 红旗）
    const salElapsed = t - s.saluteStart;
    const salEnv = salElapsed >= 0 && salElapsed < 7.2
      ? smoothstep(0, 0.45, salElapsed) * (1 - smoothstep(5.8, 7.1, salElapsed)) : 0;
    if (this.flagGroup) {
      this.flagMat.uniforms.uTime.value = t;
      const fo = damp(this.flagMat.uniforms.uOpacity.value, salEnv, 7, dt);
      this.flagMat.uniforms.uOpacity.value = fo;
      this.flagGroup.visible = fo > 0.012;
      this.flagGroup.rotation.y = -0.1 + Math.sin(t * 0.8) * 0.025;
      this.flagGroup.position.y = 3.22 + Math.sin(t * 0.9) * 0.012;
    }
    if (this.saluteLight) this.saluteLight.intensity = salEnv * 8.5;

    // 风与树
    s.windEnergy *= Math.exp(-dt * 0.52);
    if (s.windEnergy < 0.004) s.windEnergy = 0;
    const wind = s.windEnergy * (0.82 + 0.18 * Math.sin(t * 3.1));
    s.handRot = damp(s.handRot, s.handPresent ? s.handX * 0.16 : 0, 2.4, dt);
    if (this.treeGroup) {
      this.treeGroup.rotation.y = s.handRot + Math.sin(t * 0.22) * 0.02 + wind * Math.sin(t * 1.8) * 0.028;
      this.treeGroup.rotation.z = -wind * (0.022 + 0.014 * Math.sin(t * 2.4)) + Math.sin(t * 0.85) * 0.006;
      this.treeGroup.rotation.x = wind * 0.012 * Math.sin(t * 2.05 + 0.8);
    }
    if (this.starLight) {
      this.starLight.position.x = Math.sin(this.treeGroup.rotation.y) * 1.3 + Math.sin(this.treeGroup.rotation.z) * 2.2;
    }
    if (this.bells) {
      for (const b of this.bells) {
        b.pivot.rotation.z = Math.sin(t * 7.4 + b.phase) * 0.5 * wind + Math.sin(t * 1.25 + b.phase) * 0.022;
        b.pivot.rotation.x = Math.sin(t * 6.2 + b.phase * 1.37) * 0.3 * wind + Math.cos(t * 1.1 + b.phase) * 0.018;
        b.clapper.position.x = Math.sin(t * 9 + b.phase) * 0.022 * wind;
        b.ring = Math.max(0, b.ring - dt * 0.62);
        b.mat.emissiveIntensity = 0.35 + b.ring * 2.2 + s.starLevel * 0.35 + s.finalePulse * 0.8;
        const sc = b.baseScale * (1 + b.ring * 0.085);
        b.body.scale.setScalar(sc);
      }
    }

    // 雪
    const snowBoost = s.snowBoost;
    s.snowBoost = Math.max(0, s.snowBoost - dt * 0.24);
    for (const layer of this.snowLayers) {
      const p = layer.pos;
      for (let i = 0; i < layer.count; i += 1) {
        const d = layer.data[i];
        let x = p[i * 3]; let y = p[i * 3 + 1]; let z = p[i * 3 + 2];
        const vx = wind * (2.2 + d.drift) + Math.sin(t * d.swaySpeed + d.phase) * d.sway;
        x += vx * dt + snowBoost * Math.sin(t * 1.6 + d.phase) * 0.45 * dt;
        y -= d.speed * (1 + snowBoost * 0.75 + wind * 0.4) * dt;
        z += (-wind * 0.55 + Math.cos(t * 0.6 + d.phase) * 0.08) * dt;
        if (y < -0.08) {
          y = 9.6 + Math.random() * 2.4;
          x = -11.5 + Math.random() * 23;
          z = layer.zMin + Math.random() * (layer.zMax - layer.zMin);
        }
        if (x > 11.8) x -= 23.6; else if (x < -11.8) x += 23.6;
        p[i * 3] = x; p[i * 3 + 1] = y; p[i * 3 + 2] = z;
      }
      layer.attr.needsUpdate = true;
    }

    // 风痕
    if (this.windLines) {
      const op = wind > 0.015 ? Math.min(0.5, wind * 0.5) : 0;
      this.windMat.opacity = op;
      this.windLines.visible = op > 0.002;
      if (this.windLines.visible) {
        const w = this.windStreaks;
        for (let i = 0; i < w.N; i += 1) {
          const d = w.data[i];
          d.x += (d.speed + 4) * (0.45 + wind) * dt;
          d.y -= 0.55 * dt;
          if (d.x > 9.5) { d.x = -9.5; d.y = 0.25 + Math.random() * 4.0; d.z = -2.5 + Math.random() * 6.0; }
          const wob = Math.sin(t * 3 + i) * 0.08;
          w.pos[i * 6] = d.x; w.pos[i * 6 + 1] = d.y + wob; w.pos[i * 6 + 2] = d.z;
          w.pos[i * 6 + 3] = d.x + d.len; w.pos[i * 6 + 4] = d.y + wob + 0.05; w.pos[i * 6 + 5] = d.z;
        }
        this.windLines.geometry.attributes.position.needsUpdate = true;
      }
    }

    // 粒子
    if (this.sparkles) {
      const sp = this.sparkles;
      for (let i = 0; i < sp.count; i += 1) {
        if (sp.life[i] <= 0) continue;
        sp.life[i] -= dt;
        if (sp.life[i] <= 0) {
          sp.pos[i * 3 + 1] = -999;
          sp.col[i * 3] = sp.col[i * 3 + 1] = sp.col[i * 3 + 2] = 0;
          continue;
        }
        const k = Math.exp(-sp.drag[i] * dt);
        sp.vel[i * 3] *= k; sp.vel[i * 3 + 1] = sp.vel[i * 3 + 1] * k - sp.gravity[i] * dt; sp.vel[i * 3 + 2] *= k;
        sp.vel[i * 3] += wind * 1.8 * dt;
        sp.pos[i * 3] += sp.vel[i * 3] * dt;
        sp.pos[i * 3 + 1] += sp.vel[i * 3 + 1] * dt;
        sp.pos[i * 3 + 2] += sp.vel[i * 3 + 2] * dt;
        const f = clamp01(sp.life[i] / sp.maxLife[i]);
        const alpha = Math.sin(f * Math.PI) * 0.85 + 0.15 * f;
        const tw = 0.75 + 0.25 * Math.sin(t * 12 + i * 4.7);
        const kc = alpha * tw;
        sp.col[i * 3] = sp.base[i * 3] * kc; sp.col[i * 3 + 1] = sp.base[i * 3 + 1] * kc; sp.col[i * 3 + 2] = sp.base[i * 3 + 2] * kc;
      }
      this.sparkPts.geometry.attributes.position.needsUpdate = true;
      this.sparkPts.geometry.attributes.color.needsUpdate = true;
    }

    // 流星
    if (this.time - s.shootingAt > 1.35 && this.time > s.shootingAt) {
      s.shootTimer -= dt;
      if (s.shootTimer <= 0 && s.shootingAt > -50) {
        s.shootTimer = 8 + Math.random() * 7;
      }
    }
    if (s.shootingAt < -50 || s.shootTimer <= 0) {
      s.shootTimer = 6 + Math.random() * 5;
      this._triggerShootingStar();
    }
    const sp = (t - s.shootingAt) / 1.25;
    if (sp >= 0 && sp <= 1) {
      const e = sp * sp * (3 - 2 * sp);
      this.shoot.position.lerpVectors(this.shootStart, this.shootEnd, e);
      this.shoot.material.opacity = Math.sin(sp * Math.PI) * 0.95;
    } else {
      this.shoot.material.opacity = 0;
    }

    // 镜头与后处理
    this._updateCamera(dt);
    this.bloomPass.strength = BLOOM_BASE + 0.02 * s.starLevel + s.finalePulse * 0.05;
    this.composer.render();
  }
}
