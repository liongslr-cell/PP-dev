import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// ---------------------------------------------------------------------------
// Catalogue: two garments, each in all three designs (prices are placeholders)
// ---------------------------------------------------------------------------
const GARMENTS = [
  { id: 'tee', name: 'Tee', colour: 'Black', body: '#141418', price: 35, long: false },
  { id: 'longsleeve', name: 'Longsleeve', colour: 'White', body: '#b6b3ac', price: 40, long: true },
];
// Each design is a cut-out PNG: `onDark` for the black tee, `onLight` (white ink turned
// black, the red kept) for the white longsleeve. printW is the chest print width in metres.
const DESIGNS = [
  { id: 'panthapit', name: 'PP', what: 'the PanthaPit logo', onDark: 'panthapit.png', onLight: 'panthapit-dark.png', printW: 0.24 },
  { id: 'dg', name: 'D&G', what: 'the red D&G print', onDark: 'dg.png', onLight: 'dg.png', printW: 0.27 },
  { id: 'peak', name: 'Peak', what: 'the Panthapit mountain and stars', onDark: 'peak.png', onLight: 'peak-dark.png', printW: 0.25 },
];
const prints = {};
const printImage = (file) => {
  if (!prints[file]) {
    const img = prints[file] = new Image();
    img.src = `./assets/designs/${file}?v=1`;
    img.decode().then(() => {
      for (const h of ALL) if (h.img === img) h.thumb = null; // redraw the cards with their print
      renderCards();
      if (HOODIES[state.hoodie].img === img) drawPrint(HOODIES[state.hoodie]);
    }, () => {});
  }
  return prints[file];
};
// One product per garment and design: six cards, the black tees first. HOODIES is the old name.
const PRODUCTS = GARMENTS.map((g) => DESIGNS.map((d) => ({
  id: `${d.id}-${g.id}`, name: `${d.name} ${g.name}`, colour: g.colour, price: g.price,
  blurb: `${g.colour} ${g.name.toLowerCase()} with ${d.what} on the chest.`,
  body: g.body, long: g.long, printW: d.printW, img: printImage(g.long ? d.onLight : d.onDark),
})));
const HOODIES = PRODUCTS.flat();
const ALL = HOODIES;
const SIZES = ['S', 'M', 'L', 'XL'];
const VIEWS = ['Front', 'Back'];

// The Mixamo models. `print` says where the chest and back sit on each one's
// texture (glTF UV, top-left origin), measured in Blender by ray-casting the rest
// pose; mToUv converts body metres to UV. Each hoodie is its own mesh. A model whose hoodie
// is part of the body would also need a mask texture (mask: './assets/...png').
const MODELS = [
  {
    id: 'ch28', name: 'Him', file: './assets/character-ch28.glb?v=1',
    isHoodie: (o) => o.name === 'Ch28_Hoody',
    skin: 'Ch28_Body', // his skin is cooled a touch in patchSkinMaterial
    print: { front: { u: 0.74, v: 0.78 }, back: { u: 0.14, v: 0.785 }, mToUv: 0.55 },
  },
  {
    // Ch02 ships with her own idle; her sweatshirt is split from the shorts into its own mesh.
    // She is slimmer, so mToUv is set below her true 0.51 to shrink the prints to her back
    id: 'ch02', name: 'Her', file: './assets/character-ch02.glb?v=1',
    isHoodie: (o) => o.name === 'Ch02_Sweatshirt',
    print: { front: { u: 0.159, v: 0.835 }, back: { u: 0.722, v: 0.845 }, mToUv: 0.42 },
  },
];

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
const state = {
  model: 0,
  hoodie: 0,
  size: 1,
  view: 0,
  row: 0,
  bag: JSON.parse(localStorage.getItem('pantha-bag') || '[]').filter((e) => ALL.some((h) => h.id === e.id) && SIZES.includes(e.size)),
  bagOpen: false,
  bagRow: 0,
};

const $ = (id) => document.getElementById(id);
const menuEl = $('menu');
const bagEl = $('bag');
const bagListEl = $('bag-list');
const enquiryEl = $('enquiry');
// Requests are emailed through Web3Forms (web3forms.com). Paste the access key it sends you
// here; it is meant to sit in public page code. Empty = the form says it isn't connected yet.
const ENQUIRY_KEY = '281c5b36-da2d-4b9f-878d-6049684dc252';

// ---------------------------------------------------------------------------
// Sound: short synthesized blips (no files)
// ---------------------------------------------------------------------------
let audio;
// M (or the hint button) mutes the blips; remembered between visits.
let muted = localStorage.getItem('pantha-muted') === '1';
function blip(freq = 660, length = 0.05, type = 'square', gain = 0.035) {
  if (muted) return;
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
  { id: 'hoodie', label: 'Item', get: () => HOODIES[state.hoodie].name, step: (d) => setHoodie(state.hoodie + d) },
  { id: 'size', label: 'Size', get: () => SIZES[state.size], step: (d) => { state.size = wrap(state.size + d, SIZES.length); } },
  { id: 'view', label: 'View', get: () => VIEWS[state.view], step: (d) => { state.view = wrap(state.view + d, 2); turnTo(state.view); } },
  { id: 'add', label: 'Add to bag', action: addToBag },
  { id: 'model', label: 'Model', get: () => MODELS[state.model].name, step: (d) => setModel(state.model + d) },
  { id: 'bag', label: 'Bag', action: openBag },
];
// rows drawn somewhere other than the menu list
const OWN_UI = { hoodie: 'cards', add: 'add-btn', model: 'model-box', bag: 'bag-btn' };

function wrap(i, n) { return (i % n + n) % n; }

// Hover only moves the highlight: rebuilding the rows under the mouse swapped out the very
// element about to be clicked, so the first click after moving onto a row (an arrow, a card) was lost.
function hoverRow(i) {
  state.row = i;
  sfx.move();
  for (const li of menuEl.children) {
    const on = Number(li.dataset.row) === i;
    li.classList.toggle('is-active', on);
    li.setAttribute('aria-selected', on);
  }
  cardsEl.classList.toggle('is-active', i === hoodieRow());
  renderButtons();
}
function hoverBagRow(i) {
  state.bagRow = i;
  sfx.move();
  for (const el of document.querySelectorAll('[data-bag-row]')) el.classList.toggle('is-active', Number(el.dataset.bagRow) === i);
}

