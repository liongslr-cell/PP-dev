import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const paint = (color, map = null) => new THREE.MeshLambertMaterial({ color, map });

function mesh(parent, geometry, material, x, y, z) {
  const part = new THREE.Mesh(geometry, material);
  part.position.set(x, y, z);
  parent.add(part);
  return part;
}

function box(parent, material, x, y, z, width, height, depth) {
  return mesh(parent, new THREE.BoxGeometry(width, height, depth), material, x, y, z);
}

function speakerCloth(canvasTexture, seeded) {
  return canvasTexture(192, 192, (ctx, w, h) => {
    const rng = seeded(91);
    ctx.fillStyle = '#d5d2c8';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 8000; i++) {
      ctx.fillStyle = rng() < .5 ? 'rgba(0,0,0,.16)' : 'rgba(255,255,255,.28)';
      ctx.fillRect(rng() * w, rng() * h, 1, 2);
    }
    ctx.fillStyle = 'rgba(0,0,0,.11)';
    for (let x = 0; x < w; x += 4) ctx.fillRect(x, 0, 1, h);
  });
}

function speaker(parent, fabric) {
  const shell = paint('#373a38', fabric);
  const lip = paint('#191d1f');
  const steel = paint('#777a75');
  const cone = paint('#404341', fabric);
  const dustCap = paint('#202326');
  const stack = new THREE.Group();
  parent.add(stack);
  for (const [width, height, bottom, offset] of [[.66, .76, .025, 0], [.51, .57, .81, .02]]) {
    const cab = new THREE.Group();
    stack.add(cab);
    cab.position.set(offset, bottom, 0);
    mesh(cab, new RoundedBoxGeometry(width, height, .43, 1, .014), shell, 0, height / 2, 0);
    box(cab, lip, 0, height / 2, .218, width - .032, height - .036, .015);
    for (const [cy, radius] of [[height * .35, width * .36], [height * .82, width * .145]]) {
      const rim = new THREE.TorusGeometry(radius, .012, 6, 32);
      mesh(cab, rim, steel, 0, cy, .242);
      // A recessed paper cone and rubber surround cast distinct rings even at game resolution.
      const profile = [[.001, 0], [radius * .32, .008], [radius * .8, .03],
        [radius * .9, .044], [radius, .026]].map(([r, d]) => new THREE.Vector2(r, d));
      const driver = mesh(cab, new THREE.LatheGeometry(profile, 32), cone, 0, cy, .214);
      driver.rotation.x = Math.PI / 2;
      cone.side = THREE.DoubleSide;
      const cap = mesh(cab, new THREE.SphereGeometry(radius * .32, 16, 8), dustCap, 0, cy, .234);
      cap.scale.z = .48;
    }
    for (const sx of [-1, 1]) {
      for (const y of [.04, height - .04]) {
        mesh(cab, new THREE.CircleGeometry(.009, 6), steel, sx * (width / 2 - .036), y, .23);
      }
    }
    box(cab, steel, 0, .04, .232, .065, .012, .008);
  }
  stack.rotation.y = THREE.MathUtils.degToRad(49);
  return stack;
}

function recordCarton(parent, cardboard, canvasTexture, seeded) {
  const carton = new THREE.Group();
  parent.add(carton);
  const outside = paint('#dacbb9', cardboard);
  const lining = paint('#5b4938');
  const edge = paint('#a18a62');
  const panel = (width, height, x, z, angle) => {
    const faces = [edge, edge, edge, lining, outside, lining];
    const side = box(carton, faces, x, height / 2 + .008, z, width, height, .012);
    side.rotation.y = angle;
    return side;
  };
  panel(.62, .39, 0, .224, 0).rotation.z = -.009;
  panel(.62, .41, 0, -.224, Math.PI);
  panel(.45, .405, -.303, 0, -Math.PI / 2);
  panel(.45, .397, .303, 0, Math.PI / 2);
  box(carton, lining, 0, .016, 0, .60, .022, .44);
  const sleeveColors = ['#21292a', '#8e5246', '#d2c8a9', '#444c51', '#8a8572'];
  const paperEdge = paint('#bcaf96');
  const printedSleeve = paint('#dfdad1', canvasTexture(256, 256, (ctx, w, h) => {
    const rng = seeded(487);
    ctx.fillStyle = '#24292c';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#88796b';
    ctx.lineWidth = 2;
    ctx.strokeRect(2, 2, w - 4, h - 4);
    ctx.strokeStyle = '#a08c78';
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(208, 107, 75 + i * 5, 0, 2 * Math.PI);
      ctx.stroke();
    }
    ctx.fillStyle = '#b3a68e';
    ctx.font = '800 11px Unbounded, "Arial Black", sans-serif';
    ctx.fillText('PANTHA PIT', 12, 21);
    ctx.fillStyle = '#ae5844';
    ctx.fillRect(12, 28, 38, 4);
    for (let i = 0; i < 1800; i++) {
      ctx.fillStyle = rng() < .5 ? '#bcb09d50' : '#090e1044';
      ctx.fillRect(rng() * w, rng() * h, 1 + rng() * 2, 1);
    }
  }));
  for (let i = 0; i < 13; i++) {
    const height = .50 + .016 * Math.sin(i * 3);
    const cover = i === 12 ? printedSleeve : paint(sleeveColors[i % sleeveColors.length]);
    const sleeve = box(carton, [paperEdge, paperEdge, paperEdge, cover, cover, cover],
      .016 * Math.sin(i), height / 2 + .06, -.165 + i * .026, .48, height, .012);
    sleeve.rotation.set(-.19 + i * .008, .035 * Math.sin(i), .065 * Math.cos(i * 2));
  }
  carton.rotation.y = .32;
  return carton;
}

