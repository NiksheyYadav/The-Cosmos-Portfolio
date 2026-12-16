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
    home: document.getElementById('home'),
    about: document.getElementById('about'),
    projects: document.getElementById('projects'),
    experience: document.getElementById('experience'),
    contact: document.getElementById('contact'),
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
  const titles = {
    about: document.getElementById('about-title'), projects: document.getElementById('projects-title'),
    experience: document.getElementById('experience-title'), contact: document.getElementById('contact-title'),
  };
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
  let cache = null;   // DOM layer captured while the page was idle
  let domVersion = 0; // bumped when something visible changes
  const bumpDom = () => { domVersion++; cache = null; };
  // The page (without the starfield) as a transparent canvas.
  function captureDom() {
    const w = window.innerWidth, h = window.innerHeight;
    return loadCapture().then(() =>
      window.html2canvas(document.body, {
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
      }));
  }
  // Starfield as it is right now, with the page on top.
  function compose(dom) {
    const w = window.innerWidth, h = window.innerHeight;
    const out = document.createElement('canvas');
    out.width = Math.round(w * quality);
    out.height = Math.round(h * quality);
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#050714';
    ctx.fillRect(0, 0, out.width, out.height);
    if (window.cosmos && window.cosmos.drawSpace) window.cosmos.drawSpace(ctx, out.width, out.height);
    ctx.drawImage(dom, 0, 0, out.width, out.height);
    return out;
  }
  function capturePage() {
    const key = { y: window.scrollY, w: window.innerWidth, h: window.innerHeight, v: domVersion };
    return captureDom().then((dom) => ({ dom, key }));
  }
  const sameKey = (k) => k && k.y === window.scrollY && k.w === window.innerWidth && k.h === window.innerHeight && k.v === domVersion;
  function withTimeout(p, ms) {
    return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('capture timed out')), ms))]);
  }
  function snapshot() {
    let p;
    if (cache && sameKey(cache.key)) p = Promise.resolve(cache);
    else if (pending && sameKey(pending.key)) p = pending.promise;
    else p = capturePage();
    pending = null;
    // Never hang: a capture that takes too long falls back to a fade.
    return withTimeout(p, 2500).then((c) => compose(c.dom));
  }
  // Capture ahead of time once the page has been still for a moment, so a
  // click starts at once.
  let idleTimer = 0;
  function scheduleIdleCapture() {
    cache = null;
    clearTimeout(idleTimer);
    if (reduceMotion.matches || !webgl) return;
    idleTimer = setTimeout(() => {
      const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1));
      idle(() => {
        if (run || document.hidden || root.classList.contains('intro')) { scheduleIdleCapture(); return; }
        capturePage().then((c) => { if (sameKey(c.key)) cache = c; }).catch(() => {});
      }, { timeout: 2000 });
    }, 900);
  }
  window.addEventListener('scroll', scheduleIdleCapture, { passive: true });
  window.addEventListener('resize', scheduleIdleCapture);
  window.addEventListener('load', () => setTimeout(scheduleIdleCapture, 4500));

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
    if (name !== 'home') settle(name);
  }
  // Land behind a white flash, then let the flash fade.
  async function landAfterFlash(r, name) {
    const flash = document.querySelector('.fx-flash');
    if (flash) flash.style.opacity = '1';
    r.cleanups.forEach((fn) => fn());
    r.cleanups = [];
    const fade = document.createElement('div');
    fade.className = 'fx-flash';
    fade.style.opacity = '1';
    fade.setAttribute('aria-hidden', 'true');
    document.body.appendChild(fade);
    landAt(name);
    await nextFrame();
    fade.style.transition = 'opacity 0.5s cubic-bezier(0.4, 0, 0.2, 1)';
    fade.style.opacity = '0';
    setTimeout(() => fade.remove(), 700);
    endRun(r);
  }
  // Contact and Home: a short warp (the same drive as the Experience journey).
  async function goWarp(name) {
    const r = startRun(() => landAt(name));
    const ok = await shipToExperience(r, false);
    if (r.skipped) return;
    if (ok === null) { endRun(r); fadeTo(name); return; }
    await landAfterFlash(r, name);
  }

  async function goAbout() {
    const r = startRun(() => landAt('about'));
    const ok = await blackHole(r, 1);
    if (r.skipped) return;
    if (ok === null) { endRun(r); fadeTo('about'); return; }
    endRun(r);
  }

  async function goExperience() {
    const aboutTop = sections.about.getBoundingClientRect().top;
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

    await landAfterFlash(r, 'experience');
  }

  // ---------------- Projects: binary neutron star merger ----------------
  // A full-screen 3D sequence modelled on NASA Goddard's GW170817
  // visualisations and AEI/ZIB merger simulations:
  //   inspiral: two white-hot stars, tidally stretched, shedding blue-white
  //     streams; orbit follows the leading-order chirp (separation ~ tau^1/4,
  //     phase ~ tau^5/8) while the camera orbits and pushes in
  //   gravitational waves: a post-process warps the whole frame with the
  //     quadrupole pattern taken at the retarded time, plus pale wave arcs
  //   merger: flash with a bloom surge, camera shake, colour fringing
  //   remnant: turbulent hot plasma collapsing to a black hole (screen-space
  //     lensing) inside an accretion torus, a spiral debris arm
  //   jets: twin columns with magenta shock lobes at their tips
  //   kilonova: a flattened debris shell that cools from blue-white to red
  //   settle: the ejecta fly into the project cards as the page returns.
  //
  // MERGER_LENGTH picks the first-visit length; later visits get `repeat`.
  const MERGER_LENGTH = '5s'; // '5s' or '3s'
  const MERGER = {
    '5s': { tc: 2.2, orbits: 5, post: 1.85, settle: 3.6, end: 5.1 },
    '3s': { tc: 1.15, orbits: 3, post: 1.1, settle: 2.0, end: 3.1 },
    repeat: { tc: 0.1, orbits: 0, post: 0.65, settle: 0.6, end: 1.55 },
  };

  const cards = [...document.querySelectorAll('.project')];
  const projectList = document.querySelector('.projects');
  const areaRGB = { health: '94,240,255', agent: '255,95,210', research: '255,197,107' };

  // Shared GLSL: value noise and a temperature ramp (1 hot blue-white, 0 deep red).
  const glslNoise = `
    float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float noise3(vec3 x) {
      vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
                 mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
    }
    float fbm3(vec3 p) { return 0.5 * noise3(p) + 0.28 * noise3(p * 2.03 + 1.7) + 0.14 * noise3(p * 4.01 + 3.1) + 0.08 * noise3(p * 8.1 + 5.3); }
    float fbm2(vec3 p) { return 0.62 * noise3(p) + 0.38 * noise3(p * 2.17 + 1.7); }
    vec3 temp(float T) {
      vec3 c = mix(vec3(0.5, 0.06, 0.04), vec3(0.95, 0.3, 0.1), smoothstep(0.0, 0.25, T));
      c = mix(c, vec3(1.0, 0.62, 0.25), smoothstep(0.2, 0.45, T));
      c = mix(c, vec3(1.0, 0.93, 0.82), smoothstep(0.45, 0.7, T));
      return mix(c, vec3(0.72, 0.85, 1.0), smoothstep(0.7, 1.0, T));
    }
  `;

  function glowTexture(stops) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    stops.forEach(([o, col]) => g.addColorStop(o, col));
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    return t;
  }

  let cinema = null;
  function buildCinema() {
    if (cinema) return cinema;
    const o = overlay();
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x02030a);
    const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 600);
    const add = (m) => { scene.add(m); return m; };
    const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };

    // Sky: a dense starfield on a far sphere plus faint nebula in the site's colours.
    const sky = add(new THREE.Mesh(new THREE.SphereGeometry(300, 48, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { uTime: { value: 0 }, uFade: { value: 1 } },
      vertexShader: 'varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `precision highp float; varying vec3 vDir; uniform float uTime, uFade; ${glslNoise}
        void main() {
          vec3 d = normalize(vDir);
          float n = fbm2(d * 2.6 + vec3(0.0, 0.0, uTime * 0.01));
          float m = noise3(d * 5.0 + 9.0); // two cheap layers: the sky covers every pixel
          vec3 neb = mix(vec3(0.03, 0.02, 0.09), vec3(0.16, 0.05, 0.22), smoothstep(0.45, 0.85, n));
          neb += vec3(0.02, 0.12, 0.2) * smoothstep(0.55, 0.9, m);
          neb *= 0.85 * uFade;
          gl_FragColor = vec4(neb, 1.0);
        }`,
    })));
    const starCount = weak ? 1600 : coarse ? 2600 : 4200;
    const sp = new Float32Array(starCount * 3), sc = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, rr = 120 + Math.random() * 120;
      const s = Math.sqrt(1 - u * u);
      sp[i * 3] = Math.cos(a) * s * rr; sp[i * 3 + 1] = u * rr; sp[i * 3 + 2] = Math.sin(a) * s * rr;
      const b = 0.4 + Math.pow(Math.random(), 3) * 1.6, tint = Math.random();
      sc[i * 3] = b * (tint > 0.8 ? 1.0 : 0.85); sc[i * 3 + 1] = b * 0.9; sc[i * 3 + 2] = b * (tint < 0.3 ? 1.0 : 0.8);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(sc, 3));
    add(new THREE.Points(starGeo, new THREE.PointsMaterial({ size: 1.3, sizeAttenuation: false, vertexColors: true, ...additive })));

    // Neutron stars: white-hot surfaces with flowing turbulence and a bright limb.
    const nsMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uHeat: { value: 0 } },
      vertexShader: `varying vec3 vN; varying vec3 vP; varying vec3 vV;
        void main() { vN = normalize(normalMatrix * normal); vP = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `precision highp float; varying vec3 vN; varying vec3 vP; varying vec3 vV; uniform float uTime, uHeat; ${glslNoise}
        void main() {
          float f = fbm3(vP * 3.2 + vec3(uTime * 0.8, uTime * 0.3, 0.0));
          float mu = max(dot(vN, vV), 0.0);
          float rim = pow(1.0 - mu, 2.5);
          vec3 base = mix(vec3(0.62, 0.76, 1.0), vec3(0.97, 0.98, 1.0), (0.35 + 0.65 * mu) * (0.75 + 0.25 * f));
          vec3 col = base * (0.72 + 0.22 * mu) + vec3(0.5, 0.72, 1.0) * rim * 0.9 + vec3(1.0, 0.72, 0.5) * uHeat * smoothstep(0.55, 0.95, f) * 0.45;
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    const halo = glowTexture([[0, 'rgba(235,245,255,1)'], [0.18, 'rgba(170,205,255,0.55)'], [0.45, 'rgba(90,140,255,0.16)'], [1, 'rgba(40,60,160,0)']]);
    const stars = [0, 1].map(() => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), nsMat);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color: 0xffffff, ...additive }));
      glow.scale.setScalar(5);
      glow.material.opacity = 0.55;
      g.add(body, glow);
      scene.add(g);
      return { g, body, glow };
    });

    // Particles: tidal streams, the spiral debris arm and kilonova ejecta.
    const PN = weak ? 700 : coarse ? 1100 : 4200;
    const pPos = new Float32Array(PN * 3), pCol = new Float32Array(PN * 3), pSize = new Float32Array(PN);
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
    pGeo.setAttribute('size', new THREE.BufferAttribute(pSize, 1));
    const pMat = new THREE.ShaderMaterial({
      ...additive, vertexColors: true,
      uniforms: { uPx: { value: 1 } },
      vertexShader: `attribute float size; varying vec3 vC; uniform float uPx;
        void main() { vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * uPx * (60.0 / -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `precision mediump float; varying vec3 vC;
        void main() { float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d); gl_FragColor = vec4(vC * (a * a * 1.3 + a * 0.2), 1.0); }`,
    });
    const particles = add(new THREE.Points(pGeo, pMat));
    particles.frustumCulled = false;
    const pool = [];
    for (let i = 0; i < PN; i++) pool.push({ live: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 1, kind: 0, size: 1, heat: 1 });

    // Remnant plasma: nested turbulent shells (yellow core to red edge).
    const plasmaMat = (inner) => new THREE.ShaderMaterial({
      ...additive, side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 }, uTemp: { value: 1 }, uInner: { value: inner } },
      vertexShader: `varying vec3 vP; varying vec3 vN; varying vec3 vV;
        void main() { vP = position; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `precision highp float; varying vec3 vP; varying vec3 vN; varying vec3 vV; uniform float uTime, uAlpha, uTemp, uInner; ${glslNoise}
        void main() {
          float facing = abs(dot(vN, vV));
          float edge = pow(1.0 - facing, 1.6);
          float n = fbm2(vP * 2.4 + vec3(uTime * 0.9, -uTime * 0.5, uTime * 0.3));
          float fil = fbm2(vP * 6.0 - vec3(uTime * 0.4));
          float wisps = smoothstep(0.45, 0.78, n) * smoothstep(0.2, 0.7, fil);
          float a = (edge * 0.85 + 0.2 + uInner * 0.2) * wisps * uAlpha * 1.2;
          vec3 col = temp(clamp(uTemp - (1.0 - facing) * 0.45, 0.0, 1.0));
          gl_FragColor = vec4(col * a, 1.0);
        }`,
    });
    const plasma = [[1.0, 1.0], [1.7, 0.55], [2.6, 0.2]].map(([r, inner]) => {
      const m = add(new THREE.Mesh(new THREE.SphereGeometry(r, 48, 32), plasmaMat(inner)));
      m.visible = false;
      return m;
    });

    // Black hole: a dark sphere (lensing is done in the post pass).
    const hole = add(new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), new THREE.MeshBasicMaterial({ color: 0x000000 })));
    hole.visible = false;

    // Accretion torus in the orbital plane, hot and turbulent.
    const torus = add(new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.62, 32, 120), new THREE.ShaderMaterial({
      ...additive,
      uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 } },
      vertexShader: `varying vec3 vP; varying vec2 vUv; void main() { vP = position; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `precision highp float; varying vec3 vP; varying vec2 vUv; uniform float uTime, uAlpha; ${glslNoise}
        void main() {
          float ang = atan(vP.y, vP.x);
          float rr = length(vP.xy);
          float swirl = fbm2(vec3(ang * 3.0 - uTime * 3.5 / max(rr, 0.5), rr * 2.0, vP.z * 3.0));
          float inner = smoothstep(3.0, 1.4, rr);
          vec3 col = mix(vec3(1.0, 0.45, 0.12), vec3(1.0, 0.92, 0.75), inner);
          float doppler = 1.0 + 0.6 * sin(ang);
          gl_FragColor = vec4(col * (0.2 + swirl * 0.9) * doppler * uAlpha, 1.0);
        }`,
    })));
    torus.rotation.x = Math.PI / 2;
    torus.scale.set(1, 1, 0.45);
    torus.visible = false;

    // Jets: open cones with moving knots, orange core to magenta sheath.
    const jetMat = new THREE.ShaderMaterial({
      ...additive, side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 } },
      vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
        void main() { vUv = uv; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `precision highp float; varying vec2 vUv; varying vec3 vN; varying vec3 vV; uniform float uTime, uAlpha;
        void main() {
          float core = pow(abs(dot(vN, vV)), 2.5);
          float along = vUv.y;
          float knots = 0.65 + 0.35 * sin(along * 26.0 - uTime * 22.0);
          float fade = smoothstep(0.0, 0.08, along) * (1.0 - smoothstep(0.7, 1.0, along));
          vec3 col = mix(vec3(1.0, 0.38, 0.82), vec3(1.0, 0.78, 0.5), core);
          gl_FragColor = vec4(col * (0.18 + core * 1.1) * knots * fade * uAlpha, 1.0);
        }`,
    });
    const lobeTex = glowTexture([[0, 'rgba(255,200,240,1)'], [0.25, 'rgba(255,95,210,0.6)'], [0.6, 'rgba(170,60,220,0.18)'], [1, 'rgba(90,30,160,0)']]);
    const jets = [1, -1].map((dir) => {
      const g = new THREE.Group();
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.08, 1, 32, 1, true), jetMat);
      cone.geometry.translate(0, 0.5, 0);
      const lobe = new THREE.Sprite(new THREE.SpriteMaterial({ map: lobeTex, ...additive }));
      g.add(cone, lobe);
      g.rotation.z = dir > 0 ? 0 : Math.PI;
      g.visible = false;
      scene.add(g);
      return { g, cone, lobe };
    });

    // Kilonova: a flattened, lumpy shell that cools as it expands.
    const kiloMat = new THREE.ShaderMaterial({
      ...additive, side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 }, uTemp: { value: 1 } },
      vertexShader: `varying vec3 vP; varying vec3 vN; varying vec3 vV;
        void main() { vP = position; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `precision highp float; varying vec3 vP; varying vec3 vN; varying vec3 vV; uniform float uTime, uAlpha, uTemp; ${glslNoise}
        void main() {
          float edge = pow(1.0 - abs(dot(vN, vV)), 2.0);
          float n = fbm2(vP * 3.2 + uTime * 0.25);
          float fil = fbm2(vP * 9.0 - uTime * 0.2);
          float wisps = smoothstep(0.46, 0.78, n) * smoothstep(0.25, 0.75, fil);
          float polar = smoothstep(0.6, 0.95, abs(vP.y)) * smoothstep(0.4, 0.9, uTemp);
          vec3 col = temp(clamp(uTemp - edge * 0.25, 0.0, 1.0)) * (0.16 + edge * 0.75) * wisps * 1.3 + vec3(0.55, 0.72, 1.0) * polar * wisps * 0.45;
          gl_FragColor = vec4(col * uAlpha, 1.0);
        }`,
    });
    const kilo = add(new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), kiloMat));
    kilo.visible = false;

    // Merger flash.
    const flashTex = glowTexture([[0, 'rgba(255,255,255,1)'], [0.12, 'rgba(255,248,235,0.9)'], [0.35, 'rgba(255,210,170,0.35)'], [1, 'rgba(255,160,120,0)']]);
    const flash = add(new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, ...additive })));
    flash.visible = false;

    // Post: spacetime warp + lensing + fringing + vignette, then bloom.
    const composer = new THREE.EffectComposer(o.renderer);
    composer.addPass(new THREE.RenderPass(scene, camera));
    const spacetime = new THREE.ShaderPass({
      uniforms: {
        tDiffuse: { value: null }, uAspect: { value: 1 }, uCenter: { value: new THREE.Vector2(0.5, 0.5) }, uScale: { value: 0.3 },
        uTime: { value: 0 }, uTc: { value: 1 }, uT0: { value: 0 }, uC: { value: 0 }, uWave: { value: 0 }, uRing: { value: 0 },
        uHole: { value: new THREE.Vector3(0.5, 0.5, 0) }, uFringe: { value: 0 }, uExposure: { value: 0 },
      },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `precision highp float; varying vec2 vUv;
        uniform sampler2D tDiffuse; uniform vec2 uCenter; uniform vec3 uHole;
        uniform float uAspect, uScale, uTime, uTc, uT0, uC, uWave, uRing, uFringe, uExposure;
        float orbPhase(float tau) { return -uC * pow(max(tau, 0.0), 0.625); }
        void main() {
          vec2 p = (vUv - uCenter) * vec2(uAspect, 1.0);
          float r = max(length(p) / uScale, 1e-4);
          vec2 dir = normalize(p + 1e-6);
          float th = atan(p.y, p.x);
          // gravitational waves at the retarded time
          float tret = uTime - r * 0.45;
          float tau = uTc - tret, h = 0.0;
          if (tret > uT0) {
            if (tau > 0.0) {
              float a = min(pow(max(tau / max(uTc - uT0, 0.05), 0.03), -0.25), 3.2);
              h = uWave * a * cos(2.0 * th - 2.0 * orbPhase(tau)) * smoothstep(0.0, 0.4, tret - uT0);
            } else {
              h = uRing * exp(tau / 0.3) * cos(2.0 * th + 2.0 * orbPhase(0.0) + 46.0 * tau);
            }
          }
          float fall = smoothstep(0.35, 1.1, r) / (1.0 + 0.45 * r);
          vec2 uv = vUv + dir * h * fall * 0.045 / vec2(uAspect, 1.0);
          // lensing round the black hole
          if (uHole.z > 0.0) {
            vec2 q = (uv - uHole.xy) * vec2(uAspect, 1.0);
            float d = max(length(q), 1e-4);
            float rE = uHole.z * 1.35;
            float w = smoothstep(uHole.z * 5.0, uHole.z * 1.6, d) * smoothstep(uHole.z * 0.9, uHole.z * 1.4, d);
            uv -= (q / d) * (rE * rE / d) * w / vec2(uAspect, 1.0) * 0.5;
          }
          vec2 fr = dir * uFringe * 0.006 / vec2(uAspect, 1.0);
          vec3 col = vec3(texture2D(tDiffuse, uv + fr).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - fr).b);
          // pale wave arcs, like NASA's renderings
          col += vec3(0.45, 0.62, 1.0) * pow(max(h, 0.0), 1.5) * fall * 0.32 * smoothstep(0.12, 0.6, r);
          col += vec3(1.0, 0.97, 0.92) * uExposure;
          float v = smoothstep(1.25, 0.35, length((vUv - 0.5) * vec2(uAspect, 1.0)));
          gl_FragColor = vec4(col * mix(0.55, 1.0, v), 1.0);
        }`,
    });
    composer.addPass(spacetime);
    const bloom = new THREE.UnrealBloomPass(new THREE.Vector2(256, 256), 0.9, 0.6, 0.62);
    composer.addPass(bloom);
    // Exit: an iris opens out of the explosion and the page shows through it.
    // Its edge is a noisy burning ring that refracts the debris behind it
    // like a shock front, cooling from ember orange to the site's cyan.
    const reveal = new THREE.ShaderPass({
      uniforms: { tDiffuse: { value: null }, uR: { value: 0 }, uAspect: { value: 1 }, uTime: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `precision highp float; varying vec2 vUv;
        uniform sampler2D tDiffuse; uniform float uR, uAspect, uTime;
        float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          if (uR <= 0.0) { gl_FragColor = vec4(texture2D(tDiffuse, vUv).rgb, 1.0); return; }
          vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
          float d = length(p);
          float ang = atan(p.y, p.x);
          // the edge gets rougher as it grows, so it starts as a clean bloom of light
          float rough = ((n2(vec2(ang * 3.0, uTime * 1.5)) - 0.5) * 0.12 + (n2(p * 9.0 + uTime) - 0.5) * 0.045) * smoothstep(0.05, 0.5, uR);
          float e = d + rough;
          // shock front: pull the debris just outside the ring outward
          float band = exp(-pow((e - uR - 0.06) / 0.07, 2.0));
          vec2 uv = vUv - normalize(p + 1e-5) * band * 0.025 / vec2(uAspect, 1.0);
          vec3 c = texture2D(tDiffuse, uv).rgb;
          float keep = smoothstep(uR - 0.01, uR + 0.1, e);           // 0 = page shows through
          float ring = exp(-pow((e - uR - 0.02) / 0.012, 2.0)) + 0.35 * exp(-pow((e - uR - 0.03) / 0.05, 2.0));
          float cool = smoothstep(0.1, 1.1, uR);
          vec3 rc = mix(vec3(1.0, 0.6, 0.28), vec3(0.42, 0.92, 1.0), cool);
          vec3 col = c * keep + rc * ring * (0.95 - 0.35 * cool);
          float a = clamp(keep + ring * 0.7, 0.0, 1.0);
          gl_FragColor = vec4(col, a);                               // premultiplied
        }`,
    });
    composer.addPass(reveal);

    cinema = { o, scene, camera, sky, stars, nsMat, pool, pGeo, pMat, particles, plasma, hole, torus, jets, jetMat, kilo, kiloMat, flash, composer, spacetime, bloom, reveal };
    return cinema;
  }

  function emit(c, kind, x, y, z, vx, vy, vz, life, size, heat) {
    for (let i = 0; i < c.pool.length; i++) {
      const p = c.pool[i];
      if (p.live) continue;
      Object.assign(p, { live: true, kind, x, y, z, vx, vy, vz, age: 0, life, size, heat });
      return;
    }
  }

  // The ejecta that land in the cards are drawn on a 2D canvas above the page.
  let ejectaCanvas = null;
  function ejectaLayer() {
    if (ejectaCanvas) return ejectaCanvas;
    ejectaCanvas = document.createElement('canvas');
    ejectaCanvas.className = 'fx-ejecta';
    ejectaCanvas.setAttribute('aria-hidden', 'true');
    ejectaCanvas.setAttribute('data-html2canvas-ignore', '');
    document.body.appendChild(ejectaCanvas);
    return ejectaCanvas;
  }
  const dotSprites = {};
  function dotSprite(rgb) {
    if (dotSprites[rgb]) return dotSprites[rgb];
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, `rgba(${rgb},0.9)`); g.addColorStop(1, `rgba(${rgb},0)`);
    x.fillStyle = g; x.fillRect(0, 0, 32, 32);
    return (dotSprites[rgb] = c);
  }

  function revealCard(card) {
    if (card.classList.contains('nsm-in')) return;
    bumpDom();
    card.classList.add('nsm-in', 'nsm-glow');
    card.addEventListener('animationend', () => card.classList.remove('nsm-glow'), { once: true });
  }
  function revealAll() {
    bumpDom();
    cards.forEach((c) => c.classList.add('nsm-in'));
    projectList.classList.remove('nsm-pending');
  }

  // Brightest pixel in a random patch of the background: "a star out there".
  function pickStar(canvas) {
    const sw = 96, sh = Math.max(24, Math.round(96 * canvas.height / canvas.width));
    const small = document.createElement('canvas');
    small.width = sw; small.height = sh;
    const x = small.getContext('2d', { willReadFrequently: true });
    x.drawImage(canvas, 0, 0, sw, sh);
    let data;
    try { data = x.getImageData(0, 0, sw, sh).data; } catch (e) { return { x: 0.5, y: 0.5 }; }
    const cx = 0.25 + Math.random() * 0.5, cy = 0.28 + Math.random() * 0.44;
    let best = -1, bx = cx, by = cy;
    for (let j = Math.floor(sh * 0.15); j < sh * 0.85; j++) {
      for (let i = Math.floor(sw * 0.12); i < sw * 0.88; i++) {
        const k = (j * sw + i) * 4;
        const lum = data[k] * 0.3 + data[k + 1] * 0.59 + data[k + 2] * 0.11;
        const d = Math.hypot(i / sw - cx, j / sh - cy);
        const score = lum - d * 220; // bright, and close to the random spot
        if (score > best) { best = score; bx = (i + 0.5) / sw; by = (j + 0.5) / sh; }
      }
    }
    return { x: bx, y: 1 - by }; // uv space (y up)
  }
  let zoomQuad = null;
  function zoomPass() {
    if (zoomQuad) return zoomQuad;
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const material = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: {
        tSnap: { value: null }, uAspect: { value: 1 }, uStar: { value: new THREE.Vector2(0.5, 0.5) },
        uCur: { value: new THREE.Vector2(0.5, 0.5) }, uZ: { value: 1 }, uBlur: { value: 0 }, uGlow: { value: 0 },
      },
      vertexShader: bhVertex,
      fragmentShader: `precision highp float; varying vec2 vUv;
        uniform sampler2D tSnap; uniform vec2 uStar, uCur; uniform float uAspect, uZ, uBlur, uGlow;
        void main() {
          vec2 d = vUv - uCur;
          vec3 c = vec3(0.0);
          for (int i = 0; i < 8; i++) {
            float k = float(i) / 8.0;
            c += texture2D(tSnap, clamp(uStar + d * (1.0 - k * 0.12 * uBlur) / uZ, 0.0, 1.0)).rgb;
          }
          c /= 8.0;
          float rr = length(d * vec2(uAspect, 1.0));
          c += vec3(0.82, 0.9, 1.0) * uGlow * (exp(-rr * rr / 0.0015) * 1.6 + exp(-rr * rr / 0.02) * 0.45);
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material));
    zoomQuad = { scene, camera, material };
    return zoomQuad;
  }

  async function playMerger(version, fromNav) {
    const T = MERGER[version];
    const r = startRun(() => { revealAll(); if (fromNav) arrive('projects'); });
    r.scrollSkips = !fromNav;
    r.startedAt = performance.now();
    try { await threeReady(); } catch (e) { endRun(r); revealAll(); if (fromNav) arrive('projects'); return; }
    if (r.skipped) return;
    const c = buildCinema();
    const o = c.o;
    const W = window.innerWidth, H = window.innerHeight, aspect = W / H;
    // The merger is the heaviest scene: phones get their own resolution budget.
    const mRatio = coarse ? Math.min(ratio, weak ? 0.5 : 0.65) : ratio;
    o.renderer.setPixelRatio(mRatio);
    o.renderer.setSize(W, H, false);
    c.composer.setPixelRatio ? c.composer.setPixelRatio(mRatio) : null;
    c.composer.setSize(W, H);
    const bloomScale = coarse ? 0.35 : 0.5;
    c.bloom.resolution.set(Math.round(W * mRatio * bloomScale), Math.round(H * mRatio * bloomScale));
    c.camera.aspect = aspect;
    c.camera.updateProjectionMatrix();
    c.pMat.uniforms.uPx.value = mRatio;
    const st = c.spacetime.uniforms;
    c.reveal.uniforms.uR.value = 0;
    c.reveal.uniforms.uAspect.value = aspect;
    st.uAspect.value = aspect;
    st.uTc.value = T.tc; st.uT0.value = 0;
    st.uC.value = T.orbits > 0 ? (2 * Math.PI * T.orbits) / Math.pow(T.tc, 0.625) : 0;
    // Portrait screens: pull the camera back so the system fits the width.
    const fit = aspect < 1 ? 1 / Math.max(aspect, 0.42) * 0.75 : 1;
    c.pool.forEach((p) => { p.live = false; });
    c.stars.forEach((s) => { s.g.visible = T.orbits > 0; });
    [...c.plasma, c.hole, c.torus, c.kilo, c.flash].forEach((m) => { m.visible = false; });
    c.jets.forEach((j) => { j.g.visible = false; });

    if (window.cosmos) window.cosmos.pause(true);
    o.canvas.style.transitionDuration = '';
    o.canvas.classList.remove('leaving', 'behind');
    const ej = ejectaLayer();
    const ejCtx = ej.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    ej.width = Math.round(W * dpr); ej.height = Math.round(H * dpr);
    r.cleanups.push(() => {
      // free the big post-processing buffers; they are re-created on the next run
      [c.composer.renderTarget1, c.composer.renderTarget2].forEach((rt) => rt && rt.dispose());
      (c.bloom.renderTargetsHorizontal || []).concat(c.bloom.renderTargetsVertical || [], [c.bloom.renderTargetBright]).forEach((rt) => rt && rt.dispose());
      o.canvas.classList.remove('on', 'leaving', 'fadein');
      o.canvas.style.transitionDuration = '';
      ej.classList.remove('on');
      ejCtx.clearRect(0, 0, ej.width, ej.height);
      if (window.cosmos) window.cosmos.pause(false);
    });

    // --- Fly into a star: pick a real bright star from the background as it
    // is now, drift it to the centre while zooming, then the merger emerges.
    const zoomMs = version === 'repeat' ? 420 : version === '3s' ? 600 : 850;
    const snapW = Math.max(2, Math.round(W * Math.min(ratio, 1))), snapH = Math.max(2, Math.round(H * Math.min(ratio, 1)));
    const snapC = document.createElement('canvas');
    snapC.width = snapW; snapC.height = snapH;
    const sctx = snapC.getContext('2d');
    sctx.fillStyle = '#050714'; sctx.fillRect(0, 0, snapW, snapH);
    if (window.cosmos && window.cosmos.drawSpace) window.cosmos.drawSpace(sctx, snapW, snapH);
    const star = (window.cosmos && window.cosmos.randomStar && window.cosmos.randomStar()) || pickStar(snapC);
    const zoom = zoomPass();
    const snapTex = new THREE.CanvasTexture(snapC);
    snapTex.minFilter = THREE.LinearFilter; snapTex.generateMipmaps = false;
    const zu = zoom.material.uniforms;
    zu.tSnap.value = snapTex; zu.uAspect.value = aspect; zu.uStar.value.set(star.x, star.y);
    r.cleanups.push(() => snapTex.dispose());
    let zoomShown = false;
    const zoomed = await frames(r, zoomMs, (ms) => {
      const k = ms / zoomMs;
      const e = easeInCubic(k);
      zu.uZ.value = 1 + 38 * e;
      zu.uCur.value.set(lerp(star.x, 0.5, easeInOutCubic(k)), lerp(star.y, 0.5, easeInOutCubic(k)));
      zu.uBlur.value = smooth(0.1, 0.8, k);
      zu.uGlow.value = smooth(0.25, 1, k);
      o.renderer.setRenderTarget(null);
      o.renderer.render(zoom.scene, zoom.camera);
      if (!zoomShown) { zoomShown = true; o.canvas.classList.add('on', 'fadein'); }
    });
    if (!zoomed || r.skipped) return;

    const projV = new THREE.Vector3();
    let flights = null; // ejecta into the cards, built when the page is in place
    let placed = false, leaving = false, shown = false;
    const postAt = (t) => (t - T.tc) / T.post; // 0 at merger, 1 at the end of the show
    const shake = { x: 0, y: 0 };
    let lastT = 0;

    const ok = await frames(r, T.end * 1000, (ms, dtMs) => {
      const t = ms / 1000;
      const dt = Math.min(dtMs / 1000, 0.05) || 0.016;
      const p = postAt(t);
      const tau = Math.max(T.tc - t, 0);

      // --- Inspiral (chirp) ---
      if (T.orbits > 0 && t < T.tc + 0.02) {
        const sep = 2.05 + 4.4 * Math.pow(tau / T.tc, 0.25);
        const ph = -st.uC.value * Math.pow(tau, 0.625);
        const close = clamp01((5.2 - sep) / 3.1); // 0 far, 1 touching
        c.stars.forEach((s, i) => {
          const sgn = i ? -1 : 1;
          s.g.position.set(Math.cos(ph) * sep * 0.5 * sgn, 0, Math.sin(ph) * sep * 0.5 * sgn);
          // tidal stretching along the line to the companion
          s.body.rotation.set(0, -ph, 0);
          s.body.scale.set(1 + 0.55 * close * close, 1 - 0.18 * close, 1 - 0.18 * close);
          s.glow.scale.setScalar(4.6 + 2.6 * close);
          // tidal streams from the far side and the bridge
          if (close > 0.08) {
            const n = Math.round(close * (weak ? 160 : coarse ? 260 : 420) * dt + Math.random());
            for (let k = 0; k < n; k++) {
              const side = Math.random() < 0.5 ? 1 : -1;
              const ox = Math.cos(ph) * sgn * side * 1.1, oz = Math.sin(ph) * sgn * side * 1.1;
              const tv = 2.6 + close * 2.5;
              emit(c, 0, s.g.position.x + ox, (Math.random() - 0.5) * 0.25, s.g.position.z + oz,
                -Math.sin(ph) * sgn * tv + ox * 0.6, (Math.random() - 0.5) * 0.3, Math.cos(ph) * sgn * tv + oz * 0.6, 1.5, 2.6 + Math.random() * 1.6, 1);
            }
          }
        });
        c.nsMat.uniforms.uHeat.value = close;
        st.uWave.value = 0.75;
      }
      if (t >= T.tc + 0.02) c.stars.forEach((s) => { s.g.visible = false; });

      // --- Merger flash ---
      const fl = T.orbits > 0 || version === 'repeat' ? Math.exp(-Math.pow((t - T.tc) / (0.05 + 0.05 * (T.post / 1.85)), 2)) : 0;
      c.flash.visible = fl > 0.01;
      c.flash.scale.setScalar(3 + 20 * fl);
      c.flash.material.opacity = fl * 0.9;
      st.uExposure.value = 0.32 * fl;
      st.uFringe.value = 2.5 * fl + 0.6 * Math.exp(-Math.max(p, 0) * 6) * (p > 0 ? 1 : 0);
      c.bloom.strength = 0.85 + 1.8 * fl;

      // --- Remnant: hot plasma, then a black hole inside a torus ---
      if (p > -0.02) {
        const blob = smooth(-0.02, 0.08, p) * (1 - smooth(0.35, 0.8, p));
        c.plasma.forEach((m, i) => {
          m.visible = blob > 0.01;
          m.material.uniforms.uAlpha.value = blob * (i === 0 ? 0.75 : i === 1 ? 0.6 : 0.45);
          m.material.uniforms.uTemp.value = 0.82 - 0.5 * smooth(0, 0.6, p) - i * 0.14;
          m.material.uniforms.uTime.value = t;
          const grow = 0.6 + 1.1 * easeOutCubic(p / 0.5);
          m.scale.set(grow * (1.25 + i * 0.15), grow * 0.7, grow * (1.0 + i * 0.1));
          m.rotation.y = t * (0.9 - i * 0.25);
        });
        const bh = smoother(0.12, 0.32, p);
        c.hole.visible = bh > 0.01;
        c.hole.scale.setScalar(0.62 * bh);
        c.torus.visible = p > 0.08;
        c.torus.material.uniforms.uAlpha.value = smooth(0.08, 0.3, p) * (1 - 0.6 * smooth(0.8, 1.1, p));
        c.torus.material.uniforms.uTime.value = t;
        c.torus.rotation.z = t * 0.6;
        // the spiral debris arm, flung out just after contact
        if (p > 0 && p < 0.3) {
          const n = Math.round((weak ? 180 : coarse ? 300 : 480) * dt + Math.random());
          for (let k = 0; k < n; k++) {
            const a = t * 9 + (k % 2) * Math.PI + (Math.random() - 0.5) * 0.4;
            const v = 3 + Math.random() * 3;
            emit(c, 1, Math.cos(a) * 1.2, (Math.random() - 0.5) * 0.3, Math.sin(a) * 1.2,
              Math.cos(a) * v - Math.sin(a) * v * 0.9, (Math.random() - 0.5) * 0.4, Math.sin(a) * v + Math.cos(a) * v * 0.9, 1.6, 2.6, 0.75);
          }
        }
        // jets: a short gamma-ray burst along the poles
        const jet = smooth(0.08, 0.2, p) * (1 - smooth(0.55, 0.85, p));
        c.jetMat.uniforms.uAlpha.value = jet * 1.5;
        c.jetMat.uniforms.uTime.value = t;
        const jl = 1 + 9 * easeOutCubic((p - 0.08) / 0.45);
        c.jets.forEach((j) => {
          j.g.visible = jet > 0.01;
          j.cone.scale.set(0.5 + 0.5 * jl / 10, jl, 0.5 + 0.5 * jl / 10);
          j.lobe.position.y = jl * 0.98;
          j.lobe.scale.setScalar(2.2 + jl * 0.55);
          j.lobe.material.opacity = jet;
        });
        // kilonova: flattened shell, cooling from blue-white to red
        const kp = clamp01((p - 0.06) / 0.94);
        c.kilo.visible = kp > 0;
        const R = 1.2 + 7.5 * easeOutCubic(kp);
        c.kilo.scale.set(R, R * 0.62, R);
        c.kiloMat.uniforms.uTemp.value = 1 - smoother(0.12, 0.95, p);
        c.kiloMat.uniforms.uAlpha.value = 0.9 * smooth(0.12, 0.35, p) * (1 - 0.5 * smooth(0.6, 1.1, p));
        c.kiloMat.uniforms.uTime.value = t;
        if (kp > 0 && kp < 0.7) {
          const n = Math.round((weak ? 200 : coarse ? 320 : 520) * dt + Math.random());
          for (let k = 0; k < n; k++) {
            const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s2 = Math.sqrt(1 - u * u);
            const v = 5 + Math.random() * 5;
            emit(c, 2, 0, 0, 0, Math.cos(a) * s2 * v, u * v * 0.6, Math.sin(a) * s2 * v, 1.8, 2.0, 1);
          }
        }
      }
      st.uRing.value = p > 0 ? 1.4 * (1 - smooth(0.25, 0.7, p)) : 0;

      // --- Particles ---
      const kiloT = 1 - smoother(0.12, 0.95, p);
      const pos = c.pGeo.attributes.position.array, col = c.pGeo.attributes.color.array, size = c.pGeo.attributes.size.array;
      for (let i = 0; i < c.pool.length; i++) {
        const q = c.pool[i];
        if (!q.live) { size[i] = 0; continue; }
        q.age += dt;
        if (q.age > q.life) { q.live = false; size[i] = 0; continue; }
        q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
        if (q.kind === 0) { // tidal stream: curls with the orbit
          const sw = 1.2 * dt; const cx = q.x, cz = q.z;
          q.x = cx * Math.cos(sw) - cz * Math.sin(sw); q.z = cx * Math.sin(sw) + cz * Math.cos(sw);
        }
        const life = q.age / q.life, fade = (1 - life) * Math.min(1, q.age * 8);
        pos[i * 3] = q.x; pos[i * 3 + 1] = q.y; pos[i * 3 + 2] = q.z;
        let cr, cg, cb;
        if (q.kind === 0) { cr = 0.65; cg = 0.82; cb = 1.0; } else {
          const T2 = q.kind === 1 ? Math.max(0, q.heat - life * 0.6) : kiloT * (1 - life * 0.3);
          const hot = clamp01(T2);
          cr = 1.0; cg = lerp(0.25, 0.92, hot); cb = lerp(0.1, 0.95, hot * hot);
        }
        col[i * 3] = cr * fade; col[i * 3 + 1] = cg * fade; col[i * 3 + 2] = cb * fade;
        size[i] = q.size;
      }
      c.pGeo.attributes.position.needsUpdate = true;
      c.pGeo.attributes.color.needsUpdate = true;
      c.pGeo.attributes.size.needsUpdate = true;

      // --- Camera: slow orbit, push in to the merger, shake, pull back for the jets ---
      const az = 0.5 + t * 0.32;
      const elev = lerp(0.22, 0.42, smooth(0.1, 0.6, p));
      // continue the dolly from the fly-in: the binary starts as a point of light
      let dist = T.orbits > 0 ? lerp(34, 8.2, 1 - Math.pow(1 - clamp01(t / T.tc), 2.2)) : lerp(20, 9, easeOutCubic(t / 0.3));
      if (p > 0) dist = lerp(8.2, 15.5, easeInOutCubic(p / 0.9));
      dist *= fit;
      const imp = p > 0 ? Math.exp(-p * 7) : 0;
      shake.x = (Math.random() - 0.5) * 0.5 * imp; shake.y = (Math.random() - 0.5) * 0.5 * imp;
      c.camera.position.set(Math.cos(az) * Math.cos(elev) * dist, Math.sin(elev) * dist, Math.sin(az) * Math.cos(elev) * dist);
      c.camera.lookAt(shake.x, shake.y, 0);
      c.camera.fov = 55 - 6 * fl;
      c.camera.updateProjectionMatrix();

      // screen-space centre and black-hole radius for the post pass
      const v = projV.set(0, 0, 0).project(c.camera);
      st.uCenter.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5);
      st.uScale.value = 1 / (dist * Math.tan((c.camera.fov * Math.PI) / 360)) * 3.2;
      const holeR = c.hole.visible ? (c.hole.scale.x / (dist * Math.tan((c.camera.fov * Math.PI) / 360))) * 0.5 : 0;
      st.uHole.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, holeR);
      st.uTime.value = t;
      st.uWave.value = T.orbits > 0 && t < T.tc ? 0.75 : 0;
      c.sky.material.uniforms.uTime.value = t;
      c.sky.material.uniforms.uFade.value = smooth(0, 0.7, t); // nebula comes up after the fly-in
      c.nsMat.uniforms.uTime.value = t;
      c.plasma.forEach((m) => { m.material.uniforms.uTime.value = t; });

      c.composer.render(dt);
      if (!shown) {
        shown = true;
        o.canvas.classList.add('on', 'fadein');
      }
      // Behind the opaque scene: put the page at Projects and plan the ejecta.
      if (!placed && ms > 260) {
        placed = true;
        if (fromNav || Math.abs(sections.projects.getBoundingClientRect().top) > 4) arrive('projects');
        flights = [];
        const per = weak ? 12 : coarse ? 18 : 26;
        cards.forEach((card, ci) => {
          const b = card.getBoundingClientRect();
          if (b.bottom < -40 || b.top > H + 40) { flights.push({ card: ci, offscreen: true }); return; }
          const rgb = areaRGB[card.dataset.area] || '234,240,255';
          for (let k = 0; k < per; k++) {
            const a = Math.random() * Math.PI * 2, kick = (0.15 + Math.random() * 0.3) * Math.min(W, H);
            flights.push({ card: ci, rgb, x0: W / 2, y0: H / 2, x1: W / 2 + Math.cos(a) * kick, y1: H / 2 + Math.sin(a) * kick * 0.7,
              x2: b.left + 14 + Math.random() * Math.max(b.width - 28, 1), y2: b.top + 14 + Math.random() * Math.max(b.height - 28, 1),
              delay: Math.random() * 0.18 + ci * 0.05, size: 5 + Math.random() * 7 });
          }
        });
      }
      // Exit: the iris opens out of the explosion, the page shows through,
      // and the ejecta streak out through the opening into their cards.
      if (t >= T.settle && flights) {
        const span = T.end - T.settle;
        if (!leaving) {
          leaving = true;
          if (window.cosmos) window.cosmos.pause(false); // the live starfield is what shows through
          ej.classList.add('on');
        }
        const corner = Math.hypot(aspect / 2, 0.5);
        c.reveal.uniforms.uR.value = (corner + 0.3) * easeInOutCubic((t - T.settle) / (span * 0.8));
        c.reveal.uniforms.uTime.value = t;
        ejCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ejCtx.clearRect(0, 0, W, H);
        ejCtx.globalCompositeOperation = 'lighter';
        ejCtx.lineCap = 'round';
        const bez = (f, s) => {
          const k = easeInOutCubic(s), a1 = 1 - k;
          return [a1 * a1 * f.x0 + 2 * a1 * k * f.x1 + k * k * f.x2, a1 * a1 * f.y0 + 2 * a1 * k * f.y1 + k * k * f.y2];
        };
        flights.forEach((f) => {
          if (f.offscreen) { if (t >= T.settle + span * 0.55) revealCard(cards[f.card]); return; }
          const s = clamp01((t - T.settle + 0.08 - f.delay * span * 0.6) / (span * 0.6));
          if (s <= 0) return;
          const [x, y] = bez(f, s);
          const [tx, ty] = bez(f, Math.max(0, s - 0.09)); // comet tail
          const fade = Math.min(1, s * 5) * (1 - smooth(0.9, 1, s));
          const grad = ejCtx.createLinearGradient(tx, ty, x, y);
          grad.addColorStop(0, `rgba(${f.rgb},0)`);
          grad.addColorStop(1, `rgba(${f.rgb},${(0.85 * fade).toFixed(3)})`);
          ejCtx.strokeStyle = grad;
          ejCtx.lineWidth = f.size * (0.55 - 0.25 * s);
          ejCtx.beginPath(); ejCtx.moveTo(tx, ty); ejCtx.lineTo(x, y); ejCtx.stroke();
          const sz = f.size * (1.25 - 0.55 * s);
          ejCtx.globalAlpha = fade;
          ejCtx.drawImage(dotSprite(f.rgb), x - sz, y - sz, sz * 2, sz * 2);
          ejCtx.globalAlpha = 1;
          if (s > 0.9) revealCard(cards[f.card]);
        });
      }
      lastT = t;
    });
    void lastT;
    if (r.skipped) return;
    revealAll();
    endRun(r);
    void ok;
  }

  // Cards wait, hidden, until the merger delivers them. Without WebGL or
  // with reduced motion they just fade in.
  let mergerDone = false;
  const mergerMode = reduceMotion.matches || !webgl ? 'fade' : 'merger';
  function mergerVersion() {
    let seen = false;
    try { seen = sessionStorage.getItem('cosmos-merger') === '1'; sessionStorage.setItem('cosmos-merger', '1'); } catch (e) { /* private mode */ }
    return seen ? 'repeat' : MERGER_LENGTH;
  }
  function goProjects() {
    mergerDone = true;
    if (mergerMode === 'fade') { revealAll(); fadeTo('projects'); return; }
    playMerger(mergerVersion(), true);
  }
  if (projectList && cards.length) {
    projectList.classList.add(mergerMode === 'fade' ? 'nsm-fade' : 'nsm-pending');
    // On scroll: starts when the cards cross the middle of the screen, from above or below.
    const tryMerger = () => {
      if (mergerDone || run) return;
      const box = projectList.getBoundingClientRect(), h = window.innerHeight;
      if (box.top > h * 0.6 || box.bottom < h * 0.4) return;
      mergerDone = true;
      window.removeEventListener('scroll', onScroll);
      if (mergerMode === 'fade') { revealAll(); return; }
      playMerger(mergerVersion(), false);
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
      if (name === 'projects') { goProjects(); return; } // has its own fade fallback
      if (reduceMotion.matches || !webgl) { pending = null; fadeTo(name); return; }
      if (name === 'about') goAbout();
      else if (name === 'experience') goExperience();
      else goWarp(name);
    };
  }
  // Every in-page link to a section gets that section's transition.
  ['home', 'about', 'projects', 'experience', 'contact'].forEach((name) => {
    document.querySelectorAll(`a[href="#${name}"]`).forEach((a) => {
      a.dataset.fx = name;
      a.addEventListener('click', onClick(name));
    });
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
      if (cache && sameKey(cache.key)) return;
      const key = { y: window.scrollY, w: window.innerWidth, h: window.innerHeight, v: domVersion };
      pending = { promise: capturePage(), key };
      pending.promise.catch(() => { pending = null; });
    });
  });

  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && run) skip(); });
  document.addEventListener('pointerdown', (e) => {
    if (run && !e.target.closest('a[data-fx], .fx-skip')) skip();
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
        if (!coarse) { const cm = buildCinema(); o.renderer.compile(cm.scene, cm.camera); }
      } catch (e) { /* falls back to a fade on click */ }
    }).catch(() => {});
  };
  // After the page has painted and settled.
  window.addEventListener('load', () => setTimeout(() => whenIdle(warm, { timeout: 4000 }), 3500));
  // Phones: build the merger scene when the menu is opened, before a link is tapped.
  const menuToggle = document.querySelector('.menu-toggle');
  if (menuToggle) menuToggle.addEventListener('click', () => {
    if (reduceMotion.matches || !webgl) return;
    threeReady().then(() => { try { const cm = buildCinema(); ov.renderer.compile(cm.scene, cm.camera); } catch (e) { /* built on first use */ } }).catch(() => {});
  }, { once: true });
  // A real change of size (rotation, window resize) mid-transition: finish it.
  let lastWidth = window.innerWidth;
  window.addEventListener('resize', () => {
    if (window.innerWidth !== lastWidth && run) skip();
    lastWidth = window.innerWidth;
  });
})();
