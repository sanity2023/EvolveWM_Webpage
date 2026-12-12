const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const iconHTML = (id) => `<svg class="icon" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const finePointer = matchMedia("(pointer: fine)");

// ============================================================================
// 1. Liquid-Silk Spring Cursor Ribbon + Ambient Constellation
// ============================================================================
const ambientCanvas = $("#ambient-canvas");
const cursorCanvas = $("#cursor-canvas");
const fxToggle = $("#fx-toggle");
let fxEnabled = !reducedMotion.matches;
let heroInView = true;
let ambientFrame = 0, lastTick = 0, vw = 0, vh = 0;
let particles = [];
const palette = ["2,132,199", "37,99,235", "13,148,136", "99,102,241"];

// Critically-damped spring follower for zero-lag, butter-smooth cursor ribbon
const cursorState = {
  active: false,
  prevTx: -200, prevTy: -200,
  tx: -200, ty: -200,
  x: -200, y: -200,
  vx: 0, vy: 0,
  lastMoveAt: 0,
  nodes: [],
  ripples: [],
};

function resizeCanvases() {
  if (!ambientCanvas || !cursorCanvas) return;
  vw = window.innerWidth;
  vh = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  for (const cv of [ambientCanvas, cursorCanvas]) {
    cv.width = vw * dpr;
    cv.height = vh * dpr;
    cv.style.width = `${vw}px`;
    cv.style.height = `${vh}px`;
    cv.getContext("2d").setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  const count = Math.min(50, Math.max(20, Math.floor(vw / 28)));
  particles = Array.from({ length: count }, (_, i) => ({
    x: Math.random() * vw,
    y: Math.random() * vh,
    r: 1.1 + Math.random() * 1.5,
    vx: (Math.random() - 0.5) * 0.13,
    vy: -0.05 - Math.random() * 0.1,
    c: palette[i % palette.length],
    phase: Math.random() * Math.PI * 2,
    cross: i % 7 === 0,
  }));
}

function colorAtPhase(phase, alpha) {
  // Smooth continuous cosine blend between sky-blue (2,132,199) and aqua-teal (13,148,136)
  const k = 0.5 + 0.5 * Math.sin(phase);
  const r = Math.round(2 + 11 * k);
  const g = Math.round(132 + 16 * k);
  const b = Math.round(199 - 63 * k);
  return `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
}

function renderAmbient(now) {
  ambientFrame = 0;
  if (!fxEnabled || document.hidden || !ambientCanvas) return;
  const aCtx = ambientCanvas.getContext("2d");
  const cCtx = cursorCanvas.getContext("2d");
  const dtMs = lastTick ? Math.min(34, now - lastTick) : 16.67;
  const dt = dtMs / 16.67;
  lastTick = now;

  aCtx.clearRect(0, 0, vw, vh);
  cCtx.clearRect(0, 0, vw, vh);

  if (heroInView) {
    for (const p of particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.y < -12) p.y = vh + 12;
      if (p.x < -12) p.x = vw + 12;
      if (p.x > vw + 12) p.x = -12;
      const dx = p.x + Math.sin(now * 0.0003 + p.phase) * 10;
      const alpha = 0.21 + 0.13 * Math.sin(now * 0.0006 + p.phase);
      aCtx.fillStyle = `rgba(${p.c},${alpha})`;
      if (p.cross) {
        aCtx.save();
        aCtx.translate(dx, p.y);
        aCtx.rotate(now * 0.00007 + p.phase);
        aCtx.fillRect(-3.3, -0.55, 6.6, 1.1);
        aCtx.fillRect(-0.55, -3.3, 1.1, 6.6);
        aCtx.restore();
      } else {
        aCtx.beginPath();
        aCtx.arc(dx, p.y, p.r, 0, Math.PI * 2);
        aCtx.fill();
      }
    }
    for (let i = 0; i < particles.length; i++) {
      for (let j = i + 1; j < particles.length; j++) {
        const p = particles[i], q = particles[j];
        const d2 = (p.x - q.x) ** 2 + (p.y - q.y) ** 2;
        if (d2 < 9600) {
          aCtx.strokeStyle = `rgba(2,132,199,${0.06 * (1 - d2 / 9600)})`;
          aCtx.lineWidth = 0.7;
          aCtx.beginPath();
          aCtx.moveTo(p.x, p.y);
          aCtx.lineTo(q.x, q.y);
          aCtx.stroke();
        }
      }
    }
  }

  // Spring-smoothed cursor ribbon & soft optical halo
  const idleMs = now - cursorState.lastMoveAt;
  if (finePointer.matches && cursorState.active) {
    // 6-substep critically-damped 2nd-order spring (zeta = 1.0, omega = 1.35/frame)
    // Interpolates target along sub-frames for curved fast sweeps with <18ms lag & zero overshoot
    const steps = 6;
    const h = dt / steps;
    const omega = 1.35;
    const omega2 = omega * omega;
    const twoOmega = 2 * omega;
    for (let s = 1; s <= steps; s++) {
      const u = s / steps;
      const ix = cursorState.prevTx + (cursorState.tx - cursorState.prevTx) * u;
      const iy = cursorState.prevTy + (cursorState.ty - cursorState.prevTy) * u;
      cursorState.vx += (omega2 * (ix - cursorState.x) - twoOmega * cursorState.vx) * h;
      cursorState.vy += (omega2 * (iy - cursorState.y) - twoOmega * cursorState.vy) * h;
      cursorState.x += cursorState.vx * h;
      cursorState.y += cursorState.vy * h;

      const last = cursorState.nodes[cursorState.nodes.length - 1];
      if (!last || Math.hypot(cursorState.x - last.x, cursorState.y - last.y) > 1.6) {
        cursorState.nodes.push({ x: cursorState.x, y: cursorState.y, t: now - (1 - u) * dtMs });
        if (cursorState.nodes.length > 52) cursorState.nodes.shift();
      }
    }
    cursorState.prevTx = cursorState.tx;
    cursorState.prevTy = cursorState.ty;
  }

  const TRAIL_LIFE = 340;
  cursorState.nodes = cursorState.nodes.filter((n) => now - n.t < TRAIL_LIFE);
  const pts = cursorState.nodes;

  if (finePointer.matches && pts.length >= 3) {
    cCtx.lineCap = "round";
    cCtx.lineJoin = "round";
    // Draw smooth Quadratic Bezier spline segments right up to the live cursor tip
    for (let i = 1; i < pts.length; i++) {
      const p0 = pts[i - 1];
      const p1 = pts[i];
      const isLast = i === pts.length - 1;
      const p2 = isLast ? { x: cursorState.x, y: cursorState.y } : pts[i + 1];
      const m1x = (p0.x + p1.x) * 0.5, m1y = (p0.y + p1.y) * 0.5;
      const m2x = isLast ? cursorState.x : (p1.x + p2.x) * 0.5;
      const m2y = isLast ? cursorState.y : (p1.y + p2.y) * 0.5;

      const ageFrac = clamp(1 - (now - p1.t) / TRAIL_LIFE, 0, 1);
      const posFrac = i / pts.length;
      const strength = Math.sin(posFrac * Math.PI * 0.5) * (ageFrac ** 1.2);
      if (strength < 0.015) continue;

      const phase = now * 0.0022 + i * 0.11;
      // Soft outer aura
      cCtx.strokeStyle = colorAtPhase(phase, strength * 0.11);
      cCtx.lineWidth = 1.2 + strength * 5.4;
      cCtx.beginPath();
      cCtx.moveTo(m1x, m1y);
      cCtx.quadraticCurveTo(p1.x, p1.y, m2x, m2y);
      cCtx.stroke();

      // Crisp inner silk core
      cCtx.strokeStyle = colorAtPhase(phase, strength * 0.36);
      cCtx.lineWidth = 0.65 + strength * 2.15;
      cCtx.beginPath();
      cCtx.moveTo(m1x, m1y);
      cCtx.quadraticCurveTo(p1.x, p1.y, m2x, m2y);
      cCtx.stroke();
    }
  }

  // Soft glowing cursor tip halo that smoothly fades when resting
  if (finePointer.matches && cursorState.active && idleMs < 520) {
    const fade = 1 - clamp(idleMs / 520, 0, 1) ** 2;
    const g = cCtx.createRadialGradient(cursorState.x, cursorState.y, 0, cursorState.x, cursorState.y, 13);
    g.addColorStop(0, `rgba(13,148,136,${(0.24 * fade).toFixed(3)})`);
    g.addColorStop(0.45, `rgba(2,132,199,${(0.09 * fade).toFixed(3)})`);
    g.addColorStop(1, "rgba(2,132,199,0)");
    cCtx.fillStyle = g;
    cCtx.beginPath();
    cCtx.arc(cursorState.x, cursorState.y, 13, 0, Math.PI * 2);
    cCtx.fill();
  }

  // Subtle click ripple rings
  cursorState.ripples = cursorState.ripples.filter((r) => now - r.t < 460);
  for (const r of cursorState.ripples) {
    // A pointer event can arrive after the current frame's timestamp.
    const p = clamp((now - r.t) / 460, 0, 1);
    const ease = 1 - (1 - p) ** 3;
    cCtx.strokeStyle = `rgba(2,132,199,${((1 - p) * 0.28).toFixed(3)})`;
    cCtx.lineWidth = 1.5 * (1 - p * 0.5);
    cCtx.beginPath();
    cCtx.arc(r.x, r.y, 4 + ease * 20, 0, Math.PI * 2);
    cCtx.stroke();
  }

  if (heroInView || pts.length > 0 || idleMs < 540 || cursorState.ripples.length > 0) {
    ambientFrame = requestAnimationFrame(renderAmbient);
  } else {
    lastTick = 0;
  }
}

