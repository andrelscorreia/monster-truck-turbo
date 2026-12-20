import { createBannerTexture, createDirtArenaTexture } from './textures.js';

const THREE = window.THREE;

export const ARENA_HALF_W = 56; // 112m wide playable dirt floor
export const ARENA_HALF_D = 42; // 84m deep playable dirt floor

// Compact, exciting stadium obstacles — zero mile-long runways!
export const CRUSH_CAR_CLUSTERS = [
  { id: 'cars-west', cx: -21, cz: -14, rotY: 0.35, halfW: 6.2, halfD: 4.5, peakH: 2.15 },
  { id: 'cars-east', cx: 21, cz: 14, rotY: -0.35, halfW: 6.2, halfD: 4.5, peakH: 2.15 },
];

export const STUNT_RINGS = [
  { id: 0, x: 0, y: 7.4, z: 0, rotY: 0, radius: 3.1, cooldown: 0 },
  { id: 1, x: -24, y: 6.8, z: 16, rotY: Math.PI / 2, radius: 3.0, cooldown: 0 },
  { id: 2, x: 24, y: 6.8, z: -16, rotY: Math.PI / 2, radius: 3.0, cooldown: 0 },
  { id: 3, x: -21, y: 5.8, z: -14, rotY: 0.35, radius: 2.9, cooldown: 0 },
  { id: 4, x: 21, y: 5.8, z: 14, rotY: -0.35, radius: 2.9, cooldown: 0 },
  { id: 5, x: 0, y: 6.2, z: -26, rotY: Math.PI / 2, radius: 3.0, cooldown: 0 },
];

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

// Analytical obstacle height helper: pyramid / tabletop mound with curved kicker lip
function evalTabletop(x, z, cx, cz, halfW, halfD, flatW, flatD, height, power = 1.45) {
  const dx = Math.abs(x - cx);
  const dz = Math.abs(z - cz);
  if (dx >= halfW || dz >= halfD) return 0;
  const tx = dx <= flatW ? 1 : 1 - (dx - flatW) / Math.max(0.01, halfW - flatW);
  const tz = dz <= flatD ? 1 : 1 - (dz - flatD) / Math.max(0.01, halfD - flatD);
  const t = Math.min(tx, tz);
  return height * Math.pow(clamp(t, 0, 1), power);
}

// Compact single-axis kicker ramp (oriented along local +X or -X after rotY)
function evalDirectionalRamp(x, z, cx, cz, length, width, peakH, dirX, power = 1.55) {
  const lx = (x - cx) * dirX;
  const lz = z - cz;
  const halfL = length * 0.5;
  const halfW = width * 0.5;
  if (Math.abs(lx) > halfL || Math.abs(lz) > halfW) return 0;
  const t = (lx + halfL) / length; // 0 at toe, 1 at high lip
  if (t > 0.88) {
    // Crisp flat lip transition + steep back drop so jumping feels super clean!
    const down = 1 - (t - 0.88) / 0.12;
    return peakH * (0.96 + 0.04 * down);
  }
  const rampT = clamp(t / 0.88, 0, 1);
  return peakH * Math.pow(rampT, power);
}

export function getRawArenaHeight(x, z) {
  let h = 0;

  // 1. Center 4-way Mega Dirt Pyramid (compact 20m x 20m footprint, 3.45m peak!)
  h = Math.max(h, evalTabletop(x, z, 0, 0, 10.5, 10.5, 2.8, 2.8, 3.45, 1.55));

  // 2. Twin short steep opposing dirt kickers (West & East)
  // West pair at z = +16 (compact 14m jump gap!)
  h = Math.max(h, evalDirectionalRamp(x, z, -30, 16, 8.5, 8.5, 3.3, 1, 1.6));
  h = Math.max(h, evalDirectionalRamp(x, z, -14, 16, 9.0, 8.5, 2.7, -1, 1.2));

  // East pair at z = -16
  h = Math.max(h, evalDirectionalRamp(x, z, 30, -16, 8.5, 8.5, 3.3, -1, 1.6));
  h = Math.max(h, evalDirectionalRamp(x, z, 14, -16, 9.0, 8.5, 2.7, 1, 1.2));

  // 3. Crushed Car Pile Ramps (West-North & East-South)
  for (const cl of CRUSH_CAR_CLUSTERS) {
    const dx = x - cl.cx;
    const dz = z - cl.cz;
    const c = Math.cos(-cl.rotY);
    const s = Math.sin(-cl.rotY);
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    const carH = evalTabletop(lx, lz, 0, 0, cl.halfW, cl.halfD, 2.3, 1.8, cl.peakH, 1.3);
    if (carH > h) h = carH;
  }

  // 4. Container Bridge & Ramps (North side z = -26)
  h = Math.max(h, evalTabletop(x, z, 0, -26, 13.5, 4.4, 5.2, 3.4, 2.45, 1.35));

  // 5. Rhythmic Dirt Rollers / Whoops (South side z = +26) — makes coilover springs go crazy!
  if (Math.abs(z - 26) < 4.5 && Math.abs(x) < 16) {
    const fadeZ = clamp(1 - Math.max(0, Math.abs(z - 26) - 2.6) / 1.9, 0, 1);
    const fadeX = clamp(1 - Math.max(0, Math.abs(x) - 13) / 3, 0, 1);
    const wave = (0.5 + 0.5 * Math.cos(x * 0.85)) * 1.15;
    h = Math.max(h, wave * fadeZ * fadeX);
  }

  // 6. Soft perimeter stadium dirt berms around walls
  const edgeX = Math.max(0, Math.abs(x) - (ARENA_HALF_W - 4.2));
  const edgeZ = Math.max(0, Math.abs(z) - (ARENA_HALF_D - 4.2));
  const edgeD = Math.max(edgeX, edgeZ);
  if (edgeD > 0) {
    h = Math.max(h, Math.min(2.6, edgeD * 0.52));
  }

  return h;
}