function renderMenu() {
  menuEl.innerHTML = '';
  renderCards();
  renderButtons();
  rows.forEach((row, i) => {
    if (OWN_UI[row.id]) return; // cards, add-to-bag box and bag button draw themselves
    const li = document.createElement('li');
    li.setAttribute('role', 'option');
    li.className = (i === state.row ? 'is-active ' : '') + (row.step ? 'has-value' : '');
    li.dataset.row = i;
    li.setAttribute('aria-selected', i === state.row);
    const label = document.createElement('span');
    label.textContent = row.badge ? `${row.label} (${row.badge()})` : row.label;
    li.append(label);
    if (afterHours && row.id === 'size') {
      const meter = document.createElement('span');
      meter.className = 'size-meter';
      meter.setAttribute('aria-hidden', 'true');
      for (let size = 0; size < SIZES.length; size++) {
        const pip = document.createElement('i');
        if (size <= state.size) pip.className = 'lit';
        meter.append(pip);
      }
      li.append(meter);
    }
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
    li.addEventListener('pointerenter', (e) => { if (mouseLed(e) && state.row !== i) hoverRow(i); });
    li.addEventListener('click', () => { state.row = i; accept(); });
    menuEl.append(li);
  });
  renderItem();
}

// "Add to bag" box under the menu, the model switch (bottom left) and the bag button
// (bottom right) are rows too, so arrow keys and a gamepad reach them like everything else.
const addBtn = $('add-btn');
const bagBtn = $('bag-btn');
const modelBox = $('model-box');
// The After Hours HUD docks the Him / Her switch on top of the wardrobe.
function mountPlayerRail() {
  const panel = $('panel');
  const dock = document.createElement('div');
  dock.className = 'wardrobe-dock';
  panel.before(dock);
  dock.append(modelBox, panel);
}

function renderButtons() {
  addBtn.classList.toggle('is-active', rows[state.row].id === 'add');
  modelBox.classList.toggle('is-active', rows[state.row].id === 'model');
  for (const pick of modelBox.querySelectorAll('[data-pick]')) pick.setAttribute('aria-pressed', Number(pick.dataset.pick) === state.model);
  bagBtn.classList.toggle('is-active', rows[state.row].id === 'bag');
  $('bag-count').textContent = state.bag.length;
  bagBtn.classList.toggle('has-items', state.bag.length > 0);
  bagBtn.setAttribute('aria-label', `Bag, ${state.bag.length} item${state.bag.length === 1 ? '' : 's'}`);
}
for (const [el, id] of [[addBtn, 'add'], [bagBtn, 'bag'], [modelBox, 'model']]) {
  const index = rows.findIndex((r) => r.id === id);
  el.addEventListener('pointerenter', (e) => {
    if (mouseLed(e) && state.row !== index && !state.bagOpen) hoverRow(index);
  });
  el.addEventListener('click', (e) => {
    state.row = index;
    const pick = e.target.closest('[data-pick]');
    if (pick) { if (Number(pick.dataset.pick) !== state.model) { sfx.change(); setModel(Number(pick.dataset.pick)); } else renderMenu(); }
    else if (id === 'model') return; // only Him and Her switch; the PLAYER label and the gaps do nothing
    else if (rows[index].action) rows[index].action(e);
    else change(Number(e.target.closest('[data-dir]')?.dataset.dir ?? 1));
  });
}

function arrowButton(char, dir, rowIndex) {
  const b = document.createElement('button');
  b.className = 'arrow';
  b.type = 'button';
  b.dataset.arrow = dir < 0 ? 'prev' : 'next'; // drawn in CSS, so it centres on the text (Unbounded has no ◂ ▸)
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
    const img = document.createElement('img');
    img.src = shirtThumb(h);
    img.alt = '';
    img.draggable = false;
    card.append(img);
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
      if (mouseLed(e) && state.row !== hoodieRow()) hoverRow(hoodieRow());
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
    // nothing selected (the mouse left the bag): the first press picks the first or last row
    state.bagRow = state.bagRow < 0 ? (d > 0 ? 0 : n - 1) : wrap(state.bagRow + d, n);
    sfx.move();
    renderBag();
    return;
  }
  state.row = wrap(state.row + d, rows.length);
  sfx.move();
  renderMenu();
}

function change(d) {
  if (state.bagOpen) {
    // Back (left) and Request (right) sit side by side: left / right step between them
    const list = bagRows();
    if (!list[state.bagRow]?.button) return;
    const to = list.findIndex((r) => r.button === (d < 0 ? 'back' : 'request'));
    if (to >= 0 && to !== state.bagRow) { state.bagRow = to; sfx.move(); renderBag(); }
    return;
  }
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
    const h = ALL.find((x) => x.id === entry.id) ?? ALL[0];
    return {
      // the product title as on the panel, a dot, the size; the price sits apart on the right
      label: `${h.name} · ${h.colour} · ${entry.size}`, value: `€${h.price}`,
      action: () => { state.bag.splice(i, 1); saveBag(); sfx.back(); state.bagRow = Math.min(state.bagRow, bagRows().length - 1); renderBag(); renderMenu(); },
      hint: 'Remove',
    };
  });
  // the two actions sit in their own panel under the bag (see renderBag)
  if (state.bag.length) list.push({ label: 'Request these pieces', value: '→', action: openEnquiry, button: 'request' });
  list.push({ label: 'Back', value: 'Esc', action: closeBag, button: 'back' });
  return list;
}

