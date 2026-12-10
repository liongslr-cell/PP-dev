import * as T from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import emblemSource from './emblem.obj';

// Coordinates follow the front face of the supplied wordmark reference.
function outline(points, hole = false) {
  const path = hole ? new T.Path() : new T.Shape();
  for (const [i, [x, y]] of points.entries()) {
    path[i ? 'lineTo' : 'moveTo'](x, 421 - y);
  }
  path.closePath();
  return path;
}

function letterA(offset) {
  const contour = [[342,421],[504,117],[620,117],[785,421],[669,421],[644,374],[480,374],[457,421]];
  const hole = [[522,301],[563,223],[602,301]];
  const shift = points => points.map(([x,y]) => [x + offset,y]);
  const shape = outline(shift(contour));
  shape.holes.push(outline(shift(hole), true));
  return shape;
}

function wordmark() {
  const p = new T.Shape();
  p.moveTo(48,0); p.lineTo(48,304); p.lineTo(279,304);
  p.bezierCurveTo(355,304,413,272,413,202);
  p.bezierCurveTo(413,141,374,100,302,100);
  p.lineTo(164,100); p.lineTo(164,0); p.closePath();
  const hole = new T.Path();
  hole.moveTo(164,178); hole.lineTo(281,178);
  hole.bezierCurveTo(317,178,320,227,283,227);
  hole.lineTo(164,227); hole.closePath(); p.holes.push(hole);
  const n = outline([[791,421],[791,117],[907,117],[1077,288],[1077,117],[1193,117],[1193,421],[1078,421],[907,247],[907,421]]);
  const t = outline([[1217,117],[1583,117],[1583,211],[1459,211],[1459,421],[1342,421],[1342,211],[1217,211]]);
  const h = outline([[1607,117],[1723,117],[1723,222],[1869,222],[1869,117],[1986,117],[1986,421],[1869,421],[1869,313],[1723,313],[1723,421],[1607,421]]);
  const geometry = new T.ExtrudeGeometry([p,letterA(0),n,t,h,letterA(1648)],{
    depth:171, bevelEnabled:true, bevelThickness:2.1, bevelSize:1.55,
    bevelSegments:3, curveSegments:24, steps:1
  });
  geometry.translate(-1230,0,-171);
  geometry.scale(.00642,.00642,.00642);
  const mesh = new T.Mesh(geometry,new T.MeshStandardMaterial({color:0xafafaf,roughness:.5,metalness:.12}));
  mesh.position.set(0,3.54,0);
  return mesh;
}

// On tall phone screens the wordmark is held back by the screen width. There the wordmark comes
// right up to a wide-angle camera and the emblem, drawn much larger, stands well behind it.
// textZ moves the wordmark toward the camera; forward moves the emblem; distance is the camera's
// distance from the wordmark; closeY/closeScale set where the zoom ends (null: the emblem's middle).
// lightScale grows the light rig around the emblem by that much, so the bigger emblem is lit
// the way the desktop one is (panels further out and larger, same light per area).
// lightScale below 1 pulls the rig in toward the emblem (desktop), for a darker, moodier pool.
// sweep is [where the floor starts curving up, curve radius]: closer puts the wall behind the emblem.
export const PORTRAIT = .8;
const DESK_PIVOT = [0,1.30,.20]; // middle of the emblem in the desktop layout
const LAYOUTS = {
  wide: {scale:1, forward:0, textZ:0, lift:0, distance:14, centerY:2.18, eye:-.93, halfWidth:7.99, lightScale:.6, sweep:[-4.5,4], closeY:null, closeScale:1},
  tall: {scale:4.5, forward:-1.9, textZ:3, lift:1.5, distance:6.5, centerY:5.6, eye:-2.2, halfWidth:8.7, lightScale:2.5, sweep:[-11,7], closeY:5.81, closeScale:2.5}
};

