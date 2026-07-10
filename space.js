import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/* ---------------------------------------------------------------------
   Same visual language as the original raw-WebGL study (ink haze,
   camera-relative fog falloff on the letters), rebuilt on Three.js so
   we get a real glTF/GLB loader for free.
--------------------------------------------------------------------- */

const HAZE = 0x090a0a;
const FOG_DENSITY = 0.0038;
const MODEL_Z = -20; // where along the tunnel the glTF model floats (letters span roughly -15..-645)
const MODEL_SCALE_TARGET = 14; // world units tall, tune to taste

const canvas = document.querySelector('#space');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setClearColor(HAZE, 1);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(HAZE, FOG_DENSITY);

/* The logo's material is near-mirror metal (metalness ~1) — without an
   environment to reflect, PBR metal renders black. A cheap generated
   room environment gives it something to catch highlights from. */
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(57, innerWidth / innerHeight, 0.1, 900);

/* Lights — the letters are unlit (their own shader), these exist for the glTF model. */
scene.add(new THREE.AmbientLight(0xffffff, 0.8));
const key = new THREE.DirectionalLight(0xfff4e8, 2.4);
key.position.set(6, 9, 6);
scene.add(key);
const rim = new THREE.DirectionalLight(0xff7145, 1.6);
rim.position.set(-8, -2, -4);
scene.add(rim);
/* A close warm point light near the model itself, on the side the camera
   approaches from, so the metal actually catches a visible highlight
   as it comes into view rather than reading as a flat dark silhouette. */
const modelLight = new THREE.PointLight(0xffb37a, 220, 90, 2);
modelLight.position.set(4, 5, MODEL_Z + 10);
scene.add(modelLight);

/* ---------------------------------------------------------------------
   Letters — unit plane + a small custom shader that fogs/discards per
   letter exactly like the original study did, just fed by Three's own
   modelView/projection matrices instead of hand-rolled ones.
--------------------------------------------------------------------- */
const letterVertex = `
  varying vec2 vUv;
  varying float vFog;
  void main() {
    vUv = uv;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vFog = clamp((-mvPosition.z - 25.0) / 250.0, 0.0, 1.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;
const letterFragment = `
  precision mediump float;
  uniform sampler2D map;
  uniform vec3 color;
  varying vec2 vUv;
  varying float vFog;
  void main() {
    float a = texture2D(map, vUv).a;
    if (a < 0.02) discard;
    vec3 haze = vec3(0.035, 0.039, 0.038);
    gl_FragColor = vec4(mix(color, haze, vFog), a * (1.0 - vFog * 0.74));
  }
