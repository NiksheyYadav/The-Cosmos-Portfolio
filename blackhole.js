// ---------------------------------------------------------------
// "About" transition: a black hole forms, lenses the page, swallows
// it from the inside out, drops you through a dark tunnel and a white
// hole throws you out at the About section.
//
// How it works: the visible page (starfield + DOM) is captured into one
// texture, then a single full-screen Three.js shader distorts it.
// Lensing uses the thin-lens Schwarzschild deflection (beta = theta -
// thetaE^2 / theta) plus a log term that diverges at the photon sphere,
// so the bright ring and the mirrored images come from the formula, not
// from a painted circle. The shadow radius is sqrt(27)/2 * rs.
//
// Skip: click anywhere or press Esc. Reduced motion: a plain fade.
// ---------------------------------------------------------------
(() => {
  const TIMELINE = { form: 650, swallow: 1950, tunnel: 2450, flash: 2620, end: 3150 };
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const cores = navigator.hardwareConcurrency || 4;
  const memory = navigator.deviceMemory || 4;
  const weak = cores <= 4 || memory <= 3;
  // Snapshot and render resolution: lower on phones and weak hardware.
  const quality = weak ? 0.6 : coarse ? 0.85 : Math.min(window.devicePixelRatio || 1, 1.5);

  const about = document.getElementById('about');
  const aboutTitle = document.getElementById('about-title');
  if (!about) return;

  // ---- html2canvas: self-hosted, fetched once the page is idle ----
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
  const whenIdle = window.requestIdleCallback || ((fn) => setTimeout(fn, 2000));
  // Fetch the capture library and compile the shader ahead of time, so the
  // click only has to take the snapshot.
  const preload = (compile = true) => {
    loadCapture().catch(() => {});
    if (!compile) return;
    if (!reduceMotion.matches && canUseWebGL()) {
      try { const o = setupOverlay(); o.renderer.compile(o.scene, o.camera); } catch (e) { /* falls back to a fade on click */ }
    }
  };


  function canUseWebGL() {
    if (typeof THREE === 'undefined') return false;
    try {
      const c = document.createElement('canvas');
      return !!(c.getContext('webgl') || c.getContext('experimental-webgl'));
    } catch (e) { return false; }
  }

  // ---- Shader ----
  const vertexShader = `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
  `;
  const fragmentShader = `
    precision highp float;
    uniform sampler2D uTex;
    uniform vec2 uAspect;
    uniform vec2 uCenter;
    uniform float uTime, uMass, uRs, uFront, uSwirl, uGlow, uTunnel, uFlash;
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

      // White hole: light floods out from the centre.
      if (uFlash > 0.0) col = mix(col, vec3(0.97, 0.98, 1.0), 1.0 - smoothstep(uFlash - 0.25, uFlash, r));

      gl_FragColor = vec4(col, 1.0);
    }
  `;

  // ---- Overlay setup (created on first use) ----
  let gl = null; // { renderer, scene, camera, material, canvas }
  function setupOverlay() {
    if (gl) return gl;
    const canvas = document.createElement('canvas');
    canvas.className = 'bh-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.setAttribute('data-html2canvas-ignore', '');
    document.body.appendChild(canvas);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const material = new THREE.ShaderMaterial({
      vertexShader, fragmentShader, depthTest: false, depthWrite: false,
      uniforms: {
        uTex: { value: null }, uAspect: { value: new THREE.Vector2(1, 1) }, uCenter: { value: new THREE.Vector2(0.5, 0.5) },
        uTime: { value: 0 }, uMass: { value: 0 }, uRs: { value: 0 }, uFront: { value: 0 },
        uSwirl: { value: 0 }, uGlow: { value: 0 }, uTunnel: { value: 0 }, uFlash: { value: 0 },
      },
    });
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material));
    gl = { renderer, scene, camera, material, canvas };
    return gl;
  }

  // ---- Capture the visible page into one canvas ----
  async function capturePage() {
    await loadCapture();
    const w = window.innerWidth, h = window.innerHeight;
    const out = document.createElement('canvas');
    out.width = Math.round(w * quality);
    out.height = Math.round(h * quality);
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#050714';
    ctx.fillRect(0, 0, out.width, out.height);
    if (window.cosmos) window.cosmos.drawSpace(ctx, out.width, out.height);
    const dom = await window.html2canvas(document.body, {
      backgroundColor: null, scale: quality, logging: false,
      x: window.scrollX, y: window.scrollY, width: w, height: h,
      // Skip sections below the screen: they can't be seen and cost most of the time.
      ignoreElements: (el) => el.matches('main > section, .footer') && el.getBoundingClientRect().top > h,
      onclone: (doc) => {
        doc.documentElement.style.background = 'transparent';
        doc.body.style.background = 'transparent';
      },
    });
    ctx.drawImage(dom, 0, 0, out.width, out.height);
    return out;
  }

  // ---- Timeline ----
  const clamp01 = (x) => Math.min(1, Math.max(0, x));
  const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

  function uniformsAt(ms, u, corner) {
    const T = TIMELINE;
    const form = smooth(0, T.form, ms);
    const swallow = clamp01((ms - T.form) / (T.swallow - T.form));
    const fall = smooth(T.swallow - 120, T.tunnel - 150, ms);
    u.uTime.value = ms / 1000;
    // (a) a small dark point appears and starts bending the page around it
    u.uMass.value = 0.13 * form + 0.1 * swallow;
    // the horizon grows a little while feeding, then swallows the screen
    u.uRs.value = 0.004 + 0.022 * form + 0.03 * swallow + fall * (corner / 2.598) * 1.3;
    // (b) infall front: slow at first, then everything goes
    u.uFront.value = corner * 1.35 * Math.pow(swallow, 2.1);
    u.uSwirl.value = 7.5 * Math.pow(swallow, 1.4);
    u.uGlow.value = 0.9 * swallow * (1 - fall);
    // (c) the tunnel
    u.uTunnel.value = smooth(T.swallow, T.swallow + 120, ms) * (1 - smooth(T.flash - 40, T.flash + 60, ms));
    // (d) white hole
    u.uFlash.value = ms < T.tunnel ? 0 : (corner + 0.35) * smooth(T.tunnel, T.flash, ms);
  }

  // ---- Run ----
  let running = null; // { finish }

  function arrive() {
    // Push first, so the entry we leave keeps the scroll position it had.
    if (location.hash !== '#about') history.pushState({ bhAbout: true }, '', '#about');
    about.scrollIntoView({ behavior: 'instant', block: 'start' });
    aboutTitle.focus({ preventScroll: true });
  }
  // Back and Forward: return to where the click happened, or to About again.
  window.addEventListener('popstate', (e) => {
    const st = e.state || {};
    if (typeof st.bhY === 'number') window.scrollTo({ top: st.bhY, behavior: 'instant' });
    else if (st.bhAbout) about.scrollIntoView({ behavior: 'instant', block: 'start' });
  });

  function settle() {
    const panel = about.querySelector('.panel') || about;
    panel.classList.remove('bh-arrive');
    void panel.offsetWidth; // restart the animation
    panel.classList.add('bh-arrive');
    panel.addEventListener('animationend', () => panel.classList.remove('bh-arrive'), { once: true });
  }

  function fadeTo() {
    // Reduced motion or no WebGL: a short cross-fade, nothing moves.
    document.documentElement.classList.add('bh-fading');
    setTimeout(() => {
      arrive();
      document.documentElement.classList.remove('bh-fading');
    }, 220);
  }

  async function blackHoleTo() {
    const root = document.documentElement;
    const clickedAt = performance.now();
    let skipped = false;
    let finished = false;
    let jumped = false;
    let raf = 0;
    let texture = null;
    const seed = document.createElement('div');
    seed.className = 'bh-seed';
    seed.setAttribute('aria-hidden', 'true');
    seed.setAttribute('data-html2canvas-ignore', '');
    document.body.appendChild(seed);
    root.classList.add('bh-running');

    function cleanup() {
      cancelAnimationFrame(raf);
      seed.remove();
      if (gl) { gl.canvas.classList.remove('on', 'leaving'); }
      if (texture) { texture.dispose(); texture = null; }
      root.classList.remove('bh-running');
      if (window.cosmos) window.cosmos.pause(false);
      running = null;
    }
    function finish() {
      if (finished) return;
      finished = true;
      cleanup();
      if (!jumped) { arrive(); settle(); }
    }
    running = { finish: () => { skipped = true; finish(); } };

    try {
      // Let the menu close and the seed paint before taking the snapshot.
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      if (skipped) return;
      const snap = await capturePage();
      if (skipped) return;
      const o = setupOverlay();
      texture = new THREE.CanvasTexture(snap);
      texture.minFilter = THREE.LinearFilter;
      texture.generateMipmaps = false;
      o.material.uniforms.uTex.value = texture;
    } catch (e) {
      if (!skipped) { cleanup(); fadeTo(); }
      return;
    }

    const o = gl;
    const w = window.innerWidth, h = window.innerHeight;
    const aspect = w / h;
    const corner = Math.hypot(aspect / 2, 0.5);
    let ratio = quality;
    o.renderer.setPixelRatio(ratio);
    o.renderer.setSize(w, h, false);
    o.material.uniforms.uAspect.value.set(aspect, 1);
    if (window.cosmos) window.cosmos.pause(true);
    o.canvas.classList.add('on');
    seed.classList.add('gone');

    // The seed point covered the capture; start the formation that far in
    // so the whole thing still lasts about three seconds.
    const headStart = Math.min(performance.now() - clickedAt, TIMELINE.form - 200);
    let start = null, last = 0, frames = 0, slowFrames = 0, leaving = false;
    const tick = (now) => {
      if (finished) return;
      if (start === null) { start = now - headStart; last = now; }
      const ms = now - start;
      // Adapt: if the first frames are slow, drop the resolution once.
      const dt = now - last; last = now;
      if (frames > 2 && frames < 16 && dt > 24) slowFrames++;
      frames++;
      if (slowFrames >= 5 && ratio > 0.45) { ratio *= 0.65; o.renderer.setPixelRatio(ratio); o.renderer.setSize(w, h, false); slowFrames = -99; }

      uniformsAt(ms, o.material.uniforms, corner);
      o.renderer.render(o.scene, o.camera);

      if (!jumped && ms >= TIMELINE.flash) {
        // Behind the white flash: move to About and let it settle in.
        jumped = true;
        arrive();
        settle();
      }
      if (!leaving && ms >= TIMELINE.flash + 60) { leaving = true; o.canvas.classList.add('leaving'); }
      if (ms >= TIMELINE.end) {
        finished = true;
        cleanup();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }

  function go(e) {
    if (e.defaultPrevented || e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (running) { running.finish(); return; } // second click skips
    // Remember the scroll position so Back returns here.
    history.replaceState({ ...(history.state || {}), bhY: window.scrollY }, '');
    if (reduceMotion.matches || !canUseWebGL()) { fadeTo(); return; }
    blackHoleTo();
  }

  document.querySelectorAll('a[href="#about"]').forEach((a) => a.addEventListener('click', go));
  // Skip with Esc or a click anywhere while it runs.
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && running) running.finish(); });
  document.addEventListener('pointerdown', (e) => {
    if (running && !e.target.closest('a[href="#about"]')) running.finish();
  }, true);
  window.addEventListener('wheel', (e) => { if (running) e.preventDefault(); }, { passive: false });
  window.addEventListener('touchmove', (e) => { if (running) e.preventDefault(); }, { passive: false });
  // Phones only build the second WebGL context once the menu is touched.
  window.addEventListener('load', () => whenIdle(() => preload(!coarse), { timeout: 3000 }));
  document.querySelectorAll('a[href="#about"], .menu-toggle').forEach((el) => {
    el.addEventListener('pointerenter', () => preload(), { once: true });
    el.addEventListener('focus', () => preload(), { once: true });
  });
})();