function scheduleAmbient() {
  if (fxEnabled && !document.hidden && !ambientFrame) {
    ambientFrame = requestAnimationFrame(renderAmbient);
  }
}

if (fxToggle) {
  fxToggle.addEventListener("click", () => {
    fxEnabled = !fxEnabled;
    fxToggle.setAttribute("aria-pressed", String(fxEnabled));
    document.body.classList.toggle("effects-off", !fxEnabled);
    if (!fxEnabled && ambientCanvas && cursorCanvas) {
      cancelAnimationFrame(ambientFrame);
      ambientFrame = 0;
      ambientCanvas.getContext("2d").clearRect(0, 0, vw, vh);
      cursorCanvas.getContext("2d").clearRect(0, 0, vw, vh);
      cursorState.nodes = [];
      cursorState.ripples = [];
    } else {
      scheduleAmbient();
    }
  });
}

window.addEventListener("pointermove", (e) => {
  if (!fxEnabled || !finePointer.matches || e.pointerType === "touch") return;
  if (!cursorState.active) {
    cursorState.active = true;
    cursorState.x = cursorState.prevTx = e.clientX;
    cursorState.y = cursorState.prevTy = e.clientY;
  }
  cursorState.tx = e.clientX;
  cursorState.ty = e.clientY;
  cursorState.lastMoveAt = performance.now();
  scheduleAmbient();
}, { passive: true });

window.addEventListener("pointerdown", (e) => {
  if (!fxEnabled || !finePointer.matches || e.pointerType === "touch") return;
  cursorState.ripples.push({ x: e.clientX, y: e.clientY, t: performance.now() });
  scheduleAmbient();
}, { passive: true });

window.addEventListener("resize", () => { resizeCanvases(); scheduleAmbient(); }, { passive: true });
const heroEl = $("#hero");
if (heroEl) {
  new IntersectionObserver(([e]) => { heroInView = e.isIntersecting; scheduleAmbient(); }).observe(heroEl);
}
resizeCanvases();
scheduleAmbient();

// ============================================================================
// 2. Scroll Progress, Active Nav Highlight, Staggered Reveal & Hero Count-Up
// ============================================================================
const readingBar = $("#reading-bar");
const navLinks = $$("#topnav a");
const trackedSections = navLinks.map((a) => $(a.getAttribute("href"))).filter(Boolean);

function updateScrollUI() {
  const max = document.documentElement.scrollHeight - window.innerHeight;
  if (readingBar) {
    readingBar.style.transform = `scaleX(${max > 0 ? Math.min(1, window.scrollY / max) : 0})`;
  }
  let currentId = "";
  for (const sec of trackedSections) {
    if (sec.getBoundingClientRect().top <= 135) currentId = `#${sec.id}`;
  }
  for (const a of navLinks) {
    a.classList.toggle("is-active", a.getAttribute("href") === currentId);
  }
}
window.addEventListener("scroll", () => requestAnimationFrame(updateScrollUI), { passive: true });
updateScrollUI();

for (const grid of $$(".worlds-stack, .clock-baselines-grid, .demos-grid")) {
  $$(".reveal", grid).forEach((el, idx) => {
    el.style.setProperty("--delay", `${(idx % 4) * 45}ms`);
  });
}

const revealObserver = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (e.isIntersecting) {
      e.target.classList.add("is-visible");
      revealObserver.unobserve(e.target);
    }
  }
}, { threshold: 0.06 });

for (const el of $$(".reveal")) {
  if (el.getBoundingClientRect().top < window.innerHeight || reducedMotion.matches) {
    el.classList.add("is-visible");
  } else {
    revealObserver.observe(el);
  }
}