// Like a website: the mouse highlight goes when the pointer leaves the bag's rows or buttons.
// Keys and the gamepad bring the selection back (see move).
for (const id of ['bag-list', 'bag-actions']) {
  $(id).addEventListener('pointerleave', (e) => {
    if (e.pointerType !== 'mouse' || !state.bagOpen || state.bagRow < 0) return;
    state.bagRow = -1;
    renderBag();
  });
}
function renderBag() {
  bagListEl.innerHTML = '';
  const actionsEl = $('bag-actions');
  actionsEl.innerHTML = '';
  const list = bagRows();
  if (!state.bag.length) {
    const li = document.createElement('li');
    li.className = 'bag-empty';
    li.textContent = 'Nothing in here yet';
    bagListEl.append(li);
  }
  list.forEach((row, i) => {
    if (row.button) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `bag-action bag-${row.button}` + (i === state.bagRow ? ' is-active' : '');
      button.dataset.bagRow = i;
      button.innerHTML = '<span></span><span class="value"></span>';
      button.firstChild.textContent = row.label;
      button.lastChild.textContent = row.value;
      button.addEventListener('pointerenter', (e) => { if (mouseLed(e) && state.bagRow !== i) hoverBagRow(i); });
      button.addEventListener('click', () => { state.bagRow = i; row.action(); });
      // Back sits on the left, Request on the right
      if (row.button === 'back') actionsEl.prepend(button); else actionsEl.append(button);
      return;
    }
    const li = document.createElement('li');
    li.className = i === state.bagRow ? 'is-active' : '';
    li.dataset.bagRow = i;
    const label = document.createElement('span');
    label.textContent = row.label;
    const value = document.createElement('span');
    value.className = 'value';
    value.textContent = row.value;
    li.append(label, value);
    if (row.hint) {
      // a grey cross instead of the word Remove; the whole row still removes the piece
      const cross = document.createElement('span');
      cross.className = 'bag-remove';
      cross.innerHTML = '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 2l6 6M8 2l-6 6"/></svg>';
      li.append(cross);
      li.setAttribute('aria-label', `Remove ${row.label}, ${row.value}`);
    }
    li.addEventListener('pointerenter', (e) => { if (mouseLed(e) && state.bagRow !== i) hoverBagRow(i); });
    li.addEventListener('click', () => { state.bagRow = i; row.action(); });
    bagListEl.append(li);
  });
  const total = state.bag.reduce((sum, e) => sum + (ALL.find((x) => x.id === e.id)?.price ?? 0), 0);
  $('bag-total').innerHTML = `<span>Total</span><span>€${total}</span>`;
}

function openBag(e) {
  state.bagOpen = true;
  $('bag-note').textContent = "Nothing is for sale. Send a request with your details and we'll get back to you.";
  // opened with a click or tap: nothing highlighted, like a website; with keys or a pad the first row is
  state.bagRow = e?.detail > 0 ? -1 : 0;
  bagEl.hidden = false;
  sfx.accept();
  renderBag();
}

function closeBag() {
  state.bagOpen = false;
  closeEnquiry(false);
  bagEl.hidden = true;
  sfx.back();
  renderMenu();
}

// Nothing is for sale: the bag becomes a request that is emailed to the shop.
const enquiryOpen = () => state.bagOpen && !enquiryEl.hidden;

function openEnquiry() {
  sfx.accept();
  $('bag-note').hidden = true;
  bagListEl.hidden = true;
  $('bag-actions').hidden = true;
  enquiryEl.hidden = false;
  $('enquiry-status').textContent = '';
  enquiryEl.elements.name.focus();
}

function closeEnquiry(sound = true) {
  if (enquiryEl.hidden) return;
  if (sound) sfx.back();
  enquiryEl.hidden = true;
  bagListEl.hidden = false;
  $('bag-actions').hidden = false;
  $('bag-note').hidden = false;
  document.activeElement?.blur();
}

$('enquiry-back').addEventListener('click', () => closeEnquiry());

enquiryEl.addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = enquiryEl.elements;
  const status = $('enquiry-status');
  const send = enquiryEl.querySelector('.enquiry-send');
  if (!form.name.value.trim() || !form.email.checkValidity() || !form.email.value.trim()) {
    status.textContent = 'Please add your name and a valid email.';
    return;
  }
  if (!ENQUIRY_KEY) { status.textContent = "Requests aren't connected yet. Please try again soon."; return; }
  const pieces = state.bag.map((entry) => {
    const h = ALL.find((x) => x.id === entry.id) ?? ALL[0];
    return `${h.name} ${h.colour} · ${entry.size}`;
  });
  send.disabled = true;
  status.textContent = 'Sending…';
  try {
    const res = await fetch('https://api.web3forms.com/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        access_key: ENQUIRY_KEY,
        subject: `Pantha Supply request: ${pieces.length} piece${pieces.length === 1 ? '' : 's'}`,
        from_name: 'Pantha Supply',
        botcheck: form.botcheck.checked,
        name: form.name.value.trim(),
        email: form.email.value.trim(),
        'phone / instagram': form.contact.value.trim(),
        country: form.country.value.trim(),
        message: form.message.value.trim(),
        pieces: pieces.join('\n'),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) throw new Error(data.message || res.status);
    state.bag = [];
    saveBag();
    enquiryEl.reset();
    closeEnquiry(false);
    sfx.accept();
    renderBag();
    renderMenu();
    $('bag-note').textContent = "Thanks! We got your request and will get back to you by email.";
  } catch (err) {
    console.error(err);
    status.textContent = "That didn't go through. Please try again in a moment.";
  } finally {
    send.disabled = false;
  }
});

let toastTimer;
function toast(text) {
  const el = $('toast');
  el.textContent = text;
  el.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-on'), 1800);
}

// The menus re-render on every step, and the browser then fires pointerenter on the new rows
// under a mouse that is just resting there, which snapped the selection back to that row.
// So a pointerenter at the spot where the mouse was at the last key or pad press is ignored.
let mouseX = NaN, mouseY = NaN, keyX = NaN, keyY = NaN;
for (const type of ['pointermove', 'pointerover', 'pointerdown']) addEventListener(type, (e) => { if (e.pointerType === 'mouse') { mouseX = e.clientX; mouseY = e.clientY; } }, { passive: true, capture: true });
function keyPressed() { keyX = mouseX; keyY = mouseY; }
function mouseLed(e) { return e.pointerType === 'mouse' && !(Math.abs(e.clientX - keyX) < 2 && Math.abs(e.clientY - keyY) < 2); }

