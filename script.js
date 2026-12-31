// ---------------------------------------------------------------
// Resume link: change this one line to point every Resume button
// at a new file or URL (or just replace the PDF at this path).
// ---------------------------------------------------------------
const RESUME_URL = 'assets/Nikshey_Yadav_Resume.pdf';

document.querySelectorAll('[data-resume]').forEach((a) => { a.href = RESUME_URL; });

// ---------------------------------------------------------------
// Coffee buttons (Contact and footer): paste the full address of the
// payment page here. Any provider works; amounts are chosen on that
// page. While this is empty, the buttons stay hidden.
// ---------------------------------------------------------------
const COFFEE_URL = 'https://github.com/sponsors/NiksheyYadav?frequency=one-time';

if (COFFEE_URL) {
  document.querySelectorAll('[data-coffee]').forEach((el) => {
    el.querySelector('a').href = COFFEE_URL;
    el.hidden = false;
  });
}

// ---------------------------------------------------------------
// Project links: a card whose key is listed here sends its button to
// the project's own nikshey.xyz domain (data-domain). Add a key when
// that domain goes live.
// Keys: neuroscan, biomarkly, clipr, echocue, auditpilot, atlas,
//       linalgkit, mediverse
// ---------------------------------------------------------------
const LIVE_PROJECT_DOMAINS = ['neuroscan', 'biomarkly', 'clipr', 'echocue', 'auditpilot', 'atlas', 'linalgkit', 'mediverse'];

document.querySelectorAll('.project.product').forEach((card) => {
  if (!LIVE_PROJECT_DOMAINS.includes(card.dataset.key)) return;
  const btn = card.querySelector('.try[data-domain]');
  if (!btn) return;
  btn.href = btn.dataset.domain;
  const name = btn.querySelector('.sr-only');
  btn.textContent = btn.dataset.label || 'Try it';
  if (name) btn.appendChild(name);
  const host = card.querySelector('.try-host');
  if (host) host.textContent = new URL(btn.dataset.domain).host;
});
document.getElementById('year').textContent = new Date().getFullYear();

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------------- First-visit intro ----------------
// About 1.2 s: the stars fade in, the name types itself in, then the rest
// of the hero. Nothing blocks: the page is all there underneath. A small
// inline script in <head> adds .intro only on a first visit without reduced
// motion. Skip with the button, Esc or a click.
(function intro() {
  const root = document.documentElement;
  if (!root.classList.contains('intro')) return;
  try { localStorage.setItem('cosmos-intro', '1'); } catch (e) { /* private mode */ }
  const name = document.querySelector('.hero-name');
  const original = [];
  let i = 0;
  name.querySelectorAll('span').forEach((part) => {
    original.push([part, part.textContent]);
    part.textContent = '';
    [...original[original.length - 1][1]].forEach((ch) => {
      const c = document.createElement('span');
      c.className = 'ch';
      c.textContent = ch;
      c.style.setProperty('--i', i++);
      part.appendChild(c);
    });
  });
  name.classList.add('typing');
  const skipBtn = document.createElement('button');
  skipBtn.type = 'button';
  skipBtn.className = 'fx-skip on';
  skipBtn.textContent = 'Skip intro';
  document.body.appendChild(skipBtn);

  let done = false;
  function end() {
    if (done) return;
    done = true;
    original.forEach(([part, text]) => { part.textContent = text; });
    name.classList.remove('typing');
    root.classList.remove('intro');
    skipBtn.remove();
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('pointerdown', end, true);
  }
  const onKey = (e) => { if (e.key === 'Escape') end(); };
  skipBtn.addEventListener('click', end);
  document.addEventListener('keydown', onKey);
  document.addEventListener('pointerdown', end, true);
  setTimeout(end, 1300);
})();
const isSmall = () => window.innerWidth < 760;
const coarsePointer = window.matchMedia('(pointer: coarse)').matches;

// ---------------- Navigation ----------------
const menuBtn = document.querySelector('.menu-toggle');
const navLinks = document.getElementById('nav-links');
function setMenu(open) {
  menuBtn.setAttribute('aria-expanded', String(open));
  menuBtn.querySelector('.sr-only').textContent = open ? 'Close menu' : 'Open menu';
  navLinks.classList.toggle('open', open);
}
menuBtn.addEventListener('click', () => setMenu(menuBtn.getAttribute('aria-expanded') !== 'true'));
navLinks.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });

// Give the bar a solid background once the page scrolls under it.
const topbar = document.querySelector('.topbar');
const setBar = () => topbar.classList.toggle('scrolled', window.scrollY > 40);
window.addEventListener('scroll', setBar, { passive: true });
setBar();

// Mark the nav link for the section in view.
const sectionLinks = [...navLinks.querySelectorAll('a[href^="#"]')];
const observer = new IntersectionObserver((entries) => {
  entries.forEach((entry) => {
    if (!entry.isIntersecting) return;
    sectionLinks.forEach((l) => {
      if (l.getAttribute('href') === '#' + entry.target.id) l.setAttribute('aria-current', 'true');
      else l.removeAttribute('aria-current');
    });
  });
}, { rootMargin: '-45% 0px -50% 0px' });
document.querySelectorAll('main section[id]').forEach((s) => observer.observe(s));

// Soft glow that follows the mouse (desktop only, the normal cursor stays).
const glow = document.querySelector('.cursor-glow');
if (!coarsePointer && !reduceMotion) {
  document.addEventListener('pointermove', (e) => {
    document.body.classList.add('pointer-in');
    glow.style.transform = `translate(${e.clientX - 170}px, ${e.clientY - 170}px)`;
  }, { passive: true });
  document.addEventListener('pointerleave', () => document.body.classList.remove('pointer-in'));
  glow.style.left = '0'; glow.style.top = '0';
}

// ---------------- Section signatures ----------------
// The skills list draws its constellation and the contact beacon pulses
// while it is on screen. (Projects: see the merger in transitions.js.)
if (!reduceMotion && 'IntersectionObserver' in window) {
  const beacon = document.querySelector('.beacon');
  if (beacon) {
    new IntersectionObserver(([entry]) => beacon.classList.toggle('live', entry.isIntersecting)).observe(beacon);
  }
}

const skills = document.querySelector('.skills');
if (skills) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'constellation');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(NS, 'path');
  svg.appendChild(path);
  skills.prepend(svg);
  const drawConstellation = () => {
    const box = skills.getBoundingClientRect();
    const pts = [...skills.querySelectorAll('.skill-groups li')].map((li) => {
      const r = li.getBoundingClientRect();
      const dot = getComputedStyle(li, '::before');
      return [r.left - box.left + parseFloat(dot.left) + 3.5, r.top - box.top + parseFloat(dot.top) + 3.5];
    });
    // If the dot positions can't be read yet (styles still loading), draw nothing;
    // it is redrawn when fonts finish loading and on resize.
    if (!pts.length || pts.some((p) => !Number.isFinite(p[0]) || !Number.isFinite(p[1]))) return;
    svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
    path.setAttribute('d', pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' '));
    const len = path.getTotalLength();
    path.style.strokeDasharray = len;
    if (!skills.classList.contains('lit')) path.style.strokeDashoffset = len;
  };
  drawConstellation();
  let resizeTimer;
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(drawConstellation, 150); });
  document.fonts && document.fonts.ready.then(drawConstellation);
  const light = () => { skills.classList.add('lit'); path.style.strokeDashoffset = 0; };
  if (reduceMotion || !('IntersectionObserver' in window)) light();
  else {
    const so = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { light(); so.disconnect(); } }, { threshold: 0.35 });
    so.observe(skills);
  }
}

// ---------------- 3D space ----------------
let scene, camera, renderer, composer, bloomPass, clock;
let shape, tesseract, torus, particles, galaxyGroup;
let shootingStars = [];
let mouseX = 0, mouseY = 0, targetX = 0, targetY = 0;
let scrollProgress = 0, scrollEase = 0;
let pulseScale = 1;
let introStart = null;

const tesseractVerts = [];
for (let i = 0; i < 16; i++) {
  tesseractVerts.push([(i & 1) ? 0.5 : -0.5, (i & 2) ? 0.5 : -0.5, (i & 4) ? 0.5 : -0.5, (i & 8) ? 0.5 : -0.5]);
}
const tesseractEdges = [];
for (let i = 0; i < 16; i++) {
  for (let j = i + 1; j < 16; j++) {
    const d = i ^ j;
    if ((d & (d - 1)) === 0) tesseractEdges.push(i, j);
  }
}
const tesseractPositions = new Float32Array(tesseractEdges.length * 3);

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl') || c.getContext('experimental-webgl')));
  } catch (e) { return false; }
}

