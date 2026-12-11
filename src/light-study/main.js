import { WebGLRenderer, PerspectiveCamera, ACESFilmicToneMapping, Euler, Quaternion, MathUtils } from 'three';
import { WebGLPathTracer } from 'three-gpu-pathtracer';
import { makeScene, pose, PORTRAIT } from './scene.js';
import { createTunnel } from './tunnel.js';
import { createChannelSwitch } from './tvswitch.js';

const root = document.documentElement;
const canvas = document.querySelector('#study');
const tunnelCanvas = document.querySelector('#tunnel');
const veil = document.querySelector('.veil');
const eventSection = document.querySelector('#poster');
const status = document.querySelector('#status');
const tip = document.querySelector('#hint');

// The page scrolls through three stretches: the path-traced studio zooms toward the emblem,
// the camera dives into the emblem, then the rasterised photo tunnel runs out to the event
// posters. The dive is cut at CUT, while the emblem is still lit, and an old-TV channel switch
// carries it into the tunnel (DIVE_END is where the dive itself would go dark). Fractions of the whole scroll:
const STUDIO_END = .29, DIVE_END = .436, CUT = STUDIO_END + (DIVE_END - STUDIO_END) * .55;
function scrollFraction() {
  return MathUtils.clamp(scrollY / Math.max(1, root.scrollHeight - innerHeight), 0, 1);
}
const studioPart = u => MathUtils.clamp(u / STUDIO_END, 0, 1);
const divePart = u => MathUtils.clamp((u - STUDIO_END) / (DIVE_END - STUDIO_END), 0, 1);
const tunnelPart = u => MathUtils.clamp((u - CUT) / (1 - CUT), 0, 1);

function still(message) {
  canvas.style.opacity = '0';
  document.querySelector('#controls').disabled = true;
  status.textContent = message;
  tip.hidden = true;
}
// The tracer splits the frame into GRID x GRID tiles and traces one tile per renderSample() call.
const GRID = 6, PER_FRAME = 9;
// three-gpu-pathtracer always walks its tiles left to right, top to bottom. With stableTiles off,
// its tile loop asks the internal renderer's _currentTile for the next tile and writes back
// index + 1; answer from our own order instead, and start that order over whenever the
// accumulated image resets (camera or light change). Written against three-gpu-pathtracer 0.0.24.
function emblemFirst(tracer) {
  const order = Array.from({length: GRID*GRID}, (_, i) => i);
  const core = tracer._pathTracer;
  if (!core || !('stableTiles' in core)) return order;
  let step = 0;
  core.stableTiles = false;
  Object.defineProperty(core,'_currentTile',{get: () => order[step % order.length], set: () => { step++; }});
  const reset = core.reset.bind(core);
  core.reset = () => { step = 0; reset(); };
  return order;
}
// Sort tile indices (row-major, top row first) by distance from the emblem's centre on screen.
function sortTiles(order,ndc,w,h) {
  const cx = (ndc.x+1)/2*GRID, cy = (1-ndc.y)/2*GRID;
  const distance = i => Math.hypot((i%GRID+.5-cx)*w, (Math.floor(i/GRID)+.5-cy)*h);
  order.sort((a,b) => distance(a)-distance(b));
}

