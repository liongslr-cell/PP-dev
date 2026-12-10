// The photo tunnel from the Pantha landing (space.js), minus its glass logo and wordmark.
// The light study dives into it after the path-traced studio: a plain rasterised scene,
// so it stays smooth while scrolling. phase 0 = tunnel mouth, 1 = arrival at the posters.
import * as T from 'three';

// The page is the site's landing page; photos and posters are served from the site root.
const SITE = new URL('/', location.href);
const ARCHIVE = [
  'SnapInsta.to_768747164_17949246804245758_8117425395053024375_n.jpg',
  'SnapInsta.to_762514806_17949246813245758_6067942332441515552_n.jpg',
  'SnapInsta.to_766194402_17949246834245758_1540606157770409767_n.jpg',
  'SnapInsta.to_767068613_17949246837245758_8570619214606609292_n.jpg',
  'SnapInsta.to_764924847_17949246840245758_6708719967337896408_n.jpg',
  'SnapInsta.to_766074423_17949246849245758_4270051720766113460_n.jpg',
  'SnapInsta.to_765898206_17949246873245758_8028989221531186476_n.jpg',
  'SnapInsta.to_766148565_17949246882245758_3492969315752562506_n.jpg',
  'SnapInsta.to_764854965_17949246885245758_8617418351608871966_n.jpg',
  'SnapInsta.to_769385860_17949246894245758_8739146950686086020_n.jpg',
].map(file => new URL(file, SITE).href);

// The event block is copied from the landing page, so it only needs updating there.
// The event block is part of the page (page.html); wait for its posters before matching them.
async function loadEvent(section) {
  if (!section.querySelector('.event-artwork')) throw Error('No event section on the page');
  await Promise.all([...section.querySelectorAll('img')].map(image => image.decode().catch(() => {})));
  return [...section.querySelectorAll('.event-artwork img')];
}

