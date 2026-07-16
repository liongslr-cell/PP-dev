import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/* ---------------------------------------------------------------------
   Same visual language as the original raw-WebGL study (ink haze,
   camera-relative fog falloff), rebuilt on Three.js so we get a real
   glTF/GLB loader for free.
--------------------------------------------------------------------- */

const HAZE = 0x090a0a;
const FOG_DENSITY = 0.0038;
const MODEL_Z = -40; // where along the tunnel the glTF model floats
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

/* Lights — these exist for the glTF model (poster/caption are unlit MeshBasicMaterial). */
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
   Your glTF/GLB model — floats as a hero landmark partway down the
   tunnel. Reposition/duplicate freely; MODEL_Z picks where along the
   scroll it appears.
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
   Brand title — "PANTHA PIT" in Arial Black, centered on the tunnel axis
   and parked just in front of the logo (closer to the camera's approach
   side), same canvas-texture-plane technique as the poster caption.
--------------------------------------------------------------------- */
function makeTitleTexture(text) {
  const width = 1600;
  const height = 380;
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#ece7da';
  ctx.font = '900 220px "Arial Black", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, width / 2, height / 2);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const TITLE_HEIGHT = 6; // world units tall
const titleTexture = makeTitleTexture('PANTHA PIT');
const titleGeometry = new THREE.PlaneGeometry(TITLE_HEIGHT * (1600 / 380), TITLE_HEIGHT);
const titleMaterial = new THREE.MeshBasicMaterial({ map: titleTexture, transparent: true });
const titleMesh = new THREE.Mesh(titleGeometry, titleMaterial);
titleMesh.position.set(0, 0, MODEL_Z + 15);
scene.add(titleMesh);

/* ---------------------------------------------------------------------
   Event poster — first test card: a poster image parked as a landmark
   along the tunnel, with a floating placeholder caption beside it. This
   is the seed for what should become a scrollable history of events —
   duplicate this block (new POSTER_Z per event) once there's real
   artwork/copy for each one.
--------------------------------------------------------------------- */
const POSTER_Z = -250;
// Off-axis so it doesn't sit directly behind the GLB logo (z=-20). Kept
// small: at a big offset, on a narrow mobile/portrait FOV the poster swings
// entirely out of frame as the camera gets close (16 units sideways from a
// few units away needs a FOV no reasonable widening can provide) — the
// 230-unit z gap from the logo means it doesn't need much offset anyway.
const POSTER_X = -6;
const POSTER_HEIGHT = 18; // world units tall
const FOCUS_DISTANCE = 22; // how far back the camera parks to frame a focused poster

// The poster's world position is fully known up front (it's just
// eventGroup's position + the mesh's local offset) — no need to wait for
// the texture to load or raycast-hit the mesh to find out where it is.
const POSTER_WORLD_POS = new THREE.Vector3(POSTER_X, 0, POSTER_Z);
const POSTER_FOCUS_CAM_POS = POSTER_WORLD_POS.clone().add(new THREE.Vector3(0, 0, FOCUS_DISTANCE));

const eventGroup = new THREE.Group();
eventGroup.position.set(0, 0, POSTER_Z);
scene.add(eventGroup);

// Meshes the user can click on to focus the camera. Pushed to as each
// poster loads, so this keeps working once more events/posters are added.
const clickable = [];

new THREE.TextureLoader().load(
  './poster-2.jpg',
  (texture) => {
    texture.colorSpace = THREE.SRGBColorSpace;
    const aspect = texture.image.width / texture.image.height;
    const geometry = new THREE.PlaneGeometry(POSTER_HEIGHT * aspect, POSTER_HEIGHT);
    const material = new THREE.MeshBasicMaterial({ map: texture });
    const posterMesh = new THREE.Mesh(geometry, material);
    posterMesh.position.set(POSTER_X, 0, 0);
    eventGroup.add(posterMesh);
    clickable.push(posterMesh);
  },
  undefined,
  (err) => console.error('Failed to load poster-1.jpg', err)
);

function makeCaptionTexture(title, lines) {
  const width = 900;
  const height = 640;
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  ctx.textBaseline = 'top';

  ctx.fillStyle = '#ff7145';
  ctx.font = '600 48px "DM Mono", monospace';
  ctx.fillText(title, 0, 0);

  ctx.fillStyle = 'rgba(236, 231, 218, .85)';
  ctx.font = '400 30px "DM Mono", monospace';
  let y = 96;
  lines.forEach((line) => {
    ctx.fillText(line, 0, y);
    y += 44;
  });

  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const CAPTION_HEIGHT = 5;
const captionTexture = makeCaptionTexture('EVENT 001', [
  '[Placeholder body copy —',
  'date, venue, and lineup',
  'go here once confirmed.]',
]);
const captionGeometry = new THREE.PlaneGeometry(CAPTION_HEIGHT * (900 / 640), CAPTION_HEIGHT);
const captionMaterial = new THREE.MeshBasicMaterial({ map: captionTexture, transparent: true });
const captionMesh = new THREE.Mesh(captionGeometry, captionMaterial);
captionMesh.position.set(POSTER_X + 8.5, 0.8, 0.6);
eventGroup.add(captionMesh);

/* ---------------------------------------------------------------------
   Scroll -> depth, mouse -> look, same feel as the original study.
--------------------------------------------------------------------- */
let target = 0;
let smooth = 0;
let mouseX = 0;
let mouseY = 0;

const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();
// focusAmount eases toward focusTargetAmount every frame (0 = normal nav,
// 1 = fully focused on the poster) and the camera pose is a continuous
// blend between the two — so leaving focus retraces the same eased path
// instead of snapping straight back.
let focusAmount = 0;
let focusTargetAmount = 0;

addEventListener(
  'scroll',
  () => {
    target = (scrollY / (document.body.scrollHeight - innerHeight)) * 620;
    const p = target / 620;
    document.querySelector('#progress-bar').style.width = `${p * Math.min(innerWidth * 0.13, 160)}px`;
    document.querySelector('#distance').textContent = `${String(Math.round(target * 3.7)).padStart(4, '0')} M`;
    focusTargetAmount = 0; // scrolling always resumes the normal journey
  },
  { passive: true }
);

addEventListener(
  'pointermove',
  (e) => {
    mouseX = e.clientX / innerWidth - 0.5;
    mouseY = e.clientY / innerHeight - 0.5;

    pointerNDC.x = (e.clientX / innerWidth) * 2 - 1;
    pointerNDC.y = -(e.clientY / innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointerNDC, camera);
    canvas.style.cursor = raycaster.intersectObjects(clickable, false).length ? 'pointer' : '';
  },
  { passive: true }
);

addEventListener('click', (e) => {
  pointerNDC.x = (e.clientX / innerWidth) * 2 - 1;
  pointerNDC.y = -(e.clientY / innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointerNDC, camera);
  const hit = raycaster.intersectObjects(clickable, false)[0];

  if (hit) {
    // Position is just a lookup — the poster's world position is fixed
    // and known (POSTER_WORLD_POS/POSTER_FOCUS_CAM_POS), the raycast only
    // needs to answer "did they actually click the poster."
    focusTargetAmount = 1;
  } else {
    focusTargetAmount = 0; // clicking elsewhere exits focus
  }
});

const BASE_FOV = 57; // vertical FOV the scene (poster offsets, etc.) was tuned around, at landscape aspect

function resize() {
  camera.aspect = innerWidth / innerHeight;
  // PerspectiveCamera.fov is vertical FOV, so on a narrow portrait screen
  // (phones) the horizontal FOV collapses into tunnel vision — off-axis
  // objects like the poster (x=-16) can swing entirely out of frame as the
  // camera gets close, even though they're comfortably in view on a wide
  // desktop screen. Widen the vertical FOV as aspect narrows to keep the
  // horizontal field of view from getting too tight.
  const portraitAmount = THREE.MathUtils.clamp(1 - camera.aspect, 0, 1);
  camera.fov = THREE.MathUtils.lerp(BASE_FOV, 100, portraitAmount);
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
}
addEventListener('resize', resize);
resize();

let easedMouseX = 0;
let easedMouseY = 0;
const LOOK_SWING_X = 6; // how far the look-target shifts sideways at full cursor deflection
const LOOK_SWING_Y = 3;
const LOOKAHEAD = 40; // how far down the tunnel the look-target sits, before cursor swing

// Scratch objects reused every frame instead of allocating new ones.
const navPosition = new THREE.Vector3();
const navLookAt = new THREE.Vector3();
const lookMatrix = new THREE.Matrix4();
const navQuat = new THREE.Quaternion();
const focusQuat = new THREE.Quaternion();

function render() {
  smooth += (target - smooth) * 0.055;
  easedMouseX += (mouseX - easedMouseX) * 0.045;
  easedMouseY += (mouseY - easedMouseY) * 0.045;
  focusAmount += (focusTargetAmount - focusAmount) * 0.05;

  // Mouse-look: position stays on the tunnel's center line (purely
  // scroll-driven); the cursor instead steers where the look-target sits,
  // so the camera turns to face wherever the cursor is pointing.
  navPosition.set(0, 0, -smooth);
  navLookAt.set(easedMouseX * LOOK_SWING_X, -easedMouseY * LOOK_SWING_Y, -smooth - LOOKAHEAD);
  lookMatrix.lookAt(navPosition, navLookAt, camera.up);
  navQuat.setFromRotationMatrix(lookMatrix);

  lookMatrix.lookAt(POSTER_FOCUS_CAM_POS, POSTER_WORLD_POS, camera.up);
  focusQuat.setFromRotationMatrix(lookMatrix);

  // Blend continuously between the normal nav pose and the focused pose
  // using focusAmount (0..1), which itself eases toward its target every
  // frame. Since it's the same blend either direction, exiting focus
  // retraces the same path back instead of snapping.
  camera.position.lerpVectors(navPosition, POSTER_FOCUS_CAM_POS, focusAmount);
  camera.quaternion.copy(navQuat).slerp(focusQuat, focusAmount);

  captionMesh.position.y = 0.8 + Math.sin(performance.now() * 0.0006) * 0.3;

  renderer.render(scene, camera);
  requestAnimationFrame(render);
}
render();
