// public/js/modules/bgAnimation.js — GPU-friendly Ambient Embers & Stardust
// Pre-renders radial glow sprites offscreen to avoid per-frame shadowBlur jank on Android WebView.

let animFrameId = null;
let canvas = null;
let ctx = null;
let particles = [];
let currentMode = "fireflies";
let isDark = false;
let width = 0;
let height = 0;
let lastFrameTime = 0;
let emberSprite = null;
let starSprite = null;
let pointerIdleTimer = null;
let themeObserver = null;
let resizeTimer = null;
let motionQuery = null;
let initialized = false;

const mouse = { x: -2000, y: -2000, active: false, radius: 110 };
const FRAME_INTERVAL_MS = 1000 / 60; // Cap at 60fps on 90/120Hz phones

function createGlowSprite(rgb, innerAlpha, midAlpha, size = 32) {
  const sprite = document.createElement("canvas");
  sprite.width = size;
  sprite.height = size;
  const sctx = sprite.getContext("2d");
  if (!sctx) return null;
  const half = size / 2;
  const grad = sctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, `rgba(${rgb}, ${innerAlpha})`);
  grad.addColorStop(0.35, `rgba(${rgb}, ${midAlpha})`);
  grad.addColorStop(1, `rgba(${rgb}, 0)`);
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, size, size);
  return sprite;
}

function rebuildSprites() {
  isDark = document.documentElement.getAttribute("data-theme") === "dark";
  emberSprite = createGlowSprite(isDark ? "217, 119, 87" : "198, 97, 63", 1, 0.42, 32);
  starSprite = createGlowSprite(isDark ? "250, 249, 245" : "140, 138, 132", 0.78, 0.25, 16);
}

function prefersReducedMotion() {
  return Boolean(motionQuery?.matches);
}

function shouldAnimate() {
  return Boolean(canvas && ctx && currentMode !== "none" && !document.hidden && !prefersReducedMotion());
}

function stopLoop() {
  if (animFrameId !== null) {
    cancelAnimationFrame(animFrameId);
    animFrameId = null;
  }
}

function clearCanvas() {
  if (ctx && width && height) {
    ctx.clearRect(0, 0, width, height);
  }
}

