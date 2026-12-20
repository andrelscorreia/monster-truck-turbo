import { createTireTreadTexture } from './textures.js';

const THREE = window.THREE;

export const TRUCK_MODELS = [
  {
    id: 'shark',
    name: 'Tubarão Megalodon',
    subtitle: 'Barbatana dorsal e mandíbula de aço',
    bodyColor: 0x38bdf8,
    accentColor: 0xe2e8f0,
    springColor: 0x22d3ee,
    rimColor: 0x0284c7,
    power: 1.04,
    springStiff: 1.0,
    balanceCtrl: 1.08,
  },
  {
    id: 'skull',
    name: 'Caveira Flamejante',
    subtitle: 'Hot-rod sombrio com grade de crânio',
    bodyColor: 0x1e222b,
    accentColor: 0xf97316,
    springColor: 0xfacc15,
    rimColor: 0xdc2626,
    power: 1.08,
    springStiff: 1.05,
    balanceCtrl: 1.02,
  },
  {
    id: 'beast',
    name: 'Fera Laranja',
    subtitle: 'Armadura com espinhos e aerofólio',
    bodyColor: 0xea580c,
    accentColor: 0xfacc15,
    springColor: 0x84cc16,
    rimColor: 0xf59e0b,
    power: 1.1,
    springStiff: 0.96,
    balanceCtrl: 1.0,
  },
  {
    id: 'bull',
    name: 'Touro Blindado',
    subtitle: 'Chifres cromados e holofotes de arena',
    bodyColor: 0xb91c1c,
    accentColor: 0xfbbf24,
    springColor: 0xfef08a,
    rimColor: 0xeab308,
    power: 1.02,
    springStiff: 1.12,
    balanceCtrl: 1.1,
  },
];

function createHelicalSpringGeometry(coilRadius, height, turns, tubeRadius) {
  const pts = [];
  const steps = Math.round(turns * 16);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = t * turns * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * coilRadius, -t * height, Math.sin(a) * coilRadius));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, steps, tubeRadius, 7, false);
}

