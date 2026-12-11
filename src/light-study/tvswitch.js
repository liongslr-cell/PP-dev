// Old-TV channel switch, played as the dive drops into the tunnel: a burst of snow with a
// rolling hum bar and torn rows, straight away with no blackout, then the tunnel shakes in
// through the fading snow while a green on-screen "CH" label lingers.
// Drawn on a low-res 2D canvas (PIXEL css px per pixel) layered over the tunnel and the event.
const PIXEL = 3;
const SNOW = 400;     // ms: snow at full strength until here, then fades out
const CLEAR = 600;    // ms: snow gone
const OSD = 1300;     // ms: the channel label is gone
const CHANNEL = 'CH 03';

export function createChannelSwitch(after, shaken) {
  const canvas = document.createElement('canvas');
  canvas.className = 'tv-static';
  canvas.setAttribute('aria-hidden', 'true');
  after.after(canvas);
  const ctx = canvas.getContext('2d');
  let image = null, pixels = null, raf = 0, begin = 0, seed = 1;
  const random = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };

  function fit() {
    const w = Math.ceil(canvas.clientWidth / PIXEL), h = Math.ceil(canvas.clientHeight / PIXEL);
    if (canvas.width !== w || canvas.height !== h || !image) {
      canvas.width = w; canvas.height = h;
      image = ctx.createImageData(w, h);
      pixels = new Uint32Array(image.data.buffer);
    }
  }

  function snow(strength, t) {
    const w = canvas.width, h = canvas.height;
    const bar = ((t / 380) % 1) * (h * 1.6) - h * 0.3; // hum bar rolling down the screen
    const alpha = Math.round(255 * strength);
    for (let y = 0; y < h; y++) {
      // scanlines, the dark hum bar, and the odd torn row that flares bright
      let gain = y % 2 ? 0.72 : 1;
      const d = (y - bar) / (h * 0.12);
      gain *= 1 - 0.55 * Math.exp(-d * d);
      if (random() < 0.025) gain *= 1.5;
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const v = Math.min(255, random() * 255 * gain) | 0;
        // faint blue cast, like a set with no signal
        pixels[row + x] = (alpha << 24) | (Math.min(255, v + 14) << 16) | (v << 8) | v;
      }
    }
    ctx.putImageData(image, 0, 0);
  }

  function label(t) {
    const fade = t < OSD - 250 ? 1 : Math.max(0, (OSD - t) / 250);
    if (fade <= 0) return;
    const top = (document.querySelector('.supply-banner')?.offsetHeight || 58) / PIXEL;
    const size = Math.max(9, Math.round(canvas.width / 34));
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.font = `${size}px "VCR OSD Mono", ui-monospace, Consolas, monospace`;
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#000';
    ctx.fillText(CHANNEL, 8 + 1, top + 10 + 1);
    ctx.fillStyle = '#5dff6a';
    ctx.fillText(CHANNEL, 8, top + 10);
    ctx.restore();
  }

  function shake(t) {
    // The new picture comes in jittery and washed out, then settles.
    const k = t < SNOW ? 1 : Math.max(0, 1 - (t - SNOW) / (CLEAR - SNOW));
    for (const el of shaken) {
      if (k <= 0) { el.style.transform = ''; el.style.filter = ''; continue; }
      const dx = (random() - 0.5) * 14 * k, dy = (random() - 0.5) * 10 * k;
      el.style.transform = `translate(${dx}px, ${dy}px) skewX(${(random() - 0.5) * 3 * k}deg)`;
      el.style.filter = `contrast(${1 + 0.6 * k}) brightness(${1 + 0.4 * k}) saturate(${1 - 0.7 * k})`;
    }
  }

  function frame(now) {
    const t = now - begin;
    if (t >= OSD) { stop(); return; }
    fit();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (t < CLEAR) snow(t < SNOW ? 1 : 1 - (t - SNOW) / (CLEAR - SNOW), t);
    shake(t);
    label(t);
    canvas.style.opacity = '1';
    raf = requestAnimationFrame(frame);
  }

  function stop() {
    cancelAnimationFrame(raf); raf = 0;
    canvas.style.opacity = '0';
    for (const el of shaken) { el.style.transform = ''; el.style.filter = ''; }
  }

  return {
    play() {
      begin = performance.now();
      seed = (begin * 1000) | 1;
      if (!raf) raf = requestAnimationFrame(frame);
    },
    stop,
    // true while the snow is up: the tunnel holds its first frame behind it
    holding: () => raf !== 0 && performance.now() - begin < CLEAR,
  };
}
