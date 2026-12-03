import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// ---------------------------------------------------------------------------
// Catalogue (placeholder designs and prices)
// ---------------------------------------------------------------------------
const HOODIES = [
  {
    id: 'pit-black', name: 'Pit Hoodie', colour: 'Black', price: 60,
    blurb: 'Heavyweight black hoodie. Small chest mark, big PANTHA PIT across the back.',
    body: '#141418', ink: '#f4f1eb', accent: '#f5a2dd', badge: 'Best seller',
  },
  {
    id: 'night-pink', name: 'Night Hoodie', colour: 'Pink', price: 60,
    blurb: 'Pink as the lineup. Black print front and back.',
    body: '#e89acb', ink: '#0c0d12', accent: '#0c0d12', badge: 'New',
  },
  {
    id: 'bone', name: 'Bone Hoodie', colour: 'Bone', price: 60,
    blurb: 'Off-white, washed. Deep red print, Barcelona on the back.',
    body: '#e6e0d3', ink: '#7b1b24', accent: '#0c0d12',
  },
  {
    id: 'tunnel', name: 'Tunnel Hoodie', colour: 'Oxblood', price: 65,
    blurb: 'Oxblood red with a cream tunnel print down the back.',
    body: '#5c1520', ink: '#f4f1eb', accent: '#f5a2dd', badge: 'Limited',
  },
];
const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
const VIEWS = ['Front', 'Back'];

// Where the chest and back sit on the character's texture (glTF UV, top-left origin).
// Measured in Blender by ray-casting the rest pose: 0.1 m on the body ≈ 0.048 in UV.
const PRINT_AREA = {
  front: { u: 0.161, v: 0.765 },
  back: { u: 0.434, v: 0.762 },
};
const M_TO_UV = 0.48;

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
const state = {
  hoodie: 0,
  size: 2,
  view: 0,
  row: 0,
  bag: JSON.parse(localStorage.getItem('pantha-bag') || '[]'),
  bagOpen: false,
  bagRow: 0,
};

const $ = (id) => document.getElementById(id);
const menuEl = $('menu');
const bagEl = $('bag');
const bagListEl = $('bag-list');

// ---------------------------------------------------------------------------
// Sound: short synthesized blips (no files)
// ---------------------------------------------------------------------------
let audio;
function blip(freq = 660, length = 0.05, type = 'square', gain = 0.035) {
  try {
    audio ??= new AudioContext();
    const osc = audio.createOscillator();
    const amp = audio.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    amp.gain.setValueAtTime(gain, audio.currentTime);
    amp.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + length);
    osc.connect(amp).connect(audio.destination);
    osc.start();
    osc.stop(audio.currentTime + length);
  } catch { /* audio is optional */ }
}
const sfx = {
  move: () => blip(520, 0.04),
  change: () => blip(780, 0.05, 'triangle', 0.05),
  accept: () => { blip(660, 0.06); setTimeout(() => blip(990, 0.08), 60); },
  back: () => blip(330, 0.07, 'triangle', 0.05),
};

// ---------------------------------------------------------------------------
// Menu
// ---------------------------------------------------------------------------
const rows = [
  { id: 'hoodie', label: 'Hoodie', get: () => `${HOODIES[state.hoodie].colour}`, step: (d) => setHoodie(state.hoodie + d) },
  { id: 'size', label: 'Size', get: () => SIZES[state.size], step: (d) => { state.size = wrap(state.size + d, SIZES.length); } },
  { id: 'view', label: 'View', get: () => VIEWS[state.view], step: (d) => { state.view = wrap(state.view + d, 2); turnTo(state.view); } },
  { id: 'add', label: 'Add to bag', action: addToBag },
  { id: 'bag', label: 'Bag', action: openBag },
];
// rows drawn somewhere other than the menu list
const OWN_UI = { hoodie: 'cards', add: 'add-btn', bag: 'bag-btn' };

function wrap(i, n) { return (i % n + n) % n; }

function renderMenu() {
  menuEl.innerHTML = '';
  renderCards();
  renderButtons();
  rows.forEach((row, i) => {
    if (OWN_UI[row.id]) return; // cards, add-to-bag box and bag button draw themselves
    const li = document.createElement('li');
    li.setAttribute('role', 'option');
    li.className = (i === state.row ? 'is-active ' : '') + (row.step ? 'has-value' : '');
    li.setAttribute('aria-selected', i === state.row);
    const label = document.createElement('span');
    label.textContent = row.badge ? `${row.label} (${row.badge()})` : row.label;
    li.append(label);
    if (row.step) {
      const value = document.createElement('span');
      value.className = 'value';
      const prev = arrowButton('◂', -1, i);
      const text = document.createElement('span');
      text.textContent = row.get();
      const next = arrowButton('▸', 1, i);
      value.append(prev, text, next);
      li.append(value);
    }
    li.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && state.row !== i) { state.row = i; sfx.move(); renderMenu(); } });
    li.addEventListener('click', () => { state.row = i; accept(); });
    menuEl.append(li);
  });
  renderItem();
}

