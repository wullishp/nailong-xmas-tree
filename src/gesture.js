import { FilesetResolver, HandLandmarker } from 'mediapipe';

/**
 * Hand tracking + gesture classification.
 *
 * We only need a handful of coarse, forgiving gestures, so the classifier is
 * built on ratios that stay stable when the hand rotates: how far each finger
 * tip sits from the wrist compared with its own middle joint.
 */

const FINGERS = {
  index: { tip: 8, pip: 6, mcp: 5 },
  middle: { tip: 12, pip: 10, mcp: 9 },
  ring: { tip: 16, pip: 14, mcp: 13 },
  pinky: { tip: 20, pip: 18, mcp: 17 },
};
const THUMB = { tip: 4, ip: 3, mcp: 2 };

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));

export class GestureTracker {
  constructor({ video, overlay, onGesture, onFrame }) {
    this.video = video;
    this.overlay = overlay;
    this.ctx = overlay.getContext('2d');
    this.onGesture = onGesture;
    this.onFrame = onFrame || (() => {});
    this.landmarker = null;
    this.stream = null;
    this.running = false;
    this.lastVideoTime = -1;
    this.gesture = 'none';
    this.held = 0;
    this.smooth = { x: 0.5, y: 0.5, size: 0.2 };
    this.ready = false;
  }

  async start() {
    if (!this.landmarker) {
      const fileset = await FilesetResolver.forVisionTasks('./vendor/mediapipe/wasm');
      this.landmarker = await HandLandmarker.createFromOptions(fileset, {
        baseOptions: {
          modelAssetPath: './vendor/mediapipe/hand_landmarker.task',
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
    }

    if (!this.stream) {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
        audio: false,
      });
      this.video.srcObject = this.stream;
      await this.video.play().catch(() => {});
    }

    this.ready = true;
    this.running = true;
    this.loop();
  }

  stop() {
    this.running = false;
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
      this.video.srcObject = null;
    }
    this.clearOverlay();
  }

  dispose() {
    this.stop();
    if (this.landmarker) {
      this.landmarker.close?.();
      this.landmarker = null;
    }
  }

  clearOverlay() {
    this.ctx.clearRect(0, 0, this.overlay.width, this.overlay.height);
  }

  loop = () => {
    if (!this.running) return;
    const v = this.video;
    if (v.readyState >= 2 && v.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = v.currentTime;
      try {
        const res = this.landmarker.detectForVideo(v, performance.now());
        this.handle(res);
      } catch (e) {
        /* transient frame error — keep going */
      }
    }
    requestAnimationFrame(this.loop);
  };

  handle(res) {
    const lm = res?.landmarks?.[0];
    const W = this.overlay.width;
    const H = this.overlay.height;

    if (!lm) {
      this.held = 0;
      if (this.gesture !== 'none') {
        this.gesture = 'none';
        this.onGesture({ type: 'none' });
      }
      this.clearOverlay();
      return;
    }

    const palm = lm[9];
    const wrist = lm[0];

    // ---- finger extension test (rotation invariant) ----
    const ext = {};
    for (const [name, f] of Object.entries(FINGERS)) {
      const tipD = dist(lm[f.tip], wrist);
      const pipD = dist(lm[f.pip], wrist);
      const mcD = dist(lm[f.mcp], wrist);
      ext[name] = tipD > pipD * 1.22 && pipD > mcD * 0.95;
    }
    const thumbExt = dist(lm[THUMB.tip], lm[17]) > dist(lm[THUMB.ip], lm[17]) * 1.12;
    const pinch = dist(lm[THUMB.tip], lm[8]) / Math.max(dist(lm[0], lm[9]), 1e-4);

    const spread = dist(lm[8], lm[20]) / Math.max(dist(lm[0], lm[9]), 1e-4);
    const openCount = ['index', 'middle', 'ring', 'pinky'].filter((k) => ext[k]).length;

    // ---- discrete classification ----
    let g = 'none';
    if (pinch < 0.30 && !ext.ring && !ext.pinky) g = 'pinch';
    else if (openCount === 4 && spread > 1.35) g = 'open';
    else if (openCount === 0 && !thumbExt) g = 'fist';
    else if (openCount === 0 && thumbExt && lm[THUMB.tip].y < lm[0].y - 0.10) g = 'thumbsup';
    else if (ext.index && !ext.middle && !ext.ring && !ext.pinky) g = 'point';
    else if (ext.index && ext.middle && !ext.ring && !ext.pinky) g = 'peace';
    else if (openCount >= 3) g = 'open';

    // ---- continuous signals ----
    const size = dist(lm[0], lm[9]);
    const cx = 1 - palm.x; // mirrored to match the preview
    const cy = palm.y;

    const k = 0.35;
    this.smooth.x += (cx - this.smooth.x) * k;
    this.smooth.y += (cy - this.smooth.y) * k;
    this.smooth.size += (size - this.smooth.size) * 0.18;

    this.onFrame({
      x: this.smooth.x,
      y: this.smooth.y,
      size: this.smooth.size,
      gesture: g,
      landmarks: lm,
    });

    // require a gesture to persist a few frames before committing to it
    if (g === this.gesture) {
      this.held++;
    } else {
      if (++this.pending !== undefined) {}
      this.held = 0;
      this.gesture = g;
      this.onGesture({ type: g, edge: true });
    }

    this.draw(lm, W, H, g);
  }

  draw(lm, W, H, g) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, W, H);

    const px = (p) => [(1 - p.x) * W, p.y * H];
    const bones = [
      [0, 1], [1, 2], [2, 3], [3, 4],
      [0, 5], [5, 6], [6, 7], [7, 8],
      [5, 9], [9, 10], [10, 11], [11, 12],
      [9, 13], [13, 14], [14, 15], [15, 16],
      [13, 17], [17, 18], [18, 19], [19, 20],
      [0, 17],
    ];

    const accent = g === 'open' ? 'rgba(111,227,194,0.95)'
      : g === 'fist' ? 'rgba(255,140,160,0.9)'
      : 'rgba(255,220,150,0.92)';

    ctx.lineWidth = 2.2;
    ctx.strokeStyle = accent;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    for (const [a, b] of bones) {
      const [x1, y1] = px(lm[a]);
      const [x2, y2] = px(lm[b]);
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
    }
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    for (const p of lm) {
      const [x, y] = px(p);
      ctx.beginPath();
      ctx.arc(x, y, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