function layoutShape() {
  // Wide screens: the shape sits to the right of the name. Phones and
  // portrait tablets: above the text, where the hero leaves room for it.
  const w = window.innerWidth, h = window.innerHeight;
  const portrait = h > w * 1.05;
  if (isSmall()) shape.userData.home = { x: 0.4, y: 2.5, s: 0.55 };
  else if (portrait && w < 1100) shape.userData.home = { x: 0.9, y: 2.75, s: 0.62 };
  else if (w < 1200) shape.userData.home = { x: 3.5, y: 0.5, s: 0.72 };
  else shape.userData.home = { x: 3.4, y: 0.2, s: 1 };
}

function initSpace() {
  if (typeof THREE === 'undefined' || !webglAvailable()) {
    document.documentElement.classList.add('no-webgl');
    return false;
  }
  clock = new THREE.Clock();
  const container = document.getElementById('space');
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 1000);
  camera.position.z = 6;

  renderer = new THREE.WebGLRenderer({ alpha: true, antialias: !coarsePointer, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, coarsePointer ? 1.25 : 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight);
  container.appendChild(renderer.domElement);

  shape = new THREE.Mesh(
    new THREE.IcosahedronGeometry(2, 0),
    new THREE.MeshBasicMaterial({ color: 0x5ef0ff, wireframe: true })
  );
  scene.add(shape);
  layoutShape();

  const tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.BufferAttribute(tesseractPositions, 3));
  tesseract = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ color: 0xff5fd2 }));
  scene.add(tesseract);

  torus = new THREE.Mesh(
    new THREE.TorusGeometry(0.4, 0.1, 16, 80),
    new THREE.MeshBasicMaterial({ color: 0xffc56b, wireframe: true })
  );
  scene.add(torus);

  const count = coarsePointer ? 2500 : 5000;
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count * 3; i++) pos[i] = (Math.random() - 0.5) * 28;
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  particles = new THREE.Points(pg, new THREE.PointsMaterial({ size: 0.016, color: 0xffffff, transparent: true, opacity: 0.65 }));
  scene.add(particles);

  addNebula();

  galaxyGroup = new THREE.Group();
  scene.add(galaxyGroup);
  const galaxies = coarsePointer ? 12 : 24;
  for (let i = 0; i < galaxies; i++) addGalaxy();

  composer = new THREE.EffectComposer(renderer);
  composer.addPass(new THREE.RenderPass(scene, camera));
  bloomPass = new THREE.UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 1.3, 0.5, 0);
  composer.addPass(bloomPass);
  composer.setSize(window.innerWidth, window.innerHeight);

  window.addEventListener('resize', onResize);
  document.addEventListener('pointermove', (e) => {
    targetX = (e.clientX / window.innerWidth - 0.5) * 2;
    targetY = (e.clientY / window.innerHeight - 0.5) * 2;
  }, { passive: true });
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  if (!reduceMotion) setInterval(addShootingStar, 14000);
  return true;
}

// Soft nebula clouds far behind everything. Their colour follows the section
// in view, the same palette the transitions use, so the whole page reads as
// one continuous piece of space.
const nebulaPalette = [
  [0.35, 0.3, 0.95], // home: violet-blue
  [0.25, 0.85, 1.0], // about: cyan
  [1.0, 0.35, 0.8],  // projects: magenta
  [0.35, 0.55, 1.0], // experience: blue
  [1.0, 0.72, 0.35], // contact: amber
];
let nebula = [];
function nebulaTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d');
  for (let i = 0; i < 26; i++) {
    const px = 128 + (Math.random() - 0.5) * 140, py = 128 + (Math.random() - 0.5) * 140, r = 30 + Math.random() * 70;
    const g = x.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, 'rgba(255,255,255,0.18)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  }
  const fade = x.createRadialGradient(128, 128, 60, 128, 128, 128);
  fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(1, 'rgba(0,0,0,1)');
  x.globalCompositeOperation = 'destination-out';
  x.fillStyle = fade; x.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}