let wakeStudio = () => {};
function start() {
  const renderer = new WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance'});
  if (!renderer.extensions.has('EXT_color_buffer_float')) throw Error('Float targets unavailable');
  renderer.toneMapping = ACESFilmicToneMapping;
  const camera = new PerspectiveCamera(35,1,.05,110);
  const tracer = new WebGLPathTracer(renderer);
  tracer.bounces = 4;
  tracer.tiles.set(GRID,GRID);
  tracer.textureSize.set(128,128);
  tracer.rasterizeScene = false;
  tracer.lowResScale = .22;
  tracer.renderDelay = 0;
  tracer.minSamples = 1;
  tracer.fadeDuration = 0;
  const order = emblemFirst(tracer);
  // Phones in portrait get their own composition; turning the phone rebuilds the scene.
  let portrait = null, scene, key, fill, pivot, frameSpec;
  function build(tall) {
    scene?.traverse(child => child.geometry?.dispose());
    ({scene,key,fill,pivot,frame:frameSpec} = makeScene(tall));
    portrait = tall;
    tracer.setScene(scene,camera);
  }
  build(canvas.clientWidth/Math.max(1,canvas.clientHeight) < PORTRAIT);
  let frame = 0, width = 0, height = 0, view = -1, movedAt = -1e9;
  // While the view is moving (scroll, tumble, dive) only the cheap low-res preview is traced,
  // so the zoom keeps up with the scroll. Full-size tiles resume once it has been still this long.
  const SETTLE = 150;
  let active = true;
  const limit = 48;
  // Tumble: yaw turns around the vertical axis, pitch tilts over the top; both pivot on the emblem.
  let yaw = 0, pitch = 0, turned = false;
  const PITCH_MIN = -1.25, PITCH_MAX = .6, FLOOR = .2;
  const turn = new Quaternion(), angles = new Euler(0,0,0,'YXZ');
  function place(aspect,u) {
    const dive = divePart(u);
    // The dive straightens any tumble so the camera heads into the emblem front-on.
    const straighten = 1 - MathUtils.smoothstep(dive,0,.6);
    for (;;) {
      pose(camera,aspect,studioPart(u),frameSpec);
      turn.setFromEuler(angles.set(pitch*straighten,yaw*straighten,0));
      camera.position.sub(pivot).applyQuaternion(turn).add(pivot);
      camera.quaternion.premultiply(turn);
      // Keep the camera above the studio floor by tilting it back up.
      if (camera.position.y >= FLOOR || pitch <= PITCH_MIN) break;
      pitch = Math.max(PITCH_MIN,pitch-.02);
    }
    // Accelerate into the middle of the emblem; the veil turns the frame dark on the way.
    camera.position.lerp(pivot,dive*dive*.97);
    camera.updateMatrixWorld();
  }
  function draw() {
    frame = 0;
    if (!active || document.hidden) return;
    const u = scrollFraction();
    // In the tunnel the studio is covered: stop tracing until the page scrolls back out.
    if (u >= CUT) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (w !== width || h !== height || u !== view || turned) {
      // Draw a whole small frame while scrolling or tumbling, then refine at full size.
      if ((w/h < PORTRAIT) !== portrait) { build(w/h < PORTRAIT); applyLights(); }
      // The poster still only matches the wide composition, so portrait shows the preview at once.
      tracer.dynamicLowRes = view >= 0 || portrait;
      if (view >= 0) movedAt = performance.now();
      if (w !== width || h !== height) {
        const ratio = Math.min(devicePixelRatio,1.35,Math.sqrt(1050000/(w*h)));
        renderer.setPixelRatio(ratio); renderer.setSize(w,h,false);
      }
      width = w; height = h; view = u; turned = false;
      place(w/h,u); tracer.updateCamera();
      sortTiles(order,pivot.clone().project(camera),w,h);
    }
    const moving = performance.now() - movedAt < SETTLE;
    tracer.pausePathTracing = moving;
    if (moving) {
      // One low-res pass and the preview is on screen straight away; no waiting for full tiles.
      tracer.renderSample();
      canvas.style.opacity = '1';
    } else {
      // Several tiles per frame, so a full sample still takes about four frames.
      for (let i = 0; i < PER_FRAME && tracer.samples < limit; i++) tracer.renderSample();
    }
    const samples = Math.floor(tracer.samples);
    if (samples >= 1 || tracer.dynamicLowRes) canvas.style.opacity = '1';
    const text = samples ? 'Samples '+samples+'/'+limit : 'Tracing…';
    if (status.textContent !== text) status.textContent = text;
    if (moving || tracer.samples < limit) wake();
    // Once the studio has settled, start fetching the tunnel in the background.
    else setTimeout(ensureTunnel,300);
  }
  function wake() {
    if (active && !frame && !document.hidden) frame = requestAnimationFrame(draw);
  }
  wakeStudio = wake;
  const sliders = [document.querySelector('#key'),document.querySelector('#fill')];
  // Each light's colour comes from its checked preset swatch.
  const colourOf = name => document.querySelector(`input[name=${name}]:checked`).value;
  const colourNames = ['keyColour','fillColour'];
  const swatches = document.querySelectorAll('.swatches input');
  const initial = [key.intensity,fill.intensity];
  function applyLights() {
    [key,fill].forEach((light,i) => {
      light.intensity = initial[i]*Number(sliders[i].value)/100;
      light.color.set(colourOf(colourNames[i]));
      document.querySelector('#'+sliders[i].id+'Value').value = sliders[i].value+'%';
    });
    tracer.updateLights();
  }
  function lightsChanged() { applyLights(); wake(); }
  [...sliders,...swatches].forEach(input => input.addEventListener(input.type === 'radio' ? 'change' : 'input',lightsChanged));
  document.querySelector('#reset').addEventListener('click',() => {
    sliders.forEach(slider => slider.value = 100);
    colourNames.forEach(name => { document.querySelector(`input[name=${name}]`).checked = true; });
    yaw = pitch = 0; turned = true;
    window.scrollTo(0,0); lightsChanged();
  });
  // Click and drag to tumble. On touch screens only sideways drags turn it,
  // so a vertical swipe still scrolls the zoom.
  let drag = null;
  canvas.addEventListener('pointerdown',e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    drag = {id:e.pointerId,x:e.clientX,y:e.clientY};
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('dragging');
    tip.classList.add('seen');
  });
  canvas.addEventListener('pointermove',e => {
    if (!drag || e.pointerId !== drag.id) return;
    const speed = 5.5/Math.max(canvas.clientWidth,canvas.clientHeight);
    yaw -= (e.clientX-drag.x)*speed;
    if (e.pointerType !== 'touch') pitch = Math.min(PITCH_MAX,Math.max(PITCH_MIN,pitch-(e.clientY-drag.y)*speed));
    drag.x = e.clientX; drag.y = e.clientY;
    turned = true; wake();
  });
  const release = e => {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null; canvas.classList.remove('dragging');
  };
  canvas.addEventListener('pointerup',release);
  canvas.addEventListener('pointercancel',release);
  window.addEventListener('resize',wake);
  document.addEventListener('visibilitychange',wake);
  canvas.addEventListener('webglcontextlost',event => {
    event.preventDefault(); active = false; cancelAnimationFrame(frame);
    still('Still render · GPU context lost');
  });
  canvas.addEventListener('webglcontextrestored',() => location.reload());
  wake();
}