// ---------------------------------------------------------------------------
// Input: keyboard, gamepad
// ---------------------------------------------------------------------------
addEventListener('keydown', (e) => {
  const k = e.key;
  keyPressed();
  // While the request form is open, keys type into it; only Esc leaves.
  if (enquiryOpen()) { if (k === 'Escape') { closeEnquiry(); e.preventDefault(); } return; }
  if (battle.on) { endBattle(); e.preventDefault(); return; } // any key ends the battle
  if (k === 'b' || k === 'B') { startBattle(); e.preventDefault(); return; }
  if (k === 'm' || k === 'M') { toggleMute(); e.preventDefault(); return; }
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
  if (!gp || enquiryOpen()) return;
  const ax = gp.axes[0] ?? 0;
  const ay = gp.axes[1] ?? 0;
  const input = {
    up: gp.buttons[12]?.pressed || ay < -0.5,
    down: gp.buttons[13]?.pressed || ay > 0.5,
    left: gp.buttons[14]?.pressed || ax < -0.5,
    right: gp.buttons[15]?.pressed || ax > 0.5,
    a: gp.buttons[0]?.pressed,
    b: gp.buttons[1]?.pressed,
    y: gp.buttons[3]?.pressed,
  };
  const fire = { up: () => move(-1), down: () => move(1), left: () => change(-1), right: () => change(1), a: accept, b: back, y: startBattle };
  for (const key in input) {
    if (input[key]) {
      keyPressed();
      const repeat = key === 'a' || key === 'b' || key === 'y' ? Infinity : 160;
      if (!pad.held[key]) {
        if (battle.on) endBattle(); // any button ends the battle
        else fire[key]();
        pad.next[key] = now + 380;
      }
      else if (battle.on) { /* held through the battle: ignore */ }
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
// Keep the low-resolution scene buffer; After Hours multisamples its edges.
const afterHours = document.documentElement.dataset.room === 'after-hours';
const RETRO_LINES = afterHours ? 640 : 480;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: afterHours, alpha: true, powerPreference: 'low-power' });
const useAlphaCoverage = afterHours && renderer.getContext().getContextAttributes()?.antialias === true;
renderer.toneMapping = THREE.NoToneMapping;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#120a0a');
scene.fog = new THREE.Fog('#120a0a', 7, 13);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;

const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50);

// flat, bright game lighting: lots of ambient, one warm key, coloured accents
const studioLights = new THREE.Group();
scene.add(studioLights);
studioLights.add(new THREE.AmbientLight('#e9dccf', 1.1));
const key = new THREE.DirectionalLight('#fff1e0', 1.9);
key.position.set(2.2, 3.5, 4);
studioLights.add(key);
const neonLight = new THREE.PointLight('#a50f18', 3.5, 4, 1.6);
neonLight.position.set(-0.1, 2.15, -1.8);
studioLights.add(neonLight);
const lampLight = new THREE.PointLight('#6ef0ff', 3, 3.2, 1.5);
lampLight.position.set(2.15, 1.25, -1.55);
studioLights.add(lampLight);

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

// Entrance: the room starts dark, the neon stutters on, then the ceiling lights flicker up.
// Each light remembers its full value; tick() scales them until the entrance is over.
const entrance = { start: 0, done: false, neon: 1, room: 1, surfaces: new Map(), emitters: new Map(), lights: new Map(), background: null };
// A fluorescent tube striking: [share of the run, level], held until the next step.
const STRIKE = [[0, 0], [0.06, 1], [0.12, 0], [0.3, 0], [0.34, 0.7], [0.4, 0.05], [0.55, 1], [0.6, 0.25], [0.68, 1]];
function strike(e, from, length) {
  if (e <= from) return 0;
  const p = (e - from) / length;
  if (p >= 1) return 1;
  let level = 0;
  for (const [at, value] of STRIKE) if (p >= at) level = value;
  return level;
}
function rememberRoomLights() {
  room.traverse((obj) => {
    if (obj.isLight && obj !== bakedNeon) entrance.lights.set(obj, obj.intensity);
    if (!obj.isMesh || !obj.material?.color) return;
    const list = obj.userData.webEmissionStrength !== undefined ? entrance.emitters : entrance.surfaces;
    list.set(obj.material, obj.material.color.clone());
  });
  entrance.background = scene.background.clone();
  // the soft image-based light on the character has to come up with the room, or it glows in the dark
  entrance.environment = scene.environmentIntensity;
}
function setEntrance(neon, lit) {
  entrance.neon = neon;
  entrance.room = lit;
  for (const [material, base] of entrance.emitters) material.color.copy(base).multiplyScalar(neon);
  for (const [material, base] of entrance.surfaces) material.color.copy(base).multiplyScalar(lit);
  for (const [light, base] of entrance.lights) light.intensity = base * lit;
  if (entrance.environment !== undefined) scene.environmentIntensity = entrance.environment * lit;
  if (entrance.background) {
    scene.background.copy(entrance.background).multiplyScalar(lit);
    scene.fog.color.copy(scene.background);
  }
}
function playEntrance(now) {
  const e = (now - entrance.start) / 1000;
  const smooth = (a, b) => THREE.MathUtils.smoothstep(e, a, b);
  // flickers even with Reduce Motion on, as the owner asked
  const neon = strike(e, 0.1, 0.55);
  // the neon is on by ~0.65 s; the room holds dark for half a second before it flickers up
  const lit = strike(e, 1.15, 0.6) * smooth(1.15, 1.8);
  setEntrance(neon, lit);
  if (e > 1.9) { setEntrance(1, 1); entrance.done = true; }
}
let mainPoster, neonSign;
let bakedNeon;
let bakedNeonIntensity = 0;
// The phone view is narrow, so the back-wall poster and neon sign shift left
// to stay on screen beside his head.
function placePoster() {
  if (!mainPoster) return;
  const phone = innerWidth <= 760;
  mainPoster.position.x = phone ? -0.7 : -1.75;
  mainPoster.position.y = phone ? 1.58 : 1.75;
  if (neonSign) neonSign.position.x = phone ? -0.3 : -0.1;
}
function buildCouch(frameFabric, cushionFabric, pillowFabric) {
  // puffy 70s/80s couch in the left foreground: rolled arms, fat cushions, low base

  const rounded = (w, h, d, r, mat) => new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), mat);
  const couch = new THREE.Group();
  const couchBase = rounded(2.2, 0.2, 0.86, 0.08, frameFabric);
  couchBase.position.y = 0.16;
  const backFrame = rounded(2.06, 0.5, 0.2, 0.09, frameFabric);
  backFrame.position.set(0, 0.5, -0.33);
  couch.add(couchBase, backFrame);
  for (const side of [-1, 1]) {
    const arm = rounded(0.28, 0.46, 0.86, 0.12, frameFabric);
    arm.position.set(side * 0.97, 0.3, 0);
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.86, 12), frameFabric);
    roll.rotation.x = Math.PI / 2;
    roll.position.set(side * 0.99, 0.55, 0);
    couch.add(arm, roll);
  }
  for (const x of [-0.56, 0, 0.56]) {
    const seat = rounded(0.58, 0.2, 0.7, 0.09, cushionFabric);
    seat.position.set(x, 0.35, 0.06);
    const back = rounded(0.58, 0.46, 0.2, 0.1, cushionFabric);
    back.position.set(x, 0.66, -0.2);
    back.rotation.x = -0.14;
    couch.add(seat, back);
  }
  const legMat = new THREE.MeshLambertMaterial({ color: '#2a1a10' });
  for (const [x, z] of [[-1, -0.36], [1, -0.36], [-1, 0.36], [1, 0.36]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.025, 0.07, 8), legMat);
    leg.position.set(x, 0.035, z);
    couch.add(leg);
  }
  const pillow = rounded(0.42, 0.36, 0.14, 0.07, pillowFabric);
  pillow.position.set(0.56, 0.62, -0.06);
  pillow.rotation.set(-0.25, 0, 0.18);
  couch.add(pillow);
  couch.position.set(-2.55, 0, 1.25);
  couch.rotation.y = 1.15;
  return couch;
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
    // Unbounded is wide: shrink the type until the words and their glow fit the canvas
    let size = 64;
    ctx.font = `800 ${size}px Unbounded, "Arial Black", sans-serif`;
    const fit = w - 2 * 34; // leave space for the widest glow
    const textW = ctx.measureText('PANTHA PIT').width;
    if (textW > fit) size = Math.floor(size * fit / textW);
    ctx.font = `800 ${size}px Unbounded, "Arial Black", sans-serif`;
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

  room.add(buildCouch(
    lambert({ color: '#2b4639' }), lambert({ color: '#365b4a' }), lambert({ color: '#e8a33d' }),
  ));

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
// Chest print texture, drawn in the character's UV space
// ---------------------------------------------------------------------------
const PRINT_SIZE = 2048;
const printCanvas = document.createElement('canvas');
printCanvas.width = printCanvas.height = PRINT_SIZE;
const printTexture = new THREE.CanvasTexture(printCanvas);
printTexture.flipY = false;
printTexture.colorSpace = THREE.SRGBColorSpace;
printTexture.anisotropy = 4;