if (!reducedMotion.matches) {
  for (const node of $$("[data-count]")) {
    const target = Number(node.dataset.count);
    const dec = Number(node.dataset.decimals || 0);
    const start = performance.now();
    const dur = 950;
    const step = (now) => {
      const p = Math.min(1, (now - start) / dur);
      const eased = 1 - (1 - p) ** 3;
      node.textContent = (target * eased).toFixed(dec);
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
}

// ============================================================================
// 3. Global 1x/2x Speed + Smart Viewport Autoplay + Non-Blocking Smooth Seek
// ============================================================================
let currentRate = 1.0;
const allVideos = $$("video");
const manualPaused = new WeakSet();
const inViewVideos = new Set();

// Queued non-blocking video seek: prevents decoder cancellation stutter & post-drag rubber-banding
function seekSmooth(video, targetTime) {
  if (!video) return;
  if (video.preload !== "auto") {
    video.preload = "auto";
    video.load();
  }
  const dur = video.duration || 10;
  const clamped = clamp(targetTime, 0, Math.max(0, dur - 0.04));
  video._pendingSeek = clamped;
  video._lastSeekTarget = clamped;

  if (!video._seekHooked) {
    video._seekHooked = true;
    video.addEventListener("seeked", () => {
      if (video._pendingSeek !== null && Math.abs(video.currentTime - video._pendingSeek) > 0.03) {
        const nextT = video._pendingSeek;
        video._pendingSeek = null;
        video._lastSeekTarget = nextT;
        video.currentTime = nextT;
      } else {
        video._pendingSeek = null;
        video._lastSeekTarget = null;
      }
    });
  }

  if (video.readyState >= 1 && !video.seeking) {
    video._pendingSeek = null;
    video.currentTime = clamped;
  }
}

function liveVideoTime(video) {
  if (!video) return 0;
  if (video._pendingSeek != null) return video._pendingSeek;
  if (video.seeking && video._lastSeekTarget != null) return video._lastSeekTarget;
  return video.currentTime;
}

// Reusable PointerCapture drag scrubber helper with butter-smooth 60fps feedback
function bindSmoothScrubber(el, { getDuration, onDragStart, onScrub, onDragEnd }) {
  if (!el) return;
  let dragging = false;

  const fractionFromEvent = (e) => {
    const rect = el.getBoundingClientRect();
    return rect.width > 0 ? clamp((e.clientX - rect.left) / rect.width, 0, 1) : 0;
  };

  el.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    dragging = true;
    el.classList.add("is-dragging");
    try { el.setPointerCapture(e.pointerId); } catch (_) {}
    onDragStart?.();
    const frac = fractionFromEvent(e);
    onScrub(frac * getDuration(), frac);
  });

  el.addEventListener("pointermove", (e) => {
    const frac = fractionFromEvent(e);
    if (!dragging) {
      el._onHover?.(frac * getDuration(), frac);
      return;
    }
    onScrub(frac * getDuration(), frac);
  });

  const finish = (e) => {
    if (!dragging) return;
    dragging = false;
    el.classList.remove("is-dragging");
    try { el.releasePointerCapture(e.pointerId); } catch (_) {}
    onDragEnd?.();
  };

  el.addEventListener("pointerup", finish);
  el.addEventListener("pointercancel", finish);
  el.addEventListener("pointerleave", () => { if (!dragging) el._onLeave?.(); });

  el.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const dur = getDuration();
    const cur = Number(el.getAttribute("aria-valuenow") || 0);
    const next = clamp(cur + (e.key === "ArrowRight" ? dur * 0.05 : -dur * 0.05), 0, dur);
    onDragStart?.();
    onScrub(next, dur > 0 ? next / dur : 0);
    onDragEnd?.();
  });
}

function applyRate(rate) {
  currentRate = rate;
  for (const video of allVideos) {
    video.defaultPlaybackRate = rate;
    video.playbackRate = rate;
  }
  for (const btn of $$(".speed-btn")) {
    const active = Number(btn.dataset.rate) === rate;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  }
}

for (const btn of $$(".speed-btn")) {
  btn.addEventListener("click", () => applyRate(Number(btn.dataset.rate)));
}

function updateCardButton(video) {
  const frame = video.closest(".video-frame");
  if (!frame) return;
  const paused = video.paused;
  frame.classList.toggle("is-paused", paused && manualPaused.has(video));
  const toggle = $(".video-toggle", frame);
  if (toggle) {
    toggle.innerHTML = iconHTML(paused ? "play" : "pause");
    toggle.setAttribute("aria-label", paused ? "Play video" : "Pause video");
  }
}

async function safePlay(video) {
  video.playbackRate = currentRate;
  try { await video.play(); } catch (_) {}
  updateCardButton(video);
}

function setGroupButtonState(groupName, paused) {
  const btn = $(`[data-group-toggle="${groupName}"]`);
  if (!btn) return;
  btn.innerHTML = `${iconHTML(paused ? "play" : "pause")}<span>${paused ? "Play" : "Pause"}</span>`;
}

const syncGroups = new Map();
for (const video of $$("video[data-sync-group]")) {
  const g = video.dataset.syncGroup;
  if (!syncGroups.has(g)) syncGroups.set(g, []);
  syncGroups.get(g).push(video);
}

let cancelWorldSpotlight = null;

function toggleSingleOrGroup(video) {
  const group = video.dataset.syncGroup;
  const targets = group ? syncGroups.get(group) : [video];
  const wasBeatHold = Boolean(group && cancelWorldSpotlight?.(group, false));
  const shouldPause = wasBeatHold ? true : targets.some((v) => !v.paused);
  for (const v of targets) {
    if (shouldPause) {
      manualPaused.add(v);
      v.pause();
    } else {
      manualPaused.delete(v);
      safePlay(v);
    }
    updateCardButton(v);
  }
  if (group) setGroupButtonState(group, shouldPause);
}

for (const video of allVideos) {
  video.defaultPlaybackRate = currentRate;
  video.playbackRate = currentRate;
  const frame = video.closest(".video-frame");
  if (frame) {
    frame.addEventListener("click", (e) => {
      e.preventDefault();
      toggleSingleOrGroup(video);
    });
  }
  video.addEventListener("play", () => updateCardButton(video));
  video.addEventListener("pause", () => updateCardButton(video));
}

for (const btn of $$("[data-group-toggle]")) {
  btn.addEventListener("click", () => {
    const list = syncGroups.get(btn.dataset.groupToggle) || [];
    if (list.length) toggleSingleOrGroup(list[0]);
  });
}

for (const btn of $$("[data-group-replay]")) {
  btn.addEventListener("click", () => {
    const group = btn.dataset.groupReplay;
    cancelWorldSpotlight?.(group, true);
    for (const v of syncGroups.get(group) || []) {
      manualPaused.delete(v);
      seekSmooth(v, 0);
      safePlay(v);
    }
    setGroupButtonState(group, false);
  });
}

const preloadObserver = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (e.isIntersecting) {
      const v = e.target;
      if (v.preload !== "auto") {
        v.preload = "auto";
        v.load();
      }
      preloadObserver.unobserve(v);
    }
  }
}, { rootMargin: "600px 0px" });

const playObserver = new IntersectionObserver((entries) => {
  for (const e of entries) {
    const v = e.target;
    if (e.isIntersecting) {
      inViewVideos.add(v);
      if (!manualPaused.has(v)) {
        const g = v.dataset.syncGroup;
        if (g) {
          const master = syncGroups.get(g)?.find((m) => m.dataset.syncMaster === "true") || syncGroups.get(g)?.[0];
          if (master && master !== v && master.readyState >= 1 && v.readyState >= 1) {
            v.currentTime = master.currentTime;
          }
        }
        safePlay(v);
      }
    } else {
      inViewVideos.delete(v);
      if (!v.paused) v.pause();
    }
  }
}, { rootMargin: "120px 0px", threshold: 0.06 });

for (const v of allVideos) {
  preloadObserver.observe(v);
  playObserver.observe(v);
}

// ============================================================================
// 4. Long Worlds: Side-by-Side Sync + Auto-Pause ROI Spotlight + Fly-to-Dock
// ============================================================================
const calloutToggleBtn = $("#toggle-callouts");
let autoCalloutsEnabled = !reducedMotion.matches;
if (calloutToggleBtn) {
  calloutToggleBtn.classList.toggle("active", autoCalloutsEnabled);
  calloutToggleBtn.setAttribute("aria-pressed", String(autoCalloutsEnabled));
  calloutToggleBtn.addEventListener("click", () => {
    autoCalloutsEnabled = !autoCalloutsEnabled;
    calloutToggleBtn.classList.toggle("active", autoCalloutsEnabled);
    calloutToggleBtn.setAttribute("aria-pressed", String(autoCalloutsEnabled));
    if (!autoCalloutsEnabled) {
      for (const k of Object.keys(WORLD_SPECS)) {
        if (WORLD_SPECS[k].holdingBeat) {
          cancelWorldSpotlight(k, false);
          for (const v of WORLD_SPECS[k].videos) {
            if (!manualPaused.has(v)) safePlay(v);
          }
        }
      }
    }
  });
}