function loungeSofa(parent, textile) {
  const couch = new THREE.Group();
  parent.add(couch);
  const body = paint('#bed3cc', textile);
  const seats = paint('#e0f3ea', textile);
  const mustard = paint(new THREE.Color(13, 3.75, .7), textile);
  const pad = (material, w, h, d, radius, x, y, z) =>
    mesh(couch, new RoundedBoxGeometry(w, h, d, 3, radius), material, x, y, z);
  box(couch, paint('#282926'), 0, .05, -.01, 1.94, .10, .72);
  pad(body, 2.12, .23, .86, .055, 0, .17, 0);
  pad(body, 2.06, .53, .18, .07, 0, .48, -.35);
  for (const [i, x] of [-.435, .435].entries()) {
    const seat = pad(seats, .87, .21, .71, .085, x, .36, .055);
    seat.rotation.z = i === 0 ? -.016 : .011;
    const back = pad(seats, .89, .46, .23, .08, x, .65, -.235);
    back.rotation.set(-.15, .02 * (i ? 1 : -1), -.018);
  }
  for (const x of [-.965, .965]) {
    pad(body, .26, .38, .85, .105, x, .395, .005);
  }
  const pillow = pad(mustard, .43, .40, .15, .055, .05, .61, -.005);
  pillow.rotation.set(-.29, -.09, -.21);
  couch.rotation.y = THREE.MathUtils.degToRad(53);
  return couch;
}

function makeNeon(parent, canvasTexture) {
  const sign = new THREE.Group();
  parent.add(sign);
  const hardware = paint('#302e2d');
  for (const y of [-.045, .045]) box(sign, hardware, 0, y, .026, 1.18, .012, .017);
  for (const x of [-.48, .48]) box(sign, hardware, x, 0, .022, .025, .14, .04);
  const tube = canvasTexture(1024, 192, (ctx, w, h) => {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 90px Unbounded, sans-serif';
    const scale = (w - 110) / ctx.measureText('PANTHA PIT').width;
    ctx.translate(w / 2, h / 2 + 11);
    ctx.scale(scale, scale);
    ctx.lineJoin = 'round';
    for (const [width, color, blur] of [[7, '#ec2628', 21], [4, '#fa4137', 7], [1.65, '#ffe0bc', 0]]) {
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.shadowColor = '#ff2929';
      ctx.shadowBlur = blur;
      ctx.strokeText('PANTHA PIT', 0, 0);
    }
  });
  const transparent = (map) => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false });
  mesh(sign, new THREE.PlaneGeometry(1.34, .251), transparent(tube), 0, 0, .052);
  const glow = canvasTexture(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 1, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,74,45,.28)');
    g.addColorStop(.52, 'rgba(250,61,44,.12)');
    g.addColorStop(1, 'rgba(250,42,38,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });
  mesh(sign, new THREE.PlaneGeometry(1.9, .55), transparent(glow), 0, 0, .003);
  return sign;
}

function installNeonPower(room) {
  // The socket stays attached to the wall even when the sign is resized.
  const socket = new THREE.Group();
  socket.position.set(.88, .24, -2.22);
  room.add(socket);
  const plate = paint('#918d7c');
  const bakelite = paint('#252624');
  box(socket, plate, 0, 0, .009, .086, .105, .018);
  box(socket, bakelite, 0, -.005, .029, .040, .046, .032);
  const jacket = paint('#191b1b');
  const cord = new THREE.Mesh(undefined, jacket);
  room.add(cord);
  return (sign) => {
    const start = sign.localToWorld(new THREE.Vector3(.53, .008, .038));
    const plug = socket.localToWorld(new THREE.Vector3(0, -.018, .043));
    const path = new THREE.CatmullRomCurve3([
      start,
      new THREE.Vector3(start.x + .042, start.y - .06, -2.192),
      new THREE.Vector3(start.x + .085, start.y - .32, -2.200),
      new THREE.Vector3(plug.x - .10, 1.04, -2.199),
      new THREE.Vector3(plug.x - .082, .30, -2.192),
      new THREE.Vector3(plug.x - .042, .157, -2.159),
      new THREE.Vector3(plug.x - .008, .172, -2.151),
      plug,
    ]);
    cord.geometry.dispose();
    cord.geometry = new THREE.TubeGeometry(path, 64, .006, 8, false);
  };
}