export function makeScene(portrait = false) {
  const look = portrait ? LAYOUTS.tall : LAYOUTS.wide;
  const scene = new T.Scene();
  scene.background = new T.Color(0);
  const word = wordmark();
  word.position.y += look.lift;
  word.position.z += look.textZ;
  scene.add(word);
  const emblem = new OBJLoader().parse(emblemSource);
  const metal = new T.MeshStandardMaterial({color:0x515151,roughness:.32,metalness:.62});
  emblem.traverse(child => { if (child.isMesh) child.material = metal; });
  emblem.scale.setScalar(look.scale);
  const bounds = new T.Box3().setFromObject(emblem);
  emblem.position.set(-(bounds.min.x+bounds.max.x)/2,-bounds.min.y+.005,.42+look.forward);
  scene.add(emblem);
  // Drag-to-tumble turns the camera around the middle of the emblem.
  const pivot = new T.Box3().setFromObject(emblem).getCenter(new T.Vector3());
  // Where pose() starts wide and where its zoom ends, close on the emblem.
  // On tall screens the zoom ends on the hole in the emblem, passing between the N and the T.
  const frame = {distance:look.distance, centerY:look.centerY, wideZ:look.textZ,
    closeY:look.closeY ?? pivot.y, closeZ:emblem.position.z, closeScale:look.closeScale,
    eye:look.eye, halfWidth:look.halfWidth};
  // A continuous studio sweep lets the floor roll gently into the dark wall.
  const [bendStart, radius] = look.sweep;
  const profile = [[0,45],[0,bendStart]];
  for (let i=1;i<=48;i++) {
    const a=i/48*Math.PI/2;
    profile.push([radius*(1-Math.cos(a)),bendStart-radius*Math.sin(a)]);
  }
  profile.push([120,bendStart-radius]);
  const positions=[], indices=[];
  for(const [i,[y,z]] of profile.entries()) {
    for (const x of [-75,95]) positions.push(x,y,z);
    if(i) { const j=i*2; indices.push(j-2,j-1,j,j,j-1,j+1); }
  }
  const sweep=new T.BufferGeometry();
  sweep.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  sweep.setIndex(indices); sweep.computeVertexNormals();
  scene.add(new T.Mesh(sweep,new T.MeshStandardMaterial({color:0xffffff,roughness:.5,metalness:0})));
  // The rig is placed for the desktop emblem; on phones it is scaled about the emblem's middle.
  const k = look.lightScale;
  const place = p => k === 1 ? p : p.map((v,i) => pivot.getComponent(i) + (v - DESK_PIVOT[i])*k);
  function softbox(intensity,w,h,position,target) {
    const light = new T.RectAreaLight(0xffffff,intensity,w*k,h*k);
    light.position.set(...place(position)); light.lookAt(...place(target));
    scene.add(light); return light;
  }
  const key = softbox(11,3.8,4.6,[-7.3,6.6,4.8],[-1.5,2,0]);
  // The right light: a broad panel aimed at the right half, so its pool stays on the right.
  const fill = softbox(.35,6,7,[9.5,4.5,4.5],[4,1.5,0]);
  return {scene,key,fill,pivot,frame};
}

export function pose(camera,aspect,progress,frame) {
  const halfHeight = Math.max(4.09,frame.halfWidth/aspect);
  const t = T.MathUtils.smoothstep(progress,0,1);
  const closeHalfHeight = Math.max(.67,1.35/aspect)*frame.closeScale;
  const distance = frame.distance*Math.pow(closeHalfHeight/halfHeight,t);
  const centerY = T.MathUtils.lerp(frame.centerY,frame.closeY,t);
  const centerZ = T.MathUtils.lerp(frame.wideZ,frame.closeZ,t);
  camera.aspect = aspect;
  camera.fov = T.MathUtils.radToDeg(2*Math.atan(halfHeight/frame.distance));
  camera.position.set(0,centerY+frame.eye*(1-t),centerZ+distance);
  camera.lookAt(0,centerY,centerZ); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
}
