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
    if (window.cosmosTryMerger) setTimeout(window.cosmosTryMerger, 0);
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

  // ---------------- Projects: binary neutron star merger ----------------
  // Plays once when the Projects section comes into view, in a layer behind
  // the page text and in front of the starfield:
  //   inspiral (chirp: separation ~ tau^(1/4), phase ~ tau^(5/8))
  //   -> gravitational waves rippling the background stars, emitted at the
  //      retarded time so they spiral outward with rising frequency
  //   -> merger flash -> black hole with an inclined accretion disk,
  //      twin jets (short gamma-ray burst), a kilonova that cools from
  //      blue-white to deep red, the ripples ringing down
  //   -> ejecta fly out and settle into the project cards.
  //
  // Two lengths were built and compared (see README): MERGER_LENGTH picks
  // the first-visit version. Later visits get REPEAT, about 1 s.
  const MERGER_LENGTH = '5s'; // '5s' or '3s'
  const MERGER = {
    '5s': { tc: 1.9, orbits: 5, remnant: [1.95, 2.45], jet: [1.95, 2.15, 2.75, 3.15], jetLen: 1.7,
      kilo: [1.95, 4.3], cool: [2.05, 4.1], ring: 0.38, ejecta: [3.05, 4.55], stagger: 0.45, fade: [4.5, 5.0], end: 5.0 },
    '3s': { tc: 1.0, orbits: 3, remnant: [1.05, 1.3], jet: [1.05, 1.15, 1.45, 1.7], jetLen: 1.4,
      kilo: [1.05, 2.45], cool: [1.1, 2.3], ring: 0.25, ejecta: [1.75, 2.65], stagger: 0.3, fade: [2.6, 3.0], end: 3.0 },
    repeat: { tc: 0.05, orbits: 0, remnant: [0.08, 0.3], jet: [0.06, 0.12, 0.3, 0.5], jetLen: 1.1,
      kilo: [0.06, 0.9], cool: [0.1, 0.85], ring: 0.18, ejecta: [0.25, 0.8], stagger: 0.12, fade: [0.8, 1.05], end: 1.05 },
  };

  const nsmVertex = bhVertex;
  const nsmFragment = `
    precision highp float;
    uniform sampler2D uTex;
    uniform vec2 uAspect, uCenter;
    uniform float uU, uTime, uTc, uT0, uC, uWaveA, uRing, uStars, uFlash;
    uniform float uRemnant, uJet, uJetLen, uKilo, uKiloA, uKiloT;
    varying vec2 vUv;

    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
    }
    float fbm(vec2 p) { return 0.55 * noise(p) + 0.3 * noise(p * 2.1 + 3.1) + 0.15 * noise(p * 4.3 + 7.7); }

    // Orbital phase before merger, from the leading-order chirp.
    float orbPhase(float tau) { return -uC * pow(max(tau, 0.0), 0.625); }

    // Blackbody-ish ramp: 1 = hot blue-white, 0 = cool deep red.
    vec3 temp(float T) {
      vec3 c = mix(vec3(0.55, 0.1, 0.06), vec3(0.95, 0.38, 0.14), smoothstep(0.0, 0.25, T));
      c = mix(c, vec3(1.0, 0.68, 0.32), smoothstep(0.2, 0.45, T));
      c = mix(c, vec3(1.0, 0.95, 0.86), smoothstep(0.45, 0.7, T));
      return mix(c, vec3(0.76, 0.87, 1.0), smoothstep(0.7, 1.0, T));
    }

    void main() {
      vec2 p = (vUv - uCenter) * uAspect;
      vec2 q = p / uU;                     // 1 = half the shorter side
      float r = max(length(q), 1e-4);
      vec2 dir = q / r;
      float th = atan(q.y, q.x);

      // Gravitational waves: quadrupole pattern, phase taken at the retarded time.
      float tret = uTime - r / 1.5;
      float tau = uTc - tret;
      float h = 0.0;
      if (tret > uT0) {
        if (tau > 0.0) {
          float a = pow(max(tau / max(uTc - uT0, 0.05), 0.04), -0.25);
          h = uWaveA * min(a, 3.0) * cos(2.0 * th - 2.0 * orbPhase(tau)) * smoothstep(0.0, 0.3, tret - uT0);
        } else {
          // ringdown: high frequency, fast decay
          h = uRing * exp(tau / 0.22) * cos(2.0 * th + 2.0 * orbPhase(0.0) + 42.0 * tau);
        }
      }
      h /= (1.0 + 1.2 * r);
      vec2 src = vUv + dir * h * 0.026 / uAspect;
      vec3 col = texture2D(uTex, clamp(src, 0.0, 1.0)).rgb * (1.0 + 0.35 * h);
      // a faint sheen on the crests so the spiral reads between sparse stars
      col += vec3(0.32, 0.48, 0.95) * 0.05 * max(h, 0.0) * smoothstep(0.08, 0.3, r);

      // Kilonova: blue polar lobes early, a lumpy red-orange cloud as it cools.
      if (uKiloA > 0.0) {
        float R = max(uKilo, 1e-3);
        float lump = 0.65 + 0.7 * fbm(q * 5.0 / R + uTime * 0.15);
        float cloud = exp(-pow(length(q * vec2(1.0, 1.4)) / R, 2.0)) * lump;
        float polar = exp(-pow(length(q * vec2(2.4, 0.85)) / R, 2.0)) * smoothstep(0.35, 0.9, uKiloT);
        vec3 kc = temp(uKiloT) * cloud + vec3(0.7, 0.85, 1.0) * polar * 0.8;
        col = mix(col, kc, clamp(cloud * uKiloA * 0.55, 0.0, 0.85)) + kc * uKiloA * 0.45;
      }

      // Remnant: black hole seen at a steep angle, with an accretion disk.
      if (uRemnant > 0.0) {
        float rs = 0.085 * uRemnant;      // shadow radius on screen
        float cosi = 0.27;
        vec2 dq = vec2(q.x, q.y / cosi);  // disk plane coordinates
        float rho = length(dq);
        float rin = rs * 1.15, rout = rs * 4.2;
        float spin = atan(dq.y, dq.x) - uTime * 2.5 / max(rho / rs, 0.6);
        float disk = smoothstep(rin, rin * 1.15, rho) * (1.0 - smoothstep(rout * 0.55, rout, rho)) * pow(rin / max(rho, 1e-3), 1.4);
        disk *= 0.6 + 0.6 * noise(vec2(spin * 3.0, log(rho + 1e-3) * 6.0));
        float doppler = 1.0 + 0.7 * (-dq.x / max(rho, 1e-3));
        vec3 dcol = mix(vec3(1.0, 0.55, 0.2), vec3(1.0, 0.93, 0.8), smoothstep(rout * 0.6, rin, rho)) * disk * doppler * 1.5 * uRemnant;
        bool front = q.y < 0.0;
        if (!front) col += dcol;                                  // far side, behind the hole
        col *= smoothstep(rs * 0.97, rs * 1.03, r);               // shadow
        if (front) col += dcol;                                   // near side, in front
        float arc = exp(-pow((r - rs * 1.12) / (rs * 0.09), 2.0)) * (q.y > 0.0 ? 1.0 : 0.45);
        col += vec3(1.0, 0.86, 0.62) * arc * 0.9 * uRemnant;      // lensed far side of the disk
      }

      // Twin jets along the poles; the one coming towards us is brighter.
      if (uJet > 0.0) {
        float along = abs(q.y), w = 0.012 + 0.045 * along;
        float beam = exp(-pow(q.x / w, 2.0)) * (1.0 - smoothstep(uJetLen * 0.65, uJetLen, along)) * smoothstep(0.02, 0.09, along);
        beam *= 0.75 + 0.25 * sin(along * 38.0 - uTime * 34.0);
        vec3 jc = mix(vec3(0.62, 0.55, 1.0), vec3(0.88, 0.95, 1.0), exp(-pow(q.x / (w * 0.4), 2.0)));
        col += jc * beam * uJet * (q.y > 0.0 ? 1.6 : 0.7);
      }

      // The two neutron stars before they touch.
      if (uStars > 0.0) {
        float t2 = max(uTc - uTime, 0.0);
        float sep = 0.62 * pow(t2 / max(uTc - uT0, 0.05), 0.25) + 0.035;
        float ph = orbPhase(t2);
        vec2 s1 = 0.5 * sep * vec2(cos(ph), sin(ph) * 0.55);
        float d1 = length(q - s1), d2 = length(q + s1);
        vec2 ab = 2.0 * s1;
        float tt = clamp(dot(q + s1, ab) / max(dot(ab, ab), 1e-5), 0.0, 1.0);
        float bridge = exp(-pow(length(q + s1 - ab * tt) / 0.03, 2.0)) * smoothstep(0.25, 0.05, sep);
        float g = exp(-pow(d1 / 0.016, 2.0)) * 2.2 + exp(-pow(d2 / 0.016, 2.0)) * 2.2
                + exp(-pow(d1 / 0.07, 2.0)) * 0.5 + exp(-pow(d2 / 0.07, 2.0)) * 0.5 + bridge * 0.8;
        col += vec3(0.86, 0.92, 1.0) * g * uStars;
      }

      // Merger flash.
      if (uFlash > 0.0) {
        col += vec3(1.0, 0.97, 0.92) * uFlash * (exp(-pow(r / 0.12, 2.0)) * 3.0 + exp(-pow(r / 0.9, 2.0)) * 0.55 + 0.12);
      }
      gl_FragColor = vec4(col, 1.0);
    }
  `;

  const pointsVertex = `
    attribute float size;
    attribute vec3 tint;
    attribute float alpha;
    varying vec3 vTint;
    varying float vAlpha;
    uniform float uPx;
    void main() {
      vTint = tint; vAlpha = alpha;
      gl_PointSize = size * uPx;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `;
  const pointsFragment = `
    precision mediump float;
    varying vec3 vTint;
    varying float vAlpha;
    void main() {
      float d = length(gl_PointCoord - 0.5);
      float a = smoothstep(0.5, 0.0, d);
      gl_FragColor = vec4(vTint * (0.6 + 0.8 * a), a * vAlpha);
    }
  `;

  const cards = [...document.querySelectorAll('.project')];
  const projectList = document.querySelector('.projects');
  const areaColor = { health: [0.37, 0.94, 1.0], agent: [1.0, 0.37, 0.82], research: [1.0, 0.77, 0.42] };
  let merger = null; // the merger scene, built once

  function buildMerger() {
    if (merger) return merger;
    const o = overlay();
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const material = new THREE.ShaderMaterial({
      vertexShader: nsmVertex, fragmentShader: nsmFragment, depthTest: false, depthWrite: false,
      uniforms: {
        uTex: { value: null }, uAspect: { value: new THREE.Vector2(1, 1) }, uCenter: { value: new THREE.Vector2(0.5, 0.45) },
        uU: { value: 0.5 }, uTime: { value: 0 }, uTc: { value: 1 }, uT0: { value: 0 }, uC: { value: 1 },
        uWaveA: { value: 0 }, uRing: { value: 0 }, uStars: { value: 0 }, uFlash: { value: 0 },
        uRemnant: { value: 0 }, uJet: { value: 0 }, uJetLen: { value: 0 }, uKilo: { value: 0 }, uKiloA: { value: 0 }, uKiloT: { value: 1 },
      },
    });
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material));
    const pScene = new THREE.Scene();
    const pCamera = new THREE.OrthographicCamera(0, 1, 0, -1, -1, 1);
    const pMaterial = new THREE.ShaderMaterial({
      vertexShader: pointsVertex, fragmentShader: pointsFragment, transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.AdditiveBlending, uniforms: { uPx: { value: 1 } },
    });
    merger = { o, scene, camera, material, pScene, pCamera, pMaterial, points: null };
    return merger;
  }

  // Ejecta: a cluster of glowing pieces for every card.
  function makeEjecta(m, W, H, cx, cy) {
    if (m.points) { m.pScene.remove(m.points); m.points.geometry.dispose(); }
    const per = weak ? 14 : coarse ? 22 : 34;
    const list = [];
    cards.forEach((card, ci) => {
      const r = card.getBoundingClientRect();
      const tint = areaColor[card.dataset.area] || [0.9, 0.95, 1];
      for (let i = 0; i < per; i++) {
        const a = Math.random() * Math.PI * 2;
        const kick = (0.18 + Math.random() * 0.25) * Math.min(W, H);
        list.push({
          card: ci, tint,
          x0: cx + (Math.random() - 0.5) * 10, y0: cy + (Math.random() - 0.5) * 10,
          x1: cx + Math.cos(a) * kick, y1: cy + Math.sin(a) * kick * 0.7,
          x2: r.left + 12 + Math.random() * Math.max(r.width - 24, 1), y2: r.top + 12 + Math.random() * Math.max(r.height - 24, 1),
          delay: Math.random() * 0.25, size: 3 + Math.random() * 4,
        });
      }
    });
    const n = list.length;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute('tint', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute('size', new THREE.BufferAttribute(new Float32Array(n), 1));
    geo.setAttribute('alpha', new THREE.BufferAttribute(new Float32Array(n), 1));
    m.points = new THREE.Points(geo, m.pMaterial);
    m.points.frustumCulled = false;
    m.pScene.add(m.points);
    m.ejecta = list;
  }

  function revealCard(card) {
    if (card.classList.contains('nsm-in')) return;
    card.classList.add('nsm-in', 'nsm-glow');
    card.addEventListener('animationend', () => card.classList.remove('nsm-glow'), { once: true });
  }
  function revealAll() {
    cards.forEach((c) => c.classList.add('nsm-in'));
    projectList.classList.remove('nsm-pending');
  }

  async function playMerger(version) {
    const T = MERGER[version];
    const r = startRun(revealAll);
    r.scrollSkips = true;
    r.startedAt = performance.now();
    try { await threeReady(); } catch (e) { endRun(r); revealAll(); return; }
    if (r.skipped) return;
    const m = buildMerger();
    const o = m.o;
    const W = window.innerWidth, H = window.innerHeight, aspect = W / H;
    // The starfield as it is now, so the waves can ripple it.
    const snap = document.createElement('canvas');
    snap.width = Math.round(W * quality); snap.height = Math.round(H * quality);
    const sctx = snap.getContext('2d');
    sctx.fillStyle = '#050714'; sctx.fillRect(0, 0, snap.width, snap.height);
    if (window.cosmos && window.cosmos.drawSpace) window.cosmos.drawSpace(sctx, snap.width, snap.height);
    const tex = new THREE.CanvasTexture(snap);
    tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
    const u = m.material.uniforms;
    u.uTex.value = tex;
    u.uAspect.value.set(aspect, 1);
    const centerY = 0.5;
    u.uCenter.value.set(0.5, 1 - centerY);
    u.uU.value = 0.5 * Math.min(aspect, 1) * 0.95;
    u.uTc.value = T.tc; u.uT0.value = 0;
    u.uC.value = T.orbits > 0 ? (2 * Math.PI * T.orbits) / Math.pow(T.tc, 0.625) : 0;
    // Keep the jets clear of the heading at the top of the screen.
    const jetLen = Math.min(T.jetLen, (centerY - 0.12) / u.uU.value);
    m.pCamera.right = W; m.pCamera.bottom = -H; m.pCamera.updateProjectionMatrix();
    m.pMaterial.uniforms.uPx.value = ratio;
    makeEjecta(m, W, H, W / 2, H * centerY);

    sizeOverlay();
    o.renderer.autoClear = false;
    o.canvas.classList.add('behind');
    if (window.cosmos) window.cosmos.pause(true);
    r.cleanups.push(() => {
      o.renderer.autoClear = true;
      o.canvas.classList.remove('on', 'behind', 'leaving');
      o.canvas.style.transitionDuration = '';
      tex.dispose();
      if (window.cosmos) window.cosmos.pause(false);
    });

    const pos = m.points.geometry.attributes.position.array;
    const tint = m.points.geometry.attributes.tint.array;
    const size = m.points.geometry.attributes.size.array;
    const alpha = m.points.geometry.attributes.alpha.array;
    const arrived = new Set();
    let shown = false, leaving = false;
    const ok = await frames(r, T.end * 1000, (ms) => {
      const t = ms / 1000;
      const since = t - T.tc;
      u.uTime.value = t;
      u.uStars.value = T.orbits > 0 ? smooth(0, 0.25, t) * (1 - smooth(T.tc - 0.02, T.tc + 0.06, t)) : 0;
      u.uWaveA.value = T.orbits > 0 ? 0.55 : 0;
      u.uRing.value = 1.1 * (1 - smooth(T.tc + T.ring, T.tc + T.ring * 3, t));
      u.uFlash.value = Math.exp(-Math.pow(since / (version === 'repeat' ? 0.07 : 0.11), 2)) * 1.6 * (since > -0.05 ? 1 : 0);
      u.uRemnant.value = smoother(T.remnant[0], T.remnant[1], t);
      const [j0, j1, j2, j3] = T.jet;
      u.uJet.value = smooth(j0, j1, t) * (1 - smooth(j2, j3, t));
      u.uJetLen.value = jetLen * easeOutCubic((t - j0) / (j3 - j0));
      const kp = clamp01((t - T.kilo[0]) / (T.kilo[1] - T.kilo[0]));
      u.uKilo.value = 0.06 + 0.62 * easeOutCubic(kp);
      u.uKiloA.value = smooth(T.kilo[0], T.kilo[0] + 0.25, t) * (1 - 0.7 * smooth(T.kilo[0] + 0.3, T.kilo[1], t));
      u.uKiloT.value = 1 - smoother(T.cool[0], T.cool[1], t);

      // Ejecta to the cards.
      const span = T.ejecta[1] - T.ejecta[0];
      for (let i = 0; i < m.ejecta.length; i++) {
        const e = m.ejecta[i];
        const start = T.ejecta[0] + (e.card / Math.max(cards.length - 1, 1)) * T.stagger + e.delay * span * 0.3;
        const s = clamp01((t - start) / (span * 0.75));
        const k = easeInOutCubic(s);
        const a1 = 1 - k;
        const x = a1 * a1 * e.x0 + 2 * a1 * k * e.x1 + k * k * e.x2;
        const y = a1 * a1 * e.y0 + 2 * a1 * k * e.y1 + k * k * e.y2;
        pos[i * 3] = x; pos[i * 3 + 1] = -y; pos[i * 3 + 2] = 0;
        const hot = 1 - s;
        tint[i * 3] = lerp(e.tint[0], 1.0, hot * 0.8);
        tint[i * 3 + 1] = lerp(e.tint[1], 0.55, hot * 0.8);
        tint[i * 3 + 2] = lerp(e.tint[2], 0.25, hot * 0.8);
        size[i] = e.size * (1.4 - 0.6 * s);
        alpha[i] = t < start ? 0 : smooth(0, 0.08, s) * (1 - smooth(0.9, 1, s));
        if (s >= 0.92 && !arrived.has(e.card)) { arrived.add(e.card); revealCard(cards[e.card]); }
      }
      m.points.geometry.attributes.position.needsUpdate = true;
      m.points.geometry.attributes.tint.needsUpdate = true;
      m.points.geometry.attributes.size.needsUpdate = true;
      m.points.geometry.attributes.alpha.needsUpdate = true;

      o.renderer.clear();
      o.renderer.render(m.scene, m.camera);
      o.renderer.render(m.pScene, m.pCamera);
      if (!shown) { shown = true; o.canvas.classList.add('on'); }
      if (!leaving && t >= T.fade[0]) {
        leaving = true;
        if (window.cosmos) window.cosmos.pause(false);
        o.canvas.style.transitionDuration = Math.round((T.fade[1] - T.fade[0]) * 1000) + 'ms';
        o.canvas.classList.add('leaving');
      }
    });
    if (r.skipped) return;
    revealAll();
    endRun(r);
    void ok;
  }

  // Cards wait, hidden, until the merger delivers them. Without WebGL or
  // with reduced motion they just fade in.
  let mergerDone = false;
  const mergerMode = reduceMotion.matches || !webgl ? 'fade' : 'merger';
  if (projectList && cards.length) {
    projectList.classList.add(mergerMode === 'fade' ? 'nsm-fade' : 'nsm-pending');
    // Starts when the cards cross the middle of the screen, from above or below.
    const tryMerger = () => {
      if (mergerDone || run) return;
      const box = projectList.getBoundingClientRect(), h = window.innerHeight;
      if (box.top > h * 0.6 || box.bottom < h * 0.4) return;
      mergerDone = true;
      window.removeEventListener('scroll', onScroll);
      if (mergerMode === 'fade') { revealAll(); return; }
      let seen = false;
      try { seen = sessionStorage.getItem('cosmos-merger') === '1'; sessionStorage.setItem('cosmos-merger', '1'); } catch (e) { /* private mode */ }
      playMerger(seen ? 'repeat' : MERGER_LENGTH);
    };
    let queued = false;
    const onScroll = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; tryMerger(); });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('load', onScroll);
    window.cosmosTryMerger = tryMerger; // called again when another transition ends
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
  // While a transition runs the page doesn't scroll. For the Projects merger
  // (which starts on scroll) a deliberate scroll after the first moment skips it.
  const onScrollInput = (e) => {
    if (!run) return;
    if (run.scrollSkips && performance.now() - run.startedAt > 900) { skip(); return; }
    e.preventDefault();
  };
  window.addEventListener('wheel', onScrollInput, { passive: false });
  window.addEventListener('touchmove', onScrollInput, { passive: false });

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
        const mg = buildMerger();
        o.renderer.compile(mg.scene, mg.camera);
      } catch (e) { /* falls back to a fade on click */ }
    }).catch(() => {});
  };
  window.addEventListener('load', () => whenIdle(warm, { timeout: 4000 }));
})();