// The tunnel is a separate, ordinary WebGL canvas that only renders while it is on screen.
let tunnel = null, tunnelFrame = 0;
// The tunnel's shown progress: held at the cut while the channel switch's snow is up, then
// eased to catch up with the scroll, so a fast flick still sees the switch and then the flight.
let shown = null, lastTunnelFrame = 0;
function ensureTunnel() {
  if (tunnel === null) {
    try { tunnel = createTunnel(tunnelCanvas,eventSection); }
    catch (error) { console.error('Could not start the tunnel', error); tunnel = false; }
  }
  return tunnel;
}
function tunnelLoop(now) {
  tunnelFrame = 0;
  if (root.dataset.stage !== 'tunnel' || document.hidden) return;
  const target = tunnelPart(scrollFraction());
  const dt = Math.min(.1, (now - (lastTunnelFrame || now)) / 1000);
  lastTunnelFrame = now;
  if (shown === null) shown = target;
  else if (channelSwitch.holding()) shown = 0;
  else {
    shown += (target - shown) * (1 - Math.exp(-dt / .2));
    if (Math.abs(target - shown) < 1e-4) shown = target;
  }
  root.classList.toggle('arrived', shown > .86);
  tunnel.render(shown,now);
  tunnelCanvas.classList.add('ready');
  tunnelFrame = requestAnimationFrame(tunnelLoop);
}