export function buildMonsterTruckRig(modelId = 'shark', maxAniso = 4) {
  const spec = TRUCK_MODELS.find((m) => m.id === modelId) || TRUCK_MODELS[0];
  const disposables = [];
  const track = (item) => {
    if (item) disposables.push(item);
    return item;
  };

  const tireTex = track(createTireTreadTexture(maxAniso));
  const treadMat = track(
    new THREE.MeshStandardMaterial({
      map: tireTex,
      roughness: 0.88,
      metalness: 0.05,
    })
  );
  const rubberSideMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1a1d22,
      roughness: 0.82,
      metalness: 0.06,
    })
  );
  const rimMat = track(
    new THREE.MeshStandardMaterial({
      color: spec.rimColor,
      roughness: 0.25,
      metalness: 0.8,
    })
  );
  const chromeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.14,
      metalness: 0.94,
    })
  );
  const frameMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1f2633,
      roughness: 0.45,
      metalness: 0.65,
    })
  );
  const springMat = track(
    new THREE.MeshStandardMaterial({
      color: spec.springColor,
      roughness: 0.25,
      metalness: 0.55,
      emissive: spec.springColor,
      emissiveIntensity: 0.12,
    })
  );
  const bodyMat = track(
    new THREE.MeshStandardMaterial({
      color: spec.bodyColor,
      roughness: 0.28,
      metalness: 0.45,
    })
  );
  const accentMat = track(
    new THREE.MeshStandardMaterial({
      color: spec.accentColor,
      roughness: 0.3,
      metalness: 0.4,
    })
  );
  const glassMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.12,
      metalness: 0.85,
    })
  );

  // Root transform hierarchy:
  // root (world X/Y/Z + yaw) -> bodyPivot (pitch/roll) -> chassisGroup (heave/squat)
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const chassisGroup = new THREE.Group();
  bodyPivot.add(chassisGroup);

  // --- 1. Welded Tubular Monster Jam Frame & Engine Block ---
  const mainRailGeo = track(new THREE.BoxGeometry(0.92, 0.28, 3.9));
  const mainRail = new THREE.Mesh(mainRailGeo, frameMat);
  mainRail.position.set(0, 0.05, 0);
  mainRail.castShadow = true;
  chassisGroup.add(mainRail);

  // Crossmembers & skidplate
  const skidGeo = track(new THREE.BoxGeometry(1.15, 0.12, 2.0));
  const skidPlate = new THREE.Mesh(skidGeo, chromeMat);
  skidPlate.position.set(0, -0.1, 0);
  chassisGroup.add(skidPlate);

  // Center V8 engine + supercharger blower
  const engineGeo = track(new THREE.BoxGeometry(0.74, 0.48, 0.95));
  const engineBlock = new THREE.Mesh(engineGeo, chromeMat);
  engineBlock.position.set(0, 0.24, 0.55);
  chassisGroup.add(engineBlock);

  // Twin side V8 zoomie exhaust headers (4 pipes per side)
  const pipeGeo = track(new THREE.CylinderGeometry(0.055, 0.055, 0.52, 8));
  [-1, 1].forEach((side) => {
    for (let i = 0; i < 4; i++) {
      const pipe = new THREE.Mesh(pipeGeo, chromeMat);
      pipe.position.set(side * 0.58, 0.12, 0.85 - i * 0.22);
      pipe.rotation.z = side * 0.95;
      pipe.rotation.x = -0.35;
      chassisGroup.add(pipe);
    }
  });

  // Safety Roll Cage
  const cageTubeGeo = track(new THREE.CylinderGeometry(0.045, 0.045, 1.35, 8));
  [
    [-0.52, 0.65, -0.55],
    [0.52, 0.65, -0.55],
    [-0.52, 0.65, 0.35],
    [0.52, 0.65, 0.35],
  ].forEach(([cx, cy, cz]) => {
    const bar = new THREE.Mesh(cageTubeGeo, accentMat);
    bar.position.set(cx, cy, cz);
    chassisGroup.add(bar);
  });

  // Driver helmet inside cab
  const helmetGeo = track(new THREE.SphereGeometry(0.2, 12, 10));
  const helmetMat = track(new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.22, metalness: 0.3 }));
  const helmet = new THREE.Mesh(helmetGeo, helmetMat);
  helmet.position.set(0, 0.72, -0.15);
  chassisGroup.add(helmet);

  // --- 2. Distinct Selectable Hero Bodies ---
  const bodyShell = new THREE.Group();
  chassisGroup.add(bodyShell);

  if (spec.id === 'shark') {
    // Megalodon-inspired sculpted shark fuselage
    const torsoGeo = track(new THREE.BoxGeometry(1.62, 0.84, 3.85));
    const torso = new THREE.Mesh(torsoGeo, bodyMat);
    torso.position.set(0, 0.66, 0.05);
    torso.castShadow = true;
    bodyShell.add(torso);

    // Tapered shark snout nose (+Z)
    const snoutGeo = track(new THREE.ConeGeometry(0.84, 1.45, 6));
    snoutGeo.rotateX(Math.PI / 2);
    snoutGeo.scale(1.0, 0.62, 1.0);
    const snout = new THREE.Mesh(snoutGeo, bodyMat);
    snout.position.set(0, 0.78, 2.32);
    snout.castShadow = true;
    bodyShell.add(snout);

    // Under-jaw dark mouth + white shark teeth
    const jawGeo = track(new THREE.BoxGeometry(1.22, 0.22, 0.95));
    const jawMat = track(new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.5 }));
    const jaw = new THREE.Mesh(jawGeo, jawMat);
    jaw.position.set(0, 0.44, 2.02);
    bodyShell.add(jaw);

    const toothGeo = track(new THREE.ConeGeometry(0.065, 0.2, 5));
    const toothMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 }));
    for (let i = -3; i <= 3; i++) {
      const tMesh = new THREE.Mesh(toothGeo, toothMat);
      tMesh.rotation.x = Math.PI;
      tMesh.position.set(i * 0.16, 0.54, 2.38 - Math.abs(i) * 0.08);
      bodyShell.add(tMesh);
    }

    // Menacing dorsal fin on roof
    const dorsalShape = new THREE.Shape();
    dorsalShape.moveTo(-0.55, 0);
    dorsalShape.lineTo(0.45, 0);
    dorsalShape.lineTo(-0.35, 0.85);
    dorsalShape.closePath();
    const dorsalGeo = track(
      new THREE.ExtrudeGeometry(dorsalShape, { depth: 0.14, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03 })
    );
    dorsalGeo.rotateY(Math.PI / 2);
    const dorsal = new THREE.Mesh(dorsalGeo, bodyMat);
    dorsal.position.set(-0.07, 1.06, -0.15);
    dorsal.castShadow = true;
    bodyShell.add(dorsal);

    // Tail fin at -Z
    const tailShape = new THREE.Shape();
    tailShape.moveTo(0, -0.2);
    tailShape.lineTo(0.7, 0.55);
    tailShape.lineTo(0.15, 0.05);
    tailShape.lineTo(0.65, -0.55);
    tailShape.closePath();
    const tailGeo = track(new THREE.ExtrudeGeometry(tailShape, { depth: 0.14, bevelEnabled: false }));
    tailGeo.rotateY(Math.PI / 2);
    const tailFin = new THREE.Mesh(tailGeo, bodyMat);
    tailFin.position.set(-0.07, 0.85, -2.0);
    bodyShell.add(tailFin);

    // Pectoral side fins
    const sideFinGeo = track(new THREE.BoxGeometry(0.65, 0.1, 0.52));
    [-1, 1].forEach((side) => {
      const fin = new THREE.Mesh(sideFinGeo, accentMat);
      fin.position.set(side * 1.0, 0.48, 0.45);
      fin.rotation.z = side * -0.35;
      fin.rotation.y = side * 0.28;
      bodyShell.add(fin);
    });

    // Side cab cutout window
    const winGeo = track(new THREE.BoxGeometry(1.66, 0.42, 1.05));
    const win = new THREE.Mesh(winGeo, glassMat);
    win.position.set(0, 0.84, -0.05);
    bodyShell.add(win);
  } else {
    // Aggressive Trophy / Hot-Rod Monster Truck Cab & Bed
    const hoodGeo = track(new THREE.BoxGeometry(1.72, 0.58, 1.75));
    const hood = new THREE.Mesh(hoodGeo, bodyMat);
    hood.position.set(0, 0.55, 1.25);
    hood.castShadow = true;
    bodyShell.add(hood);

    const cabGeo = track(new THREE.BoxGeometry(1.68, 0.72, 1.35));
    const cab = new THREE.Mesh(cabGeo, bodyMat);
    cab.position.set(0, 0.92, -0.1);
    cab.castShadow = true;
    bodyShell.add(cab);

    const bedGeo = track(new THREE.BoxGeometry(1.72, 0.56, 1.48));
    const bed = new THREE.Mesh(bedGeo, bodyMat);
    bed.position.set(0, 0.54, -1.42);
    bed.castShadow = true;
    bodyShell.add(bed);

    const windGeo = track(new THREE.BoxGeometry(1.48, 0.42, 1.4));
    const wind = new THREE.Mesh(windGeo, glassMat);
    wind.position.set(0, 0.98, -0.08);
    bodyShell.add(wind);

    // Flared side stripes / fenders
    const stripeGeo = track(new THREE.BoxGeometry(1.78, 0.16, 3.9));
    const stripe = new THREE.Mesh(stripeGeo, accentMat);
    stripe.position.set(0, 0.48, -0.08);
    bodyShell.add(stripe);

    if (spec.id === 'skull') {
      // Chrome skull grille + hood supercharger scoop
      const skullGeo = track(new THREE.SphereGeometry(0.45, 12, 10));
      const skull = new THREE.Mesh(skullGeo, chromeMat);
      skull.position.set(0, 0.55, 2.15);
      bodyShell.add(skull);

      const eyeGeo = track(new THREE.SphereGeometry(0.11, 8, 8));
      const eyeMat = track(new THREE.MeshBasicMaterial({ color: 0xf97316 }));
      [-0.18, 0.18].forEach((ex) => {
        const eye = new THREE.Mesh(eyeGeo, eyeMat);
        eye.position.set(ex, 0.62, 2.52);
        bodyShell.add(eye);
      });
    } else if (spec.id === 'beast') {
      // Roof spikes + rear wing
      const spikeGeo = track(new THREE.ConeGeometry(0.09, 0.36, 6));
      for (let i = -2; i <= 2; i++) {
        const sp = new THREE.Mesh(spikeGeo, chromeMat);
        sp.position.set(i * 0.28, 1.4, -0.1);
        bodyShell.add(sp);
      }
      const wingGeo = track(new THREE.BoxGeometry(1.9, 0.1, 0.48));
      const wing = new THREE.Mesh(wingGeo, accentMat);
      wing.position.set(0, 1.25, -1.95);
      wing.rotation.x = 0.2;
      bodyShell.add(wing);
    } else if (spec.id === 'bull') {
      // Chrome bull horns on nose + roof spotlights
      const hornGeo = track(new THREE.ConeGeometry(0.12, 0.72, 8));
      [-1, 1].forEach((side) => {
        const horn = new THREE.Mesh(hornGeo, chromeMat);
        horn.position.set(side * 0.65, 0.92, 1.98);
        horn.rotation.z = side * -0.92;
        horn.rotation.x = 0.35;
        bodyShell.add(horn);
      });
    }
  }

  // Headlights & Roof Lightbar
  const hlGeo = track(new THREE.BoxGeometry(0.32, 0.14, 0.08));
  const hlMat = track(new THREE.MeshBasicMaterial({ color: 0xfef08a }));
  [-0.54, 0.54].forEach((hx) => {
    const hl = new THREE.Mesh(hlGeo, hlMat);
    hl.position.set(hx, 0.56, 2.16);
    bodyShell.add(hl);
  });

  // Twin Nitro Exhaust Flames behind chassis (-Z)
  const flameGeo = track(new THREE.ConeGeometry(0.24, 1.35, 8));
  flameGeo.rotateX(-Math.PI / 2);
  const flameMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.92,
    })
  );
  const flames = [-0.42, 0.42].map((fx) => {
    const f = new THREE.Mesh(flameGeo, flameMat);
    f.position.set(fx, 0.16, -2.55);
    f.visible = false;
    chassisGroup.add(f);
    return f;
  });

  // --- 3. Articulated 4-Corner Suspension: Helical Coils, Shocks, 4-Links & Giant 66" Tires ---
  const halfTrack = 1.62;
  const halfWB = 1.92;
  const wheelRadius = 0.96;
  const tireWidth = 0.88;
  const restDrop = 0.92;

  const tireGeo = track(new THREE.CylinderGeometry(wheelRadius, wheelRadius, tireWidth, 24, 1, true));
  tireGeo.rotateZ(Math.PI / 2);
  const sideWallGeo = track(new THREE.CylinderGeometry(wheelRadius * 0.98, wheelRadius * 0.98, tireWidth * 0.94, 24));
  sideWallGeo.rotateZ(Math.PI / 2);
  const rimGeo = track(new THREE.CylinderGeometry(0.5, 0.5, tireWidth + 0.03, 16));
  rimGeo.rotateZ(Math.PI / 2);
  const hubGeo = track(new THREE.CylinderGeometry(0.22, 0.22, tireWidth + 0.1, 10));
  hubGeo.rotateZ(Math.PI / 2);

  // Thick, ultra-visible 3D helical spring coil (height = 1.0 normalized so scale.y = curLen)
  const springGeo = track(createHelicalSpringGeometry(0.145, 1.0, 6.5, 0.034));
  const damperBodyGeo = track(new THREE.CylinderGeometry(0.055, 0.055, 0.62, 10));
  damperBodyGeo.translate(0, -0.31, 0);
  const damperRodGeo = track(new THREE.CylinderGeometry(0.032, 0.032, 0.65, 8));
  damperRodGeo.translate(0, 0.32, 0);

  const linkGeo = track(new THREE.BoxGeometry(0.08, 0.08, 1.95));
  const axleTubeGeo = track(new THREE.CylinderGeometry(0.11, 0.11, halfTrack * 2 - 0.35, 10));
  axleTubeGeo.rotateZ(Math.PI / 2);
  const diffGeo = track(new THREE.SphereGeometry(0.24, 10, 8));

  // Front & Rear solid axle beams connecting left/right hubs visually
  const frontAxle = new THREE.Group();
  const frontTube = new THREE.Mesh(axleTubeGeo, frameMat);
  const frontDiff = new THREE.Mesh(diffGeo, chromeMat);
  frontAxle.add(frontTube, frontDiff);
  bodyPivot.add(frontAxle);

  const rearAxle = new THREE.Group();
  const rearTube = new THREE.Mesh(axleTubeGeo, frameMat);
  const rearDiff = new THREE.Mesh(diffGeo, chromeMat);
  rearAxle.add(rearTube, rearDiff);
  bodyPivot.add(rearAxle);

  const corners = [
    { name: 'FL', sx: 1, sz: 1 },
    { name: 'FR', sx: -1, sz: 1 },
    { name: 'RL', sx: 1, sz: -1 },
    { name: 'RR', sx: -1, sz: -1 },
  ];

  const wheelRigMap = corners.map((c) => {
    const xMount = c.sx * (halfTrack - 0.44);
    const zPos = c.sz * halfWB;

    // Steer & vertical travel group mounted to bodyPivot
    const hubGroup = new THREE.Group();
    hubGroup.position.set(c.sx * halfTrack, -restDrop, zPos);
    bodyPivot.add(hubGroup);

    const steerGroup = new THREE.Group();
    hubGroup.add(steerGroup);

    const spinGroup = new THREE.Group();
    steerGroup.add(spinGroup);

    const tireMesh = new THREE.Mesh(tireGeo, treadMat);
    tireMesh.castShadow = true;
    const sidewall = new THREE.Mesh(sideWallGeo, rubberSideMat);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    const hub = new THREE.Mesh(hubGeo, chromeMat);
    spinGroup.add(tireMesh, sidewall, rim, hub);

    // Upper shock hoop attached to chassisGroup
    const topMount = new THREE.Vector3(c.sx * (halfTrack - 0.52), 0.38, zPos * 0.96);
    const shockPivot = new THREE.Group();
    shockPivot.position.copy(topMount);
    chassisGroup.add(shockPivot);

    const springMesh = new THREE.Mesh(springGeo, springMat);
    const damperBody = new THREE.Mesh(damperBodyGeo, chromeMat);
    shockPivot.add(springMesh, damperBody);

    // Lower chrome piston rod anchored near wheel axle
    const botRodPivot = new THREE.Group();
    bodyPivot.add(botRodPivot);
    const rodMesh = new THREE.Mesh(damperRodGeo, chromeMat);
    botRodPivot.add(rodMesh);

    // 4-Link trailing arm anchored at chassis center skidplate toward axle
    const armPivot = new THREE.Group();
    armPivot.position.set(c.sx * 0.42, -0.08, c.sz * 0.15);
    chassisGroup.add(armPivot);
    const armMesh = new THREE.Mesh(linkGeo, accentMat);
    armMesh.position.set(0, 0, c.sz * 0.92);
    armPivot.add(armMesh);

    return {
      ...c,
      xPos: c.sx * halfTrack,
      zPos,
      xMount,
      topMount,
      hubGroup,
      steerGroup,
      spinGroup,
      shockPivot,
      springMesh,
      botRodPivot,
      armPivot,
    };
  });

  // Soft ground contact shadow under truck
  const shadowGeo = track(new THREE.PlaneGeometry(5.6, 6.2));
  shadowGeo.rotateX(-Math.PI / 2);

  const _vDown = new THREE.Vector3(0, -1, 0);
  const _vUp = new THREE.Vector3(0, 1, 0);
  const _vDir = new THREE.Vector3();
  const _vDirInv = new THREE.Vector3();
  const _tmpTop = new THREE.Vector3();
  const _tmpBot = new THREE.Vector3();

  function updateVisualSuspension({
    cornerOffsets,
    chassisHeave,
    chassisPitch,
    chassisRoll,
    wheelSpinAngle,
    frontSteerAngle,
    rearSteerAngle,
    nitroActive,
  }) {
    bodyPivot.rotation.set(-chassisPitch, 0, chassisRoll);
    chassisGroup.position.y = chassisHeave;

    for (let i = 0; i < 4; i++) {
      const w = wheelRigMap[i];
      const off = cornerOffsets[i];
      const wheelY = -restDrop + off;
      w.hubGroup.position.set(w.xPos, wheelY, w.zPos);

      w.steerGroup.rotation.y = w.sz > 0 ? frontSteerAngle : rearSteerAngle;
      w.spinGroup.rotation.x = wheelSpinAngle;

      _tmpTop.set(w.topMount.x, w.topMount.y + chassisHeave, w.topMount.z);
      _tmpBot.set(w.xMount, wheelY + 0.1, w.zPos);

      const dx = _tmpBot.x - _tmpTop.x;
      const dy = _tmpBot.y - _tmpTop.y;
      const dz = _tmpBot.z - _tmpTop.z;
      const dist = Math.max(0.32, Math.hypot(dx, dy, dz));

      _vDir.set(dx, dy, dz).divideScalar(dist);
      w.shockPivot.quaternion.setFromUnitVectors(_vDown, _vDir);
      w.springMesh.scale.y = Math.max(0.36, Math.min(1.42, dist));

      w.botRodPivot.position.copy(_tmpBot);
      _vDirInv.copy(_vDir).negate();
      w.botRodPivot.quaternion.setFromUnitVectors(_vUp, _vDirInv);

      const armDy = wheelY - (-0.08 + chassisHeave);
      w.armPivot.rotation.x = w.sz > 0 ? -Math.atan2(armDy, 1.8) : Math.atan2(armDy, 1.8);
    }

    // Articulate solid front & rear axles smoothly between L & R hubs!
    const flY = wheelRigMap[0].hubGroup.position.y;
    const frY = wheelRigMap[1].hubGroup.position.y;
    frontAxle.position.set(0, (flY + frY) * 0.5, halfWB);
    frontAxle.rotation.z = Math.atan2(flY - frY, halfTrack * 2);

    const rlY = wheelRigMap[2].hubGroup.position.y;
    const rrY = wheelRigMap[3].hubGroup.position.y;
    rearAxle.position.set(0, (rlY + rrY) * 0.5, -halfWB);
    rearAxle.rotation.z = Math.atan2(rlY - rrY, halfTrack * 2);

    flames.forEach((f) => {
      f.visible = nitroActive;
      if (nitroActive) {
        const pulse = 0.8 + Math.random() * 0.45;
        f.scale.set(1, 1, pulse);
      }
    });
  }

  return {
    spec,
    root,
    bodyPivot,
    chassisGroup,
    updateVisualSuspension,
    dispose: () => {
      disposables.forEach((d) => {
        if (d && typeof d.dispose === 'function') d.dispose();
      });
    },
  };
}