// "Add to bag" box under the menu and the bag button in the corner are rows too,
// so arrow keys and a gamepad reach them like everything else.
const addBtn = $('add-btn');
const bagBtn = $('bag-btn');
function renderButtons() {
  addBtn.classList.toggle('is-active', rows[state.row].id === 'add');
  bagBtn.classList.toggle('is-active', rows[state.row].id === 'bag');
  $('bag-count').textContent = state.bag.length;
  bagBtn.classList.toggle('has-items', state.bag.length > 0);
  bagBtn.setAttribute('aria-label', `Bag, ${state.bag.length} item${state.bag.length === 1 ? '' : 's'}`);
}
for (const [el, id] of [[addBtn, 'add'], [bagBtn, 'bag']]) {
  const index = rows.findIndex((r) => r.id === id);
  el.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'mouse' && state.row !== index && !state.bagOpen) { state.row = index; sfx.move(); renderMenu(); }
  });
  el.addEventListener('click', () => { state.row = index; rows[index].action(); });
}

function arrowButton(char, dir, rowIndex) {
  const b = document.createElement('button');
  b.className = 'arrow';
  b.type = 'button';
  b.textContent = char;
  b.setAttribute('aria-label', dir < 0 ? 'Previous' : 'Next');
  b.addEventListener('click', (e) => { e.stopPropagation(); state.row = rowIndex; change(dir); });
  return b;
}

function renderItem() {
  const h = HOODIES[state.hoodie];
  $('item-name').textContent = `${h.name} · ${h.colour}`;
  $('item-price').textContent = `€${h.price}`;
  $('item-blurb').textContent = h.blurb;
}

// One little card per hoodie: the product shot plus a price tag (and a badge on some).
const cardsEl = $('cards');
const hoodieRow = () => rows.findIndex((r) => r.id === 'hoodie');
function renderCards() {
  cardsEl.innerHTML = '';
  cardsEl.classList.toggle('is-active', state.row === hoodieRow());
  HOODIES.forEach((h, i) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'card' + (i === state.hoodie ? ' is-on' : '');
    card.setAttribute('role', 'option');
    card.setAttribute('aria-selected', i === state.hoodie);
    card.setAttribute('aria-label', `${h.name}, ${h.colour}, €${h.price}`);
    if (h.thumb) {
      const img = document.createElement('img');
      img.src = h.thumb;
      img.alt = '';
      img.draggable = false;
      card.append(img);
    } else {
      card.style.setProperty('--swatch', h.body);
      card.classList.add('is-loading');
    }
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.textContent = `€${h.price}`;
    card.append(tag);
    if (h.badge) {
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = h.badge;
      card.append(badge);
    }
    card.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse' && state.row !== hoodieRow()) { state.row = hoodieRow(); sfx.move(); renderMenu(); }
    });
    card.addEventListener('click', () => {
      state.row = hoodieRow();
      if (i !== state.hoodie) { setHoodie(i); sfx.change(); } else sfx.move();
      renderMenu();
    });
    cardsEl.append(card);
  });
}

function move(d) {
  if (state.bagOpen) {
    const n = bagRows().length;
    state.bagRow = wrap(state.bagRow + d, n);
    sfx.move();
    renderBag();
    return;
  }
  state.row = wrap(state.row + d, rows.length);
  sfx.move();
  renderMenu();
}

function change(d) {
  if (state.bagOpen) return;
  const row = rows[state.row];
  if (!row.step) return;
  row.step(d);
  sfx.change();
  renderMenu();
}

function accept() {
  if (state.bagOpen) { bagRows()[state.bagRow]?.action(); return; }
  const row = rows[state.row];
  if (row.action) row.action();
  else change(1);
}

function back() {
  if (state.bagOpen) { closeBag(); return; }
  if (state.view !== 0) { state.view = 0; turnTo(0); sfx.back(); renderMenu(); }
}

// ---------------------------------------------------------------------------
// Bag
// ---------------------------------------------------------------------------
function saveBag() { localStorage.setItem('pantha-bag', JSON.stringify(state.bag)); }

function addToBag() {
  const h = HOODIES[state.hoodie];
  state.bag.push({ id: h.id, size: SIZES[state.size] });
  saveBag();
  sfx.accept();
  toast(`${h.name} ${h.colour} · ${SIZES[state.size]} added`);
  renderMenu();
}

function bagRows() {
  const list = state.bag.map((entry, i) => {
    const h = HOODIES.find((x) => x.id === entry.id) ?? HOODIES[0];
    return {
      label: `${h.name} ${h.colour}`, value: `${entry.size} · €${h.price}`,
      action: () => { state.bag.splice(i, 1); saveBag(); sfx.back(); state.bagRow = Math.min(state.bagRow, bagRows().length - 1); renderBag(); renderMenu(); },
      hint: 'Remove',
    };
  });
  if (state.bag.length) list.push({ label: 'Checkout', value: '→', action: checkout });
  list.push({ label: 'Back', value: 'Esc', action: closeBag });
  return list;
}

function renderBag() {
  bagListEl.innerHTML = '';
  const list = bagRows();
  if (!state.bag.length) {
    const li = document.createElement('li');
    li.className = 'bag-empty';
    li.textContent = 'Nothing in here yet';
    bagListEl.append(li);
  }
  list.forEach((row, i) => {
    const li = document.createElement('li');
    li.className = i === state.bagRow ? 'is-active' : '';
    const label = document.createElement('span');
    label.textContent = i === state.bagRow && row.hint ? `${row.label} · ${row.hint}` : row.label;
    const value = document.createElement('span');
    value.className = 'value';
    value.textContent = row.value;
    li.append(label, value);
    li.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && state.bagRow !== i) { state.bagRow = i; sfx.move(); renderBag(); } });
    li.addEventListener('click', () => { state.bagRow = i; row.action(); });
    bagListEl.append(li);
  });
  const total = state.bag.reduce((sum, e) => sum + (HOODIES.find((x) => x.id === e.id)?.price ?? 0), 0);
  $('bag-total').innerHTML = `<span>Total</span><span>€${total}</span>`;
}