function drawPrint(h) {
  const ctx = printCanvas.getContext('2d');
  ctx.clearRect(0, 0, PRINT_SIZE, PRINT_SIZE);
  const { front: f, mToUv } = MODELS[state.model].print;
  const m = (metres) => metres * mToUv; // body metres -> UV

  if (h.img?.naturalWidth) {
    // centred high on the chest, just under the collar
    const w = m(h.printW * 0.8) * PRINT_SIZE;
    const ht = w * h.img.naturalHeight / h.img.naturalWidth;
    ctx.drawImage(h.img, f.u * PRINT_SIZE - w / 2, (f.v - m(0.01)) * PRINT_SIZE - ht / 2, w, ht);
  }
  printTexture.needsUpdate = true;
}

// ---------------------------------------------------------------------------
// Character
// ---------------------------------------------------------------------------
// White = all hoodie (for a model whose hoodie is its own mesh)
const fullMask = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
fullMask.needsUpdate = true;
const hoodieUniforms = {
  hoodieMask: { value: fullMask },
  hoodiePrint: { value: printTexture },
  hoodieColor: { value: new THREE.Color(HOODIES[0].body) },
};
const targetColor = new THREE.Color(HOODIES[0].body);

// His skin texture reads a little yellow/orange: pull its warm tones slightly toward neutral
// and a hair cooler. Only warm pixels move, so eyes, teeth and dark parts stay as they are.
function patchSkinMaterial(material) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      {
        vec3 c = diffuseColor.rgb;
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        float warm = smoothstep(0.0, 0.08, c.r - c.b);
        vec3 cool = mix(vec3(l), c, 0.86) * vec3(1.0, 0.975, 1.05);
        diffuseColor.rgb = mix(c, cool, warm);
      }`);
  };
  material.customProgramCacheKey = () => 'skin';
  material.needsUpdate = true;
}

function patchHoodieMaterial(material) {
  material.roughness = 0.9;
  material.metalness = 0;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, hoodieUniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D hoodieMask;
        uniform sampler2D hoodiePrint;
        uniform vec3 hoodieColor;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          float mask = texture2D(hoodieMask, vMapUv).r;
          // fabric shading from the original navy texture, kept as a brightness ratio
          vec3 srgb = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(1.0 / 2.2));
          float l = dot(srgb, vec3(0.2126, 0.7152, 0.0722));
          // capped low on the bright side: the original texture has a light mesh panel across the
          // chest and back yoke, which read as a shiny patch; the dark folds and seams still shade
          float detail = mix(1.0, clamp(l / 0.078, 0.35, 1.04), 0.75);
          vec3 fabric = hoodieColor * detail;
          vec4 print = texture2D(hoodiePrint, vMapUv);
          fabric = mix(fabric, print.rgb * mix(1.0, detail, 0.5), print.a);
          diffuseColor.rgb = mix(diffuseColor.rgb, fabric, mask);
        }`);
  };
  material.customProgramCacheKey = () => 'hoodie';
  material.needsUpdate = true;
}

let character; // root of the model on screen
const boneKey = (name) => name.replace(/^mixamorig\d*:?/, '');
// a skeleton's rest pose, keyed by bone name without the mixamorig prefix
function restPose(root) {
  const rest = {};
  root.traverse((o) => {
    if (/^mixamorig/.test(o.name)) rest[boneKey(o.name)] = { q: o.quaternion.clone(), p: o.position.clone(), node: o };
  });
  return rest;
}
const loadHeadspin = () => (loadHeadspin.p ??= new GLTFLoader().loadAsync('./assets/headspin.glb?v=1').then((g) => ({
  rest: restPose(g.scene),
  start: g.animations.find((a) => a.name === 'headspin-start'),
  loop: g.animations.find((a) => a.name === 'headspin-loop'),
})));

