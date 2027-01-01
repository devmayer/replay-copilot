const $ = s => document.querySelector(s);
// ---------- background: a faint drifting network, blue on the left and orange on the right ----------
(() => {
  const el = $("#net"), g = el.getContext("2d"), still = matchMedia("(prefers-reduced-motion: reduce)"), bold = "bold" in el.dataset, REACH = bold ? 190 : 150, pace = el.dataset.bold === "slow" ? 66 : 32;   // bold: where wide cards leave it little room
  let W = 0, H = 0, dots = [], mouse = null, last = 0, frame = 0;
  const tint = (x, a) => { const k = Math.min(1, Math.max(0, x / W)); return `rgba(${77 + 178 * k | 0},${178 - 19 * k | 0},${255 - 188 * k | 0},${a.toFixed(3)})`; };
  function size() {
    const d = Math.min(devicePixelRatio || 1, 2), w = innerWidth, h = innerHeight;
    if (w === W && Math.abs(h - H) < 120 && dots.length) return;   // phones resize as the address bar hides
    W = w; H = h; el.width = W * d; el.height = H * d; el.style.height = `${H}px`; g.setTransform(d, 0, 0, d, 0, 0);
    dots = Array.from({ length: Math.min(bold ? 170 : 90, Math.round(W * H / (bold ? 11000 : 15000))) }, () => ({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - .5) * 14, vy: (Math.random() - .5) * 14, r: (bold ? 1.3 : .8) + Math.random() * 1.2 }));
    paint();
  }
  function paint() {
    g.clearRect(0, 0, W, H); g.lineWidth = 1;
    const line = (a, b, reach, most) => {
      const x = a.x - b.x, y = a.y - b.y, near = x * x + y * y;
      if (near < reach * reach) { const far = Math.sqrt(near); g.strokeStyle = tint((a.x + b.x) / 2, (1 - far / reach) * most); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); }
    };
    dots.forEach((a, i) => {
      for (let j = i + 1; j < dots.length; j++) line(a, dots[j], REACH, bold ? .5 : .2);
      if (mouse) line(a, mouse, 190, bold ? .6 : .32);
      g.fillStyle = tint(a.x, bold ? .85 : .4); g.beginPath(); g.arc(a.x, a.y, a.r, 0, 7); g.fill();
    });
  }
  function step(t) {
    frame = requestAnimationFrame(step);
    if (t - last < pace || document.body.classList.contains("watching")) return;   // about 30 frames a second is plenty, and none beside the 3D viewer
    const dt = Math.min(.1, (t - last) / 1000); last = t;
    for (const p of dots) { p.x = (p.x + p.vx * dt + W + 60) % (W + 40) - 20; p.y = (p.y + p.vy * dt + H + 60) % (H + 40) - 20; }
    paint();
  }
  const run = () => { cancelAnimationFrame(frame); if (still.matches) { mouse = null; paint(); } else if (!document.hidden) frame = requestAnimationFrame(step); };
  addEventListener("resize", size); document.addEventListener("visibilitychange", run); still.addEventListener("change", run);
  addEventListener("pointermove", e => { if (e.pointerType === "mouse" && !still.matches) mouse = { x: e.clientX, y: e.clientY }; }, { passive: true });
  document.documentElement.addEventListener("pointerleave", () => { mouse = null; });
  size(); run();
})();