function openBag() {
  state.bagOpen = true;
  state.bagRow = 0;
  bagEl.hidden = false;
  sfx.accept();
  renderBag();
}

function closeBag() {
  state.bagOpen = false;
  bagEl.hidden = true;
  sfx.back();
  renderMenu();
}

function checkout() {
  sfx.accept();
  toast('Checkout goes here (Stripe or Shopify)');
}

let toastTimer;
function toast(text) {
  const el = $('toast');
  el.textContent = text;
  el.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-on'), 1800);
}

// ---------------------------------------------------------------------------
// Input: keyboard, gamepad
// ---------------------------------------------------------------------------
addEventListener('keydown', (e) => {
  const k = e.key;
  if (k === 'ArrowUp' || k === 'w' || k === 'W') { move(-1); e.preventDefault(); }
  else if (k === 'ArrowDown' || k === 's' || k === 'S') { move(1); e.preventDefault(); }
  else if (k === 'ArrowLeft' || k === 'a' || k === 'A') { change(-1); e.preventDefault(); }
  else if (k === 'ArrowRight' || k === 'd' || k === 'D') { change(1); e.preventDefault(); }
  else if (k === 'Enter' || k === ' ') { accept(); e.preventDefault(); }
  else if (k === 'Escape' || k === 'Backspace') { back(); e.preventDefault(); }
});

const pad = { held: {}, next: {} };
addEventListener('gamepadconnected', () => document.documentElement.classList.add('is-gamepad'));
addEventListener('gamepaddisconnected', () => document.documentElement.classList.remove('is-gamepad'));
function pollGamepad(now) {
  const gp = [...(navigator.getGamepads?.() ?? [])].find(Boolean);
  if (!gp) return;
  const ax = gp.axes[0] ?? 0;
  const ay = gp.axes[1] ?? 0;
  const input = {
    up: gp.buttons[12]?.pressed || ay < -0.5,
    down: gp.buttons[13]?.pressed || ay > 0.5,
    left: gp.buttons[14]?.pressed || ax < -0.5,
    right: gp.buttons[15]?.pressed || ax > 0.5,
    a: gp.buttons[0]?.pressed,
    b: gp.buttons[1]?.pressed,
  };
  const fire = { up: () => move(-1), down: () => move(1), left: () => change(-1), right: () => change(1), a: accept, b: back };
  for (const key in input) {
    if (input[key]) {
      const repeat = key === 'a' || key === 'b' ? Infinity : 160;
      if (!pad.held[key]) { fire[key](); pad.next[key] = now + 380; }
      else if (now > pad.next[key]) { fire[key](); pad.next[key] = now + repeat; }
    }
    pad.held[key] = input[key];
  }
  // right stick spins the character
  const rx = gp.axes[2] ?? 0;
  if (Math.abs(rx) > 0.2) spin.target += rx * 0.05;
}

// ---------------------------------------------------------------------------
// Smooth 1D noise for idle motion
// ---------------------------------------------------------------------------
function gradient(i, seed) {
  const h = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453;
  return (h - Math.floor(h)) * 2 - 1;
}
function noise1(x, seed) {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * f * (f * (f * 6 - 15) + 10);
  return THREE.MathUtils.lerp(gradient(i, seed) * f, gradient(i + 1, seed) * (f - 1), u) * 2;
}

// ---------------------------------------------------------------------------
// Scene
// ---------------------------------------------------------------------------
const canvas = $('stage');
// Retro look: render at roughly 480 lines with no anti-aliasing, then let the
// browser stretch it smoothly to the screen (PS2-on-a-CRT softness).
const RETRO_LINES = 480;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'low-power' });
renderer.toneMapping = THREE.NoToneMapping;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#120a0a');
scene.fog = new THREE.Fog('#120a0a', 7, 13);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;

const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50);

// flat, bright game lighting: lots of ambient, one warm key, coloured accents
scene.add(new THREE.AmbientLight('#e9dccf', 1.1));
const key = new THREE.DirectionalLight('#fff1e0', 1.9);
key.position.set(2.2, 3.5, 4);
scene.add(key);
const neonLight = new THREE.PointLight('#a50f18', 3.5, 4, 1.6);
neonLight.position.set(-0.1, 2.15, -1.8);
scene.add(neonLight);
const lampLight = new THREE.PointLight('#6ef0ff', 3, 3.2, 1.5);
lampLight.position.set(2.15, 1.25, -1.55);
scene.add(lampLight);

const turntable = new THREE.Group();
scene.add(turntable);

// ---------------------------------------------------------------------------
// The room: small canvas textures, Lambert surfaces, the event posters on the walls
// ---------------------------------------------------------------------------
function canvasTexture(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(...repeat);
  }
  return tex;
}