function addNebula() {
  const count = coarsePointer ? 3 : 5;
  for (let i = 0; i < count; i++) {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({
      map: nebulaTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.16,
    }));
    m.position.set((Math.random() - 0.5) * 50, (Math.random() - 0.5) * 30, -30 - Math.random() * 30);
    m.scale.setScalar(26 + Math.random() * 22);
    m.userData.offset = i * 0.13;
    scene.add(m);
    nebula.push(m);
  }
}
function nebulaColour(progress, target) {
  const f = Math.min(Math.max(progress, 0), 0.9999) * (nebulaPalette.length - 1);
  const i = Math.floor(f), k = f - i;
  const a = nebulaPalette[i], b = nebulaPalette[i + 1];
  target.setRGB(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);
}

function addGalaxy() {
  const n = Math.floor(Math.random() * 400 + 200);
  const radius = Math.random() * 0.8 + 0.4;
  const positions = new Float32Array(n * 3);
  const colors = new Float32Array(n * 3);
  const core = new THREE.Color(0xfff8e7);
  const edge = new THREE.Color().setHSL(Math.random(), 0.8, 0.55);
  for (let i = 0; i < n; i++) {
    const r = Math.pow(Math.random(), 2) * radius;
    const a = Math.random() * Math.PI * 2;
    positions[i * 3] = Math.cos(a) * r;
    positions[i * 3 + 1] = (Math.random() - 0.5) * r * 0.3;
    positions[i * 3 + 2] = Math.sin(a) * r;
    const c = core.clone().lerp(edge, r / radius);
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const galaxy = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.015, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true }));
  galaxy.position.set((Math.random() - 0.5) * 250, (Math.random() - 0.5) * 150, (Math.random() - 0.5) * 250 - 180);
  galaxy.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
  galaxy.userData.spin = (Math.random() - 0.5) * 0.004;
  galaxyGroup.add(galaxy);
}

function addShootingStar() {
  if (document.hidden) return;
  const star = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  star.scale.set(30, 1, 1);
  star.position.set((Math.random() - 0.2) * 20, Math.random() * 5 + 5, (Math.random() - 0.5) * 6);
  star.userData.v = new THREE.Vector3(-0.12 - Math.random() * 0.1, -0.06 - Math.random() * 0.04, 0);
  star.lookAt(star.position.clone().add(star.userData.v));
  scene.add(star);
  shootingStars.push(star);
  setTimeout(() => {
    scene.remove(star);
    star.geometry.dispose(); star.material.dispose();
    shootingStars = shootingStars.filter((s) => s !== star);
  }, 6000);
}

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  layoutShape();
}

function onScroll() {
  const max = document.documentElement.scrollHeight - window.innerHeight;
  scrollProgress = max > 0 ? window.scrollY / max : 0;
}

function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }

function projectTesseract(t) {
  const a = t * 1.1, b = t * 1.3;
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
  const projected = tesseractVerts.map(([x, y, z, w]) => {
    const x1 = x * ca - w * sa;
    const w1 = x * sa + w * ca;
    const y1 = y * cb - z * sb;
    const z1 = y * sb + z * cb;
    const k = Math.max(-1000, Math.min(1000, 1 / (2 - w1)));
    return [x1 * k, y1 * k, z1 * k];
  });
  for (let i = 0; i < tesseractEdges.length; i++) {
    const p = projected[tesseractEdges[i]];
    tesseractPositions[i * 3] = p[0];
    tesseractPositions[i * 3 + 1] = p[1];
    tesseractPositions[i * 3 + 2] = p[2];
  }
  tesseract.geometry.attributes.position.needsUpdate = true;
}