const WORLD_SPECS = {
  seaview: {
    duration: 40.0,
    cardEl: $("#card-seaview"),
    video: $("#video-seaview"),
    baseVideo: $("#video-seaview-base"),
    videos: [$("#video-seaview"), $("#video-seaview-base")].filter(Boolean),
    timeLabel: $("#time-seaview"),
    scrub: $("#scrub-seaview"),
    fill: $("#fill-seaview"),
    thumb: $("#thumb-seaview"),
    tip: $("#tip-seaview"),
    pairEl: $("#pair-seaview"),
    beforeImg: $("#seaview-before-img"),
    baseBeforeImg: $("#seaview-base-before-img"),
    baseBeforeTag: $("#seaview-base-before-tag"),
    baseImg: $("#seaview-base-img"),
    afterImg: $("#seaview-after-img"),
    beforeTag: $("#seaview-before-tag"),
    baseTag: $("#seaview-base-tag"),
    afterTag: $("#seaview-after-tag"),
    baseDelta: $("#seaview-base-delta"),
    delta: $("#seaview-delta"),
    shotBaseEl: $("#shot-seaview-base"),
    shotAfterEl: $("#shot-seaview-after"),
    spotOursEl: $("#spot-seaview-ours"),
    reticleOursEl: $("#reticle-seaview-ours"),
    badgeOursEl: $("#badge-seaview-ours"),
    spotBaseEl: $("#spot-seaview-base"),
    reticleBaseEl: $("#reticle-seaview-base"),
    badgeBaseEl: $("#badge-seaview-base"),
    beatStatusEl: $("#beat-status-seaview"),
    flySvg: $("#flysvg-seaview"),
    flyCloneOurs: $("#flyclone-seaview-ours"),
    flyCloneBase: $("#flyclone-seaview-base"),
    activeIdx: 0,
    hoverIdx: -1,
    pinUntil: 0,
    dragging: false,
    wasPaused: false,
    holdingBeat: false,
    prevTime: 0,
    firedBeats: new Set(),
    beatTimers: [],
    items: [
      {
        label: "Curtains",
        beatTime: 9.65,
        beforeImg: "assets/v2/seaview-curtain-before.webp",
        baseBeforeImg: "assets/v2/seaview-curtain-solarwm-before.webp",
        baseImg: "assets/v2/seaview-curtain-solarwm.webp?v=8",
        afterImg: "assets/v2/seaview-curtain-after.webp",
        beforeTag: "Before · 0.0 s",
        afterTag: "Return · 9.7 s",
        baseDelta: "Gap stays narrow",
        delta: "Gap 0.16 → 1.97 m",
        oursRoi: [30.5, 16.0, 37.5, 62.0],
        baseRoi: [25.0, 14.0, 40.0, 66.0],
        oursBadge: "✓ Curtains · Gap 1.97 m",
        baseBadge: "Narrow gap",
        match: (t) => t < 11.8 || t >= 36.8,
      },
      {
        label: "Alarm Clock",
        beatTime: 14.25,
        beforeImg: "assets/v2/seaview-clock-before.webp",
        baseBeforeImg: "assets/v2/seaview-clock-solarwm-before.webp",
        baseImg: "assets/v2/seaview-clock-solarwm.webp?v=8",
        afterImg: "assets/v2/seaview-clock-after.webp",
        beforeTag: "Before · 0.0 s",
        afterTag: "Return · 14.3 s",
        baseDelta: "No clear hand movement",
        delta: "Dial +86° (+14.3 s)",
        oursRoi: [39.5, 27.5, 23.0, 45.0],
        baseRoi: [40.6, 34.2, 16.3, 16.3],
        oursBadge: "✓ Clock · +86° (+14.3 s)",
        baseBadge: "No clear advance",
        match: (t) => t >= 11.8 && t < 23.0,
      },
      {
        label: "Coffee",
        beatTime: 29.6,
        beforeImg: "assets/v2/seaview-coffee-before.webp?v=8",
        baseBeforeImg: "assets/v2/seaview-coffee-solarwm-before.webp",
        baseImg: "assets/v2/seaview-coffee-solarwm.webp?v=8",
        afterImg: "assets/v2/seaview-coffee-after.webp?v=8",
        beforeTag: "Before · 3.5 s",
        afterTag: "Return · 29.6 s",
        baseDelta: "Coffee machine → oven",
        delta: "Coffee level rises",
        oursRoi: [6.56, 56.67, 31.25, 31.25],
        baseRoi: [62.2, 5, 37.5, 37.5],
        oursBadge: "Higher fill",
        baseBadge: "Oven in place",
        match: (t) => t >= 23.0 && t < 31.7,
      },
      {
        label: "Butter",
        beatTime: 34.00,
        beforeImg: "assets/v2/seaview-butter-before.webp",
        baseBeforeImg: "assets/v2/seaview-butter-solarwm-before.webp",
        baseImg: "assets/v2/seaview-butter-solarwm.webp?v=8",
        afterImg: "assets/v2/seaview-butter-after.webp",
        beforeTag: "Before · 7.0 s",
        afterTag: "Return · 34.0 s",
        baseDelta: "Pan out of view",
        delta: "Wide melted pool",
        oursRoi: [35.5, 33.0, 31.0, 39.0],
        baseRoi: [47.5, 1.1, 52.5, 52.5],
        oursBadge: "✓ Butter · Melted Pool",
        baseBadge: "Pan out of view",
        match: (t) => t >= 31.7 && t < 36.8,
      },
    ],
  },
  harbor: {
    duration: 27.5,
    cardEl: $("#card-harbor"),
    video: $("#video-harbor"),
    videos: [$("#video-harbor")].filter(Boolean),
    timeLabel: $("#time-harbor"),
    scrub: $("#scrub-harbor"),
    fill: $("#fill-harbor"),
    thumb: $("#thumb-harbor"),
    tip: $("#tip-harbor"),
    pairEl: $("#pair-harbor"),
    beforeImg: $("#harbor-before-img"),
    afterImg: $("#harbor-after-img"),
    beforeTag: $("#harbor-before-tag"),
    afterTag: $("#harbor-after-tag"),
    delta: $("#harbor-delta"),
    shotAfterEl: $("#shot-harbor-after"),
    spotOursEl: $("#spot-harbor-ours"),
    reticleOursEl: $("#reticle-harbor-ours"),
    badgeOursEl: $("#badge-harbor-ours"),
    beatStatusEl: $("#beat-status-harbor"),
    flySvg: $("#flysvg-harbor"),
    flyCloneOurs: $("#flyclone-harbor-ours"),
    activeIdx: 0,
    hoverIdx: -1,
    pinUntil: 0,
    dragging: false,
    wasPaused: false,
    holdingBeat: false,
    prevTime: 0,
    firedBeats: new Set(),
    beatTimers: [],
    items: [
      {
        label: "Container",
        beatTime: 16.85,
        beforeImg: "assets/v2/harbor-container-before.webp",
        afterImg: "assets/v2/harbor-container-after.webp",
        beforeTag: "BEFORE · 1.5 s",
        afterTag: "RETURN · 16.8 s ✓",
        delta: "Lift 0.4 → 3.1 m",
        oursRoi: [34.5, 18.0, 31.0, 55.0],
        oursBadge: "✓ Container · Lifted 3.1 m",
        match: (t) => t < 19.6,
      },
      {
        label: "Rowboat",
        beatTime: 21.90,
        beforeImg: "assets/v2/harbor-rowboat-before.webp",
        afterImg: "assets/v2/harbor-rowboat-after.webp",
        beforeTag: "BEFORE · 5.8 s",
        afterTag: "RETURN · 21.9 s ✓",
        delta: "Glides +12.6 m",
        oursRoi: [32.5, 37.0, 28.5, 26.0],
        oursBadge: "✓ Rowboat · +12.6 m",
        match: (t) => t >= 19.6 && t < 24.2,
      },
      {
        label: "Drawbridge",
        beatTime: 26.15,
        beforeImg: "assets/v2/harbor-bridge-before.webp",
        afterImg: "assets/v2/harbor-bridge-after.webp",
        beforeTag: "BEFORE · 10.7 s",
        afterTag: "RETURN · 26.2 s ✓",
        delta: "Rises 0° → 58°",
        oursRoi: [32.0, 7.0, 42.0, 81.0],
        oursBadge: "✓ Drawbridge · Risen 58°",
        match: (t) => t >= 24.2,
      },
    ],
  },
};