async function loadModel(model) {
  if (model.loading) return model.loading;
  model.loading = (async () => {
    const [gltf, mask, headspin] = await Promise.all([
      new GLTFLoader().loadAsync(model.file),
      model.mask ? new THREE.TextureLoader().loadAsync(model.mask) : null,
      loadHeadspin(),
    ]);
    if (mask) {
      mask.flipY = false;
      mask.colorSpace = THREE.NoColorSpace;
    }
    model.maskTexture = mask ?? fullMask;
    const root = gltf.scene;
    const hairEdges = [];
    root.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.frustumCulled = false;
      if (model.isHoodie(o)) {
        o.userData.hoodie = true;
        o.material = o.material.clone(); // other parts may share the original
        patchHoodieMaterial(o.material);
      } else {
        if (o.name === model.skin) { o.material = o.material.clone(); patchSkinMaterial(o.material); } // pants and shoes share it
        o.material.roughness = Math.max(o.material.roughness, 0.7);
      }
      if (o.material.transparent) {
        // Hair is drawn in two passes. The solid strands are a depth-writing cutout, so
        // overlapping hair cards sort correctly; a second, blended pass over them draws the
        // soft alpha (the faded hairline, wispy edges) that a hard cutoff turns into spikes.
        const soft = o.material.clone();
        soft.alphaTest = 0;
        soft.depthWrite = false;
        o.material.transparent = false;
        o.material.alphaTest = 0.5;
        o.material.depthWrite = true;
        hairEdges.push([o, soft]);
      }
      if (useAlphaCoverage && o.material.alphaTest > 0) o.material.alphaToCoverage = true;
    });
    for (const [hair, soft] of hairEdges) {
      const edge = hair.clone(); // a skinned clone shares the skeleton, so it follows the head
      edge.material = soft;
      edge.castShadow = false;
      edge.renderOrder = 1;
      hair.parent.add(edge);
    }

    const rest = restPose(root);
    // a model's own idle if it has one, else the first model's
    if (gltf.animations[0]) model.idleSource = { clip: gltf.animations[0], rest };
    else model.idleSource = (await MODELS[0].loading).idleSource;
    const idle = model.idleSource;
    const mixer = new THREE.AnimationMixer(root);
    const action = (src, clip) => mixer.clipAction(retarget(clip, src.rest, rest));
    model.mixer = mixer;
    model.actions = {
      idle: action(idle, idle.clip),
      start: action(headspin, headspin.start),
      loop: action(headspin, headspin.loop),
    };
    model.actions.start.setLoop(THREE.LoopOnce, 1);
    model.actions.start.clampWhenFinished = true;
    // the start clip ends on the loop's first frame, so hand over almost instantly
    mixer.addEventListener('finished', (e) => {
      if (e.action !== model.actions.start || !battle.on) return;
      model.actions.loop.reset().play().crossFadeFrom(model.actions.start, 0.06, false);
    });
    model.actions.idle.play();
    mixer.update(0);

    // stand on the floor, centred
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    root.position.x -= (box.min.x + box.max.x) / 2;
    root.position.z -= (box.min.z + box.max.z) / 2;
    root.position.y -= box.min.y;
    model.baseY = root.position.y;
    model.lift = 0;
    // body parts that touch the floor in the headspin, with how far their joint sits
    // inside the surface (skull, palm, kneecap); used to keep them above the floor
    model.contacts = [['HeadTop_End', 0.045], ['LeftHand', 0.04], ['RightHand', 0.04], ['LeftLeg', 0.065], ['RightLeg', 0.065]]
      .map(([key, depth]) => [rest[key]?.node, depth])
      .filter(([node]) => node);
    root.visible = false;
    turntable.add(root);
    model.root = root;
    return model;
  })();
  return model.loading;
}

// Play a Mixamo clip on a (possibly different) Mixamo skeleton. Each rotation key is
// applied as a change from the source's rest pose on top of the target's own rest
// pose. The hips also keep their movement, scaled to the target's hip height; other
// translations are dropped since the bodies have different proportions.
function retarget(clip, sourceRest, targetRest) {
  const tracks = [];
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  for (const track of clip.tracks) {
    const [node, prop] = track.name.split('.');
    const key = boneKey(node);
    const src = sourceRest[key];
    const dst = targetRest[key];
    if (!src || !dst) continue;
    const values = track.values.slice();
    if (prop === 'quaternion') {
      const delta = src.q.clone().invert();
      for (let i = 0; i < values.length; i += 4) {
        q.fromArray(values, i).premultiply(delta).premultiply(dst.q);
        q.toArray(values, i);
      }
      tracks.push(new THREE.QuaternionKeyframeTrack(`${dst.node.name}.quaternion`, track.times, values));
    } else if (prop === 'position' && key === 'Hips') {
      const scale = dst.p.length() / src.p.length();
      for (let i = 0; i < values.length; i += 3) {
        v.fromArray(values, i).sub(src.p).multiplyScalar(scale).add(dst.p);
        v.toArray(values, i);
      }
      tracks.push(new THREE.VectorKeyframeTrack(`${dst.node.name}.position`, track.times, values));
    }
  }
  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}

// ---------------------------------------------------------------------------
// Breakdance: headspin until the next click, tap or key
// ---------------------------------------------------------------------------
const battle = { on: false, since: 0, until: 0, endedAt: 0 };
// The clips were made for the floor of the original animation, so head, hands and
// knees can dip below ours. Raise the whole body just enough to keep them on top.
const _contact = new THREE.Vector3();
function keepAboveFloor(model, dt) {
  let need = 0;
  for (const [node, depth] of model.contacts) {
    node.getWorldPosition(_contact);
    need = Math.max(need, depth - (_contact.y - model.lift));
  }
  // rise fast so nothing pokes through, settle back down gently
  model.lift = THREE.MathUtils.damp(model.lift, need, need > model.lift ? 25 : 6, dt);
  model.root.position.y = model.baseY + model.lift;
}

