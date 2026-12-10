import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';

// Cycles has already lit the room surfaces. These lights follow the same rig
// for moving characters, which must respond as they turn or switch outfits.
// ROOM_DIM darkens the baked surfaces (not the glowing neon) so the player stands out.
const ROOM_DIM = 0.7;
export function lightPlayerInRoom(room) {
  const rig = room.children.find(o => o.userData.playerLights);
  const definitions = JSON.parse(rig.userData.playerLights);
  const emitters = new Set(), surfaces = new Set();
  room.traverse(obj => {
    if (!obj.isMesh) return;
    if (obj.userData.webEmissionStrength !== undefined) {
      obj.material.color.multiplyScalar(obj.userData.webEmissionStrength);
      emitters.add(obj.material);
    } else {
      surfaces.add(obj.material);
    }
  });
  for (const material of surfaces) if (!emitters.has(material)) material.color?.multiplyScalar(ROOM_DIM);
  RectAreaLightUniformsLib.init();
  room.add(new THREE.AmbientLight(0xbcc9db, 0.38));
  let neon;
  for (const def of definitions) {
    const color = new THREE.Color().fromArray(def.color);
    const position = new THREE.Vector3().fromArray(def.position);
    const target = position.clone().add(new THREE.Vector3().fromArray(def.direction));
    let light;
    if (def.type === 'AREA') {
      light = new THREE.RectAreaLight(color, def.power / (Math.PI * def.width * def.height), def.width, def.height);
      light.position.copy(position);
      light.up.fromArray(def.up);
      light.lookAt(target);
    } else if (def.type === 'POINT') {
      light = new THREE.PointLight(color, def.power / (4 * Math.PI));
    } else if (def.type === 'SPOT' || def.type === 'SUN') {
      light = def.type === 'SUN' ? new THREE.DirectionalLight(color, def.power)
        : new THREE.SpotLight(color, def.power / Math.PI, 0, def.angle, def.penumbra);
      light.target.position.copy(target);
      room.add(light.target);
    } else {
      continue;
    }
    // Match the exposure of the moving product to the Cycles room bake.
    light.intensity *= 0.32;
    light.position.copy(position);
    light.name = def.name;
    room.add(light);
    if (def.name === 'Neon spill') neon = light;
  }
  return neon;
}
