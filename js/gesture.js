// 手势识别：静态姿势分类 + 连续动作解释 + MediaPipe Hands 摄像头封装
// 纯逻辑部分不依赖 DOM，可在 Node 中直接单元测试。

export const POSE_LABELS = {
  open: '张开手掌',
  pinch: '捏合手指',
  victory: '比个 V',
  fist: '握拳致敬',
  point: '伸出食指',
  other: '换个手势',
  none: '把手伸进镜头里',
};

const WRIST = 0;
const THUMB_TIP = 4;
const INDEX_MCP = 5;
const INDEX_PIP = 6;
const INDEX_TIP = 8;
const MIDDLE_MCP = 9;
const MIDDLE_PIP = 10;
const MIDDLE_TIP = 12;
const RING_PIP = 14;
const RING_TIP = 16;
const PINKY_MCP = 17;
const PINKY_PIP = 18;
const PINKY_TIP = 20;

function dist2(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

/**
 * 从 21 个手部关键点判断静态手势。
 * 使用距离比例而不是 y 坐标，因此手掌旋转、靠近/远离镜头都不受影响。
 */
export function classifyLandmarks(lm) {
  if (!lm || lm.length < 21) return { gesture: 'none', pinchRatio: 1, fingers: [0, 0, 0, 0, 0] };
  const wrist = lm[WRIST];
  const scale = dist2(wrist, lm[MIDDLE_MCP]) || 0.1;

  const extended = (mcp, pip, tip) => (
    dist2(lm[mcp], lm[tip]) > dist2(lm[mcp], lm[pip]) * 1.26 &&
    dist2(wrist, lm[tip]) > dist2(wrist, lm[pip]) * 1.06
  );

  const index = extended(INDEX_MCP, INDEX_PIP, INDEX_TIP);
  const middle = extended(MIDDLE_MCP, MIDDLE_PIP, MIDDLE_TIP);
  const ring = extended(13, RING_PIP, RING_TIP);
  const pinky = extended(PINKY_MCP, PINKY_PIP, PINKY_TIP);
  const thumb = dist2(lm[THUMB_TIP], lm[PINKY_MCP]) > dist2(lm[2], lm[PINKY_MCP]) * 1.08;

  const count = [index, middle, ring, pinky].filter(Boolean).length;
  const pinchRatio = dist2(lm[THUMB_TIP], lm[INDEX_TIP]) / scale;
  const tipOut = dist2(wrist, lm[INDEX_TIP]) > dist2(wrist, lm[INDEX_PIP]) * 0.8;

  let gesture = 'other';
  if (pinchRatio < 0.36 && tipOut) {
    gesture = 'pinch';
  } else if (index && middle && !ring && !pinky) {
    gesture = 'victory';
  } else if (count === 4 || (count === 3 && thumb)) {
    gesture = 'open';
  } else if (count === 0 && !thumb) {
    gesture = 'fist';
  } else if (index && !middle && !ring && !pinky) {
    gesture = 'point';
  }

  return {
    gesture,
    pinchRatio,
    fingers: [thumb, index, middle, ring, pinky].map((v) => (v ? 1 : 0)),
  };
}

/**
 * 把逐帧姿势解释成动作事件：
 * - 张开手掌并静止 ~0.6s → lights
 * - 张开手掌左右挥动 → wind（可连续触发）
 * - 捏合（保持） → 持续发送 pinch tick，由场景累计让星星长大
 * - 比 V → snow
 */
export class GestureInterpreter {
  constructor({ onAction } = {}) {
    this.onAction = onAction || (() => {});
    this.reset();
  }

  reset() {
    this.lastTime = 0;
    this.candidate = 'none';
    this.candidateCount = 0;
    this.stableGesture = 'none';
    this.noHandFrames = 0;
    this.samples = [];
    this.lastDir = 0;
    this.reversals = 0;
    this.openStart = 0;
    this.lastWaveAt = -1e9;
    this.lastLightsAt = -1e9;
    this.lastSnowAt = -1e9;
    this.lastSaluteAt = -1e9;
    this.lastWindAt = -1e9;
    this.openFiredLights = false;
    this.pinchActive = false;
  }

  noHand(now) {
    this.noHandFrames += 1;
    if (this.noHandFrames >= 5) {
      this.candidate = 'none';
      this.candidateCount = 0;
      this.stableGesture = 'none';
      this.pinchActive = false;
      this.openStart = 0;
      this.openFiredLights = false;
      this.samples.length = 0;
    }
    this.lastTime = now;
  }

  update(res, now) {
    const dt = Math.min(0.12, Math.max(0.001, (now - (this.lastTime || now - 33)) / 1000));
    this.lastTime = now;
    if (!res) { this.noHand(now); return { pose: 'none', dt }; }

    this.noHandFrames = 0;
    const raw = res.gesture || 'other';

    if (raw === this.candidate) this.candidateCount += 1;
    else { this.candidate = raw; this.candidateCount = 1; }

    // 至少稳定两帧才切换姿势，过滤关键点抖动
    if (this.candidateCount >= 2 && this.candidate !== this.stableGesture) {
      this.stableGesture = this.candidate;
      if (this.stableGesture === 'open') {
        this.openStart = now;
        this.openFiredLights = false;
        this.samples.length = 0;
        this.lastDir = 0;
        this.reversals = 0;
      }
      if (this.stableGesture === 'victory' && now - this.lastSnowAt > 2400) {
        this.lastSnowAt = now;
        this.onAction({ type: 'snow', pose: 'victory' });
      }
      if (this.stableGesture === 'fist' && now - this.lastSaluteAt > 4200) {
        this.lastSaluteAt = now;
        this.onAction({ type: 'salute', pose: 'fist' });
      }
    }

    const pose = this.stableGesture;

    if (pose === 'pinch') {
      this.pinchActive = true;
      this.onAction({ type: 'pinch', dt, pose: 'pinch' });
    } else {
      this.pinchActive = false;
    }

    if (pose === 'open' && typeof res.palmX === 'number') {
      const x = res.palmX;
      const s = this.samples;
      s.push({ t: now, x });
      while (s.length && s[0].t < now - 520) s.shift();
      if (s.length >= 2) {
        const tail = s[s.length - 1];
        const prev = s[Math.max(0, s.length - 4)];
        const dx = tail.x - prev.x;
        if (Math.abs(dx) > 0.028) {
          const dir = Math.sign(dx);
          if (this.lastDir && dir !== this.lastDir) this.reversals += 1;
          this.lastDir = dir;
        }
      }
      let range = 0;
      if (s.length >= 2) {
        let mn = 1, mx = 0;
        for (const p of s) { if (p.x < mn) mn = p.x; if (p.x > mx) mx = p.x; }
        range = mx - mn;
      }
      const span = s.length >= 2 ? s[s.length - 1].t - s[0].t : 0;

      if (range > 0.135 && this.reversals >= 1 && now - this.lastWindAt > 620) {
        this.lastWindAt = now;
        this.lastWaveAt = now;
        this.lastDir = 0;
        this.reversals = 0;
        s.length = 0;
        this.onAction({ type: 'wind', pose: 'open' });
      } else if (
        !this.openFiredLights &&
        s.length >= 6 && span >= 0.26 && range < 0.055 &&
        now - this.openStart > 620 &&
        now - this.lastWaveAt > 560 &&
        now - this.lastLightsAt > 2200
      ) {
        this.openFiredLights = true;
        this.lastLightsAt = now;
        this.onAction({ type: 'lights', pose: 'open' });
      }
    } else {
      this.openStart = 0;
      this.openFiredLights = false;
      this.samples.length = 0;
    }

    return { pose, dt, raw };
  }
}

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

/** MediaPipe Hands 摄像头识别器（浏览器端） */
export class HandTracker {
  constructor({ video, canvas, onUpdate, onStatus }) {
    this.video = video;
    this.canvas = canvas;
    this.onUpdate = onUpdate || (() => {});
    this.onStatus = onStatus || (() => {});
    this.running = false;
    this.hands = null;
    this.stream = null;
    this.busy = false;
    this.gotResults = false;
    this.lastUpdateAt = 0;
  }

  async start() {
    if (this.running) return;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      const err = new Error('摄像头需要 HTTPS 或 localhost 环境');
      err.code = 'insecure';
      throw err;
    }
    if (!window.Hands) {
      const err = new Error('手势识别资源未加载');
      err.code = 'nolib';
      throw err;
    }

    if (!this.hands) {
      this.hands = new window.Hands({ locateFile: (f) => `vendor/mediapipe/${f}` });
      this.hands.setOptions({
        maxNumHands: 1,
        modelComplexity: 0,
        minDetectionConfidence: 0.62,
        minTrackingConfidence: 0.58,
        selfieMode: false,
      });
      this.hands.onResults((r) => this._onResults(r));
    }

    this.onStatus('opening');
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: 'user',
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: 30, max: 30 },
      },
    });
    this.video.srcObject = this.stream;
    await this.video.play();
    this.running = true;
    this.busy = false;
    this.gotResults = false;
    this.onStatus('loading');
    this._watch = setTimeout(() => {
      if (this.running && !this.gotResults) this.onStatus('loading');
    }, 1500);
    this._loop();
  }

  stop() {
    this.running = false;
    clearTimeout(this._watch);
    if (this.stream) {
      for (const t of this.stream.getTracks()) t.stop();
    }
    this.stream = null;
    try { this.video.pause(); } catch (_) { /* noop */ }
    this.video.srcObject = null;
    const ctx = this.canvas.getContext('2d');
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.onUpdate(null);
    this.onStatus('stopped');
  }

  async _loop() {
    while (this.running) {
      if (document.hidden) {
        await new Promise((r) => setTimeout(r, 250));
        continue;
      }
      if (this.video.readyState >= 2 && !this.busy) {
        this.busy = true;
        try {
          await this.hands.send({ image: this.video });
        } catch (err) {
          console.warn('[hands] send failed', err);
        }
        this.busy = false;
      }
      await new Promise((r) => setTimeout(r, 42));
    }
  }

  _onResults(results) {
    if (!this.running) return;
    const lms = results.multiHandLandmarks && results.multiHandLandmarks[0];
    const now = performance.now();
    if (!this.gotResults) {
      this.gotResults = true;
      this.onStatus('live');
    }
    if (lms) {
      const info = classifyLandmarks(lms);
      const palmX = 1 - (lms[WRIST].x + lms[MIDDLE_MCP].x) / 2;
      this._draw(lms, info.gesture);
      this.lastUpdateAt = now;
      this.onUpdate({ ...info, palmX, landmarks: lms });
    } else {
      this._draw(null);
      if (now - this.lastUpdateAt > 900) this.onUpdate(null);
    }
  }

  _draw(lms, gesture) {
    const c = this.canvas;
    const ctx = c.getContext('2d');
    const w = c.width;
    const h = c.height;
    ctx.clearRect(0, 0, w, h);
    if (!lms) return;
    const accent = gesture === 'pinch' ? '#ffd27a'
      : gesture === 'open' ? '#9dffcf'
        : gesture === 'victory' ? '#ffb3d1'
          : '#ffe6b8';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255, 226, 170, 0.7)';
    ctx.beginPath();
    for (const [a, b] of HAND_CONNECTIONS) {
      const pa = lms[a]; const pb = lms[b];
      ctx.moveTo((1 - pa.x) * w, pa.y * h);
      ctx.lineTo((1 - pb.x) * w, pb.y * h);
    }
    ctx.stroke();
    for (let i = 0; i < lms.length; i += 1) {
      const p = lms[i];
      const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20 || i === 0;
      ctx.beginPath();
      ctx.arc((1 - p.x) * w, p.y * h, isTip ? 3.6 : 2.3, 0, Math.PI * 2);
      ctx.fillStyle = isTip ? accent : '#fff3d6';
      ctx.fill();
    }
  }
}
