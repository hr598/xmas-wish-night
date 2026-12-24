/* 圣诞星愿夜 Service Worker：首屏全量预缓存，断网也能打开、点亮与手势识别 */
const CACHE = 'xmas-wish-v2';
const CORE = [
  './', './index.html', './manifest.webmanifest', './css/style.css',
  './js/main.js', './js/scene.js', './js/audio.js', './js/gesture.js',
  './assets/tree.glb', './assets/christmas-lights.mp3',
  './assets/apple-touch-icon.png', './assets/favicon-32.png', './assets/icon-192.png',
  './assets/icon-512.png', './assets/icon-maskable-512.png', './assets/og-cover.jpg',
  './vendor/three/three.module.js', './vendor/three/three.core.js',
  './vendor/three/addons/loaders/GLTFLoader.js', './vendor/three/addons/loaders/DRACOLoader.js',
  './vendor/three/addons/utils/BufferGeometryUtils.js', './vendor/three/addons/utils/SkeletonUtils.js',
  './vendor/three/addons/postprocessing/EffectComposer.js', './vendor/three/addons/postprocessing/MaskPass.js',
  './vendor/three/addons/postprocessing/OutputPass.js', './vendor/three/addons/postprocessing/Pass.js',
  './vendor/three/addons/postprocessing/RenderPass.js', './vendor/three/addons/postprocessing/ShaderPass.js',
  './vendor/three/addons/postprocessing/UnrealBloomPass.js',
  './vendor/three/addons/shaders/CopyShader.js', './vendor/three/addons/shaders/LuminosityHighPassShader.js',
  './vendor/three/addons/shaders/OutputShader.js',
  './vendor/three/draco/draco_decoder.js', './vendor/three/draco/draco_decoder.wasm', './vendor/three/draco/draco_wasm_wrapper.js',
  './vendor/mediapipe/hands.js', './vendor/mediapipe/hands.binarypb',
  './vendor/mediapipe/hands_solution_packed_assets_loader.js', './vendor/mediapipe/hands_solution_packed_assets.data',
  './vendor/mediapipe/hands_solution_simd_wasm_bin.js', './vendor/mediapipe/hands_solution_simd_wasm_bin.wasm',
  './vendor/mediapipe/hand_landmark_lite.tflite',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.allSettled(CORE.map((url) => cache.add(new Request(url, { cache: 'reload' }))));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // 页面导航：联网优先，失败回退到缓存的 index.html（分享链接带 ?to= 也能正常打开）
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        const cache = await caches.open(CACHE);
        cache.put('./index.html', fresh.clone()).catch(() => {});
        return fresh;
      } catch (_) {
        const cache = await caches.open(CACHE);
        return (await cache.match('./index.html')) || Response.error();
      }
    })());
    return;
  }

  // 静态资源：缓存优先，后台回填
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try {
      const resp = await fetch(req);
      if (resp && resp.ok) cache.put(req, resp.clone()).catch(() => {});
      return resp;
    } catch (_) {
      return new Response('', { status: 504, statusText: 'offline' });
    }
  })());
});