function seeded(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

let room;
let mainPoster, neonSign;
// The phone view is narrow, so the back-wall poster and neon sign shift left
// to stay on screen beside his head.
function placePoster() {
  if (!mainPoster) return;
  const phone = innerWidth <= 760;
  mainPoster.position.x = phone ? -0.7 : -1.75;
  mainPoster.position.y = phone ? 1.58 : 1.75;
  if (neonSign) neonSign.position.x = phone ? -0.3 : -0.1;
}
function buildRoom() {
  room = new THREE.Group();
  const lambert = (opts) => new THREE.MeshLambertMaterial(opts);

  // worn wooden floor
  const floorTex = canvasTexture(256, 256, (ctx, w, h) => {
    const rnd = seeded(7);
    const plank = h / 8;
    for (let i = 0; i < 8; i++) {
      const tone = 70 + rnd() * 30;
      ctx.fillStyle = `rgb(${tone + 34}, ${tone * 0.62 + 10}, ${tone * 0.38})`;
      ctx.fillRect(0, i * plank, w, plank);
      for (let g = 0; g < 26; g++) {
        ctx.fillStyle = `rgba(30, 16, 8, ${0.08 + rnd() * 0.1})`;
        ctx.fillRect(0, i * plank + rnd() * plank, w, 1);
      }
      ctx.fillStyle = 'rgba(15, 8, 4, .85)';
      ctx.fillRect(0, i * plank, w, 2);
      const joint = rnd() * w;
      ctx.fillRect(joint, i * plank, 2, plank);
    }
  }, [5, 5]);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), lambert({ map: floorTex }));
  floor.rotation.x = -Math.PI / 2;
  room.add(floor);

  // rug under the character
  const rugTex = canvasTexture(128, 96, (ctx, w, h) => {
    ctx.fillStyle = '#5b1424';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#e8a33d';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.strokeStyle = '#f5a2dd';
    ctx.lineWidth = 2;
    ctx.strokeRect(16, 16, w - 32, h - 32);
    ctx.fillStyle = '#e8a33d';
    for (let x = 28; x < w - 24; x += 12) {
      ctx.beginPath();
      ctx.moveTo(x, h / 2 - 6); ctx.lineTo(x + 6, h / 2); ctx.lineTo(x, h / 2 + 6); ctx.lineTo(x - 6, h / 2);
      ctx.fill();
    }
  });
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.9), lambert({ map: rugTex }));
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0, 0.004, 0.15);
  room.add(rug);

  // striped wallpaper with a small diamond motif
  const wallTex = canvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#3a1618';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#451b1d';
    for (let x = 0; x < w; x += 32) ctx.fillRect(x, 0, 14, h);
    ctx.fillStyle = 'rgba(232, 163, 61, .09)';
    for (let y = 16; y < h; y += 32) {
      for (let x = 23; x < w; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, y - 4); ctx.lineTo(x + 4, y); ctx.lineTo(x, y + 4); ctx.lineTo(x - 4, y);
        ctx.fill();
      }
    }
  }, [14, 4.8]);
  const wallMat = lambert({ map: wallTex });
  const skirting = lambert({ color: '#1b0e0d' });
  const wall = (w, x, z, ry) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 3.4), wallMat);
    m.position.set(x, 1.7, z);
    m.rotation.y = ry;
    room.add(m);
    const s = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, 0.04), skirting);
    s.position.set(x, 0.07, z);
    s.rotation.y = ry;
    s.translateZ(0.02);
    room.add(s);
  };
  wall(10, 0, -2.2, 0);
  wall(6, -3.4, 0.8, Math.PI / 2);
  wall(6, 3.4, 0.8, -Math.PI / 2);

  // posters from the Pantha nights
  const loader = new THREE.TextureLoader();
  const poster = (file, w, h, x, y, z, ry, tilt = 0) => {
    const tex = loader.load(`./assets/${file}`);
    tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), lambert({ map: tex }));
    m.position.set(x, y, z);
    m.rotation.set(0, ry, tilt);
    room.add(m);
    return m;
  };
  mainPoster = poster('wall-poster-1.jpg', 0.78, 1.04, -1.75, 1.75, -2.18, 0, 0.03);
  placePoster();
  poster('wall-poster-3.jpg', 0.72, 0.89, 1.35, 1.8, -2.18, 0, -0.02);
  poster('wall-poster-2.jpg', 0.72, 0.89, -3.38, 1.7, -0.5, Math.PI / 2, 0.02);

  // neon sign on the back wall
  const neonTex = canvasTexture(512, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    // Benzin is wide: shrink the type until the words and their glow fit the canvas
    let size = 64;
    ctx.font = `800 ${size}px Benzin, "Arial Black", sans-serif`;
    const fit = w - 2 * 34; // leave space for the widest glow
    const textW = ctx.measureText('PANTHA PIT').width;
    if (textW > fit) size = Math.floor(size * fit / textW);
    ctx.font = `800 ${size}px Benzin, "Arial Black", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = '#8c0712';
    for (const blur of [28, 14, 4]) {
      ctx.shadowBlur = blur;
      ctx.fillStyle = blur > 4 ? '#8c0712' : '#c8141c';
      ctx.fillText('PANTHA PIT', w / 2, h / 2 + 4);
    }
  });
  const neon = new THREE.Mesh(
    new THREE.PlaneGeometry(1.7, 0.425),
    new THREE.MeshBasicMaterial({ map: neonTex, transparent: true, depthWrite: false, fog: false }),
  );
  neon.position.set(-0.1, 2.32, -2.16);
  room.add(neon);
  neonSign = neon;
  placePoster();

  // speaker stacks
  const speakerFront = canvasTexture(64, 96, (ctx, w, h) => {
    ctx.fillStyle = '#1b1b1f';
    ctx.fillRect(0, 0, w, h);
    for (const [cy, r] of [[28, 15], [70, 22]]) {
      ctx.fillStyle = '#0b0b0d';
      ctx.beginPath(); ctx.arc(w / 2, cy, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#55555d'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(w / 2, cy, r, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#3a3a40';
      ctx.beginPath(); ctx.arc(w / 2, cy, r * 0.32, 0, Math.PI * 2); ctx.fill();
    }
  });
  const cab = lambert({ color: '#222226' });
  const speaker = (x, z, ry, y = 0, scale = 1) => {
    const mats = [cab, cab, cab, cab, lambert({ map: speakerFront }), cab];
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.5 * scale, 0.75 * scale, 0.42 * scale), mats);
    m.position.set(x, y + 0.375 * scale, z);
    m.rotation.y = ry;
    room.add(m);
    return m;
  };
  speaker(-2.55, -1.6, 0.35);
  speaker(-2.55, -1.6, 0.35, 0.75, 0.8);
  speaker(2.3, -1.65, -0.3);

  // lava lamp on the right speaker
  const lamp = new THREE.Group();
  const lampBase = lambert({ color: '#8d8a86' });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.12, 10), lampBase);
  base.position.y = 0.06;
  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.075, 0.32, 10),
    new THREE.MeshBasicMaterial({ color: '#4fe3f7' }),
  );
  glass.position.y = 0.28;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.06, 10), lampBase);
  cap.position.y = 0.47;
  lamp.add(base, glass, cap);
  lamp.position.set(2.3, 0.75, -1.62);
  room.add(lamp);

  // beat-up couch in the left foreground
  const fabric = lambert({ color: '#2f4b3f' });
  const couch = new THREE.Group();
  const seat = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.42, 0.9), fabric);
  seat.position.y = 0.21;
  const back = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.55, 0.22), fabric);
  back.position.set(0, 0.62, -0.34);
  const armL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.62, 0.9), fabric);
  armL.position.set(-1.1, 0.31, 0);
  const armR = armL.clone();
  armR.position.x = 1.1;
  const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.36, 0.14), lambert({ color: '#e8a33d' }));
  cushion.position.set(0.55, 0.58, -0.16);
  cushion.rotation.set(-0.25, 0, 0.18);
  couch.add(seat, back, armL, armR, cushion);
  couch.position.set(-2.55, 0, 1.25);
  couch.rotation.y = 1.15;
  room.add(couch);

  // crate with a stack of records
  const crate = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.42, 0.45), lambert({ color: '#8a6a3f' }));
  crate.position.set(1.35, 0.21, -1.25);
  crate.rotation.y = 0.4;
  room.add(crate);
  const records = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.05, 0.34), lambert({ color: '#141416' }));
  records.position.set(1.35, 0.445, -1.25);
  records.rotation.y = 0.7;
  room.add(records);

  scene.add(room);
}

// round blob shadow under the feet, like a PS2 game
const blob = new THREE.Mesh(
  new THREE.PlaneGeometry(1.2, 0.9),
  new THREE.MeshBasicMaterial({
    map: canvasTexture(64, 64, (ctx, w, h) => {
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(0,0,0,.7)');
      g.addColorStop(0.6, 'rgba(0,0,0,.35)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }),
    transparent: true,
    depthWrite: false,
  }),
);
blob.rotation.x = -Math.PI / 2;
blob.position.y = 0.008;
scene.add(blob);

// ---------------------------------------------------------------------------
// Hoodie print texture, drawn in the character's UV space
// ---------------------------------------------------------------------------
const PRINT_SIZE = 2048;
const printCanvas = document.createElement('canvas');
printCanvas.width = printCanvas.height = PRINT_SIZE;
const printTexture = new THREE.CanvasTexture(printCanvas);
printTexture.flipY = false;
printTexture.colorSpace = THREE.SRGBColorSpace;
printTexture.anisotropy = 4;

function drawText(ctx, text, cx, cy, widthUV, font, color, { scaleY = 0.88, track = -0.04 } = {}) {
  ctx.save();
  ctx.font = font;
  ctx.letterSpacing = `${track}em`;
  const w = ctx.measureText(text).width;
  const target = widthUV * PRINT_SIZE;
  const s = target / w;
  ctx.translate(cx * PRINT_SIZE, cy * PRINT_SIZE);
  ctx.scale(s, s * scaleY);
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

function drawPrint(h) {
  const ctx = printCanvas.getContext('2d');
  ctx.clearRect(0, 0, PRINT_SIZE, PRINT_SIZE);
  const f = PRINT_AREA.front;
  const b = PRINT_AREA.back;
  const display = '800 100px Benzin';
  const small = '600 100px Inter';
  const m = (metres) => metres * M_TO_UV; // body metres -> UV

  switch (h.id) {
    case 'pit-black':
      drawText(ctx, 'PANTHA', f.u + m(0.06), f.v, m(0.1), display, h.ink);
      drawText(ctx, 'PANTHA', b.u, b.v - m(0.06), m(0.3), display, h.ink);
      drawText(ctx, 'PIT', b.u, b.v + m(0.045), m(0.3), display, h.accent);
      drawText(ctx, 'BARCELONA · NIGHTS', b.u, b.v + m(0.13), m(0.2), small, h.ink, { scaleY: 1, track: 0.2 });
      break;
    case 'night-pink':
      drawText(ctx, 'PANTHA', f.u, f.v + m(0.02), m(0.26), display, h.ink);
      drawText(ctx, 'DRINKS & GAMES', f.u, f.v + m(0.1), m(0.18), small, h.ink, { scaleY: 1, track: 0.18 });
      drawText(ctx, 'PANTHA', b.u, b.v - m(0.1), m(0.3), display, h.ink);
      drawText(ctx, 'PANTHA', b.u, b.v, m(0.3), display, h.ink);
      drawText(ctx, 'PANTHA', b.u, b.v + m(0.1), m(0.3), display, h.ink);
      break;
    case 'bone':
      drawText(ctx, 'P', f.u + m(0.07), f.v - m(0.02), m(0.045), display, h.ink, { scaleY: 1 });
      drawText(ctx, 'PANTHA', b.u, b.v - m(0.08), m(0.28), display, h.ink);
      drawText(ctx, 'BARCELONA', b.u, b.v + m(0.02), m(0.28), display, h.accent);
      drawText(ctx, 'EST. 2025', b.u, b.v + m(0.11), m(0.12), small, h.ink, { scaleY: 1, track: 0.25 });
      break;
    case 'tunnel': {
      drawText(ctx, 'PANTHA', f.u + m(0.06), f.v, m(0.1), display, h.ink);
      // a "tunnel" of wordmarks shrinking down the back
      let y = b.v - m(0.13);
      for (let i = 0; i < 6; i++) {
        const w = 0.3 * Math.pow(0.8, i);
        const lineHeight = (w / 4.6) * 0.88; // Benzin "PANTHA" is ~4.6x wider than tall
        y += lineHeight * 0.5;
        ctx.globalAlpha = 1 - i * 0.14;
        drawText(ctx, 'PANTHA', b.u, y, m(w), display, i === 0 ? h.accent : h.ink);
        y += lineHeight * 0.5 + m(0.012);
      }
      ctx.globalAlpha = 1;
      break;
    }
  }
  printTexture.needsUpdate = true;
}

// ---------------------------------------------------------------------------
// Character
// ---------------------------------------------------------------------------
const hoodieUniforms = {
  hoodieMask: { value: null },
  hoodiePrint: { value: printTexture },
  hoodieColor: { value: new THREE.Color(HOODIES[0].body) },
  hoodieOnly: { value: 0 },
};
const targetColor = new THREE.Color(HOODIES[0].body);

function patchBodyMaterial(material) {
  material.roughness = 0.9;
  material.metalness = 0;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, hoodieUniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D hoodieMask;
        uniform sampler2D hoodiePrint;
        uniform vec3 hoodieColor;
        uniform float hoodieOnly;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          float mask = texture2D(hoodieMask, vMapUv).r;
          // fabric shading from the original navy texture, kept as a brightness ratio
          vec3 srgb = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(1.0 / 2.2));
          float l = dot(srgb, vec3(0.2126, 0.7152, 0.0722));
          float detail = mix(1.0, clamp(l / 0.078, 0.35, 1.8), 0.75);
          vec3 fabric = hoodieColor * detail;
          vec4 print = texture2D(hoodiePrint, vMapUv);
          fabric = mix(fabric, print.rgb * mix(1.0, detail, 0.5), print.a);
          diffuseColor.rgb = mix(diffuseColor.rgb, fabric, mask);
          if (hoodieOnly > 0.5 && mask < 0.5) discard; // product shots: hoodie only
        }`);
  };
  material.customProgramCacheKey = () => 'hoodie';
  material.needsUpdate = true;
}