function startBattle() {
  const model = MODELS[state.model];
  if (battle.on || !model.actions) return;
  battle.on = true;
  battle.since = performance.now();
  const { idle, start, loop } = model.actions;
  loop.stop();
  start.reset().play().crossFadeFrom(idle, 0.35, false);
  document.documentElement.classList.add('is-battle');
  sfx.accept();
}
function endBattle() {
  if (!battle.on) return;
  battle.on = false;
  battle.endedAt = performance.now();
  battle.until = battle.endedAt + 900;
  document.documentElement.classList.remove('is-battle');
  for (const model of MODELS) {
    if (!model.actions) continue;
    const { idle, start, loop } = model.actions;
    if (!start.isRunning() && !loop.isRunning()) continue;
    idle.reset().play();
    if (loop.isRunning()) { idle.crossFadeFrom(loop, 0.6, false); start.stop(); }
    else { idle.crossFadeFrom(start, 0.6, false); loop.stop(); }
  }
  sfx.back();
}
// any click or tap ends it (the one that started it has already happened)
addEventListener('pointerdown', () => {
  if (battle.on && performance.now() - battle.since > 150) endBattle();
}, true);
function showMute() {
  $('mute-label').textContent = muted ? 'Unmute' : 'Mute';
  $('mute-btn').setAttribute('aria-pressed', muted);
}
function toggleMute() {
  muted = !muted;
  localStorage.setItem('pantha-muted', muted ? '1' : '0');
  showMute();
  if (!muted) sfx.change();
  toast(muted ? 'Sound off' : 'Sound on');
}
showMute();
$('mute-btn').addEventListener('click', (e) => { e.stopPropagation(); toggleMute(); });

$('battle-btn').addEventListener('click', (e) => {
  e.stopPropagation();
  if (performance.now() - battle.endedAt < 400) return; // this click just ended one
  startBattle();
});

async function setModel(i) {
  endBattle();
  const next = wrap(i, MODELS.length);
  state.model = next;
  const model = MODELS[next];
  if (!model.root) toast('Loading model…');
  await loadModel(model);
  if (state.model !== next) return; // switched again while loading
  showModel(model);
  renderMenu();
}