// Preload all before/solarwm/after webp crops so tab switches & flyouts are 0ms instant
for (const key of Object.keys(WORLD_SPECS)) {
  for (const item of WORLD_SPECS[key].items) {
    new Image().src = item.beforeImg;
    if (item.baseBeforeImg) new Image().src = item.baseBeforeImg;
    if (item.baseImg) new Image().src = item.baseImg;
    new Image().src = item.afterImg;
  }
}

function applyProofItemDOM(w, item) {
  if (w.beforeImg) w.beforeImg.src = item.beforeImg;
  if (w.baseImg && item.baseImg) w.baseImg.src = item.baseImg;
  if (w.afterImg) w.afterImg.src = item.afterImg;
  if (w.beforeTag) w.beforeTag.textContent = item.beforeTag;
  if (w.baseBeforeImg) {
    w.baseBeforeImg.src = item.baseBeforeImg;
    w.baseBeforeTag.textContent = item.beforeTag;
    w.baseTag.textContent = item.afterTag;
    w.beforeImg.alt = `EvolveWM · ${item.label} · ${item.beforeTag}`;
    w.afterImg.alt = `EvolveWM · ${item.delta}`;
    w.baseBeforeImg.alt = `SolarWM · ${item.label} · ${item.beforeTag}`;
    w.baseImg.alt = `SolarWM · ${item.baseDelta}`;
  }
  if (w.afterTag) w.afterTag.textContent = item.afterTag;
  if (w.baseDelta && item.baseDelta) w.baseDelta.textContent = item.baseDelta;
  if (w.delta) w.delta.textContent = item.delta;
}

function setWorldProofIndex(worldKey, idx, immediate = false) {
  const w = WORLD_SPECS[worldKey];
  if (!w || !w.items[idx]) return;
  if (idx === w.activeIdx && !immediate) return;
  w.activeIdx = idx;
  const item = w.items[idx];
  for (const btn of $$(`[data-world-tab="${worldKey}"]`)) {
    const active = Number(btn.dataset.idx) === idx;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  }

  clearTimeout(w.switchTimer);
  if (immediate || !w.pairEl) {
    w.pairEl?.classList.remove("is-switching");
    applyProofItemDOM(w, item);
  } else {
    w.pairEl.classList.add("is-switching");
    w.switchTimer = setTimeout(() => {
      applyProofItemDOM(w, item);
      w.pairEl.classList.remove("is-switching");
    }, 80);
  }
}

function positionReticle(reticleEl, badgeEl, roi, badgeText) {
  if (!reticleEl || !roi) return;
  const [l, t, w, h] = roi;
  reticleEl.style.left = `${l}%`;
  reticleEl.style.top = `${t}%`;
  reticleEl.style.width = `${w}%`;
  reticleEl.style.height = `${h}%`;
  reticleEl.classList.toggle("badge-inside", t < 11);
  if (badgeEl && badgeText) badgeEl.textContent = badgeText;
}