const bones = {};
const basePose = {};
let character;

async function loadCharacter() {
  const [gltf, mask] = await Promise.all([
    new GLTFLoader().loadAsync('./assets/character.glb?v=2'),
    new THREE.TextureLoader().loadAsync('./assets/hoodie-mask.png?v=2'),
  ]);
  mask.flipY = false;
  mask.colorSpace = THREE.NoColorSpace;
  hoodieUniforms.hoodieMask.value = mask;

  character = gltf.scene;
  character.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.frustumCulled = false;
      if (o.material.name === 'Ch06_body') patchBodyMaterial(o.material);
      else o.material.roughness = Math.max(o.material.roughness, 0.7);
    }
    if (o.isBone) {
      const name = o.name.replace(/^mixamorig\d*:?/, '');
      bones[name] = o;
    }
  });
  turntable.add(character);

  // stand on the floor, centred
  character.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(character);
  character.position.x -= (box.min.x + box.max.x) / 2;
  character.position.z -= (box.min.z + box.max.z) / 2;
  character.position.y -= box.min.y;

  relaxPose();
  for (const [name, bone] of Object.entries(bones)) basePose[name] = bone.quaternion.clone();
}

// Rotate a bone by a world-space rotation, keeping the rest of the chain.
const _q = new THREE.Quaternion();
const _pq = new THREE.Quaternion();
function rotateWorld(bone, axis, angle) {
  if (!bone) return;
  bone.parent.getWorldQuaternion(_pq);
  const worldQ = bone.getWorldQuaternion(new THREE.Quaternion());
  _q.setFromAxisAngle(axis, angle);
  worldQ.premultiply(_q);
  bone.quaternion.copy(_pq.invert().multiply(worldQ));
  bone.updateMatrixWorld(true);
}

