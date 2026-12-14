// ---------------------------------------------------------------
// Section transitions.
//
// About: a black hole forms, lenses the page, swallows it from the inside
// out, drops you through a dark tunnel and a white hole throws you out at
// About. The visible page (starfield + DOM) is captured into one texture
// and a single full-screen shader distorts it. Lensing uses the thin-lens
// Schwarzschild deflection (beta = theta - thetaE^2 / theta) plus a log
// term that diverges at the photon sphere, so the bright ring and the
// mirrored images come from the formula. Shadow radius: sqrt(27)/2 * rs.
//
// Experience (from Home): black hole to About, then the camera pulls back
// into a spaceship cockpit (the real page stays visible through the glass),
// the warp drive spools up, stars stretch into streaks, a flash, and you
// land on Experience. Full version once per visit, a 1 s warp after that.
//
// Skip any stage: the Skip button, Esc, or a click anywhere.
// Reduced motion or no WebGL: a plain cross-fade.
// ---------------------------------------------------------------
(() => {
  const root = document.documentElement;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const weak = (navigator.hardwareConcurrency || 4) <= 4 || (navigator.deviceMemory || 4) <= 3;
  // Render and snapshot resolution: lower on phones and weak hardware.
  const quality = weak ? 0.6 : coarse ? 0.85 : Math.min(window.devicePixelRatio || 1, 1.5);

  const sections = {
    about: document.getElementById('about'),
    experience: document.getElementById('experience'),
  };
  if (!sections.about || !sections.experience) return;
  const main = document.getElementById('main');

  // ---------------- Small maths ----------------
  const clamp01 = (x) => Math.min(1, Math.max(0, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const smoother = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * t * (t * (t * 6 - 15) + 10); };
  const easeOutCubic = (t) => 1 - Math.pow(1 - clamp01(t), 3);
  const easeInCubic = (t) => Math.pow(clamp01(t), 3);
  const easeInOutCubic = (t) => { t = clamp01(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
  const easeOutExpo = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * clamp01(t)));
  const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------------- Loading ----------------
  // Three.js is loaded lazily by script.js; window.cosmos.three resolves when it is ready.
  const threeReady = () => (window.cosmos && window.cosmos.three) || Promise.reject(new Error('no three'));
  function hasWebGL() {
    try {
      const c = document.createElement('canvas');
      return !!(c.getContext('webgl') || c.getContext('experimental-webgl'));
    } catch (e) { return false; }
  }
  const webgl = hasWebGL();

  let h2cPromise = null;
  function loadCapture() {
    if (window.html2canvas) return Promise.resolve();
    if (!h2cPromise) {
      h2cPromise = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'assets/js/html2canvas.min.js';
        s.async = true;
        s.onload = resolve;
        s.onerror = () => { h2cPromise = null; reject(new Error('capture library failed to load')); };
        document.head.appendChild(s);
      });
    }
    return h2cPromise;
  }

  // ---------------- Black hole shader ----------------
  const bhVertex = `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
  `;
  const bhFragment = `
    precision highp float;
    uniform sampler2D uTex;
    uniform vec2 uAspect;
    uniform vec2 uCenter;
    uniform float uTime, uMass, uRs, uFront, uSwirl, uGlow, uTunnel, uFlash, uWell, uVmin;
    varying vec2 vUv;

    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

    // Light arriving from beyond the captured screen: dim deep field.
    vec3 deepField(vec2 uv) {
      vec2 g = floor(uv * 150.0);
      float h = hash(g);
      return vec3(0.02, 0.027, 0.075) + vec3(step(0.991, h) * hash(g + 3.7));
    }
    vec3 scene(vec2 q) {
      vec2 uv = uCenter + q / uAspect;
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return deepField(uv);
      return texture2D(uTex, uv).rgb;
    }

    void main() {
      vec2 p = (vUv - uCenter) * uAspect;
      float r = max(length(p), 1e-5);
      vec2 dir = p / r;
      float bc = 2.598 * uRs; // shadow radius, sqrt(27)/2 * rs

      // Deflection: weak-field thin lens + strong-field log divergence.
      float alpha = uMass * uMass / r;
      if (uRs > 0.0) alpha += uRs * 0.9 * max(0.0, -log(max(r / bc - 1.0, 1e-4)));
      float beta = r - alpha; // signed source radius (negative = mirrored image)

      // Infall: the front eats the closest content first; what is left
      // slides inward, stretched along the radius and squeezed around it.
      float R = sign(beta) * sqrt(beta * beta + uFront * uFront);
      float phi = uSwirl * uFront / (abs(R) + 0.04);
      float c = cos(phi), s = sin(phi);
      vec3 col = scene(R * vec2(dir.x * c - dir.y * s, dir.x * s + dir.y * c));

      // The dark well the page showed while the snapshot was taken
      // (matches the CSS .bh-gather gradient, then hands over to the lens).
      if (uWell > 0.0) {
        float d = r / (uWell * uVmin);
        float a = d < 0.09 ? mix(0.55, 0.25, d / 0.09) : (d < 0.26 ? mix(0.25, 0.0, (d - 0.09) / 0.17) : 0.0);
        col *= 1.0 - a * uWell;
      }

      if (uRs > 0.0) {
        // Gravitational redshift and dimming close to the horizon.
        float near = 1.0 - smoothstep(bc, bc * 4.0, r);
        col *= mix(vec3(1.0), vec3(1.0, 0.5, 0.28), near * 0.85);
        // Hot material piling up at the photon sphere.
        float ring = exp(-pow((r - bc * 1.06) / (bc * 0.22), 2.0));
        col += vec3(1.0, 0.77, 0.42) * ring * uGlow;
        col *= smoothstep(bc * 0.98, bc * 1.03, r);
      }

      // Through the hole: black, with starlight streaking past.
      if (uTunnel > 0.0) {
        float a = atan(p.y, p.x);
        float fa = (a + 3.14159) / 6.28318 * 280.0;
        float hl = hash(vec2(floor(fa), 7.0));
        float thin = 1.0 - smoothstep(0.07, 0.2, abs(fract(fa) - 0.5));
        float z = fract(log(r + 0.02) * 0.8 - uTime * (1.3 + hl * 2.0) + hl * 5.0);
        float streak = step(0.84, hl) * thin * smoothstep(0.55, 0.96, z) * step(z, 0.97) * smoothstep(0.04, 0.5, r);
        vec3 tunnel = vec3(0.7, 0.82, 1.0) * streak * 0.85;
        tunnel += vec3(0.75, 0.85, 1.0) * exp(-r * r / 0.004) * 0.7; // the white hole, far ahead
        col = mix(col, tunnel, uTunnel);
      }

      // White hole: light floods out from the centre with a soft edge.
      if (uFlash > 0.0) col = mix(col, vec3(0.92, 0.95, 1.0), 1.0 - smoothstep(uFlash * 0.55, uFlash, r));

      gl_FragColor = vec4(col, 1.0);
    }
  `;

  // ---------------- Overlay (one WebGL canvas for every effect) ----------------
  let ov = null;
  let ratio = quality;
  function overlay() {
    if (ov) return ov;
    const canvas = document.createElement('canvas');
    canvas.className = 'fx-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.setAttribute('data-html2canvas-ignore', '');
    document.body.appendChild(canvas);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: !coarse && !weak, alpha: true, powerPreference: 'high-performance' });
    renderer.setClearColor(0x000000, 0);

    const bhScene = new THREE.Scene();
    const bhCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const bhMaterial = new THREE.ShaderMaterial({
      vertexShader: bhVertex, fragmentShader: bhFragment, depthTest: false, depthWrite: false,
      uniforms: {
        uTex: { value: null }, uAspect: { value: new THREE.Vector2(1, 1) }, uCenter: { value: new THREE.Vector2(0.5, 0.5) },
        uTime: { value: 0 }, uMass: { value: 0 }, uRs: { value: 0 }, uFront: { value: 0 },
        uSwirl: { value: 0 }, uGlow: { value: 0 }, uTunnel: { value: 0 }, uFlash: { value: 0 },
        uWell: { value: 0 }, uVmin: { value: 1 },
      },
    });
    bhScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bhMaterial));
    ov = { canvas, renderer, bh: { scene: bhScene, camera: bhCamera, material: bhMaterial }, ship: null };
    return ov;
  }
  function sizeOverlay() {
    ov.renderer.setPixelRatio(ratio);
    ov.renderer.setSize(window.innerWidth, window.innerHeight, false);
  }

  // ---------------- Runs, frames, skipping ----------------
  let run = null; // the transition in progress
  const skipBtn = document.createElement('button');
  skipBtn.type = 'button';
  skipBtn.className = 'fx-skip';
  skipBtn.textContent = 'Skip';
  skipBtn.setAttribute('data-html2canvas-ignore', '');
  document.body.appendChild(skipBtn);
  skipBtn.addEventListener('click', () => skip());

  function startRun(finish) {
    run = { skipped: false, raf: 0, cleanups: [], finish };
    root.classList.add('fx-running');
    skipBtn.classList.add('on');
    return run;
  }
  function endRun(r) {
    if (run !== r) return;
    r.cleanups.forEach((fn) => fn());
    root.classList.remove('fx-running');
    skipBtn.classList.remove('on');
    run = null;
  }
  function skip() {
    const r = run;
    if (!r) return;
    r.skipped = true;
    cancelAnimationFrame(r.raf);
    // Undo the effect first (the page may be scaled), then land.
    endRun(r);
    r.finish();
  }

  // Run fn(ms) every frame for `duration` ms. Resolves true when done,
  // false when skipped. Drops the resolution once if frames run slow.
  function frames(r, duration, fn) {
    return new Promise((resolve) => {
      let start = null, last = 0, n = 0, slow = 0;
      const tick = (now) => {
        if (r.skipped) return resolve(false);
        if (start === null) { start = now; last = now; }
        const ms = now - start, dt = now - last;
        last = now; n++;
        if (n > 3 && n < 24 && dt > 22) slow++;
        if (slow >= 5 && ratio > 0.45 && ov) { ratio *= 0.7; sizeOverlay(); slow = -1e9; }
        fn(Math.min(ms, duration), dt);
        if (ms >= duration) return resolve(true);
        r.raf = requestAnimationFrame(tick);
      };
      r.raf = requestAnimationFrame(tick);
    });
  }

  // ---------------- Landing on a section ----------------
  const titles = { about: document.getElementById('about-title'), experience: document.getElementById('experience-title') };
  function arrive(name) {
    // Push first, so the entry we leave keeps the scroll position it had.
    if (location.hash !== '#' + name) history.pushState({ fxTarget: name }, '', '#' + name);
    sections[name].scrollIntoView({ behavior: 'instant', block: 'start' });
    const t = titles[name];
    if (t) { if (!t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1'); t.focus({ preventScroll: true }); }
  }
  function settle(name) {
    const panel = sections[name].querySelector('.panel') || sections[name];
    panel.classList.remove('fx-arrive');
    void panel.offsetWidth; // restart the animation
    panel.classList.add('fx-arrive');
    panel.addEventListener('animationend', () => panel.classList.remove('fx-arrive'), { once: true });
  }
  window.addEventListener('popstate', (e) => {
    const st = e.state || {};
    if (typeof st.fxY === 'number') window.scrollTo({ top: st.fxY, behavior: 'instant' });
    else if (st.fxTarget && sections[st.fxTarget]) sections[st.fxTarget].scrollIntoView({ behavior: 'instant', block: 'start' });
  });

  function fadeTo(name) {
    // Reduced motion or no WebGL: a short cross-fade, nothing moves.
    root.classList.add('fx-fading');
    setTimeout(() => {
      arrive(name);
      root.classList.remove('fx-fading');
    }, 220);
  }

  // ---------------- Snapshot ----------------
  let pending = null; // capture started on pointerdown: { promise, y }
  function capturePage() {
    const w = window.innerWidth, h = window.innerHeight;
    return loadCapture().then(() => {
      const out = document.createElement('canvas');
      out.width = Math.round(w * quality);
      out.height = Math.round(h * quality);
      const ctx = out.getContext('2d');
      ctx.fillStyle = '#050714';
      ctx.fillRect(0, 0, out.width, out.height);
      if (window.cosmos && window.cosmos.drawSpace) window.cosmos.drawSpace(ctx, out.width, out.height);
      return window.html2canvas(document.body, {
        backgroundColor: null, scale: quality, logging: false,
        x: window.scrollX, y: window.scrollY, width: w, height: h,
        // Sections off screen cost most of the time and can't be seen.
        ignoreElements: (el) => el.matches('main > section, .footer') && el.getBoundingClientRect().top > h,
        onclone: (doc) => {
          doc.documentElement.style.background = 'transparent';
          doc.body.style.background = 'transparent';
          // The mobile menu closes on tap; capture the page without it.
          const links = doc.getElementById('nav-links');
          if (links) links.classList.remove('open');
        },
      }).then((dom) => { ctx.drawImage(dom, 0, 0, out.width, out.height); return out; });
    });
  }
  function snapshot() {
    if (pending && pending.y === window.scrollY && performance.now() - pending.at < 1500) {
      const p = pending.promise; pending = null; return p;
    }
    pending = null;
    return capturePage();
  }

  // ---------------- Black hole ----------------
  // speed < 1 runs it faster (used inside the Experience journey).
  async function blackHole(r, speed = 1) {
    const k = speed;
    const h = window.innerHeight, w = window.innerWidth;
    const clickedAt = performance.now();
    // Immediate feedback while the snapshot is taken: a dark well gathers
    // round a point (compositor-animated, so it stays smooth).
    const gather = document.createElement('div');
    gather.className = 'bh-gather';
    const seed = document.createElement('div');
    seed.className = 'bh-seed';
    [gather, seed].forEach((el) => { el.setAttribute('aria-hidden', 'true'); el.setAttribute('data-html2canvas-ignore', ''); document.body.appendChild(el); });
    r.cleanups.push(() => { gather.remove(); seed.remove(); });

    let texture = null;
    try {
      await threeReady();
      if (r.skipped) return false;
      const snap = await snapshot();
      if (r.skipped) return false;
      overlay();
      texture = new THREE.CanvasTexture(snap);
      texture.minFilter = THREE.LinearFilter;
      texture.generateMipmaps = false;
    } catch (e) {
      return null; // caller falls back to a fade
    }
    const o = ov;
    const u = o.bh.material.uniforms;
    u.uTex.value = texture;
    r.cleanups.push(() => { texture.dispose(); o.canvas.classList.remove('on', 'leaving'); o.canvas.style.transitionDuration = ''; });
    sizeOverlay();
    const aspect = w / h;
    const corner = Math.hypot(aspect / 2, 0.5);
    u.uAspect.value.set(aspect, 1);
    u.uVmin.value = Math.min(w, h) / h;
    // Where the CSS gather/seed animation has got to (700 ms, ease-out cubic).
    const gatherP = easeOutCubic((performance.now() - clickedAt) / 700);
    const seedRs = (7 / h) / 2.598;

    if (window.cosmos) window.cosmos.pause(true);
    r.cleanups.push(() => window.cosmos && window.cosmos.pause(false));

    const T = { flash: 2050 * k, land: 2300 * k, end: 2950 * k };
    let landed = false, leaving = false, shown = false;
    const ok = await frames(r, T.end, (ms) => {
      const swallow = smoother(250 * k, 1650 * k, ms);
      const fall = smoother(1550 * k, 2000 * k, ms);
      u.uTime.value = ms / 1000;
      // (a) the dark point grows and starts bending the page around it
      u.uWell.value = gatherP * (1 - smooth(0, 450 * k, ms));
      u.uMass.value = 0.13 * easeOutCubic(ms / (500 * k)) + 0.1 * swallow;
      const form = lerp(gatherP, 1, easeOutCubic(ms / (600 * k)));
      u.uRs.value = seedRs * form + 0.022 * easeOutCubic(ms / (600 * k)) + 0.03 * swallow + fall * (corner / 2.598) * 1.3;
      // (b) the spiral: content nearest the hole goes first
      u.uFront.value = corner * 1.35 * Math.pow(swallow, 1.6);
      u.uSwirl.value = 7.5 * smoother(200 * k, 1750 * k, ms);
      u.uGlow.value = lerp(0.35 * gatherP, 0.9, smooth(0, 650 * k, ms)) * (1 - smooth(1600 * k, 1950 * k, ms));
      // (c) the tunnel
      u.uTunnel.value = smooth(1650 * k, 1850 * k, ms) * (1 - smooth(2150 * k, 2280 * k, ms));
      // (d) the white hole
      u.uFlash.value = (corner + 0.4) * easeOutExpo((ms - T.flash) / (320 * k));
      o.renderer.render(o.bh.scene, o.bh.camera);
      if (!shown) {
        // The first frame is drawn; swap the CSS stand-ins for it.
        shown = true;
        o.canvas.classList.add('on');
        gather.remove(); seed.remove();
      }
      if (!landed && ms >= T.land) { landed = true; arrive('about'); settle('about'); }
      if (!leaving && ms >= T.land + 30) {
        leaving = true;
        o.canvas.style.transitionDuration = Math.round(620 * k) + 'ms';
        o.canvas.classList.add('leaving');
      }
    });
    return ok;
  }

  // ---------------- Cockpit and warp ----------------
  // Window shape: a rounded trapezoid, wider at the bottom.
  const WIN = { bottom: 1.6, top: 1.42, half: 0.95, cy: 0.2, round: 0.22 };
  function windowPoints(scale = 1) {
    const { bottom, top, half, cy } = WIN;
    return [
      new THREE.Vector2(-top * scale, cy + half * scale), new THREE.Vector2(top * scale, cy + half * scale),
      new THREE.Vector2(bottom * scale, cy - half * scale), new THREE.Vector2(-bottom * scale, cy - half * scale),
    ];
  }
  function roundedPath(path, pts, rr) {
    const n = pts.length;
    const at = (i) => pts[(i + n) % n];
    const toward = (a, b, d) => a.clone().add(b.clone().sub(a).normalize().multiplyScalar(d));
    const start = toward(at(0), at(1), rr);
    path.moveTo(start.x, start.y);
    for (let i = 1; i <= n; i++) {
      const c = at(i);
      const pin = toward(c, at(i - 1), rr);
      const pout = toward(c, at(i + 1), rr);
      path.lineTo(pin.x, pin.y);
      path.quadraticCurveTo(c.x, c.y, pout.x, pout.y);
    }
    return path;
  }
  function textTexture(text) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 64;
    const ctx = c.getContext('2d');
    ctx.font = '600 30px "Instrument Sans", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(234, 240, 255, 0.85)';
    ctx.fillText(text, 256, 34);
    const t = new THREE.CanvasTexture(c);
    t.minFilter = THREE.LinearFilter;
    return t;
  }

  function buildShip() {
    if (ov.ship) return ov.ship;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, 1, 0.02, 200);
    const basic = (color, extra = {}) => new THREE.MeshBasicMaterial({ color, ...extra });

    // Hull around the windshield.
    const hullShape = new THREE.Shape();
    hullShape.moveTo(-40, -40); hullShape.lineTo(40, -40); hullShape.lineTo(40, 40); hullShape.lineTo(-40, 40); hullShape.lineTo(-40, -40);
    hullShape.holes.push(roundedPath(new THREE.Path(), windowPoints(1), WIN.round));
    const hull = new THREE.Mesh(new THREE.ShapeGeometry(hullShape, 16), basic(0x060917));
    scene.add(hull);

    // Bezel ring with a glowing inner rim.
    const bezelShape = roundedPath(new THREE.Shape(), windowPoints(1.08), WIN.round * 1.08);
    bezelShape.holes.push(roundedPath(new THREE.Path(), windowPoints(1), WIN.round));
    const bezel = new THREE.Mesh(new THREE.ShapeGeometry(bezelShape, 16), basic(0x0e1534));
    bezel.position.z = 0.01;
    scene.add(bezel);
    const rimPts = roundedPath(new THREE.Path(), windowPoints(1), WIN.round).getPoints(12).map((p) => new THREE.Vector3(p.x, p.y, 0.02));
    const rim = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(rimPts), new THREE.LineBasicMaterial({ color: 0x5ef0ff, transparent: true, opacity: 0.55 }));
    scene.add(rim);
    const outerPts = roundedPath(new THREE.Path(), windowPoints(1.08), WIN.round * 1.08).getPoints(12).map((p) => new THREE.Vector3(p.x, p.y, 0.02));
    scene.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(outerPts), new THREE.LineBasicMaterial({ color: 0xffc56b, transparent: true, opacity: 0.22 })));

    // Side walls and ceiling running from the glass back past the pilot:
    // they sweep in from the screen edges as the camera pulls back.
    const shell = new THREE.Group();
    function quad(pts, cols) {
      const g = new THREE.BufferGeometry();
      const v = [], c = [];
      [[0, 1, 2], [0, 2, 3]].forEach((tri) => tri.forEach((i) => {
        v.push(pts[i][0], pts[i][1], pts[i][2]);
        const col = new THREE.Color(cols[i]); c.push(col.r, col.g, col.b);
      }));
      g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
      return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    }
    const k = 1.1, topY = WIN.cy + WIN.half * k, botY = WIN.cy - WIN.half * k;
    const near = 0x02030a, far = 0x0d1433;
    // left and right walls: from the window edge (far) to near the pilot
    shell.add(quad([[-WIN.top * k, topY, 0.03], [-WIN.bottom * k, botY, 0.03], [-5.5, -3.2, 3.6], [-5.5, 4.2, 3.6]], [far, far, near, near]));
    shell.add(quad([[WIN.top * k, topY, 0.03], [WIN.bottom * k, botY, 0.03], [5.5, -3.2, 3.6], [5.5, 4.2, 3.6]], [far, far, near, near]));
    // ceiling
    shell.add(quad([[-WIN.top * k, topY, 0.03], [WIN.top * k, topY, 0.03], [5.5, 4.2, 3.6], [-5.5, 4.2, 3.6]], [far, far, near, near]));
    // edge highlights where the walls meet the glass frame
    const edgeGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-WIN.top * k, topY, 0.04), new THREE.Vector3(-5.5, 4.2, 3.6),
      new THREE.Vector3(WIN.top * k, topY, 0.04), new THREE.Vector3(5.5, 4.2, 3.6),
    ]);
    shell.add(new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color: 0x5ef0ff, transparent: true, opacity: 0.18 })));
    scene.add(shell);

    // Overhead lights along the top of the frame.
    const lights = new THREE.Group();
    for (let i = -3; i <= 3; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.035), basic(i % 2 ? 0xffc56b : 0x5ef0ff, { transparent: true, opacity: 0.7 }));
      m.position.set(i * 0.34, WIN.cy + WIN.half * 1.08 + 0.16, 0.03);
      lights.add(m);
    }
    scene.add(lights);

    // Dashboard below the glass, tilted towards the pilot.
    const dash = new THREE.Group();
    const dashShape = new THREE.Shape();
    dashShape.moveTo(-1.9, 0); dashShape.lineTo(1.9, 0); dashShape.lineTo(3.2, -1.2); dashShape.lineTo(-3.2, -1.2); dashShape.lineTo(-1.9, 0);
    dash.add(new THREE.Mesh(new THREE.ShapeGeometry(dashShape), basic(0x0a1030)));
    const edge = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-1.9, 0, 0.01), new THREE.Vector3(1.9, 0, 0.01)]), new THREE.LineBasicMaterial({ color: 0x5ef0ff, transparent: true, opacity: 0.5 }));
    dash.add(edge);
    const gauges = [];
    [[-1.15, 0x5ef0ff], [0, 0xffc56b], [1.15, 0xff5fd2]].forEach(([x, color]) => {
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.17, 0.185, 48), basic(color, { transparent: true, opacity: 0.8 }));
      const arc = new THREE.Mesh(new THREE.RingGeometry(0.11, 0.145, 32, 1, 0, Math.PI * 0.7), basic(color, { transparent: true, opacity: 0.9 }));
      ring.position.set(x, -0.5, 0.01); arc.position.set(x, -0.5, 0.012);
      dash.add(ring, arc);
      gauges.push(arc);
    });
    const bars = [];
    for (let i = 0; i < 9; i++) {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.22), basic(0x5ef0ff, { transparent: true, opacity: 0.75 }));
      b.geometry.translate(0, 0.11, 0);
      b.position.set(-0.6 + i * 0.15, -1.0, 0.01);
      b.scale.y = 0.2;
      dash.add(b);
      bars.push(b);
    }
    const label = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.2), new THREE.MeshBasicMaterial({ map: textTexture('About  →  Experience'), transparent: true }));
    label.position.set(0, -0.17, 0.012);
    dash.add(label);
    dash.position.set(0, WIN.cy - WIN.half * 1.08 - 0.02, 0.02);
    dash.rotation.x = -1.0;
    scene.add(dash);

    // HUD on the glass: corner brackets and a reticle.
    const hud = new THREE.Group();
    const bx = WIN.top * 0.8, by = WIN.half * 0.75, bl = 0.22;
    const seg = [];
    [[-1, 1], [1, 1], [1, -1], [-1, -1]].forEach(([sx, sy]) => {
      const x = sx * bx, y = WIN.cy + sy * by;
      seg.push(x, y, 0, x - sx * bl, y, 0, x, y, 0, x, y - sy * bl, 0);
    });
    const bracketGeo = new THREE.BufferGeometry();
    bracketGeo.setAttribute('position', new THREE.Float32BufferAttribute(seg, 3));
    const hudMat = new THREE.LineBasicMaterial({ color: 0x5ef0ff, transparent: true, opacity: 0.55 });
    hud.add(new THREE.LineSegments(bracketGeo, hudMat));
    const reticle = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.068, 40), basic(0x5ef0ff, { transparent: true, opacity: 0.45 }));
    reticle.position.set(0, WIN.cy, 0);
    hud.add(reticle);
    hud.position.z = -0.01;
    scene.add(hud);

    // Stars for the warp: line segments that stretch with speed.
    const N = weak ? 260 : coarse ? 380 : 620;
    const stars = [];
    const pos = new Float32Array(N * 6);
    for (let i = 0; i < N; i++) {
      const a = Math.random() * Math.PI * 2;
      const rad = 0.35 + Math.pow(Math.random(), 0.7) * 7;
      stars.push({ x: Math.cos(a) * rad, y: Math.sin(a) * rad + WIN.cy, z: -3 - Math.random() * 90 });
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const starMat = new THREE.LineBasicMaterial({ color: 0xd8ecff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const starLines = new THREE.LineSegments(starGeo, starMat);
    starLines.frustumCulled = false;
    starLines.renderOrder = 1;
    scene.add(starLines);

    const cockpit = [hull, bezel, rim, lights, dash, hud, shell];
    scene.children.forEach((c) => { if (c !== starLines) c.renderOrder = 0; });
    ov.ship = { scene, camera, cockpit, gauges, bars, hudMat, stars, starGeo, starMat, label };
    return ov.ship;
  }

  function updateStars(ship, camZ, speed, dt) {
    const p = ship.starGeo.attributes.position.array;
    const len = 0.02 + speed * 0.035;
    for (let i = 0; i < ship.stars.length; i++) {
      const s = ship.stars[i];
      s.z += speed * dt * 0.001;
      if (s.z > camZ - 0.4) s.z -= 90;
      const j = i * 6;
      p[j] = s.x; p[j + 1] = s.y; p[j + 2] = s.z;
      p[j + 3] = s.x; p[j + 4] = s.y; p[j + 5] = s.z - len;
    }
    ship.starGeo.attributes.position.needsUpdate = true;
  }

  // Fit the real page into the projected windshield: the page is what you
  // see through the glass while the camera pulls back.
  function pageThroughGlass(cam) {
    const W = window.innerWidth, H = window.innerHeight;
    if (cam.position.z <= 0.05) return;
    const V = cam.position.z * Math.tan((cam.fov * Math.PI) / 360);
    const px = (H / 2) / V;
    const holeW = 2 * WIN.bottom * px, holeH = 2 * WIN.half * px;
    // The whole screen's worth of page fits inside the glass.
    const s = Math.min(1, holeW / W, holeH / H);
    main.style.transform = s >= 1 ? '' : `scale(${s.toFixed(4)})`;
  }

  async function shipToExperience(r, full) {
    try { await threeReady(); } catch (e) { return null; }
    if (r.skipped) return false;
    const o = overlay();
    const ship = buildShip();
    sizeOverlay();
    const W = window.innerWidth, H = window.innerHeight, aspect = W / H;
    const cam = ship.camera;
    cam.aspect = aspect;
    cam.fov = 50;
    cam.position.set(0, WIN.cy, 0); // looking straight through the middle of the glass
    const tan = Math.tan((50 * Math.PI) / 360);
    // z0: the windshield covers the whole screen. z1: the cockpit is in view
    // (on tall phones the glass may run past the sides; the height matters more).
    const z0 = 0.9 * Math.min((WIN.top - WIN.round) / (aspect * tan), (WIN.half - WIN.round * 0.5) / tan);
    const z1 = aspect < 0.85
      ? WIN.half / (0.3 * tan)
      : Math.max(WIN.bottom / (0.44 * aspect * tan), WIN.half / (0.34 * tan));
    ship.cockpit.forEach((m) => { m.visible = full; });
    ship.starMat.opacity = 0;

    const flash = document.createElement('div');
    flash.className = 'fx-flash';
    flash.setAttribute('aria-hidden', 'true');
    document.body.appendChild(flash);
    const space = document.getElementById('space');

    // The page becomes the view through the glass.
    const rect = main.getBoundingClientRect();
    main.style.transformOrigin = `50% ${(-rect.top + H / 2).toFixed(0)}px`;
    root.classList.add('fx-ship');
    // Draw a clean first frame before the canvas shows again, so nothing
    // from the black hole is left on it.
    cam.position.z = full ? z0 : 3;
    cam.updateProjectionMatrix();
    o.renderer.render(ship.scene, cam);
    o.canvas.style.transitionDuration = '';
    o.canvas.classList.remove('leaving');
    o.canvas.classList.add('on');
    // The stars behind the glass barely move in a second; holding the
    // background frame frees the GPU for the cockpit.
    if (window.cosmos) window.cosmos.pause(true);
    r.cleanups.push(() => {
      main.style.transform = ''; main.style.opacity = ''; main.style.transformOrigin = '';
      space.style.opacity = '';
      if (window.cosmos) window.cosmos.pause(false);
      root.classList.remove('fx-ship');
      o.canvas.classList.remove('on', 'leaving');
      flash.remove();
    });

    const D = full
      ? { pull: 650, hold: 200, spool: 420, dive: 400 }
      : { pull: 0, hold: 0, spool: 320, dive: 360 };
    const draw = () => o.renderer.render(ship.scene, cam);
    let t = 0;

    if (full) {
      // Pull back from the page into the cockpit.
      if (!await frames(r, D.pull, (ms, dt) => {
        cam.position.z = lerp(z0, z1, easeInOutCubic(ms / D.pull));
        pageThroughGlass(cam);
        ship.gauges.forEach((g, i) => { g.rotation.z -= dt * 0.002 * (i + 1); });
        updateStars(ship, cam.position.z, 0.5, dt);
        draw();
      })) return false;
      // Systems light up.
      if (!await frames(r, D.hold, (ms, dt) => {
        const p = ms / D.hold;
        ship.bars.forEach((b, i) => { b.scale.y = lerp(0.2, 0.35 + 0.65 * Math.abs(Math.sin(i * 1.7 + ms * 0.01)), smooth(0, 1, p)); });
        ship.hudMat.opacity = 0.55 + 0.3 * Math.sin(ms * 0.03);
        ship.gauges.forEach((g, i) => { g.rotation.z -= dt * 0.004 * (i + 1); });
        updateStars(ship, cam.position.z, 0.5, dt);
        draw();
      })) return false;
    }

    // Warp: the view through the glass fades, stars stretch into streaks.
    const camStart = cam.position.z;
    if (!await frames(r, D.spool, (ms, dt) => {
      const p = ms / D.spool;
      const v = lerp(0.5, 18, easeInCubic(p));
      ship.starMat.opacity = smooth(0, 0.6, p);
      main.style.opacity = String(1 - smooth(0.1, 0.9, p));
      space.style.opacity = String(1 - smooth(0, 0.85, p));
      cam.position.x = (Math.random() - 0.5) * 0.006 * p;
      cam.position.y = WIN.cy + (Math.random() - 0.5) * 0.006 * p;
      if (full) pageThroughGlass(cam);
      ship.bars.forEach((b, i) => { b.scale.y = 0.35 + 0.65 * Math.abs(Math.sin(i * 1.7 + (t + ms) * 0.02)); });
      ship.gauges.forEach((g, i) => { g.rotation.z -= dt * (0.004 + 0.02 * p) * (i + 1); });
      updateStars(ship, cam.position.z, v, dt);
      draw();
    })) return false;

    // Tunnel: dive through the glass, the field of view opens, then a flash.
    if (!await frames(r, D.dive, (ms, dt) => {
      const p = ms / D.dive;
      const v = lerp(18, 70, easeInCubic(p));
      cam.position.z = full ? lerp(camStart, -6, easeInCubic(p)) : camStart;
      cam.fov = lerp(50, 78, easeInCubic(p));
      cam.updateProjectionMatrix();
      ship.starMat.opacity = 1;
      flash.style.opacity = String(smooth(0.7, 1, p));
      updateStars(ship, cam.position.z, v, dt);
      draw();
    })) return false;
    return true;
  }

  // ---------------- Sequences ----------------
  function landAt(name) {
    // Final state for a finished or skipped transition.
    if (window.cosmos) window.cosmos.pause(false);
    arrive(name);
    settle(name);
  }

  async function goAbout() {
    const r = startRun(() => landAt('about'));
    const ok = await blackHole(r, 1);
    if (r.skipped) return;
    if (ok === null) { endRun(r); fadeTo('about'); return; }
    endRun(r);
  }

  async function goExperience() {
    const expTop = sections.experience.getBoundingClientRect().top;
    const aboutTop = sections.about.getBoundingClientRect().top;
    if (expTop <= 4) { // already there or below: ordinary scroll
      arrive('experience');
      return;
    }
    let seen = false;
    try { seen = sessionStorage.getItem('cosmos-journey') === '1'; sessionStorage.setItem('cosmos-journey', '1'); } catch (e) { /* private mode */ }
    const fromHome = aboutTop > window.innerHeight * 0.35;
    const r = startRun(() => landAt('experience'));

    let ok = true;
    if (!seen && fromHome) {
      ok = await blackHole(r, 0.7);
      if (r.skipped) return;
      if (ok === null) { endRun(r); fadeTo('experience'); return; }
      await wait(240); // About is open for a moment
      if (r.skipped) return;
    }
    ok = await shipToExperience(r, !seen);
    if (r.skipped) return;
    if (ok === null) { endRun(r); fadeTo('experience'); return; }

    // Land behind the flash, then let it fade.
    const flash = document.querySelector('.fx-flash');
    if (flash) flash.style.opacity = '1';
    r.cleanups.forEach((fn) => fn());
    r.cleanups = [];
    const fade = document.createElement('div');
    fade.className = 'fx-flash';
    fade.style.opacity = '1';
    fade.setAttribute('aria-hidden', 'true');
    document.body.appendChild(fade);
    landAt('experience');
    await nextFrame();
    fade.style.transition = 'opacity 0.5s cubic-bezier(0.4, 0, 0.2, 1)';
    fade.style.opacity = '0';
    setTimeout(() => fade.remove(), 700);
    endRun(r);
  }

  // ---------------- Wiring ----------------
  function eligible(e) {
    return !(e.defaultPrevented || e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);
  }
  function onClick(name) {
    return (e) => {
      if (!eligible(e)) return;
      e.preventDefault();
      if (run) { skip(); return; } // a second click skips
      // Remember where we were so Back returns here.
      history.replaceState({ ...(history.state || {}), fxY: window.scrollY }, '');
      if (reduceMotion.matches || !webgl) { pending = null; fadeTo(name); return; }
      if (name === 'about') goAbout(); else goExperience();
    };
  }
  document.querySelectorAll('a[href="#about"]').forEach((a) => {
    a.addEventListener('click', onClick('about'));
  });
  document.querySelectorAll('a[href="#experience"]').forEach((a) => {
    a.addEventListener('click', onClick('experience'));
  });
  // Start the snapshot on press, a little before the click lands.
  document.querySelectorAll('a[href="#about"], a[href="#experience"]').forEach((a) => {
    a.addEventListener('pointerdown', (e) => {
      if (run || e.button > 0 || reduceMotion.matches || !webgl || !window.THREE) return;
      const isExp = a.getAttribute('href') === '#experience';
      if (isExp) {
        let seen = false;
        try { seen = sessionStorage.getItem('cosmos-journey') === '1'; } catch (err) { /* ignore */ }
        if (seen || sections.about.getBoundingClientRect().top <= window.innerHeight * 0.35) return;
      }
      pending = { promise: capturePage(), y: window.scrollY, at: performance.now() };
      pending.promise.catch(() => { pending = null; });
    });
  });

  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && run) skip(); });
  document.addEventListener('pointerdown', (e) => {
    if (run && !e.target.closest('a[href="#about"], a[href="#experience"], .fx-skip')) skip();
  }, true);
  window.addEventListener('wheel', (e) => { if (run) e.preventDefault(); }, { passive: false });
  window.addEventListener('touchmove', (e) => { if (run) e.preventDefault(); }, { passive: false });

  // Warm up while the page is idle: fetch html2canvas and compile shaders.
  const whenIdle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1500));
  const warm = () => {
    if (reduceMotion.matches || !webgl) return;
    loadCapture().catch(() => {});
    threeReady().then(() => {
      try {
        const o = overlay();
        o.renderer.compile(o.bh.scene, o.bh.camera);
        const s = buildShip();
        o.renderer.compile(s.scene, s.camera);
      } catch (e) { /* falls back to a fade on click */ }
    }).catch(() => {});
  };
  window.addEventListener('load', () => whenIdle(warm, { timeout: 4000 }));
})();