function render() {
  const t = reduceMotion ? 0 : clock.getElapsedTime();
  const speed = reduceMotion ? 0 : 1;

  mouseX += (targetX - mouseX) * 0.04;
  mouseY += (targetY - mouseY) * 0.04;
  scrollEase += (scrollProgress - scrollEase) * 0.08;

  // One orchestrated intro: the shape grows out of the dark once, on load.
  if (introStart === null) introStart = performance.now();
  const intro = reduceMotion ? 1 : easeOutCubic(Math.min(1, (performance.now() - introStart) / 1800));

  // Scrolling pulls the camera through the field and lifts the shape away,
  // so the projects and timeline read against quieter space.
  const home = shape.userData.home;
  shape.position.x = home.x + mouseX * 0.25;
  shape.position.y = home.y - mouseY * 0.2 + scrollEase * 7;
  shape.rotation.x += 0.0025 * speed + mouseY * 0.002;
  shape.rotation.y += 0.003 * speed + mouseX * 0.002;
  const s = home.s * intro * pulseScale;
  shape.scale.set(s, s, s);
  camera.position.z = 6 - scrollEase * 3.5;

  projectTesseract(t * 0.5);
  tesseract.position.set(home.x + Math.cos(t * 0.3) * 3.6, home.y + Math.sin(t * 0.5) + scrollEase * 6, Math.sin(t * 0.2) * 3.6);
  tesseract.scale.setScalar(home.s * intro);

  const ta = t * 0.4;
  torus.position.set(home.x + Math.cos(ta) * 4, home.y + Math.sin(ta * 1.5) * 1.6 + scrollEase * 6.5, Math.sin(ta * 0.8) * 4);
  torus.rotation.x += 0.01 * speed;
  torus.rotation.y += 0.02 * speed;
  torus.scale.setScalar(home.s * intro);

  particles.rotation.y = -mouseX * 0.08 + t * 0.006 + scrollEase * 0.6;
  particles.rotation.x = -mouseY * 0.08 + t * 0.002;
  nebula.forEach((m) => {
    nebulaColour(scrollEase + m.userData.offset * 0.5 - 0.05, m.material.color);
    m.material.rotation = t * 0.01 + m.userData.offset * 10;
  });
  galaxyGroup.rotation.y = -mouseX * 0.03 + t * 0.004;
  galaxyGroup.rotation.x = -mouseY * 0.03 + t * 0.002;
  galaxyGroup.children.forEach((g) => { g.rotation.z += g.userData.spin * speed; });

  if (pulseOn && analyser) {
    analyser.getByteFrequencyData(freqData);
    const bass = (freqData[0] + freqData[1] + freqData[2] + freqData[3]) / 4;
    pulseScale += (1 + (bass / 255) * 0.35 - pulseScale) * 0.12;
  } else {
    pulseScale += (1 - pulseScale) * 0.1;
  }

  shootingStars.forEach((star) => star.position.add(star.userData.v));
  composer.render();
}

let spacePaused = false;
let firstFrame = true;
// Phones and weak devices: the background moves slowly, 30 fps is plenty.
const halfRate = coarsePointer || (navigator.hardwareConcurrency || 4) <= 4;
let skipFrame = false;
function loop() {
  requestAnimationFrame(loop);
  if (halfRate && (skipFrame = !skipFrame)) return;
  if (!document.hidden && !spacePaused) {
    render();
    if (firstFrame) { firstFrame = false; document.getElementById('space').classList.add('on'); }
  }
}

// Hooks for the black hole transition (blackhole.js): it pauses the
// background while it runs and borrows a frame of it for its snapshot.
window.cosmos = {
  three: null, // set below: resolves when Three.js has loaded
  pause(on) { spacePaused = on; },
  // A random star of the background, as a point on screen (0..1, y up),
  // away from the edges and from the wireframe shapes.
  randomStar() {
    if (!particles || !camera) return null;
    const pos = particles.geometry.attributes.position;
    const v = new THREE.Vector3();
    const avoid = [shape, tesseract, torus].map((m) => m.position.clone().project(camera));
    particles.updateMatrixWorld();
    for (let tries = 0; tries < 400; tries++) {
      const i = Math.floor(Math.random() * pos.count);
      v.fromBufferAttribute(pos, i).applyMatrix4(particles.matrixWorld).project(camera);
      if (v.z > 1 || Math.abs(v.x) > 0.7 || Math.abs(v.y) > 0.6) continue;
      if (avoid.some((a) => Math.hypot(a.x - v.x, a.y - v.y) < 0.45)) continue;
      return { x: v.x * 0.5 + 0.5, y: v.y * 0.5 + 0.5 };
    }
    return null;
  },
  drawSpace(ctx, w, h) {
    if (!renderer) return false;
    render();
    // Read the frame in the same task it was drawn, before the browser clears it.
    ctx.drawImage(renderer.domElement, 0, 0, w, h);
    return true;
  },
};