// T-pose -> relaxed standing pose
function relaxPose() {
  const fwd = new THREE.Vector3(0, 0, 1);
  const up = new THREE.Vector3(0, 1, 0);
  const side = (bone) => Math.sign(bone.getWorldPosition(new THREE.Vector3()).x - 0) || 1;
  for (const s of ['Left', 'Right']) {
    const arm = bones[`${s}Arm`];
    const fore = bones[`${s}ForeArm`];
    const hand = bones[`${s}Hand`];
    if (!arm) continue;
    const dir = side(arm);
    rotateWorld(arm, fwd, -dir * 1.28);
    rotateWorld(arm, up, dir * 0.12);
    rotateWorld(fore, new THREE.Vector3(1, 0, 0), -0.22);
    rotateWorld(fore, fwd, -dir * 0.08);
    rotateWorld(hand, new THREE.Vector3(0, 1, 0), dir * 0.5);
  }
}

// Small noise-driven idle on top of the relaxed pose.
const IDLE = [
  ['Spine', new THREE.Vector3(1, 0, 0), 0.012, 0.31, 1],
  ['Spine1', new THREE.Vector3(0, 0, 1), 0.01, 0.23, 2],
  ['Spine2', new THREE.Vector3(1, 0, 0), 0.015, 0.4, 3],
  ['Neck', new THREE.Vector3(0, 1, 0), 0.05, 0.17, 4],
  ['Head', new THREE.Vector3(1, 0, 0), 0.03, 0.21, 5],
  ['LeftArm', new THREE.Vector3(0, 0, 1), 0.025, 0.27, 6],
  ['RightArm', new THREE.Vector3(0, 0, 1), 0.025, 0.29, 7],
];
const _iq = new THREE.Quaternion();
function idle(t) {
  for (const [name, axis, amp, speed, seed] of IDLE) {
    const bone = bones[name];
    if (!bone || !basePose[name]) continue;
    _iq.setFromAxisAngle(axis, noise1(t * speed, seed) * amp + (name.startsWith('Spine') ? Math.sin(t * 1.6) * 0.006 : 0));
    bone.quaternion.copy(basePose[name]).multiply(_iq);
  }
}