function buildConnectorBeamSVG(cardRect, srcEl, dstEl, colorHex) {
  if (!srcEl || !dstEl) return "";
  const s = srcEl.getBoundingClientRect();
  const d = dstEl.getBoundingClientRect();
  if (s.width < 4 || d.width < 4) return "";

  const sx = s.left - cardRect.left, sy = s.top - cardRect.top, sw = s.width, sh = s.height;
  const dx = d.left - cardRect.left, dy = d.top - cardRect.top, dw = d.width, dh = d.height;

  let x1, y1, x2, y2, cx1, cy1, cx2, cy2;
  if (dx > sx + sw && dy < sy + sh) {
    // Horizontal side-by-side flow (Harbor desktop): arch cleanly over BEFORE thumbnail into top-center of RETURN!
    x1 = sx + sw;        y1 = sy + sh * 0.34;
    x2 = dx + dw * 0.5;  y2 = dy;
    const archY = Math.max(16, Math.min(y1, dy) - 26);
    cx1 = x1 + (x2 - x1) * 0.36; cy1 = archY;
    cx2 = x1 + (x2 - x1) * 0.78; cy2 = archY;
  } else {
    // Vertical top-to-bottom flow (Seaview & stacked layouts)
    x1 = sx + sw * 0.5; y1 = sy + sh;
    x2 = dx + dw * 0.5; y2 = dy;
    cx1 = x1; cy1 = y1 + (y2 - y1) * 0.46;
    cx2 = x2; cy2 = y1 + (y2 - y1) * 0.54;
  }

  const pathD = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${cx1.toFixed(1)} ${cy1.toFixed(1)}, ${cx2.toFixed(1)} ${cy2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  return `
    <path d="${pathD}" fill="none" stroke="${colorHex}" stroke-opacity="0.22" stroke-width="8" stroke-linecap="round"/>
    <path d="${pathD}" fill="none" stroke="${colorHex}" stroke-opacity="0.92" stroke-width="2.4" stroke-dasharray="7 6" stroke-linecap="round">
      <animate attributeName="stroke-dashoffset" from="52" to="0" dur="0.75s" repeatCount="indefinite"/>
    </path>
    <circle cx="${x1.toFixed(1)}" cy="${y1.toFixed(1)}" r="4.5" fill="${colorHex}"/>
    <circle cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="5" fill="${colorHex}" stroke="#ffffff" stroke-width="1.8"/>
  `;
}

function launchFlyingClone(cardRect, srcEl, dstEl, cloneEl, imgSrc) {
  if (!srcEl || !dstEl || !cloneEl || reducedMotion.matches) return;
  const s = srcEl.getBoundingClientRect();
  const d = dstEl.getBoundingClientRect();
  if (s.width < 6 || d.width < 6) return;

  const sx = s.left - cardRect.left, sy = s.top - cardRect.top;
  const dx = d.left - cardRect.left, dy = d.top - cardRect.top;
  const img = $("img", cloneEl);
  if (img) img.src = imgSrc;

  cloneEl.style.width = `${d.width.toFixed(1)}px`;
  cloneEl.style.height = `${d.height.toFixed(1)}px`;
  cloneEl.getAnimations?.().forEach((a) => a.cancel());

  const scaleX = s.width / d.width;
  const scaleY = s.height / d.height;
  cloneEl.animate([
    { transform: `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)})`, opacity: 0.96, offset: 0 },
    { transform: `translate(${(sx + (dx - sx) * 0.42).toFixed(1)}px, ${(sy + (dy - sy) * 0.36 - 8).toFixed(1)}px) scale(${((scaleX + 1) * 0.52).toFixed(3)}, ${((scaleY + 1) * 0.52).toFixed(3)})`, opacity: 1, offset: 0.42 },
    { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(1, 1)`, opacity: 0.96, offset: 0.88 },
    { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(1, 1)`, opacity: 0, offset: 1 },
  ], {
    duration: 580,
    easing: "cubic-bezier(0.22, 1, 0.36, 1)",
    fill: "forwards",
  });
}

cancelWorldSpotlight = function (worldKey, resetFired = false) {
  const w = WORLD_SPECS[worldKey];
  if (!w) return false;
  const wasHolding = w.holdingBeat;
  w.holdingBeat = false;
  for (const tm of w.beatTimers) clearTimeout(tm);
  w.beatTimers = [];
  if (resetFired) w.firedBeats.clear();

  w.spotOursEl?.classList.remove("is-active");
  w.spotBaseEl?.classList.remove("is-active");
  w.flySvg?.classList.remove("is-visible");
  if (w.flySvg) w.flySvg.innerHTML = "";
  w.flyCloneOurs?.getAnimations?.().forEach((a) => a.cancel());
  w.flyCloneBase?.getAnimations?.().forEach((a) => a.cancel());
  if (w.flyCloneOurs) w.flyCloneOurs.style.opacity = "0";
  if (w.flyCloneBase) w.flyCloneBase.style.opacity = "0";
  w.shotAfterEl?.classList.remove("is-landed");
  w.shotBaseEl?.classList.remove("is-landed");
  if (w.beatStatusEl) w.beatStatusEl.hidden = true;
  for (const m of $$(`[data-beat-marker^="${worldKey}:"]`)) m.classList.remove("is-pulsing");
  return wasHolding;
};

function triggerWorldSpotlight(worldKey, idx, { resumeAfter = true } = {}) {
  const w = WORLD_SPECS[worldKey];
  const item = w?.items?.[idx];
  if (!w || !item) return;

  cancelWorldSpotlight(worldKey, false);
  w.holdingBeat = true;
  w.pinUntil = performance.now() + 3400;
  setWorldProofIndex(worldKey, idx, true);

  // 1. Freeze video(s) on the crisp return frame & lock spotlight reticles
  for (const v of w.videos) {
    v.pause();
    // At 24 fps the cup can move by a full width in a single frame.
    if (Math.abs(liveVideoTime(v) - item.beatTime) > 0.001) {
      seekSmooth(v, item.beatTime);
    }
  }
  updateWorldUI(worldKey, item.beatTime, true);

  positionReticle(w.reticleOursEl, w.badgeOursEl, item.oursRoi, item.oursBadge);
  w.spotOursEl?.classList.add("is-active");
  if (w.reticleBaseEl && item.baseRoi) {
    positionReticle(w.reticleBaseEl, w.badgeBaseEl, item.baseRoi, item.baseBadge);
    w.spotBaseEl?.classList.add("is-active");
  }

  const marker = $(`[data-beat-marker="${worldKey}:${idx}"]`);
  marker?.classList.add("is-pulsing");
  if (w.beatStatusEl) {
    w.beatStatusEl.textContent = `❚❚ Spotlight · ${item.label}`;
    w.beatStatusEl.hidden = false;
  }

  // 2. Launch visual fly-out clone + connector beam from video ROI to comparison dock
  w.beatTimers.push(setTimeout(() => {
    if (!w.holdingBeat || !w.cardEl) return;
    const cardRect = w.cardEl.getBoundingClientRect();
    if (w.flySvg && cardRect.width > 20) {
      w.flySvg.setAttribute("viewBox", `0 0 ${cardRect.width.toFixed(1)} ${cardRect.height.toFixed(1)}`);
      let svgMarkup = buildConnectorBeamSVG(cardRect, w.reticleOursEl, w.shotAfterEl, "#14b8a6");
      if (w.reticleBaseEl && w.shotBaseEl) {
        svgMarkup += buildConnectorBeamSVG(cardRect, w.reticleBaseEl, w.shotBaseEl, "#fb7185");
      }
      w.flySvg.innerHTML = svgMarkup;
      w.flySvg.classList.add("is-visible");
    }
    launchFlyingClone(cardRect, w.reticleOursEl, w.shotAfterEl, w.flyCloneOurs, item.afterImg);
    if (w.reticleBaseEl && w.shotBaseEl && item.baseImg) {
      launchFlyingClone(cardRect, w.reticleBaseEl, w.shotBaseEl, w.flyCloneBase, item.baseImg);
    }
  }, 220));

  // 3. Impact pulse on bottom comparison card(s) when flying frame lands
  w.beatTimers.push(setTimeout(() => {
    if (!w.holdingBeat) return;
    w.shotAfterEl?.classList.add("is-landed");
    w.shotBaseEl?.classList.add("is-landed");
  }, 760));

  // 4. Release spotlight hold & resume smooth playback
  w.beatTimers.push(setTimeout(() => {
    if (!w.holdingBeat) return;
    cancelWorldSpotlight(worldKey, false);
    if (resumeAfter) {
      for (const v of w.videos) {
        if (!manualPaused.has(v) && inViewVideos.has(v)) safePlay(v);
      }
    }
  }, 2250));
}

function updateWorldUI(worldKey, t, skipBeatCheck = false) {
  const w = WORLD_SPECS[worldKey];
  if (!w) return;
  const dur = w.video?.duration || w.duration;
  const clamped = clamp(t, 0, dur);
  const pct = dur > 0 ? (clamped / dur) * 100 : 0;

  if (w.fill) w.fill.style.width = `${pct.toFixed(2)}%`;
  if (w.thumb) w.thumb.style.left = `${pct.toFixed(2)}%`;
  if (w.timeLabel) w.timeLabel.textContent = `${clamped.toFixed(1)} / ${dur.toFixed(1)} s`;
  if (w.scrub) w.scrub.setAttribute("aria-valuenow", clamped.toFixed(1));

  if (!skipBeatCheck && !w.dragging && !w.holdingBeat) {
    if (clamped < w.prevTime - 2.0) {
      w.firedBeats.clear();
    }
    if (autoCalloutsEnabled && w.video && !w.video.paused && !manualPaused.has(w.video)) {
      const hitIdx = w.items.findIndex((it, idx) =>
        !w.firedBeats.has(idx) &&
        w.prevTime < it.beatTime - 0.01 &&
        clamped >= it.beatTime - 0.01 &&
        (clamped - w.prevTime) < 1.25
      );
      if (hitIdx >= 0) {
        w.firedBeats.add(hitIdx);
        w.prevTime = clamped;
        triggerWorldSpotlight(worldKey, hitIdx, { resumeAfter: true });
        return;
      }
    }
  }
  w.prevTime = clamped;

  if (w.hoverIdx < 0 && !w.holdingBeat && performance.now() > w.pinUntil) {
    const matched = w.items.findIndex((it) => it.match(clamped));
    if (matched >= 0 && matched !== w.activeIdx) {
      setWorldProofIndex(worldKey, matched);
    }
  }
}

for (const worldKey of Object.keys(WORLD_SPECS)) {
  const w = WORLD_SPECS[worldKey];

  // Wire object tabs & ledger rows (hover previews pair, click triggers pause-spotlight-flyout!)
  for (const btn of $$(`[data-world-tab="${worldKey}"]`)) {
    const idx = Number(btn.dataset.idx);
    btn.addEventListener("pointerenter", () => {
      if (w.holdingBeat) return;
      w.hoverIdx = idx;
      setWorldProofIndex(worldKey, idx);
    });
    btn.addEventListener("pointerleave", () => {
      w.hoverIdx = -1;
    });
    btn.addEventListener("click", () => {
      const target = w.items[idx];
      if (!target) return;
      w.firedBeats.add(idx);
      const shouldResume = !manualPaused.has(w.video);
      w.hoverIdx = -1;
      triggerWorldSpotlight(worldKey, idx, { resumeAfter: shouldResume });
    });
  }

  // Wire smooth pointer-capture scrubbing on the world timeline
  if (w.scrub) {
    w.scrub._onHover = (hoverT, frac) => {
      if (w.tip) {
        w.tip.hidden = false;
        w.tip.style.left = `${(frac * 100).toFixed(1)}%`;
        w.tip.textContent = `${hoverT.toFixed(1)} s`;
      }
    };
    w.scrub._onLeave = () => { if (w.tip) w.tip.hidden = true; };

    bindSmoothScrubber(w.scrub, {
      getDuration: () => w.video?.duration || w.duration,
      onDragStart: () => {
        cancelWorldSpotlight(worldKey, false);
        w.dragging = true;
        w.pinUntil = 0;
        w.wasPaused = manualPaused.has(w.video);
        for (const v of w.videos) v.pause();
      },
      onScrub: (targetT, frac) => {
        for (const v of w.videos) seekSmooth(v, targetT);
        for (let i = 0; i < w.items.length; i++) {
          if (targetT < w.items[i].beatTime - 0.35) w.firedBeats.delete(i);
          else w.firedBeats.add(i);
        }
        updateWorldUI(worldKey, targetT, true);
        if (w.tip) {
          w.tip.hidden = false;
          w.tip.style.left = `${(frac * 100).toFixed(1)}%`;
          w.tip.textContent = `${targetT.toFixed(1)} s`;
        }
      },
      onDragEnd: () => {
        w.dragging = false;
        if (w.tip) w.tip.hidden = true;
        if (!w.wasPaused) {
          for (const v of w.videos) safePlay(v);
        }
      },
    });
  }
}

// ============================================================================
// 5. Live Alarm Clock Spotlight Gauge + Smooth Dual-Track Scrubbing
// ============================================================================
const clockTicksGroup = $("#clock-ticks");
if (clockTicksGroup) {
  let svgParts = "";
  for (let i = 0; i < 60; i++) {
    const rad = (i * 6 * Math.PI) / 180;
    const major = i % 5 === 0;
    const rOuter = 86;
    const rInner = major ? 77 : 82;
    const x1 = 110 + rInner * Math.sin(rad);
    const y1 = 110 - rInner * Math.cos(rad);
    const x2 = 110 + rOuter * Math.sin(rad);
    const y2 = 110 - rOuter * Math.cos(rad);
    svgParts += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${major ? "#334155" : "#94a3b8"}" stroke-width="${major ? 2.2 : 1}"/>`;
    if (major) {
      const num = i === 0 ? 12 : i / 5;
      const rn = 65;
      const nx = 110 + rn * Math.sin(rad);
      const ny = 110 - rn * Math.cos(rad) + 4;
      svgParts += `<text x="${nx.toFixed(1)}" y="${ny.toFixed(1)}" text-anchor="middle" font-size="12" font-weight="700" fill="#334155">${num}</text>`;
    }
  }
  clockTicksGroup.innerHTML = svgParts;
}

const clockMaster = $("#clock-master-video");
const clockRefHand = $("#clock-ref-hand");
const clockSector = $("#clock-sector");
const clockRimArc = $("#clock-rim-arc");
const clockTimeTxt = $("#clock-time-txt");
const clockAngleTxt = $("#clock-angle-txt");
const clockPlayhead = $("#clock-playhead");
const clockScrubTrack = $("#clock-scrub-track");
const clockRoiBox = $("#clock-roi-box");
const clockAwayPill = $("#clock-away-pill");
const zoomTargetTick = $("#zoom-target-tick");
const zoomRimArc = $("#zoom-rim-arc");
let isScrubbingClock = false;
let clockWasPaused = false;

function arcPath(cx, cy, r, degEnd) {
  const clamped = clamp(degEnd, 0.1, 359.9);
  const rad = (clamped * Math.PI) / 180;
  const ex = cx + r * Math.sin(rad);
  const ey = cy - r * Math.cos(rad);
  const large = clamped > 180 ? 1 : 0;
  return `M ${cx} ${cy - r} A ${r} ${r} 0 ${large} 1 ${ex.toFixed(2)} ${ey.toFixed(2)}`;
}

function updateClockSpotlight(t) {
  const time = clamp(t, 0, 10);
  const advanceDeg = time * 6.0;
  const totalDeg = 0.15 + advanceDeg;
  const rad = (totalDeg * Math.PI) / 180;

  if (clockRefHand) {
    clockRefHand.setAttribute("x1", (110 - 13 * Math.sin(rad)).toFixed(2));
    clockRefHand.setAttribute("y1", (110 + 13 * Math.cos(rad)).toFixed(2));
    clockRefHand.setAttribute("x2", (110 + 78 * Math.sin(rad)).toFixed(2));
    clockRefHand.setAttribute("y2", (110 - 78 * Math.cos(rad)).toFixed(2));
  }
  if (clockSector) {
    if (advanceDeg < 0.4) {
      clockSector.setAttribute("d", "");
    } else {
      const ex = 110 + 78 * Math.sin(rad);
      const ey = 110 - 78 * Math.cos(rad);
      clockSector.setAttribute("d", `M 110 110 L 110 32 A 78 78 0 ${advanceDeg > 180 ? 1 : 0} 1 ${ex.toFixed(2)} ${ey.toFixed(2)} Z`);
    }
  }
  if (clockRimArc) clockRimArc.setAttribute("d", advanceDeg < 0.4 ? "" : arcPath(110, 110, 88, totalDeg));
  if (zoomTargetTick) zoomTargetTick.setAttribute("transform", `rotate(${totalDeg.toFixed(2)} 240 240)`);
  if (zoomRimArc) zoomRimArc.setAttribute("d", advanceDeg < 0.4 ? "" : arcPath(240, 240, 198, totalDeg));
  if (clockTimeTxt) clockTimeTxt.textContent = `${time.toFixed(1)} s`;
  if (clockAngleTxt) clockAngleTxt.textContent = `+${Math.round(advanceDeg)}°`;
  if (clockPlayhead) clockPlayhead.style.left = `${(time / 10) * 100}%`;
  if (clockScrubTrack) clockScrubTrack.setAttribute("aria-valuenow", time.toFixed(1));

  const outOfView = time >= 1.35 && time <= 5.65;
  if (clockRoiBox) clockRoiBox.classList.toggle("is-hidden", outOfView);
  if (clockAwayPill) clockAwayPill.hidden = !outOfView;
}

bindSmoothScrubber(clockScrubTrack, {
  getDuration: () => 10.0,
  onDragStart: () => {
    isScrubbingClock = true;
    clockWasPaused = manualPaused.has(clockMaster);
    for (const v of syncGroups.get("clock") || []) v.pause();
  },
  onScrub: (targetT) => {
    for (const v of syncGroups.get("clock") || []) seekSmooth(v, targetT);
    updateClockSpotlight(targetT);
  },
  onDragEnd: () => {
    isScrubbingClock = false;
    if (!clockWasPaused) {
      for (const v of syncGroups.get("clock") || []) safePlay(v);
    }
  },
});

for (const btn of $$("[data-clock-jump]")) {
  btn.addEventListener("click", () => {
    const targetT = Number(btn.dataset.clockJump);
    for (const v of syncGroups.get("clock") || []) {
      manualPaused.add(v);
      v.pause();
      seekSmooth(v, targetT);
      updateCardButton(v);
    }
    setGroupButtonState("clock", true);
    updateClockSpotlight(targetT);
  });
}

// ============================================================================
// 6. Live Method Execution Trace + Smooth Custom Scrubber
// ============================================================================
const methodMaster = $("#method-rgb-video");
const methodScrubTrack = $("#method-scrub-track");
const methodPlayhead = $("#method-playhead");
const svgSponge = $("#svg-sponge");
const svgPlate = $("#svg-plate");
const svgRam = $("#svg-ram");
const svgDim = $("#svg-dim");
const svgHeightTxt = $("#svg-height-txt");
const readoutTime = $("#readout-time");
const readoutHeight = $("#readout-height");
const readoutStrain = $("#readout-strain");
const phaseBadge = $("#method-phase-badge");

const H0 = 0.244, H_MIN = 0.026, RAM_SPEED = 0.018;
let isScrubbingMethod = false;
let methodWasPaused = false;

function updateMethodSchematic(t) {
  const clampedT = clamp(t, 0, 10);
  const hMeters = Math.max(H_MIN, H0 - RAM_SPEED * clampedT);
  const hCm = hMeters * 100;
  const strainPct = Math.round((1 - hMeters / H0) * 100);
  const pxHeight = Math.max(12, 93 * (hMeters / H0));
  const topY = 136 - pxHeight;
  const widthExpand = 88 * (1 + 0.08 * (1 - hMeters / H0));
  const leftX = 180 - widthExpand / 2;

  if (svgSponge) {
    svgSponge.setAttribute("x", leftX.toFixed(1));
    svgSponge.setAttribute("width", widthExpand.toFixed(1));
    svgSponge.setAttribute("y", topY.toFixed(1));
    svgSponge.setAttribute("height", pxHeight.toFixed(1));
  }
  if (svgPlate) svgPlate.setAttribute("y", (topY - 9).toFixed(1));
  if (svgRam) svgRam.setAttribute("height", Math.max(10, topY - 17).toFixed(1));
  if (svgDim) svgDim.setAttribute("d", `M236 ${topY.toFixed(1)}h8m-4 0v${pxHeight.toFixed(1)}m-4 0h8`);
  if (svgHeightTxt) {
    svgHeightTxt.textContent = `${hCm.toFixed(1)} cm`;
    svgHeightTxt.setAttribute("y", (topY + pxHeight / 2 + 4).toFixed(1));
  }
  if (readoutTime) readoutTime.textContent = `${clampedT.toFixed(1)} s`;
  if (readoutHeight) readoutHeight.textContent = `${hCm.toFixed(1)} cm`;
  if (readoutStrain) readoutStrain.textContent = `${strainPct}%`;
  if (methodPlayhead) methodPlayhead.style.left = `${(clampedT / 10) * 100}%`;
  if (methodScrubTrack) methodScrubTrack.setAttribute("aria-valuenow", clampedT.toFixed(1));

  if (phaseBadge) {
    const occluded = clampedT >= 0.42 && clampedT <= 4.22;
    const returned = clampedT > 4.22;
    phaseBadge.textContent = occluded ? "Occluded · Program Evolving" : returned ? "Returned · Compressed" : "Visible · Initial";
    phaseBadge.classList.toggle("is-occluded", occluded);
    phaseBadge.classList.toggle("is-returned", returned);
  }
}

bindSmoothScrubber(methodScrubTrack, {
  getDuration: () => 10.0,
  onDragStart: () => {
    isScrubbingMethod = true;
    methodWasPaused = manualPaused.has(methodMaster);
    for (const v of syncGroups.get("method") || []) v.pause();
  },
  onScrub: (targetT) => {
    for (const v of syncGroups.get("method") || []) seekSmooth(v, targetT);
    updateMethodSchematic(targetT);
  },
  onDragEnd: () => {
    isScrubbingMethod = false;
    if (!methodWasPaused) {
      for (const v of syncGroups.get("method") || []) safePlay(v);
    }
  },
});

// ============================================================================
// 7. Main 60fps UI Loop + Group Drift-Lock + Lightbox + BibTeX Copy
// ============================================================================
function frameLoop() {
  for (const video of inViewVideos) {
    const bar = video.parentElement?.querySelector(".video-progress > span");
    if (bar && video.duration > 0) {
      bar.style.width = `${((video.currentTime / video.duration) * 100).toFixed(1)}%`;
    }
  }

  for (const worldKey of Object.keys(WORLD_SPECS)) {
    const w = WORLD_SPECS[worldKey];
    if (w.video && w.video.readyState >= 1 && !w.dragging && !w.holdingBeat && inViewVideos.has(w.video)) {
      updateWorldUI(worldKey, liveVideoTime(w.video));
    }
  }

  for (const [groupName, list] of syncGroups) {
    if (
      (groupName === "clock" && isScrubbingClock) ||
      (groupName === "method" && isScrubbingMethod) ||
      (WORLD_SPECS[groupName] && (WORLD_SPECS[groupName].dragging || WORLD_SPECS[groupName].holdingBeat))
    ) continue;
    const master = list.find((v) => v.dataset.syncMaster === "true") || list[0];
    if (!master || !inViewVideos.has(master) || master.paused || master.readyState < 2) continue;
    const t = master.currentTime;
    for (const peer of list) {
      if (peer === master || peer.readyState < 2) continue;
      if (peer.playbackRate !== currentRate) peer.playbackRate = currentRate;
      const dur = peer.duration || 10;
      if (t < dur - 0.08 && Math.abs(peer.currentTime - t) > 0.2) {
        seekSmooth(peer, t);
      }
      if (peer.paused && !manualPaused.has(peer) && inViewVideos.has(peer)) {
        safePlay(peer);
      }
    }
  }

  if (clockMaster && clockMaster.readyState >= 1 && !isScrubbingClock) {
    updateClockSpotlight(liveVideoTime(clockMaster));
  }
  if (methodMaster && methodMaster.readyState >= 1 && !isScrubbingMethod) {
    updateMethodSchematic(liveVideoTime(methodMaster));
  }

  requestAnimationFrame(frameLoop);
}

setWorldProofIndex("seaview", 0, true);
updateWorldUI("seaview", 0);
updateWorldUI("harbor", 0);
updateClockSpotlight(0);
updateMethodSchematic(0);
requestAnimationFrame(frameLoop);

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    for (const v of allVideos) v.pause();
  } else {
    for (const v of inViewVideos) {
      if (!manualPaused.has(v)) safePlay(v);
    }
    scheduleAmbient();
  }
});

const lightbox = $("#lightbox");
const openZoom = $("#open-pipeline-zoom");
if (lightbox && openZoom) {
  openZoom.addEventListener("click", () => { lightbox.hidden = false; });
  lightbox.addEventListener("click", () => { lightbox.hidden = true; });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !lightbox.hidden) lightbox.hidden = true;
  });
}

const copyBtn = $("#copy-bibtex");
const bibCode = $("#bibtex-code");
if (copyBtn && bibCode) {
  copyBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(bibCode.textContent.trim());
      copyBtn.innerHTML = `${iconHTML("check")}<span>Copied</span>`;
      setTimeout(() => { copyBtn.innerHTML = `${iconHTML("copy")}<span>Copy</span>`; }, 2000);
    } catch (_) {}
  });
}