const _nOut = { height: 0, nx: 0, ny: 1, nz: 0, slope: 0 };

export function sampleArenaSurface(x, z) {
  const eps = 0.35;
  const h = getRawArenaHeight(x, z);
  const hx = getRawArenaHeight(x + eps, z) - getRawArenaHeight(x - eps, z);
  const hz = getRawArenaHeight(x, z + eps) - getRawArenaHeight(x, z - eps);
  const nx = -hx / (2 * eps);
  const ny = 1;
  const nz = -hz / (2 * eps);
  const len = Math.hypot(nx, ny, nz) || 1;
  _nOut.height = h;
  _nOut.nx = nx / len;
  _nOut.ny = ny / len;
  _nOut.nz = nz / len;
  _nOut.slope = Math.hypot(hx, hz) / (2 * eps);
  return _nOut;
}

export function buildMonsterArena(scene, maxAniso = 4) {
  const group = new THREE.Group();
  const disposables = [];
  const track = (it) => {
    if (it) disposables.push(it);
    return it;
  };

  // --- 1. Sculpted 3D Dirt Floor Mesh (high-res grid displaced directly by getRawArenaHeight!) ---
  const segX = 112;
  const segZ = 84;
  const floorGeo = track(new THREE.PlaneGeometry(ARENA_HALF_W * 2, ARENA_HALF_D * 2, segX, segZ));
  floorGeo.rotateX(-Math.PI / 2);
  const pos = floorGeo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cFlat = new THREE.Color(0x8b623f);
  const cRamp = new THREE.Color(0xb6824e);
  const cLip = new THREE.Color(0xeab308);
  const tmpC = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vz = pos.getZ(i);
    const vy = getRawArenaHeight(vx, vz);
    pos.setY(i, vy);

    // Subtle color gradient highlighting dirt mounds & yellow ramp edges
    if (vy > 2.8) {
      tmpC.copy(cLip).lerp(cRamp, 0.55);
    } else if (vy > 0.25) {
      tmpC.copy(cFlat).lerp(cRamp, Math.min(1, vy / 2.2));
    } else {
      tmpC.copy(cFlat);
    }
    colors[i * 3] = tmpC.r;
    colors[i * 3 + 1] = tmpC.g;
    colors[i * 3 + 2] = tmpC.b;
  }
  floorGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  floorGeo.computeVertexNormals();

  const dirtTex = track(createDirtArenaTexture(maxAniso));
  const dirtMat = track(
    new THREE.MeshStandardMaterial({
      map: dirtTex,
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.04,
    })
  );
  const floorMesh = new THREE.Mesh(floorGeo, dirtMat);
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  // Outer ground skirt extending into horizon fog
  const skirtGeo = track(new THREE.PlaneGeometry(340, 340));
  skirtGeo.rotateX(-Math.PI / 2);
  const skirtMat = track(new THREE.MeshStandardMaterial({ color: 0x161b26, roughness: 0.95 }));
  const skirt = new THREE.Mesh(skirtGeo, skirtMat);
  skirt.position.y = -0.15;
  group.add(skirt);

  // --- 2. Crushed Colored Cars Embedded in Ramps (just like Monster Jam photo #3!) ---
  const carPalette = [0xef4444, 0xf97316, 0x22c55e, 0x3b82f6, 0xeab308, 0xec4899];
  const carBodyGeo = track(new THREE.BoxGeometry(1.75, 0.65, 3.6));
  const carRoofGeo = track(new THREE.BoxGeometry(1.45, 0.45, 1.85));
  const carGlassMat = track(new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.2, metalness: 0.6 }));
  const carWheelGeo = track(new THREE.CylinderGeometry(0.32, 0.32, 0.24, 10));
  carWheelGeo.rotateZ(Math.PI / 2);
  const carTireMat = track(new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.85 }));

  CRUSH_CAR_CLUSTERS.forEach((cl, ci) => {
    const clusterGroup = new THREE.Group();
    clusterGroup.position.set(cl.cx, 0, cl.cz);
    clusterGroup.rotation.y = cl.rotY;

    [-2.0, 0, 2.0].forEach((offsetX, idx) => {
      const carMat = track(
        new THREE.MeshStandardMaterial({
          color: carPalette[(ci * 3 + idx) % carPalette.length],
          roughness: 0.42,
          metalness: 0.35,
        })
      );
      const car = new THREE.Group();
      const body = new THREE.Mesh(carBodyGeo, carMat);
      body.castShadow = true;
      body.receiveShadow = true;
      const roof = new THREE.Mesh(carRoofGeo, carMat);
      roof.position.set(0, 0.42, -0.1);
      roof.scale.y = 0.72; // pre-crushed slightly
      const wind = new THREE.Mesh(track(new THREE.BoxGeometry(1.48, 0.32, 1.9)), carGlassMat);
      wind.position.set(0, 0.36, -0.1);

      car.add(body, roof, wind);
      [
        [-0.85, -0.22, 1.1],
        [0.85, -0.22, 1.1],
        [-0.85, -0.22, -1.1],
        [0.85, -0.22, -1.1],
      ].forEach(([wx, wy, wz]) => {
        const w = new THREE.Mesh(carWheelGeo, carTireMat);
        w.position.set(wx, wy, wz);
        car.add(w);
      });

      const localH = cl.peakH - 0.35;
      car.position.set(offsetX, localH, 0);
      car.rotation.z = (idx - 1) * 0.08;
      clusterGroup.add(car);
    });
    group.add(clusterGroup);
  });

  // --- 3. Steel Container Bridge Deck (North side) ---
  const contGeo = track(new THREE.BoxGeometry(10.6, 2.38, 6.2));
  const contMat = track(new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.48, metalness: 0.45 }));
  const container = new THREE.Mesh(contGeo, contMat);
  container.position.set(0, 1.18, -26);
  container.castShadow = true;
  container.receiveShadow = true;
  group.add(container);

  // --- 4. Glowing Stunt Rings Floating Above Ramps ---
  const ringGeo = track(new THREE.TorusGeometry(3.0, 0.22, 10, 32));
  const ringMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.85,
      roughness: 0.2,
      metalness: 0.6,
    })
  );
  const ringMeshes = STUNT_RINGS.map((r) => {
    const m = new THREE.Mesh(ringGeo, ringMat);
    m.position.set(r.x, r.y, r.z);
    m.rotation.y = r.rotY;
    group.add(m);
    return m;
  });

  // --- 5. Stadium Walls, Sponsor Banners & Grandstands ---
  const wallH = 2.6;
  const b1 = track(createBannerTexture('MONSTER TRUCK TURBO', '#111827', '#f59e0b', maxAniso));
  const b2 = track(createBannerTexture('NITRO 4X4 ARENA', '#1e3a8a', '#38bdf8', maxAniso));
  const bMat1 = track(new THREE.MeshStandardMaterial({ map: b1, roughness: 0.65 }));
  const bMat2 = track(new THREE.MeshStandardMaterial({ map: b2, roughness: 0.65 }));

  const wallLongGeo = track(new THREE.BoxGeometry(ARENA_HALF_W * 2, wallH, 1.0));
  const wallShortGeo = track(new THREE.BoxGeometry(1.0, wallH, ARENA_HALF_D * 2));
  [
    [0, wallH * 0.5, -ARENA_HALF_D - 0.5, wallLongGeo, bMat1],
    [0, wallH * 0.5, ARENA_HALF_D + 0.5, wallLongGeo, bMat2],
    [-ARENA_HALF_W - 0.5, wallH * 0.5, 0, wallShortGeo, bMat2],
    [ARENA_HALF_W + 0.5, wallH * 0.5, 0, wallShortGeo, bMat1],
  ].forEach(([wx, wy, wz, geo, mat]) => {
    const w = new THREE.Mesh(geo, mat);
    w.position.set(wx, wy, wz);
    w.receiveShadow = true;
    group.add(w);
  });

  // Multi-Tier Bleachers
  const standMat = track(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 }));
  const tierDepth = 10;
  [
    [0, 6.2, -ARENA_HALF_D - 7.5, ARENA_HALF_W * 2 + 12, 10, tierDepth],
    [0, 6.2, ARENA_HALF_D + 7.5, ARENA_HALF_W * 2 + 12, 10, tierDepth],
    [-ARENA_HALF_W - 7.5, 6.2, 0, tierDepth, 10, ARENA_HALF_D * 2 + 4],
    [ARENA_HALF_W + 7.5, 6.2, 0, tierDepth, 10, ARENA_HALF_D * 2 + 4],
  ].forEach(([sx, sy, sz, sw, sh, sd]) => {
    const s = new THREE.Mesh(track(new THREE.BoxGeometry(sw, sh, sd)), standMat);
    s.position.set(sx, sy, sz);
    group.add(s);
  });

  // Instanced Stadium Crowd (zero draw-call bloat!)
  const crowdCount = 720;
  const crowdGeo = track(new THREE.BoxGeometry(0.65, 1.05, 0.55));
  const crowdMat = track(new THREE.MeshStandardMaterial({ roughness: 0.8 }));
  const crowdMesh = new THREE.InstancedMesh(crowdGeo, crowdMat, crowdCount);
  const dummy = new THREE.Object3D();
  const cCol = new THREE.Color();
  const crowdPalette = [0xfef08a, 0x38bdf8, 0xf87171, 0x4ade80, 0xfb923c, 0xe2e8f0];

  for (let i = 0; i < crowdCount; i++) {
    const side = i % 4;
    const tier = Math.floor(i / 4) % 4;
    const h = 4.2 + tier * 2.1;
    let x = 0;
    let z = 0;
    if (side === 0) {
      x = (Math.random() - 0.5) * (ARENA_HALF_W * 1.9);
      z = -ARENA_HALF_D - 4 - tier * 1.8;
    } else if (side === 1) {
      x = (Math.random() - 0.5) * (ARENA_HALF_W * 1.9);
      z = ARENA_HALF_D + 4 + tier * 1.8;
    } else if (side === 2) {
      z = (Math.random() - 0.5) * (ARENA_HALF_D * 1.9);
      x = -ARENA_HALF_W - 4 - tier * 1.8;
    } else {
      z = (Math.random() - 0.5) * (ARENA_HALF_D * 1.9);
      x = ARENA_HALF_W + 4 + tier * 1.8;
    }
    dummy.position.set(x, h, z);
    dummy.scale.setScalar(0.85 + Math.random() * 0.35);
    dummy.updateMatrix();
    crowdMesh.setMatrixAt(i, dummy.matrix);
    cCol.setHex(crowdPalette[i % crowdPalette.length]);
    crowdMesh.setColorAt(i, cCol);
  }
  crowdMesh.instanceMatrix.needsUpdate = true;
  if (crowdMesh.instanceColor) crowdMesh.instanceColor.needsUpdate = true;
  crowdMesh.computeBoundingSphere();
  group.add(crowdMesh);

  // Stadium Light Towers + Volumetric Light Cones (toggled cleanly by graphics tier)
  const poleGeo = track(new THREE.CylinderGeometry(0.4, 0.55, 22, 8));
  const poleMat = track(new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.4 }));
  const lampMat = track(new THREE.MeshBasicMaterial({ color: 0xfef9c3 }));
  const coneGeo = track(new THREE.ConeGeometry(12, 34, 16, 1, true));
  const coneMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.065,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const spotCones = [];

  [
    [-ARENA_HALF_W - 8, -ARENA_HALF_D - 8],
    [ARENA_HALF_W + 8, -ARENA_HALF_D - 8],
    [-ARENA_HALF_W - 8, ARENA_HALF_D + 8],
    [ARENA_HALF_W + 8, ARENA_HALF_D + 8],
  ].forEach(([tx, tz]) => {
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(tx, 11, tz);
    group.add(pole);

    const head = new THREE.Mesh(track(new THREE.BoxGeometry(4.5, 1.8, 0.9)), lampMat);
    head.position.set(tx, 22, tz);
    head.lookAt(0, 0, 0);
    group.add(head);

    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.set(tx * 0.65, 12, tz * 0.65);
    cone.lookAt(0, 0, 0);
    cone.rotateX(Math.PI / 2);
    group.add(cone);
    spotCones.push(cone);
  });

  scene.add(group);

  return {
    group,
    ringMeshes,
    crowdMesh,
    spotCones,
    setQualityFeatures(tier) {
      const showCones = tier === 'high' || tier === 'medium';
      spotCones.forEach((c) => {
        c.visible = showCones;
      });
      crowdMesh.visible = tier !== 'ultra';
    },
    dispose() {
      scene.remove(group);
      disposables.forEach((d) => {
        if (d && typeof d.dispose === 'function') d.dispose();
      });
    },
  };
}