// ---------------------------------------------------------------------------
// Turntable: drag, view switch, auto drift
// ---------------------------------------------------------------------------
const spin = { value: 0, target: 0, dragging: false, lastX: 0, lastInput: 0 };
function turnTo(view) {
  const base = view === 1 ? Math.PI : 0;
  const turns = Math.round((spin.target - base) / (Math.PI * 2));
  spin.target = base + turns * Math.PI * 2;
  spin.lastInput = performance.now();
}
// Zoom: 1 = default framing, smaller = closer. Scroll wheel on desktop, pinch on phones.
const ZOOM_MIN = 0.55;
const ZOOM_MAX = 1.18;
const zoom = { value: 1, target: 1 };
function zoomBy(factor) {
  zoom.target = THREE.MathUtils.clamp(zoom.target * factor, ZOOM_MIN, ZOOM_MAX);
  spin.lastInput = performance.now();
}
addEventListener('wheel', (e) => {
  if (e.target.closest?.('.panel, .bag')) return; // let the menu scroll if it ever needs to
  e.preventDefault();
  const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY; // lines -> pixels
  zoomBy(Math.exp(THREE.MathUtils.clamp(delta, -120, 120) * 0.0015));
}, { passive: false });

const pointers = new Map();
let pinchStart = 0;
let pinchZoom = 1;
const pinchDistance = () => {
  const [a, b] = [...pointers.values()];
  return Math.hypot(a.x - b.x, a.y - b.y);
};