// ---------------- Music ----------------
const tracks = [
  { src: 'assets/audio/calm-orbit.mp3', name: 'Calm orbit' },
  { src: 'assets/audio/interstellar-lofi.mp3', name: 'Interstellar lofi' },
  { src: 'assets/audio/interstellar-theme.mp3', name: 'Interstellar theme' },
];
const music = document.getElementById('music');
const dock = document.querySelector('.audio-dock');
const soundBtn = document.getElementById('sound-toggle');
const nextBtn = document.getElementById('next-track');
const pulseBtn = document.getElementById('pulse-toggle');
const volume = document.getElementById('volume');
const trackName = document.getElementById('track-name');
let trackIndex = Number(localStorage.getItem('trackIndex')) || 0;
if (!tracks[trackIndex]) trackIndex = 0;
let audioCtx, analyser, freqData, pulseOn = false;

const savedVolume = localStorage.getItem('volume');
if (savedVolume !== null) volume.value = savedVolume;
music.volume = volume.value / 100;

function loadTrack() {
  music.src = tracks[trackIndex].src;
  trackName.textContent = tracks[trackIndex].name;
}
loadTrack();

function setupAnalyser() {
  if (audioCtx) return;
  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const source = audioCtx.createMediaElementSource(music);
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 64;
    freqData = new Uint8Array(analyser.frequencyBinCount);
    source.connect(analyser);
    analyser.connect(audioCtx.destination);
  } catch (e) { analyser = null; }
}

function updateDock(playing) {
  dock.classList.toggle('playing', playing);
  soundBtn.setAttribute('aria-pressed', String(playing));
  const label = playing ? 'Pause music' : 'Play music';
  soundBtn.title = label;
  soundBtn.querySelector('.sr-only').textContent = label;
}

soundBtn.addEventListener('click', async () => {
  setupAnalyser();
  if (audioCtx && audioCtx.state === 'suspended') await audioCtx.resume();
  if (music.paused) {
    try { await music.play(); updateDock(true); } catch (e) { updateDock(false); }
  } else {
    music.pause();
    updateDock(false);
  }
});
nextBtn.addEventListener('click', async () => {
  trackIndex = (trackIndex + 1) % tracks.length;
  localStorage.setItem('trackIndex', trackIndex);
  loadTrack();
  try { await music.play(); } catch (e) { updateDock(false); }
});
pulseBtn.addEventListener('click', () => {
  pulseOn = !pulseOn;
  pulseBtn.setAttribute('aria-pressed', String(pulseOn));
});
volume.addEventListener('input', () => {
  music.volume = volume.value / 100;
  localStorage.setItem('volume', volume.value);
});

// ---------------- Start ----------------
// Three.js (about 150 KB compressed) is loaded after the page itself, so it
// never delays the first paint. The stars fade in when it is ready.
function loadThree() {
  return new Promise((resolve, reject) => {
    if (window.THREE) { resolve(); return; }
    const s = document.createElement('script');
    s.src = 'assets/js/three-bundle.js';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Three.js failed to load'));
    document.head.appendChild(s);
  });
}
const pageLoaded = new Promise((r) => {
  if (document.readyState === 'complete') r();
  else window.addEventListener('load', r, { once: true });
});
// Start the 3D scene once the page has painted and the intro is done, so it
// never competes with the first paint.
const introDone = () => new Promise((r) => {
  if (!document.documentElement.classList.contains('intro')) { r(); return; }
  const mo = new MutationObserver(() => { if (!document.documentElement.classList.contains('intro')) { mo.disconnect(); r(); } });
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
});
const idle = (ms) => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(() => r(), { timeout: ms }) : setTimeout(r, 200)));
window.cosmos.three = pageLoaded.then(introDone).then(() => idle(1200)).then(loadThree);
window.cosmos.three.then(() => {
  if (initSpace()) loop();
  else document.getElementById('space').classList.add('on');
}).catch(() => {
  document.documentElement.classList.add('no-webgl');
  document.getElementById('space').classList.add('on');
});