function resizeCanvas() {
  if (!canvas || !ctx) return;
  const nextW = window.innerWidth;
  const nextH = window.innerHeight;
  if (nextW === width && nextH === height) return;
  width = nextW;
  height = nextH;
  const isTouch = Boolean(window.matchMedia?.("(pointer: coarse)").matches);
  const dpr = Math.min(window.devicePixelRatio || 1, isTouch ? 1.5 : 2);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function setPointer(x, y) {
  mouse.x = x;
  mouse.y = y;
  mouse.active = true;
  clearTimeout(pointerIdleTimer);
  pointerIdleTimer = setTimeout(() => {
    mouse.x = -2000;
    mouse.y = -2000;
    mouse.active = false;
  }, 1500);
}

function buildParticles(mode) {
  particles = [];
  if (mode === "none") return;

  const isTouch = Boolean(window.matchMedia?.("(pointer: coarse)").matches);
  const isStars = mode === "stars";
  const count = isStars ? (isTouch ? 32 : 48) : (isTouch ? 22 : 34);
  const w = width || window.innerWidth;
  const h = height || window.innerHeight;

  for (let i = 0; i < count; i++) {
    const isEmber = !isStars && i % 3 === 0;
    const baseVx = (Math.random() - 0.5) * (isEmber ? 0.28 : 0.2);
    const baseVy = isEmber ? -(Math.random() * 0.35 + 0.14) : (Math.random() - 0.5) * 0.18;
    const radius = isEmber ? (Math.random() * 1.8 + 1.4) : (Math.random() * 1.1 + 0.6);
    particles.push({
      x: Math.random() * w,
      y: Math.random() * h,
      radius,
      drawSize: isEmber ? radius * 5.2 : radius * 3.4,
      vx: baseVx,
      vy: baseVy,
      baseVx,
      baseVy,
      alpha: Math.random() * 0.45 + 0.2,
      fadeDir: (Math.random() * 0.005 + 0.002) * (Math.random() > 0.5 ? 1 : -1),
      maxAlpha: isEmber ? 0.8 : 0.55,
      minAlpha: 0.1,
      isEmber,
    });
  }
}

function step(now) {
  if (!shouldAnimate()) {
    animFrameId = null;
    return;
  }

  if (lastFrameTime && now - lastFrameTime < FRAME_INTERVAL_MS - 1) {
    animFrameId = requestAnimationFrame(step);
    return;
  }

  const dt = lastFrameTime ? Math.min((now - lastFrameTime) / 16.6667, 3) : 1;
  lastFrameTime = now;

  ctx.clearRect(0, 0, width, height);

  const radiusSq = mouse.radius * mouse.radius;
  const pointerOn = mouse.active;
  const damping = 1 - Math.pow(0.98, dt);

  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];

    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx += (p.baseVx - p.vx) * damping;
    p.vy += (p.baseVy - p.vy) * damping;

    if (pointerOn) {
      const dx = p.x - mouse.x;
      const dy = p.y - mouse.y;
      const distSq = dx * dx + dy * dy;
      if (distSq < radiusSq && distSq > 1) {
        const dist = Math.sqrt(distSq);
        const force = (1 - dist / mouse.radius) * 1.4 * dt;
        const inv = 1 / dist;
        p.vx += dx * inv * force;
        p.vy += dy * inv * force;
      }
    }

    p.alpha += p.fadeDir * dt;
    if (p.alpha <= p.minAlpha) {
      p.alpha = p.minAlpha;
      p.fadeDir = Math.abs(p.fadeDir);
    } else if (p.alpha >= p.maxAlpha) {
      p.alpha = p.maxAlpha;
      p.fadeDir = -Math.abs(p.fadeDir);
    }

    if (p.x < -12) p.x = width + 12;
    else if (p.x > width + 12) p.x = -12;
    if (p.y < -12) p.y = height + 12;
    else if (p.y > height + 12) p.y = -12;

    const sprite = p.isEmber ? emberSprite : starSprite;
    if (!sprite) continue;
    const size = p.drawSize;
    const half = size * 0.5;
    ctx.globalAlpha = p.alpha;
    ctx.drawImage(sprite, p.x - half, p.y - half, size, size);
  }

  ctx.globalAlpha = 1;
  animFrameId = requestAnimationFrame(step);
}

function syncPlayback() {
  stopLoop();
  if (currentMode === "none" || prefersReducedMotion()) {
    clearCanvas();
    return;
  }
  if (!shouldAnimate()) return;
  lastFrameTime = 0;
  animFrameId = requestAnimationFrame(step);
}

export function initBgAnimation() {
  canvas = document.getElementById("ambientCanvas");
  if (!canvas) return;
  ctx = canvas.getContext("2d", { alpha: true });
  if (!ctx) return;

  width = 0;
  height = 0;
  resizeCanvas();
  rebuildSprites();

  if (!initialized) {
    initialized = true;
    motionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)") || null;

    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        resizeCanvas();
        if (currentMode !== "none" && !particles.length) buildParticles(currentMode);
      }, 120);
    }, { passive: true });

    window.addEventListener("mousemove", (e) => setPointer(e.clientX, e.clientY), { passive: true });
    window.addEventListener("mouseleave", () => {
      clearTimeout(pointerIdleTimer);
      mouse.x = -2000;
      mouse.y = -2000;
      mouse.active = false;
    }, { passive: true });
    window.addEventListener("touchmove", (e) => {
      const touch = e.touches?.[0];
      if (touch) setPointer(touch.clientX, touch.clientY);
    }, { passive: true });

    document.addEventListener("visibilitychange", syncPlayback);
    motionQuery?.addEventListener?.("change", syncPlayback);

    themeObserver = new MutationObserver(() => {
      rebuildSprites();
    });
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  }

  const savedMode = localStorage.getItem("skyc_ambient_animation") || "fireflies";
  setBgAnimationMode(savedMode);
}

export function setBgAnimationMode(mode) {
  currentMode = mode || "fireflies";
  localStorage.setItem("skyc_ambient_animation", currentMode);
  stopLoop();
  clearCanvas();
  if (!canvas || !ctx) return;
  buildParticles(currentMode);
  syncPlayback();
}
