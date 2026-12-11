import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const canvas = document.querySelector('#space');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const stage = canvas.parentElement;
const hero = stage.closest('.hero');
const eventSection = document.querySelector('#poster');

// Smooth 1D gradient noise, two octaves, roughly in [-1, 1]. `seed` picks an independent channel.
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
function drift(x, seed) {
  return (noise1(x, seed) + noise1(x * 2.03 + 17.3, seed) * 0.35) / 1.35;
}

// Logo idle motion: largest swing either side of its rest pose, in degrees, and bob height.
const LOGO_MAX_DEG = { tilt: 1.5, turn: 4, roll: 0.5 };
const LOGO_BOB = 0.04;
function wobble(x, seed, maxDeg) {
  return THREE.MathUtils.degToRad(THREE.MathUtils.clamp(drift(x, seed), -1, 1) * maxDeg);
}

async function start() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.15, 100);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const strip = new THREE.Mesh(
    new THREE.PlaneGeometry(0.65, 8),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(3.6, 2.55, 2.42) }),
  );
  strip.position.set(-4, 3, 5);
  strip.lookAt(0, 0, 0);
  strip.rotateZ(-0.32);
  room.add(strip);
  scene.environment = pmrem.fromScene(room, 0.02).texture;
  room.dispose();
  pmrem.dispose();

  scene.background = new THREE.Color('#0c0d12');
  scene.fog = new THREE.FogExp2(scene.background, 0.035);

  const archive = new THREE.Group();
  scene.add(archive);
  const archiveImages = [
    './SnapInsta.to_768747164_17949246804245758_8117425395053024375_n.jpg',
    './SnapInsta.to_762514806_17949246813245758_6067942332441515552_n.jpg',
    './SnapInsta.to_766194402_17949246834245758_1540606157770409767_n.jpg',
    './SnapInsta.to_767068613_17949246837245758_8570619214606609292_n.jpg',
    './SnapInsta.to_764924847_17949246840245758_6708719967337896408_n.jpg',
    './SnapInsta.to_766074423_17949246849245758_4270051720766113460_n.jpg',
    './SnapInsta.to_765898206_17949246873245758_8028989221531186476_n.jpg',
    './SnapInsta.to_766148565_17949246882245758_3492969315752562506_n.jpg',
    './SnapInsta.to_764854965_17949246885245758_8617418351608871966_n.jpg',
    './SnapInsta.to_769385860_17949246894245758_8739146950686086020_n.jpg',
  ];
  const textureLoader = new THREE.TextureLoader();
  const tubeRadius = 5.7;
  const tubeLength = 42;

  const wallMaterial = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    uniforms: {
      intensity: { value: 0 },
      color: { value: new THREE.Color(0x1c1823) },
    },
    vertexShader: `
      varying float depthAlongWall;
      void main() {
        depthAlongWall = position.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 color;
      uniform float intensity;
      varying float depthAlongWall;
      void main() {
        float edgeFade = smoothstep(-21.0, -8.0, depthAlongWall)
          * (1.0 - smoothstep(13.0, 21.0, depthAlongWall));
        gl_FragColor = vec4(color, intensity * edgeFade);
        #include <colorspace_fragment>
      }
    `,
  });
  const wall = new THREE.Mesh(
    new THREE.CylinderGeometry(tubeRadius, tubeRadius, tubeLength, 64, 1, true),
    wallMaterial,
  );
  wall.rotation.x = Math.PI / 2;
  wall.position.z = -25;
  wall.renderOrder = -1;
  archive.add(wall);

  archiveImages.forEach((path, index) => {
    textureLoader.load(path, (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      const material = new THREE.ShaderMaterial({
        uniforms: {
          image: { value: texture },
          intensity: { value: 0 },
        },
        vertexShader: `
          varying vec2 imageUV;
          varying float distanceFromEye;
          void main() {
            imageUV = uv;
            vec4 point = modelViewMatrix * vec4(position, 1.0);
            distanceFromEye = -point.z;
            gl_Position = projectionMatrix * point;
          }
        `,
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
            gl_FragColor = vec4(color, mask * intensity * haze);
            #include <colorspace_fragment>
          }
        `,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
      });

      const side = index % 2 === 0 ? -1 : 1;
      const row = Math.floor(index / 2);
      const arc = 1.64 + (row % 2) * 0.16;
      const center = (side > 0 ? 0 : Math.PI) + side * (row % 2 === 0 ? 0.24 : -0.18);
      const length = THREE.MathUtils.clamp(
        tubeRadius * arc * texture.image.width / texture.image.height, 7.2, 10.4,
      );
      const geometry = new THREE.PlaneGeometry(1, 1, 28, 4);
      const points = geometry.attributes.position;
      const uv = geometry.attributes.uv;
      const radius = tubeRadius - 0.025;
      for (let i = 0; i < points.count; i += 1) {
        const u = uv.getX(i);
        const v = uv.getY(i);
        const angle = center - side * (u - 0.5) * arc;
        points.setXYZ(i, radius * Math.cos(angle), radius * Math.sin(angle), (v - 0.5) * -length);
        // Farther down the tunnel is screen-right on the left wall and screen-left on the right.
        uv.setXY(i, side < 0 ? v : 1 - v, 1 - u);
      }
      const projection = new THREE.Mesh(geometry, material);
      projection.position.z = -9 - row * 7.3 - (side > 0 ? 1.8 : 0);
      archive.add(projection);
    });
  });

  const eventArt = new THREE.Group();
  eventArt.position.z = -52;
  scene.add(eventArt);
  const posterGeometry = new THREE.PlaneGeometry(1, 1);
  const posterImages = Array.from(eventSection.querySelectorAll('.event-artwork img'));
  posterImages.forEach((image) => {
    const material = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, fog: false });
    const poster = new THREE.Mesh(posterGeometry, material);
    poster.visible = false;
    eventArt.add(poster);
    textureLoader.load(image.src, (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      material.map = texture;
      material.needsUpdate = true;
      poster.visible = true;
      alignPosters();
    });
  });

  // The WebGL pair arrives at the same size and position as the final HTML artwork.
  function alignPosters() {
    const view = stage.getBoundingClientRect();
    const worldPerPixel = 20 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / view.height;
    eventArt.children.forEach((poster, index) => {
      const image = posterImages[index].getBoundingClientRect();
      poster.position.x = (image.left + image.width / 2 - view.left - view.width / 2) * worldPerPixel;
      poster.position.y = (view.top + view.height / 2 - image.top - image.height / 2) * worldPerPixel;
      poster.scale.set(image.width * worldPerPixel, image.height * worldPerPixel, 1);
    });
  }

  // Sample along rays from the vanishing point, leaving the center sharp.
  const frame = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 2 });
  const composite = new THREE.Scene();
  const screenCamera = new THREE.Camera();
  const streaks = new THREE.ShaderMaterial({
    uniforms: {
      frame: { value: frame.texture },
      speed: { value: 0 },
      lens: { value: 1 },
      grainFrame: { value: 0 },
    },
    vertexShader: `
      varying vec2 screenUV;
      void main() {
        screenUV = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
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
      }
    `,
    depthTest: false,
    depthWrite: false,
  });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), streaks);
  screen.frustumCulled = false;
  composite.add(screen);

  const wordmarkCanvas = document.createElement('canvas');
  wordmarkCanvas.width = 2048;
  wordmarkCanvas.height = 512;
  const lettering = wordmarkCanvas.getContext('2d');
  try {
    await document.fonts.load('800 420px Unbounded');
  } catch {
    // The canvas font stack also works offline.
  }
  lettering.font = '800 420px Unbounded, "Arial Black", sans-serif';
  lettering.fillStyle = '#e9e5dd';
  lettering.textAlign = 'center';
  const ink = lettering.measureText('PANTHA');
  lettering.fillText('PANTHA', 1024, 256 + (ink.actualBoundingBoxAscent - ink.actualBoundingBoxDescent) / 2, 2000);
  const wordmarkTexture = new THREE.CanvasTexture(wordmarkCanvas);
  wordmarkTexture.colorSpace = THREE.SRGBColorSpace;
  // Alpha testing keeps the lettering in the opaque pass sampled by the glass.
  const wordmark = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 1),
    new THREE.MeshBasicMaterial({ map: wordmarkTexture, alphaTest: 0.35 }),
  );
  wordmark.position.z = -3.2;
  scene.add(wordmark);

  const { scene: model } = await new GLTFLoader().loadAsync('./PP_LogoRounded.glb');
  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  model.position.sub(bounds.getCenter(new THREE.Vector3()));
  const logo = new THREE.Group();
  logo.add(model);
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0xf4f8ff,
    transmission: 1,
    roughness: 0.075,
    ior: 1.53,
    thickness: 0.12,
    dispersion: 2.45,
    attenuationColor: 0xcbdfff,
    attenuationDistance: 8,
    clearcoat: 0.75,
    iridescence: 0.08,
    iridescenceThicknessRange: [170, 380],
    envMapIntensity: 0.95,
  });
  const logoTime = { value: 0 };
  glass.onBeforeCompile = (shader) => {
    shader.uniforms.logoTime = logoTime;
    shader.vertexShader = 'varying vec3 logoPoint;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nlogoPoint = position;',
    );
    shader.fragmentShader = `
      uniform float logoTime;
      varying vec3 logoPoint;
      float glassHash(vec3 p) {
        p = fract(p * 0.3183099 + vec3(0.13, 0.27, 0.43));
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      float glassNoise(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
        float a = mix(glassHash(i), glassHash(i + vec3(1, 0, 0)), f.x);
        float b = mix(glassHash(i + vec3(0, 1, 0)), glassHash(i + vec3(1, 1, 0)), f.x);
        float c = mix(glassHash(i + vec3(0, 0, 1)), glassHash(i + vec3(1, 0, 1)), f.x);
        float d = mix(glassHash(i + vec3(0, 1, 1)), glassHash(i + vec3(1, 1, 1)), f.x);
        return mix(mix(a, b, f.y), mix(c, d, f.y), f.z);
      }
    ` + shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `
        #include <roughnessmap_fragment>
        vec3 surface = logoPoint * vec3(1.8, 2.4, 3.1);
        float broad = glassNoise(surface + vec3(0.10, -0.04, 0.08) * logoTime);
        float fine = glassNoise(surface * 4.1 + vec3(7.1, 3.8, 11.2));
        float satin = smoothstep(0.28, 0.76, broad * 0.9 + fine * 0.1);
        roughnessFactor = mix(roughnessFactor, 0.18, satin);
      `,
    ).replace(
      '#include <opaque_fragment>',
      `
        float facing = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
        float rim = pow(1.0 - facing, 3.8);
        float bandCenter = 2.7 * sin(logoTime * 0.66);
        float fromBand = logoPoint.x + logoPoint.z * 0.34 - bandCenter;
        float band = exp(-fromBand * fromBand * 13.0);
        float spectrum = 0.5 + 0.5 * sin(logoPoint.x * 1.7 + logoPoint.z * 1.1 + logoTime * 0.72);
        vec3 crimson = vec3(0.85, 0.012, 0.035);
        vec3 scarlet = vec3(1.0, 0.095, 0.025);
        outgoingLight += mix(crimson, scarlet, spectrum) * (rim * 0.075 + band * (0.012 + rim * 0.42));
        #include <opaque_fragment>
      `,
    );
  };

  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { time: logoTime, strength: { value: 1 } },
      vertexShader: `
        varying vec2 haloUV;
        void main() {
          haloUV = uv * 2.0 - 1.0;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float time;
        uniform float strength;
        varying vec2 haloUV;
        void main() {
          vec2 offset = vec2(sin(time * 0.66) * 0.20, 0.04);
          vec2 p = (haloUV - offset) * vec2(1.0, 1.45);
          float spread = exp(-dot(p, p) * 4.8) * (1.0 - smoothstep(0.55, 1.0, length(haloUV)));
          vec3 color = mix(vec3(0.31, 0.005, 0.014), vec3(0.45, 0.009, 0.015), haloUV.x * 0.5 + 0.5);
          gl_FragColor = vec4(color, spread * strength * 0.19);
          #include <colorspace_fragment>
        }
      `,
    }),
  );
  halo.position.z = -4.4;
  scene.add(halo);

  model.traverse((object) => {
    if (object.isMesh) object.material = glass;
  });
  scene.add(logo);

  function resize() {
    camera.aspect = stage.clientWidth / stage.clientHeight;
    camera.updateProjectionMatrix();
    archive.scale.x = THREE.MathUtils.clamp(camera.aspect, 0.55, 1);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    renderer.setSize(stage.clientWidth, stage.clientHeight, false);
    const buffer = renderer.getDrawingBufferSize(new THREE.Vector2());
    frame.setSize(buffer.x, buffer.y);
    if (!motion.matches) alignPosters();
    const heroHeight = 20 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const logoWidth = Math.min(heroHeight * camera.aspect * 0.65, heroHeight * 0.94);
    const scale = logoWidth / size.x;
    logo.scale.set(scale, scale, scale * 0.48);
    halo.scale.set(logoWidth * 1.1, logoWidth * 0.65, 1);
    const titleHeight = 2 * 13.2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const wordmarkScale = Math.min(titleHeight * camera.aspect * 0.94, titleHeight * 1.56) / 4;
    wordmark.scale.set(wordmarkScale, wordmarkScale * 0.88, 1);
  }

  function placeEvent() {
    if (motion.matches) {
      hero.after(eventSection);
      eventSection.style.opacity = '';
    } else {
      stage.append(eventSection);
    }
    resize();
  }

  document.documentElement.classList.add('has-scene');
  document.documentElement.classList.remove('scene-loading');
  placeEvent();
  motion.addEventListener('change', placeEvent);
  const observer = new ResizeObserver(resize);
  observer.observe(stage);
  observer.observe(eventSection.querySelector('.event-artwork'));

  function scrollProgress() {
    const travel = Math.max(1, hero.offsetHeight - stage.offsetHeight);
    return THREE.MathUtils.clamp((scrollY - hero.offsetTop) / travel, 0, 1);
  }

  let previousTime = performance.now();
  let previousPhase = scrollProgress();
  let speed = 0;
  const pointer = new THREE.Vector2();
  const look = new THREE.Vector2();

  stage.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch') return;
    const bounds = stage.getBoundingClientRect();
    pointer.set(
      (event.clientX - bounds.left) / bounds.width * 2 - 1,
      (event.clientY - bounds.top) / bounds.height * 2 - 1,
    ).clampScalar(-1, 1);
  }, { passive: true });
  stage.addEventListener('pointerleave', () => pointer.set(0, 0));

  function render(now) {
    const delta = Math.max(0.001, (now - previousTime) / 1000);
    previousTime = now;
    const phase = motion.matches ? 0 : scrollProgress();
    const velocity = Math.abs(phase - previousPhase) / delta;
    speed = motion.matches ? 0 : THREE.MathUtils.damp(speed, Math.min(velocity * 1.25, 1.5), 15, delta);
    previousPhase = phase;

    if (stage.getBoundingClientRect().bottom <= 0) {
      requestAnimationFrame(render);
      return;
    }

    const time = motion.matches ? 0 : now / 1000;

    camera.position.z = THREE.MathUtils.lerp(10, -42, phase);
    look.x = THREE.MathUtils.damp(look.x, motion.matches ? 0 : pointer.x, 6, delta);
    look.y = THREE.MathUtils.damp(look.y, motion.matches ? 0 : pointer.y, 6, delta);
    const arrival = THREE.MathUtils.smoothstep(phase, 0.88, 1);
    camera.rotation.set(-look.y * 0.065 * (1 - arrival), -look.x * 0.085 * (1 - arrival), 0, 'YXZ');
    eventSection.classList.toggle('is-arriving', arrival > 0);
    eventSection.style.opacity = motion.matches ? '' : arrival;
    archive.visible = phase < 1;
    eventArt.visible = phase > 0.18;
    const posterOpacity = THREE.MathUtils.smoothstep(phase, 0.18, 0.33) * (1 - arrival);
    for (const poster of eventArt.children) poster.material.opacity = posterOpacity;
    const archiveOpacity = THREE.MathUtils.lerp(0.15, 1, THREE.MathUtils.smoothstep(phase, 0, 0.12))
      * (1 - THREE.MathUtils.smoothstep(phase, 0.78, 1));
    wallMaterial.uniforms.intensity.value = archiveOpacity * 0.68;
    for (const projection of archive.children) {
      if (projection !== wall) projection.material.uniforms.intensity.value = archiveOpacity;
    }

    logoTime.value = time;
    halo.material.uniforms.strength.value = 1 - THREE.MathUtils.smoothstep(phase, 0.06, 0.23);
    halo.visible = phase < 0.23;
    scene.environmentRotation.y = -0.45 + Math.sin(time * 0.45) * 0.85;
    logo.position.y = drift(time * 0.22, 1) * LOGO_BOB;
    logo.rotation.set(
      -0.13 + wobble(time * 0.17, 2, LOGO_MAX_DEG.tilt),
      -0.24 + wobble(time * 0.13, 3, LOGO_MAX_DEG.turn),
      0.035 + wobble(time * 0.15, 4, LOGO_MAX_DEG.roll),
    );

    if (arrival < 0.999) {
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
    requestAnimationFrame(render);
  }

  requestAnimationFrame(render);
}

start().catch((error) => {
  document.documentElement.classList.remove('scene-loading');
  console.error('Could not initialize the Pantha scene', error);
});