export function createTunnel(canvas, section) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const renderer = new T.WebGLRenderer({ canvas, antialias: true });
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(42, 1, 0.15, 100);
  scene.background = new T.Color('#0c0d12');
  scene.fog = new T.FogExp2(scene.background, 0.035);

  const archive = new T.Group();
  scene.add(archive);
  const loader = new T.TextureLoader();
  const tubeRadius = 5.7, tubeLength = 42;
  const wallMaterial = new T.ShaderMaterial({
    side: T.BackSide, transparent: true, depthWrite: false,
    uniforms: { intensity: { value: 0 }, color: { value: new T.Color(0x1c1823) } },
    vertexShader: `
      varying float depthAlongWall;
      void main() {
        depthAlongWall = position.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 color;
      uniform float intensity;
      varying float depthAlongWall;
      void main() {
        float edgeFade = smoothstep(-21.0, -8.0, depthAlongWall) * (1.0 - smoothstep(13.0, 21.0, depthAlongWall));
        gl_FragColor = vec4(color, intensity * edgeFade);
        #include <colorspace_fragment>
      }`,
  });
  const wall = new T.Mesh(new T.CylinderGeometry(tubeRadius, tubeRadius, tubeLength, 64, 1, true), wallMaterial);
  wall.rotation.x = Math.PI / 2;
  // The wall is modelled 42 long; squeezed to the shorter run, from the mouth (z -4) to -38.
  wall.scale.y = 34 / 42;
  wall.position.z = -4 - 17;
  wall.renderOrder = -1;
  archive.add(wall);
  const projections = [];

  ARCHIVE.forEach((path, index) => {
    loader.load(path, texture => {
      texture.colorSpace = T.SRGBColorSpace;
      const material = new T.ShaderMaterial({
        uniforms: { image: { value: texture }, intensity: { value: 0 } },
        vertexShader: `
          varying vec2 imageUV;
          varying float distanceFromEye;
          void main() {
            imageUV = uv;
            vec4 point = modelViewMatrix * vec4(position, 1.0);
            distanceFromEye = -point.z;
            gl_Position = projectionMatrix * point;
          }`,
        fragmentShader: `
          uniform sampler2D image;
          uniform float intensity;
          varying vec2 imageUV;
          varying float distanceFromEye;
          void main() {
            vec2 edge = min(imageUV, 1.0 - imageUV);
            float mask = smoothstep(0.0, 0.16, edge.x) * smoothstep(0.0, 0.20, edge.y);
            float haze = exp(-max(distanceFromEye, 0.0) * 0.024);
            vec3 color = texture2D(image, imageUV).rgb * vec3(0.98, 0.93, 1.0);
            gl_FragColor = vec4(color, mask * intensity * haze * 0.72);
            #include <colorspace_fragment>
          }`,
        transparent: true, side: T.DoubleSide, depthWrite: false,
      });
      // Photos curve around the tube wall, alternating sides as the tunnel goes on.
      const side = index % 2 === 0 ? -1 : 1;
      const row = Math.floor(index / 2);
      const arc = 1.64 + (row % 2) * 0.16;
      const center = (side > 0 ? 0 : Math.PI) + side * (row % 2 === 0 ? 0.24 : -0.18);
      const length = T.MathUtils.clamp(tubeRadius * arc * texture.image.width / texture.image.height, 7.2, 10.4);
      const geometry = new T.PlaneGeometry(1, 1, 28, 4);
      const points = geometry.attributes.position, uv = geometry.attributes.uv;
      const radius = tubeRadius - 0.025;
      for (let i = 0; i < points.count; i += 1) {
        const u = uv.getX(i), v = uv.getY(i);
        const angle = center - side * (u - 0.5) * arc;
        points.setXYZ(i, radius * Math.cos(angle), radius * Math.sin(angle), (v - 0.5) * -length);
        uv.setXY(i, side < 0 ? v : 1 - v, 1 - u);
      }
      const projection = new T.Mesh(geometry, material);
      // Rows sit closer than the photos are long, so neighbours overlap a little.
      projection.position.z = -9 - row * 5.5 - (side > 0 ? 1.4 : 0);
      projection.scale.y = archive.scale.x;
      archive.add(projection);
      projections.push(projection);
    });
  });

  // Two WebGL posters at the end of the tunnel land exactly on the HTML artwork, which stays
  // invisible: the posters are never swapped, only the text and buttons fade in around them.
  const eventArt = new T.Group();
  eventArt.position.z = -44;
  scene.add(eventArt);
  let posterImages = [];
  function alignPosters() {
    const view = canvas.getBoundingClientRect();
    const worldPerPixel = 20 * Math.tan(T.MathUtils.degToRad(camera.fov / 2)) / view.height;
    eventArt.children.forEach((poster, index) => {
      const image = posterImages[index].getBoundingClientRect();
      poster.position.x = (image.left + image.width / 2 - view.left - view.width / 2) * worldPerPixel;
      poster.position.y = (view.top + view.height / 2 - image.top - image.height / 2) * worldPerPixel;
      poster.scale.set(image.width * worldPerPixel, image.height * worldPerPixel, 1);
    });
  }
  loadEvent(section).then(images => {
    posterImages = images;
    const geometry = new T.PlaneGeometry(1, 1);
    for (const image of images) {
      const texture = new T.Texture(image);
      texture.colorSpace = T.SRGBColorSpace;
      texture.needsUpdate = true;
      eventArt.add(new T.Mesh(geometry, new T.MeshBasicMaterial({ map: texture, transparent: true, opacity: 0, fog: false })));
    }
    alignPosters();
    new ResizeObserver(alignPosters).observe(section.querySelector('.event-artwork'));
    // The tunnel's own posters zoom straight in and stay; the page's copies only hold the layout.
    section.classList.add('gl-posters');
  }).catch(error => console.error('Could not load the event section', error));

  // Speed streaks: sample along rays from the vanishing point, leaving the centre sharp.
  const frame = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, samples: 2 });
  const composite = new T.Scene();
  const screenCamera = new T.Camera();
  const streaks = new T.ShaderMaterial({
    uniforms: { frame: { value: frame.texture }, speed: { value: 0 }, lens: { value: 1 }, grainFrame: { value: 0 } },
    vertexShader: `
      varying vec2 screenUV;
      void main() {
        screenUV = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D frame;
      uniform float speed;
      uniform float lens;
      uniform float grainFrame;
      varying vec2 screenUV;
      void main() {
        vec2 ray = screenUV - 0.5;
        float radius = length(ray * 2.0);
        float edge = smoothstep(0.27, 1.08, radius);
        float fringe = smoothstep(0.44, 1.18, radius) * (0.08 * lens + speed);
        vec2 split = ray * fringe * (0.007 + 0.013 * edge);
        vec3 color = vec3(0.0);
        float weightSum = 0.0;
        int taps = speed > 0.015 ? 13 : 1;
        for (int i = 0; i < 13; i++) {
          if (i >= taps) break;
          float step = float(i) / 12.0;
          float weight = 1.0 - step * 0.63;
          vec2 point = screenUV - ray * step * edge * speed * 0.15;
          vec3 sampleRGB = vec3(
            texture2D(frame, point + split).r,
            texture2D(frame, point).g,
            texture2D(frame, point - split * 1.35).b
          );
          color += sampleRGB * weight;
          weightSum += weight;
        }
        color /= weightSum;
        vec3 seed = fract(vec3(gl_FragCoord.xy, grainFrame) * vec3(0.1031, 0.11369, 0.13787));
        seed += dot(seed, seed.yxz + 19.19);
        float grain = fract((seed.x + seed.y) * seed.z) - 0.5;
        float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
        float grainAmount = 0.0015 + 0.012 * sqrt(max(luma, 0.0)) * (1.0 - smoothstep(0.55, 1.0, luma));
        gl_FragColor = vec4(max(color + grain * grainAmount * lens, vec3(0.0)), 1.0);
        #include <colorspace_fragment>
      }`,
    depthTest: false, depthWrite: false,
  });
  const screen = new T.Mesh(new T.PlaneGeometry(2, 2), streaks);
  screen.frustumCulled = false;
  composite.add(screen);

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    // Narrow screens squeeze the tube sideways to fit; squeeze the photos' height to match,
    // or they would look stretched tall.
    archive.scale.x = T.MathUtils.clamp(camera.aspect, 0.55, 1);
    for (const projection of projections) projection.scale.y = archive.scale.x;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    renderer.setSize(w, h, false);
    const buffer = renderer.getDrawingBufferSize(new T.Vector2());
    frame.setSize(buffer.x, buffer.y);
    if (posterImages.length) alignPosters();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  let previousTime = performance.now(), previousPhase = 0, speed = 0;
  // Draw one frame for this scroll phase; called every animation frame while the tunnel shows.
  function render(phase, now) {
    const delta = Math.max(0.001, (now - previousTime) / 1000);
    previousTime = now;
    const velocity = Math.abs(phase - previousPhase) / delta;
    previousPhase = phase;
    speed = motion.matches ? 0 : T.MathUtils.damp(speed, Math.min(velocity * 1.25, 1.5), 15, delta);

    camera.position.z = T.MathUtils.lerp(6, -34, phase);
    const arrival = T.MathUtils.smoothstep(phase, 0.88, 1);
    section.classList.toggle('is-arriving', arrival > 0);
    section.style.opacity = arrival;
    archive.visible = phase < 1;
    eventArt.visible = phase > 0.18;
    const posterOpacity = T.MathUtils.smoothstep(phase, 0.18, 0.33);
    for (const poster of eventArt.children) poster.material.opacity = posterOpacity;
    // The channel switch cuts straight into it, so the tunnel starts mostly lit, not from black.
    const archiveOpacity = T.MathUtils.smoothstep(phase, -0.1, 0.06) * (1 - T.MathUtils.smoothstep(phase, 0.78, 1));
    wallMaterial.uniforms.intensity.value = archiveOpacity * 0.68;
    for (const projection of projections) projection.material.uniforms.intensity.value = archiveOpacity;

    if (arrival < 0.999) {
      const time = motion.matches ? 0 : now / 1000;
      streaks.uniforms.speed.value = speed * (1 - arrival);
      streaks.uniforms.lens.value = 1 - arrival;
      streaks.uniforms.grainFrame.value = Math.floor(time * 24) % 720;
      renderer.setRenderTarget(frame);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.render(composite, screenCamera);
    } else {
      renderer.render(scene, camera);
    }
  }
  return { render };
}