function showModel(model) {
  for (const m of MODELS) if (m.root) m.root.visible = m === model;
  character = model.root;
  hoodieUniforms.hoodieMask.value = model.maskTexture;
  drawPrint(HOODIES[state.hoodie]);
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
const frame = { x: 0, y: 0.95, dist: 5.4, cameraX: 0 };
function resize() {
  const w = innerWidth;
  const h = innerHeight;
  renderer.setPixelRatio(Math.min(RETRO_LINES / h, devicePixelRatio));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  const phone = w <= 760;
  // Look slightly across the rug on tall screens to keep the fixed wall sign in frame.
  frame.cameraX = phone && afterHours ? -0.8 * THREE.MathUtils.clamp((0.85 - camera.aspect) / 0.4, 0, 1) : 0;
  if (phone) {
    // camera trucked a little to the left (aim and position move together)
    frame.x = afterHours ? -0.08 : 0;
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
    frame.dist = Math.max(afterHours ? 4.15 : 3.75, 3.2 / camera.aspect);
    camera.setViewOffset(w, h, -w * 0.2, 0, w, h);
  }
  camera.updateProjectionMatrix();
  placePoster();
}
addEventListener('resize', resize);

// ---------------------------------------------------------------------------
// Card thumbnails: a tee drawn flat-on like a ghost-mannequin shot, small and
// pixelly to match the game look (shown with image-rendering: pixelated).
// Drawn on a 240 x 300 layout, output at TEE_W x TEE_H.
// ---------------------------------------------------------------------------
const SHIRT = new Path2D('M96 50 Q120 44 144 50 L180 60 Q200 70 218 98 L196 128 Q186 122 178 118 L181 252 Q120 259 59 252 L62 118 Q54 122 44 128 L22 98 Q40 70 60 60 Z');
// Longsleeve: same body, sleeves hanging a little away from it down to ribbed cuffs.
const LONG = new Path2D('M96 50 Q120 44 144 50 L180 60 Q200 68 206 92 L226 238 L203 243 L183 128 L181 252 Q120 259 59 252 L57 128 L37 243 L14 238 L34 92 Q40 68 60 60 Z');
const TEE_W = 136;
const TEE_H = 170;
const PRINT_SCALE = 4;
function shirtThumb(h) {
  if (h.thumb) return h.thumb;
  const c = document.createElement('canvas');
  c.width = TEE_W;
  c.height = TEE_H;
  const ctx = c.getContext('2d');
  const k = TEE_W / 240;
  ctx.scale(k, k);
  const dark = new THREE.Color(h.body).getHSL({}).l < 0.2;
  const SHAPE = h.long ? LONG : SHIRT;
  // fabric
  ctx.fillStyle = dark ? '#1a1a1f' : h.body;
  ctx.fill(SHAPE);
  ctx.save();
  ctx.clip(SHAPE);
  const blurred = (px, draw) => { ctx.save(); ctx.filter = `blur(${px * k}px)`; draw(); ctx.restore(); };
  // Soft product-shot light: a lit chest, a shadow just inside the outline for volume,
  // a few gentle drape folds, all low contrast so the cloth stays clean.
  const shade = (alpha) => `rgba(0,0,0,${dark ? alpha : alpha * 0.38})`;
  const shine = (alpha) => `rgba(255,255,255,${dark ? alpha : alpha * 2.2})`;
  let g = ctx.createRadialGradient(112, 118, 8, 112, 130, 150);
  g.addColorStop(0, shine(0.09));
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 240, 300);
  g = ctx.createLinearGradient(0, 170, 0, 258);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, shade(0.22));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 240, 300);
  blurred(8, () => {
    ctx.strokeStyle = shade(0.45);
    ctx.lineWidth = 18;
    ctx.stroke(SHAPE);
  });
  // a fold: its shadow, with a faint highlight just above
  const fold = (path, width, low, high) => {
    blurred(3.5, () => {
      ctx.lineCap = 'round';
      ctx.lineWidth = width;
      ctx.strokeStyle = high;
      ctx.translate(0, -3);
      ctx.stroke(path);
      ctx.translate(0, 3);
      ctx.strokeStyle = low;
      ctx.stroke(path);
    });
  };
  // drape from the armpits toward the chest, and one across the waist
  fold(new Path2D('M66 128 Q86 150 92 178 M174 128 Q154 150 148 178'), 4, shade(0.3), shine(0.05));
  fold(new Path2D('M84 212 Q122 226 160 206'), 4, shade(0.22), shine(0.05));
  if (h.long) {
    // the sleeves part from the body, with a bend at each elbow
    fold(new Path2D('M186 138 L198 232 M54 138 L42 232'), 3, shade(0.35), shine(0));
    fold(new Path2D('M196 168 Q206 176 214 168 M44 168 Q34 176 26 168'), 3, shade(0.28), shine(0.06));
  } else {
    fold(new Path2D('M52 106 Q60 100 66 92 M188 106 Q180 100 174 92'), 3, shade(0.3), shine(0.05));
  }
  // stitched hems
  ctx.strokeStyle = shade(0.3);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(60, 245); ctx.quadraticCurveTo(120, 252, 181, 245);
  if (h.long) { ctx.moveTo(17, 228); ctx.lineTo(40, 233); ctx.moveTo(223, 228); ctx.lineTo(200, 233); }
  else { ctx.moveTo(28, 103); ctx.lineTo(48, 120); ctx.moveTo(212, 103); ctx.lineTo(192, 120); }
  ctx.stroke();
  // inside of the back neck, then the rib collar; drawn inside the outline so the
  // rib lies flat in the neckline instead of poking up past the shoulders
  ctx.fillStyle = 'rgba(0,0,0,.6)';
  ctx.beginPath();
  ctx.moveTo(96, 50); ctx.quadraticCurveTo(120, 44, 144, 50); ctx.quadraticCurveTo(120, 74, 96, 50);
  ctx.fill();
  ctx.lineCap = 'butt';
  for (const [colour, width, dy] of [[dark ? '#1a1a1f' : h.body, 7, 0], ['rgba(0,0,0,.2)', 7, 0], ['rgba(255,255,255,.1)', 1.5, -2.6], ['rgba(0,0,0,.25)', 1.2, 3.4]]) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(93, 49 + dy); ctx.quadraticCurveTo(120, 80 + dy, 147, 49 + dy);
    ctx.stroke();
  }
  ctx.restore();
  // knit: a fine weave plus grain, only on the cloth
  const px = ctx.getImageData(0, 0, TEE_W, TEE_H);
  const d = px.data;
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
  for (let y = 0; y < TEE_H; y++) {
    for (let x = 0; x < TEE_W; x++) {
      const i = (y * TEE_W + x) * 4;
      if (d[i + 3] < 8) continue;
      const n = ((x + (y >> 1)) % 2 ? 2 : -2) + rand() * 7;
      d[i] += n; d[i + 1] += n; d[i + 2] += n;
    }
  }
  ctx.putImageData(px, 0, 0);
  // The cloth keeps its chunky knit, but the print and rim are drawn on a canvas at
  // PRINT_SCALE times the size, so the logo comes out sharp instead of a few blocky pixels.
  const big = document.createElement('canvas');
  big.width = TEE_W * PRINT_SCALE;
  big.height = TEE_H * PRINT_SCALE;
  const out = big.getContext('2d');
  out.imageSmoothingEnabled = false;
  out.drawImage(c, 0, 0, big.width, big.height);
  out.imageSmoothingEnabled = true;
  out.imageSmoothingQuality = 'high';
  out.scale(k * PRINT_SCALE, k * PRINT_SCALE);
  // chest print on top of the weave
  if (h.img?.naturalWidth) {
    const w = 240 * h.printW * 1.3; // a bit smaller than the chest, like a real print
    const ht = w * h.img.naturalHeight / h.img.naturalWidth;
    out.drawImage(h.img, 120 - w / 2, 112 - ht / 2, w, ht);
  }
  // rim light so the black tees separate from the dark card
  out.strokeStyle = 'rgba(255,255,255,.14)';
  out.lineWidth = 1.6;
  out.stroke(SHAPE);
  const url = big.toDataURL('image/png');
  if (h.img?.naturalWidth) h.thumb = url; // keep only the finished drawing
  return url;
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
  const active = MODELS[state.model];
  // reduced motion keeps the idle still, but a battle the visitor asked for still plays
  const animate = !reduce.matches || battle.on || now < battle.until;
  if (active.root?.visible && animate) {
    active.mixer.update(dt);
    keepAboveFloor(active, dt);
  }
  if (!entrance.done) playEntrance(now);
  const flicker = (noise1(t * 3, 11) > 0.55 ? 1.9 / 3.5 : 1) * entrance.neon;
  neonLight.intensity = 3.5 * flicker;
  // the sign itself glows from the start, but its red spill on the character rises with the room,
  // or the shirt and print light up on their own in the dark
  if (bakedNeon) bakedNeon.intensity = bakedNeonIntensity * flicker * entrance.room;

  // zooming in also tilts the aim up toward the chest, where the print is
  zoom.value = THREE.MathUtils.damp(zoom.value, zoom.target, 8, dt);
  const closer = THREE.MathUtils.clamp((1 - zoom.value) / (1 - ZOOM_MIN), 0, 1);
  const aimY = frame.y + closer * 0.38;
  camera.position.set(frame.x + frame.cameraX * zoom.value, aimY + 0.35 * zoom.value, frame.dist * zoom.value);
  camera.lookAt(frame.x, aimY, 0);

  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
async function start() {
  if (afterHours) mountPlayerRail();
  resize();
  renderMenu();
  await document.fonts.load('800 100px Unbounded').catch(() => {});
  await document.fonts.load('600 100px Inter').catch(() => {});
  drawPrint(HOODIES[state.hoodie]);
  try {
    if (afterHours) {
      const [{ scene: bakedRoom }, { lightPlayerInRoom }] = await Promise.all([
        new GLTFLoader().loadAsync('./assets/after-hours/room.glb'),
        import('./baked-room.js?v=2'),
      ]);
      room = bakedRoom;
      bakedNeon = lightPlayerInRoom(room);
      bakedNeonIntensity = bakedNeon?.intensity ?? 0;
      studioLights.visible = false;
      scene.add(room);
      scene.background.set('#111d20');
      scene.fog.color.copy(scene.background);
      rememberRoomLights();
    } else {
      buildRoom();
    }
    await loadModel(MODELS[state.model]);
  } catch (err) {
    console.error(err);
    $('loading').querySelector('span').textContent = afterHours ? 'Could not load the shop scene' : 'Could not load the character';
    return;
  }
  showModel(MODELS[state.model]);
  renderMenu();
  // fetch the other model in the background so switching is instant
  setTimeout(() => MODELS.forEach((m) => loadModel(m).catch(console.error)), 1500);
  entrance.start = performance.now();
  setEntrance(0, 0);
  document.documentElement.classList.add('loaded');
  requestAnimationFrame(tick);
}
start();