export function buildAfterHours({ canvasTexture, seeded, neonLight, lampLight }) {
  const room = new THREE.Group();
  const loader = new THREE.TextureLoader();
  const texture = (file) => {
    const map = loader.load('./assets/' + file);
    map.colorSpace = THREE.SRGBColorSpace;
    return map;
  };
  // The photographed pool of light belongs to the plaster. Keep it independent
  // of the warm clothing key light so the dark petrol paint retains its hue.
  const plaster = texture('after-hours/plaster.webp?v=2');
  // Raise the worn band by about 14 cm; mirror the lower edge into the reveal.
  plaster.wrapT = THREE.MirroredRepeatWrapping;
  plaster.offset.y = -.04;
  const wall = new THREE.MeshBasicMaterial({ map: plaster, color: '#d3d9e3' });
  const floor = texture('after-hours/concrete.webp');
  floor.wrapS = floor.wrapT = THREE.RepeatWrapping;
  floor.repeat.set(4, 4);
  const horizontal = (w, h, material, y, z) => {
    const surface = mesh(room, new THREE.PlaneGeometry(w, h), material, 0, y, z);
    surface.rotation.x = -Math.PI / 2;
    return surface;
  };
  horizontal(14, 14, paint('#bcc7d0', floor), 0, 0);
  horizontal(2.62, 1.36, paint('#e1d7ce', texture('after-hours/rug.webp')), .004, -.17);
  mesh(room, new THREE.PlaneGeometry(10.4, 3.5), wall, -1.62, 1.75, -2.22);
  const rightWall = mesh(room, new THREE.PlaneGeometry(7, 4.1), wall, 3.55, 2.05, 1.28);
  rightWall.rotation.y = -Math.PI / 2;

  // Anchor the return wall at its rear corner. Its print shares
  // its transform so both follow the wall perspective, including during zoom.
  const leftWall = new THREE.Group();
  leftWall.rotation.y = Math.PI / 2;
  room.add(leftWall);
  const sidePlaster = new THREE.MeshBasicMaterial({ map: plaster, color: '#91a5a9' });
  mesh(leftWall, new THREE.PlaneGeometry(7, 3.5), sidePlaster, -3.5, 1.75, 0);
  const posters = [1, 2, 3].map(i => paint('#e3dfd5', texture('wall-poster-' + i + '.jpg')));
  const flyer = (mat, w, h, x, y, tilt) => {
    const print = mesh(room, new THREE.PlaneGeometry(w, h), mat, x, y, -2.206);
    print.rotation.z = tilt;
    return print;
  };
  const gig = flyer(posters[0], .72, .99, -1.53, 1.62, .025);
  const sideFlyer = mesh(leftWall, new THREE.PlaneGeometry(.86, .95), posters[1], -.62, 1.71, .009);
  sideFlyer.rotation.z = .025;
  flyer(posters[2], .61, .8, 1.35, 1.51, -.034);
  const couch = loungeSofa(room, texture('after-hours/upholstery.webp'));
  const stack = speaker(room, speakerCloth(canvasTexture, seeded));
  const carton = recordCarton(room, texture('after-hours/carton.webp'), canvasTexture, seeded);
  const shadowMap = canvasTexture(64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(0,0,0,.68)');
    g.addColorStop(.63, 'rgba(0,0,0,.43)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  });
  const softShadow = new THREE.MeshBasicMaterial({ map: shadowMap, transparent: true, depthWrite: false });
  for (const [prop, w, d] of [[carton, .99, .8], [couch, 2.85, 1.21], [stack, .99, .72]]) {
    const shadow = mesh(prop, new THREE.PlaneGeometry(w, d), softShadow, 0, .002, .018);
    shadow.rotation.x = -Math.PI / 2;
  }
  const sign = makeNeon(room, canvasTexture);
  const connectCord = installNeonPower(room);
  neonLight.color.set('#ff5b50');
  lampLight.color.set('#abd9cc');
  lampLight.position.set(.13, 1.15, -1.22);
  lampLight.intensity = 4;
  // The furniture is staged for the desktop camera in world metres. Narrower
  // viewports crop the set at the edges without sliding props toward the model.
  leftWall.position.set(-3.92, 0, -2.22);
  stack.position.set(-1.85, 0, -1.63);
  carton.position.set(1.59, 0, -1.88);
  couch.position.set(-2.78, 0, .78);
  gig.position.x = -1.31;

  function layout(aspect) {
    sign.position.set(aspect < 1 ? -.23 : .12, 2.14, -2.215);
    sign.scale.setScalar(Math.min(1, .53 + aspect * .26));
    connectCord(sign);
    neonLight.position.set(sign.position.x, sign.position.y, -1.98);
  }
  return { room, layout };
}