// Dropping out of the dive into the tunnel looks like an old TV switching channels.
const channelSwitch = createChannelSwitch(eventSection,[tunnelCanvas,eventSection]);
function updateStage() {
  const u = scrollFraction();
  const stage = u < STUDIO_END ? 'studio' : u < CUT ? 'dive' : 'tunnel';
  const was = root.dataset.stage;
  if (was !== stage) {
    root.dataset.stage = stage;
    // Once started, the switch plays to the end even if the scroll wobbles back over the cut;
    // only going all the way back to the studio cuts it off.
    if (stage === 'tunnel' && was) { shown = 0; lastTunnelFrame = 0; channelSwitch.play(); }
    else if (stage === 'tunnel') shown = null;
    else if (stage === 'studio') channelSwitch.stop();
  }
  if (stage !== 'tunnel') root.classList.remove('arrived');
  veil.style.opacity = stage === 'tunnel' ? 1 : MathUtils.smoothstep(divePart(u),.35,.9);
  if (u > .12) ensureTunnel();
  if (stage === 'tunnel') {
    if (!tunnelFrame && ensureTunnel()) tunnelFrame = requestAnimationFrame(tunnelLoop);
  } else {
    wakeStudio();
  }
}
window.addEventListener('scroll',updateStage,{passive:true});
document.addEventListener('visibilitychange',updateStage);
updateStage();

// Flight to the poster: one eased scroll from wherever you are, through the dive and the tunnel.
// The page's scroll drives everything, so the flight is just a scripted scroll.
let flight = 0;
function stopFlight() { cancelAnimationFrame(flight); flight = 0; }
function flyToPoster() {
  stopFlight();
  const from = scrollY, to = root.scrollHeight - innerHeight;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { scrollTo(0,to); return; }
  const duration = Math.max(900, (to - from) / Math.max(1,to) * 3000); // ~3 s from the top
  const begin = performance.now();
  const step = now => {
    const t = Math.min(1,(now - begin) / duration);
    const eased = (1 - Math.cos(Math.PI * t)) / 2; // gentle ease, so it gets going straight away
    scrollTo(0, from + (to - from) * eased);
    flight = t < 1 ? requestAnimationFrame(step) : 0;
  };
  flight = requestAnimationFrame(step);
}
// Lighting controls fold away behind a small button.
const lightsToggle = document.querySelector('#lightsToggle'), lightPanel = document.querySelector('#lightPanel');
function showLights(open) {
  lightPanel.hidden = !open; lightsToggle.setAttribute('aria-expanded', open);
  root.classList.toggle('lights-open', open); // the open panel would cover the scroll cue on phones
}
lightsToggle.addEventListener('click',() => showLights(lightPanel.hidden));
document.addEventListener('keydown',e => { if (e.key === 'Escape' && !lightPanel.hidden) { showLights(false); lightsToggle.focus(); } });
// "Get tickets": once the homepage's event block carries a real ticket link, go straight there;
// until sales open, fly to the poster where the ticket button sits.
document.querySelector('#tickets').addEventListener('click',() => {
  tip.classList.add('seen'); // heading for the posters: no Drag to turn hint
  const link = eventSection.querySelector('a.ticket-button[href]');
  if (link) link.click(); else flyToPoster();
});
// Taking the wheel back stops the flight.
for (const type of ['wheel','touchstart','keydown']) window.addEventListener(type,stopFlight,{passive:true});
// Let the page and the sweeping bar paint before the scene build blocks the main thread.
requestAnimationFrame(() => setTimeout(() => {
  try { start(); } catch(error) { console.error(error); still('Still render · WebGL 2 unavailable'); }
  updateStage();
}));