canvas.addEventListener('pointerdown', (e) => {
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  canvas.setPointerCapture(e.pointerId);
  if (pointers.size === 2) {
    // second finger down: stop spinning, start pinching
    spin.dragging = false;
    pinchStart = pinchDistance();
    pinchZoom = zoom.target;
    return;
  }
  spin.dragging = true;
  spin.lastX = e.clientX;
});
canvas.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2 && pinchStart > 0) {
    zoom.target = THREE.MathUtils.clamp(pinchZoom * (pinchStart / pinchDistance()), ZOOM_MIN, ZOOM_MAX);
    spin.lastInput = performance.now();
    return;
  }
  if (!spin.dragging) return;
  spin.target += (e.clientX - spin.lastX) * 0.012;
  spin.lastX = e.clientX;
  spin.lastInput = performance.now();
});
const endDrag = (e) => {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinchStart = 0;
  if (!spin.dragging) return;
  spin.dragging = false;
  // settle facing front or back, whichever is closer, and sync the menu
  const facing = wrap(Math.round(spin.target / Math.PI), 2);
  state.view = facing;
  turnTo(facing);
  renderMenu();
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

// ---------------------------------------------------------------------------
// Layout: character sits right of the menu on desktop, above it on phones
// ---------------------------------------------------------------------------
const frame = { x: 0, y: 0.95, dist: 5.4 };
function resize() {
  const w = innerWidth;
  const h = innerHeight;
  renderer.setPixelRatio(Math.min(RETRO_LINES / h, devicePixelRatio));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  const phone = w <= 760;
  if (phone) {
    frame.x = 0;
    // same composition as desktop: full body on the right, small panel on the left
    // overlapping him a little. Fit by height so he fills the frame.
    // Fit by height, but never so close that his arms (~1 m across) leave the screen.
    const viewHeight = Math.max(2.3, 1.25 / camera.aspect); // metres of world shown top to bottom
    frame.y = 1.05;
    frame.dist = viewHeight / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    camera.setViewOffset(w, h, -w * 0.16, 0, w, h);
  } else {
    frame.x = 0;
    frame.y = 1.0;
    frame.dist = Math.max(3.75, 3.2 / camera.aspect);
    camera.setViewOffset(w, h, -w * 0.2, 0, w, h);
  }
  camera.updateProjectionMatrix();
  placePoster();
}
addEventListener('resize', resize);

// ---------------------------------------------------------------------------
// Card thumbnails: render each hoodie on its own, like a ghost-mannequin shot
// ---------------------------------------------------------------------------
function renderThumbnails() {
  const W = 240;
  const H = 300;
  const cam = new THREE.PerspectiveCamera(22, W / H, 0.1, 20);
  cam.position.set(0, 1.24, 2.9);
  cam.lookAt(0, 1.17, 0);

  const hidden = [];
  character.traverse((o) => {
    if (o.isMesh && o.material.name !== 'Ch06_body' && o.visible) { o.visible = false; hidden.push(o); }
  });
  const saved = {
    background: scene.background, fog: scene.fog, neon: neonLight.intensity, lamp: lampLight.intensity,
    room: room.visible, blob: blob.visible,
  };
  scene.background = null;
  scene.fog = null;
  neonLight.intensity = 0;
  lampLight.intensity = 0;
  room.visible = false;
  blob.visible = false;
  hoodieUniforms.hoodieOnly.value = 1;
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.setClearColor(0x000000, 0);

  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  const ctx = out.getContext('2d');
  for (const h of HOODIES) {
    hoodieUniforms.hoodieColor.value.set(h.body);
    drawPrint(h);
    renderer.render(scene, cam);
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(renderer.domElement, 0, 0);
    h.thumb = out.toDataURL('image/png');
  }

  hidden.forEach((o) => { o.visible = true; });
  scene.background = saved.background;
  scene.fog = saved.fog;
  neonLight.intensity = saved.neon;
  lampLight.intensity = saved.lamp;
  room.visible = saved.room;
  blob.visible = saved.blob;
  hoodieUniforms.hoodieOnly.value = 0;
  const current = HOODIES[state.hoodie];
  hoodieUniforms.hoodieColor.value.set(current.body);
  drawPrint(current);
  resize();
}

// ---------------------------------------------------------------------------
// Hoodie switching
// ---------------------------------------------------------------------------
function setHoodie(i) {
  state.hoodie = wrap(i, HOODIES.length);
  const h = HOODIES[state.hoodie];
  targetColor.set(h.body);
  drawPrint(h);
  spin.lastInput = performance.now();
}

// ---------------------------------------------------------------------------
// Loop
// ---------------------------------------------------------------------------
const clock = new THREE.Clock();
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
function tick(now) {
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = reduce.matches ? 0 : now / 1000;
  pollGamepad(now);

  // gentle look-around when nobody has touched it for a while
  const idleFor = (now - spin.lastInput) / 1000;
  const drift = !spin.dragging && idleFor > 4 ? noise1(t * 0.08, 9) * 0.35 * Math.min((idleFor - 4) / 2, 1) : 0;
  spin.value = THREE.MathUtils.damp(spin.value, spin.target, spin.dragging ? 18 : 6, dt);
  turntable.rotation.y = spin.value + drift;

  hoodieUniforms.hoodieColor.value.lerp(targetColor, 1 - Math.exp(-dt * 10));
  if (character) idle(t);
  neonLight.intensity = 3.5 + (noise1(t * 3, 11) > 0.55 ? -1.6 : 0); // a little neon flicker

  // zooming in also tilts the aim up toward the chest, where the print is
  zoom.value = THREE.MathUtils.damp(zoom.value, zoom.target, 8, dt);
  const closer = THREE.MathUtils.clamp((1 - zoom.value) / (1 - ZOOM_MIN), 0, 1);
  const aimY = frame.y + closer * 0.38;
  camera.position.set(frame.x, aimY + 0.35 * zoom.value, frame.dist * zoom.value);
  camera.lookAt(frame.x, aimY, 0);

  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
async function start() {
  resize();
  renderMenu();
  await document.fonts.load('800 100px Benzin').catch(() => {});
  await document.fonts.load('600 100px Inter').catch(() => {});
  drawPrint(HOODIES[state.hoodie]);
  buildRoom();
  try {
    await loadCharacter();
  } catch (err) {
    console.error(err);
    $('loading').querySelector('span').textContent = 'Could not load the character';
    return;
  }
  renderThumbnails();
  renderMenu();
  document.documentElement.classList.add('loaded');
  requestAnimationFrame(tick);
}
start();