`;

function textureFor(letter) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const x = c.getContext('2d');
  x.clearRect(0, 0, 512, 512);
  x.fillStyle = '#fff';
  x.font = 'italic 410px Georgia';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(letter, 256, 274);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const glyphTextures = {};
'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').forEach((l) => {
  glyphTextures[l] = textureFor(l);
});

const planeGeometry = new THREE.PlaneGeometry(2, 2);
const letterGroup = new THREE.Group();
scene.add(letterGroup);

const words = ['MOVE', 'CLOSER', 'INTO', 'THE', 'FORM', 'BEYOND', 'TYPE', 'SLOW', 'DOWN', 'LOOK', 'AHEAD', 'SHAPE', 'LIGHT', 'DEPTH'];
let seed = 170;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

function addLetter(char, x, y, z, size, color) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      map: { value: glyphTextures[char] },
      color: { value: new THREE.Color(color[0], color[1], color[2]) },
    },
    vertexShader: letterVertex,
    fragmentShader: letterFragment,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(planeGeometry, material);
  mesh.position.set(x, y, z);
  mesh.scale.setScalar(size);
  letterGroup.add(mesh);
}

words.forEach((word, wi) => {
  const base = -30 - wi * 43;
  [...word].forEach((char, i) => {
    addLetter(
      char,
      (i - (word.length - 1) / 2) * 4.5 + (rnd() - 0.5) * 2,
      (rnd() - 0.5) * 11,
      base - rnd() * 11,
      2.3 + rnd() * 2.6,
      rnd() > 0.83 ? [1, 0.443, 0.271] : [0.925, 0.906, 0.855]
    );
  });
});
for (let i = 0; i < 85; i++) {
  addLetter(
    'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[Math.floor(rnd() * 26)],
    (rnd() - 0.5) * 43,
    (rnd() - 0.5) * 25,
    -15 - rnd() * 630,
    0.55 + rnd() * 1.7,
    rnd() > 0.9 ? [1, 0.443, 0.271] : [0.9, 0.89, 0.84]
  );
}

/* ---------------------------------------------------------------------
   Your glTF/GLB model — floats as a hero landmark partway down the
   tunnel. Reposition/duplicate freely; MODEL_Z picks where along the
   scroll it appears (matches the letters' z range, roughly -15..-645).
--------------------------------------------------------------------- */
const loader = new GLTFLoader();
let model = null;
loader.load(
  './PP_LogoGLB2.glb',
  (gltf) => {
    model = gltf.scene;

    const box = new THREE.Box3().setFromObject(model);
    const size = new THREE.Vector3();
    box.getSize(size);
    const center = new THREE.Vector3();
    box.getCenter(center);
    model.position.sub(center); // re-center pivot to the model's own origin

    model.traverse((o) => {
      if (o.isMesh && o.material) {
        o.material.envMapIntensity = 2.6;
      }
    });

    const largestAxis = Math.max(size.x, size.y, size.z) || 1;
    const scale = MODEL_SCALE_TARGET / largestAxis;

    const rig = new THREE.Group();
    rig.add(model);
    rig.scale.setScalar(scale);
    rig.position.set(0, 0, MODEL_Z);
    scene.add(rig);
    model.userData.rig = rig;
  },
  undefined,
  (err) => console.error('Failed to load PP_LogoGLB2.glb', err)
);

/* ---------------------------------------------------------------------
   Scroll -> depth, mouse -> look, same feel as the original study.
--------------------------------------------------------------------- */
let target = 0;
let smooth = 0;
let mouseX = 0;
let mouseY = 0;

addEventListener(
  'scroll',
  () => {
    target = (scrollY / (document.body.scrollHeight - innerHeight)) * 620;
    const p = target / 620;
    document.querySelector('#progress-bar').style.width = `${p * Math.min(innerWidth * 0.13, 160)}px`;
    document.querySelector('#distance').textContent = `${String(Math.round(target * 3.7)).padStart(4, '0')} M`;
  },
  { passive: true }
);

addEventListener(
  'pointermove',
  (e) => {
    mouseX = e.clientX / innerWidth - 0.5;
    mouseY = e.clientY / innerHeight - 0.5;
  },
  { passive: true }
);

function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
}
addEventListener('resize', resize);
resize();

let easedMouseX = 0;
let easedMouseY = 0;
const ORBIT_RADIUS_X = 1.6;
const ORBIT_RADIUS_Y = 1.0;
const ORBIT_LOOKAHEAD = 40; // fixed point this far down the tunnel's center axis

function render() {
  smooth += (target - smooth) * 0.055;
  easedMouseX += (mouseX - easedMouseX) * 0.045;
  easedMouseY += (mouseY - easedMouseY) * 0.045;

  // Orbit: the camera swings slightly on mouse move but always aims at a
  // fixed point on the tunnel's center line, so it has to rotate to
  // compensate — that reads as orbiting rather than sliding sideways.
  camera.position.set(easedMouseX * ORBIT_RADIUS_X, -easedMouseY * ORBIT_RADIUS_Y, -smooth);
  camera.lookAt(0, 0, -smooth - ORBIT_LOOKAHEAD);



  renderer.render(scene, camera);
  requestAnimationFrame(render);
}
render();
