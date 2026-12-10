// Hearth's Home banner: a pixel-art night with a campfire, drawn at low resolution and
// scaled up with crisp pixels. Kept cheap for low-end PCs: about 12 frames a second,
// and it stops completely while Home is hidden, the window is hidden or a game is running.
(() => {
  const PX = 3;           // one scene pixel = 3 screen pixels
  const FPS = 12;
  const FIRE_W = 16, FIRE_H = 24;
  // Fire colours from cool to hot; index 0 is "no fire".
  const FIRE = [null, "#3b0d06", "#5e1407", "#8a1f08", "#b5300a", "#d9480f", "#f06a14", "#f98a1f", "#ffa936", "#ffc35a", "#ffdd8a", "#fff1c4"];
  const HOT = FIRE.length - 1;

  let canvas, ctx, bg, W = 0, H = 0, fire, embers = [], stars = [], timer = null, seed = 7, frame = 0;
  let active = () => true;

  // Small seeded random so the hills and trees stay the same between visits.
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

  function paintBackground() {
    bg = document.createElement("canvas");
    bg.width = W; bg.height = H;
    const g = bg.getContext("2d");
    seed = 7;

    // Sky in hard bands, deep night at the top to a warm glow near the ground.
    const bands = ["#0f0a16", "#130c19", "#180f1b", "#1e121b", "#26161b", "#30191a", "#3b1d18"];
    const bandH = Math.ceil(H / bands.length);
    bands.forEach((c, i) => { g.fillStyle = c; g.fillRect(0, i * bandH, W, bandH); });

    // Stars (the brighter ones twinkle each frame, see draw()).
    stars = [];
    for (let i = 0; i < W * H / 220; i++) {
      const x = Math.floor(rand() * W), y = Math.floor(rand() * H * 0.55);
      const bright = rand() < 0.2;
      if (bright) stars.push({ x, y, phase: rand() * Math.PI * 2 });
      g.fillStyle = bright ? "#f3e6d4" : rand() < 0.5 ? "#6f5f6e" : "#4a3d4c";
      g.fillRect(x, y, 1, 1);
    }

    // Moon with a few craters.
    const mx = Math.floor(W * 0.62), my = Math.floor(H * 0.2), mr = 6;
    for (let y = -mr; y <= mr; y++) for (let x = -mr; x <= mr; x++) {
      const d = x * x + y * y;
      if (d <= mr * mr) { g.fillStyle = d > (mr - 1) * (mr - 1) ? "#cbbba3" : "#efe2c8"; g.fillRect(mx + x, my + y, 1, 1); }
    }
    g.fillStyle = "#d6c6ab";
    [[-2, -1], [-1, -1], [2, 2], [3, 1], [-3, 3]].forEach(([x, y]) => g.fillRect(mx + x, my + y, 1, 1));

    const ground = H - 6;
    const ridge = (base, amp, step, color) => {
      g.fillStyle = color;
      let h = base;
      for (let x = 0; x < W; x += step) {
        h = Math.max(base - amp, Math.min(base + amp, h + Math.round((rand() - 0.5) * amp)));
        g.fillRect(x, h, step, H - h);
      }
    };
    ridge(ground - 26, 7, 4, "#22141f"); // far hills
    ridge(ground - 13, 5, 3, "#190f17"); // near hills

    // Pine trees on the near hills, kept away from the fire.
    const fireX = Math.floor(W * 0.8);
    for (let i = 0; i < W / 9; i++) {
      const x = Math.floor(rand() * W);
      if (Math.abs(x - fireX) < 20) continue;
      const h = 8 + Math.floor(rand() * 12);
      const base = ground - 4 + Math.floor(rand() * 4);
      g.fillStyle = rand() < 0.5 ? "#120a10" : "#150c12";
      for (let row = 0; row < h; row++) {
        const half = Math.floor((row / h) * 4) + (row % 3 === 0 ? 0 : 1);
        g.fillRect(x - half, base - h + row, half * 2 + 1, 1);
      }
      g.fillRect(x, base, 1, 2);
    }

    // Ground, with a stony top edge.
    g.fillStyle = "#130c0d"; g.fillRect(0, ground, W, H - ground);
    for (let x = 0; x < W; x++) { g.fillStyle = rand() < 0.3 ? "#2a1d1a" : "#1d1413"; g.fillRect(x, ground, 1, 1); }

    // Logs and a ring of stones around the fire.
    const fy = ground;
    g.fillStyle = "#4a2b18";
    for (let i = 0; i < 12; i++) { g.fillRect(fireX - 7 + i, fy - 1 - Math.floor(i / 4), 2, 1); g.fillRect(fireX + 6 - i, fy - 1 - Math.floor(i / 4), 2, 1); }
    g.fillStyle = "#6b4226"; g.fillRect(fireX - 7, fy - 1, 1, 1); g.fillRect(fireX + 7, fy - 1, 1, 1);
    for (const sx of [-11, -9, 9, 11]) { g.fillStyle = "#4f4743"; g.fillRect(fireX + sx - 1, fy - 2, 3, 2); g.fillStyle = "#6c625c"; g.fillRect(fireX + sx - 1, fy - 2, 2, 1); }
  }

  function resize() {
    const r = canvas.parentElement.getBoundingClientRect();
    const w = Math.max(80, Math.ceil(r.width / PX)), h = Math.max(40, Math.ceil(r.height / PX));
    if (w === W && h === H) return;
    W = w; H = h;
    canvas.width = W; canvas.height = H;
    fire = new Uint8Array(FIRE_W * FIRE_H);
    embers = [];
    paintBackground();
    draw();
  }

  // Heat rises: each cell blends the three cells below it, cools a little and sways with the wind.
  let wind = 0;
  function stepFire() {
    const base = (FIRE_H - 1) * FIRE_W;
    for (let x = 0; x < FIRE_W; x++) {
      const edge = Math.abs(x - (FIRE_W - 1) / 2) / (FIRE_W / 2);
      fire[base + x] = edge > 0.75 ? 0 : Math.max(0, HOT - Math.floor(edge * 5) - (Math.random() < 0.3 ? 1 : 0));
    }
    wind = Math.max(-1, Math.min(1, wind + (Math.random() - 0.5) * 0.6));
    const next = new Uint8Array(fire.length);
    next.set(fire.subarray(base), base);
    for (let y = FIRE_H - 2; y >= 0; y--) for (let x = 0; x < FIRE_W; x++) {
      const sx = Math.min(FIRE_W - 1, Math.max(0, x - Math.round(wind * Math.random())));
      const b = (y + 1) * FIRE_W;
      const l = fire[b + Math.max(0, sx - 1)], m = fire[b + sx], r = fire[b + Math.min(FIRE_W - 1, sx + 1)];
      const heat = (l + m * 2 + r) / 4;
      const cool = 0.2 + Math.random() * 0.75 + (y < FIRE_H / 3 ? 0.5 : 0);
      next[y * FIRE_W + x] = Math.max(0, Math.round(heat - cool));
    }
    fire = next;
  }

  function draw() {
    if (!ctx || !bg) return;
    ctx.drawImage(bg, 0, 0);
    const ground = H - 6, fireX = Math.floor(W * 0.8);

    for (const s of stars) {
      const v = Math.sin(frame * 0.15 + s.phase);
      if (v < -0.6) { ctx.fillStyle = "#4a3d4c"; ctx.fillRect(s.x, s.y, 1, 1); }
    }

    // Firelight on the ground and hills.
    const flicker = 0.16 + Math.random() * 0.05;
    const glow = ctx.createRadialGradient(fireX, ground - 4, 2, fireX, ground - 4, 46);
    glow.addColorStop(0, `rgba(255,140,40,${flicker + 0.12})`);
    glow.addColorStop(0.4, `rgba(249,110,26,${flicker * 0.6})`);
    glow.addColorStop(1, "rgba(249,110,26,0)");
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = glow;
    ctx.fillRect(fireX - 50, ground - 50, 100, 56);
    ctx.globalCompositeOperation = "source-over";

    const ox = fireX - Math.floor(FIRE_W / 2), oy = ground - FIRE_H + 1;
    for (let y = 0; y < FIRE_H; y++) for (let x = 0; x < FIRE_W; x++) {
      const c = FIRE[fire[y * FIRE_W + x]];
      if (c) { ctx.fillStyle = c; ctx.fillRect(ox + x, oy + y, 1, 1); }
    }

    for (const e of embers) {
      const t = e.age / e.life;
      ctx.fillStyle = t < 0.3 ? "#ffdd8a" : t < 0.65 ? "#f98a1f" : "#b5300a";
      ctx.fillRect(Math.round(e.x), Math.round(e.y), 1, 1);
    }
  }

  function tick() {
    if (!canvas || !active() || document.hidden) return;
    frame++;
    stepFire();
    const fireX = Math.floor(W * 0.8), top = H - 6 - FIRE_H * 0.6;
    if (Math.random() < 0.55) embers.push({ x: fireX + (Math.random() - 0.5) * 6, y: top, vx: (Math.random() - 0.5) * 0.3, vy: -0.5 - Math.random() * 0.6, age: 0, life: 30 + Math.random() * 50, phase: Math.random() * 6 });
    for (const e of embers) { e.age++; e.x += e.vx + Math.sin(e.age * 0.2 + e.phase) * 0.25; e.y += e.vy; e.vy *= 0.99; }
    embers = embers.filter(e => e.age < e.life && e.y > 0);
    draw();
  }

  /** Starts the scene in `host` (a positioned element). `isActive` says whether it should animate now. */
  window.HearthScene = {
    mount(host, isActive) {
      active = isActive || active;
      canvas = document.createElement("canvas");
      canvas.className = "scene-canvas";
      canvas.setAttribute("aria-hidden", "true");
      host.prepend(canvas);
      ctx = canvas.getContext("2d");
      new ResizeObserver(resize).observe(host);
      resize();
      // Warm the fire up so the first frame already shows flames.
      for (let i = 0; i < FIRE_H * 2; i++) stepFire();
      draw();
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches) timer = setInterval(tick, 1000 / FPS);
    }
  };
})();
