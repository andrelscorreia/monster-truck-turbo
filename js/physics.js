import { ARENA_HALF_D, ARENA_HALF_W, CRUSH_CAR_CLUSTERS, sampleArenaSurface, STUNT_RINGS } from './arena.js';
import { TRUCK_MODELS } from './truck3d.js';

const GRAVITY = -22.5;
const NITRO_BURST_SECONDS = 3.0;
const NITRO_DRAIN_PER_SEC = 100 / NITRO_BURST_SECONDS;

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function normAngle(a) {
  let r = a % (Math.PI * 2);
  if (r > Math.PI) r -= Math.PI * 2;
  if (r < -Math.PI) r += Math.PI * 2;
  return r;
}

export function createTruckPhysicsState(modelId = 'shark') {
  const s = sampleArenaSurface(0, 18);
  return {
    modelId,
    x: 0,
    y: s.height + 1.88,
    z: 18,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: Math.PI, // Facing center pyramid (-Z direction)
    pitch: 0, // + = Nose UP (Rear Wheelie / Backflip), - = Nose DOWN (Front Moonwalk / Stoppie)
    roll: 0,
    yawVel: 0,
    pitchVel: 0,
    rollVel: 0,
    wheelSpin: 0,
    frontSteer: 0,
    rearSteer: 0,
    // 4-corner spring states: [FL, FR, RL, RR]
    cornerComp: [0.15, 0.15, 0.15, 0.15],
    cornerOffsets: [0, 0, 0, 0],
    cornerVel: [0, 0, 0, 0],
    chassisHeave: 0,
    chassisHeaveVel: 0,
    rearGrounded: true,
    frontGrounded: true,
    airborne: false,
    airTime: 0,
    airStartY: 0,
    airPeakY: 0,
    airPitchAccum: 0,
    airFlips: 0,
    // Balance trick tracking (Rear Wheelie, Front Moonwalk/Stoppie, Lateral 2-Wheel Ski)
    wheelieTime: 0,
    moonwalkTime: 0,
    sideSkiTime: 0,
    wheelieActive: false,
    moonwalkActive: false,
    sideSkiActive: false,
    donutTime: 0,
    lastBalanceMode: 0, // +1 rear, -1 front, 2 side
    carCrushCooldown: 0,
    // Nitro & Score
    nitro: 100,
    nitroMax: 100,
    nitroActive: false,
    nitroBurstTimer: 0,
    prevNitroPressed: false,
    score: 0,
    comboMult: 1,
    comboTimer: 0,
    carsCrushed: 0,
    flipsTotal: 0,
    ringsTotal: 0,
    maxHeightM: 0,
    upsideDownTimer: 0,
    capotado: false,
    wasCapotado: false,
    rpmRatio: 0.15,
    particles: [],
  };
}

export function resetTruckPose(state) {
  const s = sampleArenaSurface(state.x, state.z);
  state.y = s.height + 1.95;
  state.vx *= 0.2;
  state.vy = 2.0;
  state.vz *= 0.2;
  state.pitch = 0;
  state.roll = 0;
  state.pitchVel = 0;
  state.rollVel = 0;
  state.upsideDownTimer = 0;
  state.capotado = false;
  state.wasCapotado = false;
}

export function computeAiDemoInput(state, elapsed) {
  // Autonomous stunt driver in the background lobby (feathers pitch cleanly without auto-lock)
  const toCenterAngle = Math.atan2(-state.x, -state.z);
  const diff = normAngle(toCenterAngle - state.yaw);
  const distFromCenter = Math.hypot(state.x, state.z);

  const steer = distFromCenter > 24 ? clamp(diff * 1.4, -1, 1) : Math.sin(elapsed * 0.7) * 0.45;
  let pitchCmd = 0;
  if (state.airborne && state.vy > 1 && state.y > 4.0 && state.airFlips === 0) {
    pitchCmd = 1; // Backflip off central pyramid!
  } else if (!state.airborne && Math.sin(elapsed * 0.5) > 0.65 && state.pitch < 0.75) {
    pitchCmd = 0.72; // Feather rear wheelie
  } else if (!state.airborne && state.pitch > 0.9) {
    pitchCmd = -0.6; // Save over-rotation
  }

  return {
    throttle: 0.85,
    brake: 0,
    steer,
    pitch: pitchCmd,
    roll: 0,
    nitro: distFromCenter < 12 && !state.airborne && state.nitro > 45,
  };
}

export function stepTruckPhysics(state, input, dt, events, balanceSensitivity = 1.0, isPreview = false) {
  const spec = TRUCK_MODELS.find((m) => m.id === state.modelId) || TRUCK_MODELS[0];

  // Timers
  if (state.carCrushCooldown > 0) state.carCrushCooldown = Math.max(0, state.carCrushCooldown - dt);
  if (state.comboTimer > 0) {
    state.comboTimer -= dt;
    if (state.comboTimer <= 0) state.comboMult = 1;
  }
  for (const r of STUNT_RINGS) {
    if (r.cooldown > 0) r.cooldown = Math.max(0, r.cooldown - dt);
  }

  // 3.0s Auto Nitro Burst on press (Brake cancels early)
  const nitroPressed = Boolean(input.nitro);
  const nitroJustPressed = nitroPressed && !state.prevNitroPressed;
  state.prevNitroPressed = nitroPressed;

  if (input.brake > 0.4) {
    state.nitroBurstTimer = 0;
  } else if (nitroJustPressed && state.nitroBurstTimer <= 0 && state.nitro >= 8) {
    state.nitroBurstTimer = NITRO_BURST_SECONDS;
  }

  const wantNitro = state.nitroBurstTimer > 0 && state.nitro > 0;
  state.nitroActive = wantNitro;
  if (wantNitro) {
    state.nitroBurstTimer = Math.max(0, state.nitroBurstTimer - dt);
    state.nitro = Math.max(0, state.nitro - NITRO_DRAIN_PER_SEC * dt);
  } else {
    state.nitro = Math.min(state.nitroMax, state.nitro + (state.wheelieActive || state.moonwalkActive || state.sideSkiActive ? 16 : 7.5) * dt);
  }

  const effThrottle = wantNitro ? 1.0 : clamp(input.throttle, 0, 1);
  const effBrake = clamp(input.brake, 0, 1);
  const steerCmd = clamp(input.steer, -1, 1);
  const pitchCmd = clamp(input.pitch, -1, 1); // +1 = rear wheelie / backflip, -1 = front moonwalk / stoppie
  const rollCmd = clamp(input.roll || 0, -1, 1); // Optional direct lateral weight lean (+1 = lean left/+roll, -1 = lean right/-roll)

  // Forward (+Z local rotated by yaw) and Right (-X local rotated by yaw) horizontal unit vectors
  const sinY = Math.sin(state.yaw);
  const cosY = Math.cos(state.yaw);
  const fwdX = sinY;
  const fwdZ = cosY;
  const rightX = -cosY;
  const rightZ = sinY;

  const halfTrack = 1.62;
  const halfWB = 1.92;
  const wheelR = 0.96;
  const restDrop = 0.92;

  // 4 corners in chassis local space: FL(+x, +z), FR(-x, +z), RL(+x, -z), RR(-x, -z)
  const cornersLocal = [
    { lx: halfTrack, lz: halfWB, isFront: true, isLeft: true },
    { lx: -halfTrack, lz: halfWB, isFront: true, isLeft: false },
    { lx: halfTrack, lz: -halfWB, isFront: false, isLeft: true },
    { lx: -halfTrack, lz: -halfWB, isFront: false, isLeft: false },
  ];

  // Transform corners using yaw, pitch (+ = nose UP -> front goes +Y, rear goes -Y), roll (+ = left +X goes UP)
  const cosP = Math.cos(state.pitch);
  const sinP = Math.sin(state.pitch);
  const cosR = Math.cos(state.roll);
  const sinR = Math.sin(state.roll);

  let fx = 0;
  let fy = GRAVITY;
  let fz = 0;
  let pitchTorque = 0;
  let rollTorque = 0;

  let frontHitCount = 0;
  let rearHitCount = 0;
  let leftHitCount = 0;
  let rightHitCount = 0;
  let maxImpact = 0;
  let avgSlope = 0;

  const kSpring = 118 * spec.springStiff;
  const cDamp = 12.8 * Math.sqrt(spec.springStiff);

  for (let i = 0; i < 4; i++) {
    const c = cornersLocal[i];
    const rx0 = c.lx;
    const ry0 = -restDrop;
    const rz0 = c.lz;

    // Apply roll (around Z: +roll lifts +X left) then pitch (around X: +pitch lifts +Z front)
    const rx1 = rx0 * cosR - ry0 * sinR;
    const ry1 = rx0 * sinR + ry0 * cosR;
    const rz1 = rz0;

    const ry2 = ry1 * cosP + rz1 * sinP;
    const rz2 = -ry1 * sinP + rz1 * cosP;
    const rx2 = rx1;

    // True contact patch lever arm relative to CoM (gives natural ~46° pitch & ~41° lateral balance points + true rollovers!)
    const botY = -restDrop - wheelR;
    const cRx1 = rx0 * cosR - botY * sinR;
    const cRy1 = rx0 * sinR + botY * cosR;
    const cRz2 = -cRy1 * sinP + rz0 * cosP;
    const cRx2 = cRx1;

    // Rotate by yaw around Y into world coordinates
    const wx = state.x + rx2 * cosY + rz2 * sinY;
    const wy = state.y + ry2;
    const wz = state.z - rx2 * sinY + rz2 * cosY;

    const surf = sampleArenaSurface(wx, wz);
    const wheelBottom = wy - wheelR;
    const pen = surf.height - wheelBottom;

    const vCornerY = state.vy + state.pitchVel * rz2 + state.rollVel * rx2;

    if (pen > 0 && pen < 1.85) {
      if (c.isFront) frontHitCount++;
      else rearHitCount++;
      if (c.isLeft) leftHitCount++;
      else rightHitCount++;

      avgSlope += surf.slope;
      if (vCornerY < -maxImpact) maxImpact = -vCornerY;

      const forceN = Math.min(72, Math.max(0, kSpring * pen - cDamp * vCornerY));
      fy += forceN * 0.25 * surf.ny;
      fx += forceN * 0.22 * surf.nx;
      fz += forceN * 0.22 * surf.nz;

      // Pure Newtonian r_contact × F torque!
      // Below ~45° it restores toward 4 wheels; right at ~41-46° torque passes 0 (balance sweet spot); past it gravity tips to capotar!
      pitchTorque += cRz2 * forceN * 0.105;
      rollTorque += cRx2 * forceN * 0.125;

      // Anti-bottoming cushion on giant sky landings
      if (pen > 0.75) {
        state.y += (pen - 0.75) * 0.35;
        if (state.vy < -3) state.vy *= 0.65;
      }

      const targetOffset = clamp(pen, -0.32, 0.78);
      state.cornerOffsets[i] += (targetOffset - state.cornerOffsets[i]) * Math.min(1, dt * 22);
      state.cornerComp[i] = clamp(pen / 0.75, 0, 1.25);

      const hSpeed = Math.hypot(state.vx, state.vz);
      if ((effThrottle > 0.5 || hSpeed > 10 || Math.abs(steerCmd) > 0.6) && Math.random() < 0.22) {
        state.particles.push({
          x: wx,
          y: surf.height + 0.14,
          z: wz,
          vx: -fwdX * 3.5 + (Math.random() - 0.5) * 2.5,
          vy: 1.5 + Math.random() * 2.5,
          vz: -fwdZ * 3.5 + (Math.random() - 0.5) * 2.5,
          kind: surf.height > 1.7 ? 'spark' : 'dust',
        });
      }
    } else {
      const droopTarget = -0.36;
      state.cornerOffsets[i] += (droopTarget - state.cornerOffsets[i]) * Math.min(1, dt * 9);
      state.cornerComp[i] = Math.max(-0.35, state.cornerComp[i] - dt * 6);
    }
  }

  const prevAirborne = state.airborne;
  state.frontGrounded = frontHitCount > 0;
  state.rearGrounded = rearHitCount > 0;
  const leftGrounded = leftHitCount > 0;
  const rightGrounded = rightHitCount > 0;
  const anyGrounded = state.frontGrounded || state.rearGrounded;
  state.airborne = !anyGrounded;

  // --- Horizontal Driving, Steering & Lateral Grip ---
  const vFwd = state.vx * fwdX + state.vz * fwdZ;
  const vRight = state.vx * rightX + state.vz * rightZ;

  // Smooth visual 4-wheel steering
  const targetFrontSteer = -steerCmd * 0.48;
  state.frontSteer += (targetFrontSteer - state.frontSteer) * Math.min(1, dt * 12);
  state.rearSteer = -state.frontSteer * 0.55;

  if (anyGrounded) {
    const maxSpeed = 22.5 * spec.power + (wantNitro ? 6.5 : 0);
    let driveAcc = 0;

    if (effThrottle > 0) {
      const spFactor = Math.max(0.18, 1 - Math.max(0, vFwd) / maxSpeed);
      driveAcc += effThrottle * 24.5 * spec.power * spFactor;
      if (wantNitro) driveAcc += 15.0 * spFactor + 3.5;

      // Natural squat pitch torque on stomp
      pitchTorque += effThrottle * (wantNitro ? 6.2 : 2.8);
    }

    if (effBrake > 0) {
      if (vFwd > 1.8) {
        driveAcc -= effBrake * 26.0;
        pitchTorque -= effBrake * 6.5;
      } else {
        driveAcc -= effBrake * 13.5;
      }
    }

    const curSurf = sampleArenaSurface(state.x, state.z);
    const slopeFwdDot = fwdX * curSurf.nx + fwdZ * curSurf.nz;
    fx += fwdX * driveAcc;
    fz += fwdZ * driveAcc;

    // Extra vertical upward kicker pop on short steep dirt ramps so jumps soar through Stunt Rings with clean flip hangtime
    if (curSurf.slope > 0.22 && vFwd > 7 && slopeFwdDot < -0.12) {
      fy += wantNitro ? 17.5 : 10.5;
    }

    // Lateral tire grip
    const latGrip = Math.abs(steerCmd) > 0.7 && vFwd > 9 ? 5.2 : 8.5;
    fx -= rightX * vRight * latGrip;
    fz -= rightZ * vRight * latGrip;

    if (effThrottle < 0.1 && effBrake < 0.1) {
      fx -= fwdX * vFwd * 1.1;
      fz -= fwdZ * vFwd * 1.1;
    }

    // 4-wheel arena steering yaw
    const steerSign = vFwd < -1.5 ? -1 : 1;
    const speedYawBoost = 0.65 + Math.min(1.0, Math.abs(vFwd) / 8) * 0.65;
    const targetYawVel = -steerCmd * 2.55 * steerSign * speedYawBoost;
    state.yawVel += (targetYawVel - state.yawVel) * Math.min(1, dt * 11);

    // Subtle natural body lean in turns ONLY when all 4 sides are on dirt (never props truck sideways!)
    if (leftGrounded && rightGrounded) {
      const speedTurnLean = clamp(vFwd / 24, -0.4, 1.0);
      rollTorque -= steerCmd * speedTurnLean * 4.8;
    }
  } else {
    if (wantNitro) {
      fx += fwdX * 4.5;
      fz += fwdZ * 4.5;
      fy += 4.8;
    }
    state.yawVel += (-steerCmd * 1.35 - state.yawVel) * Math.min(1, dt * 3.5);
  }

  // --- Pure Skill-Based Direct Balance Torque (ZERO Auto-Lock!) ---
  const sens = clamp(balanceSensitivity, 0.5, 1.8) * spec.balanceCtrl;
  const rollAbsNow = Math.abs(normAngle(state.roll));

  if (anyGrounded) {
    // Direct pitch control (Q/E): lifts smoothly off 4 wheels; human-friendly ~46° balance zone, or capota if held!
    pitchTorque += pitchCmd * 22.5 * sens;
    pitchTorque -= state.pitchVel * (state.rearGrounded !== state.frontGrounded ? 5.2 : 4.2);

    // Direct lateral roll control (J/L) + bicycle steering control ONLY inside 2-wheel rideable zone (<60°)
    rollTorque += rollCmd * 23.0 * sens;
    if (leftGrounded !== rightGrounded && rollAbsNow < 1.05) {
      const bikeFade = clamp(1 - Math.max(0, rollAbsNow - 0.78) / 0.27, 0, 1);
      const bikeCtrl = clamp(Math.abs(vFwd) / 10, 0.35, 1.25) * steerCmd * (vFwd < -1 ? -1 : 1);
      rollTorque -= bikeCtrl * 9.5 * sens * bikeFade;
      rollTorque -= state.rollVel * 4.4;
    } else {
      rollTorque -= state.rollVel * (leftGrounded !== rightGrounded ? 2.2 : 4.5);
    }
  } else {
    // High airborne or resting/rocking upside down on roof
    const inAirHigh = state.airborne && state.airTime > 0.08;
    pitchTorque += pitchCmd * (inAirHigh ? 23.0 : 14.5) * sens - state.pitchVel * (inAirHigh ? 0.9 : 1.5);
    rollTorque += rollCmd * (inAirHigh ? 19.0 : 14.5) * sens - state.rollVel * 1.4;
  }

  // Integrate linear & angular motion
  state.vx += fx * dt;
  state.vy += fy * dt;
  state.vz += fz * dt;
  state.vx *= 1 - 0.04 * dt;
  state.vz *= 1 - 0.04 * dt;

  state.pitchVel = clamp(state.pitchVel + pitchTorque * dt, -9.2, 9.2);
  state.rollVel = clamp(state.rollVel + rollTorque * dt, -7.2, 7.2);

  state.x += state.vx * dt;
  state.y += state.vy * dt;
  state.z += state.vz * dt;
  state.yaw += state.yawVel * dt;
  state.pitch += state.pitchVel * dt;
  state.roll += state.rollVel * dt;

  // Keep inside stadium arena walls cleanly with soft rebound
  const wallLimX = ARENA_HALF_W - 2.6;
  const wallLimZ = ARENA_HALF_D - 2.6;
  if (state.x > wallLimX) {
    state.x = wallLimX;
    if (state.vx > 0) state.vx = -state.vx * 0.35;
  } else if (state.x < -wallLimX) {
    state.x = -wallLimX;
    if (state.vx < 0) state.vx = -state.vx * 0.35;
  }
  if (state.z > wallLimZ) {
    state.z = wallLimZ;
    if (state.vz > 0) state.vz = -state.vz * 0.35;
  } else if (state.z < -wallLimZ) {
    state.z = -wallLimZ;
    if (state.vz < 0) state.vz = -state.vz * 0.35;
  }

  // Floor / Roof collision (supports genuine capotamento / scraping upside down on roll-cage!)
  const centerSurf = sampleArenaSurface(state.x, state.z);
  const minHullY = centerSurf.height + 1.05;
  const curPitchN = normAngle(state.pitch);
  const curRollN = normAngle(state.roll);

  if (state.y < minHullY) {
    state.y = minHullY;
    if (state.vy < 0) state.vy = -state.vy * 0.22;
  }

  const roofGrounded = state.y <= minHullY + 0.22 && (Math.abs(curPitchN) > 1.52 || Math.abs(curRollN) > 1.52);

  if (roofGrounded) {
    state.vx *= Math.max(0, 1 - 2.8 * dt);
    state.vz *= Math.max(0, 1 - 2.8 * dt);
    state.pitchVel *= Math.max(0, 1 - 4.5 * dt);
    state.rollVel *= Math.max(0, 1 - 4.5 * dt);
    state.yawVel *= Math.max(0, 1 - 3.5 * dt);
    if (Math.hypot(state.vx, state.vz) > 3.5 && Math.random() < 0.35) {
      state.particles.push({
        x: state.x + (Math.random() - 0.5) * 1.5,
        y: centerSurf.height + 0.2,
        z: state.z + (Math.random() - 0.5) * 1.5,
        vx: (Math.random() - 0.5) * 5,
        vy: 1.5 + Math.random() * 3,
        vz: (Math.random() - 0.5) * 5,
        kind: 'spark',
      });
    }
  }

  // Chassis secondary spring-bounce heave
  const avgComp = (state.cornerComp[0] + state.cornerComp[1] + state.cornerComp[2] + state.cornerComp[3]) * 0.25;
  const targetHeave = -clamp(avgComp - 0.15, -0.25, 0.55) * 0.36;
  state.chassisHeaveVel += ((targetHeave - state.chassisHeave) * 115 - state.chassisHeaveVel * 8.2) * dt;
  state.chassisHeave = clamp(state.chassisHeave + state.chassisHeaveVel * dt, -0.34, 0.26);

  // Wheel rotation & engine RPM
  const speedHoriz = Math.hypot(state.vx, state.vz);
  if (anyGrounded) {
    state.wheelSpin += (vFwd / wheelR) * dt;
  } else {
    state.wheelSpin += (effThrottle * 24 + (wantNitro ? 10 : 2)) * dt;
  }
  const targetRpm = state.airborne
    ? Math.max(0.25, effThrottle * 0.98)
    : clamp(0.14 + speedHoriz / 26 + effThrottle * 0.35, 0.14, 1.15);
  state.rpmRatio += (targetRpm - state.rpmRatio) * Math.min(1, dt * 8);

  // --- Stunt Scoring: Air Flips, Landings, Wheelies, Front Moonwalks, Side 2-Wheel Ski, Car Crushes & Rings! ---
  const awardPoints = (pts, kind, label, tone = 'amber') => {
    const total = Math.round(pts * state.comboMult);
    state.score += total;
    state.comboTimer = 4.0;
    if (!isPreview) {
      events.push({ kind, label, points: total, tone });
    }
  };

  if (state.airborne) {
    if (!prevAirborne) {
      state.airStartY = state.y;
      state.airPeakY = state.y;
      state.airPitchAccum = 0;
      state.airFlips = 0;
    }
    state.airTime += dt;
    state.airPitchAccum += state.pitchVel * dt;
    if (state.y > state.airPeakY) state.airPeakY = state.y;

    const flipsDone = Math.floor((Math.abs(state.airPitchAccum) + 0.85) / (Math.PI * 2));
    if (flipsDone > state.airFlips && flipsDone > 0) {
      state.airFlips = flipsDone;
      state.flipsTotal++;
      state.comboMult = Math.min(5, state.comboMult + 1);
      const isBack = state.airPitchAccum > 0;
      awardPoints(600 * flipsDone, 'flip', isBack ? 'Backflip!' : 'Frontflip!', 'amber');
      state.nitro = Math.min(state.nitroMax, state.nitro + 25);
    }
    const hGain = Math.max(0, state.airPeakY - state.airStartY);
    if (hGain > state.maxHeightM) state.maxHeightM = hGain;
  } else if (prevAirborne && state.airTime > 0.38) {
    const gain = Math.max(0, state.airPeakY - state.airStartY);
    const pNorm = Math.abs(normAngle(state.pitch));
    const clean = pNorm < 0.65 && Math.abs(normAngle(state.roll)) < 0.65;
    if (clean) {
      const airPts = Math.round(180 + state.airTime * 140 + gain * 65);
      state.chassisHeaveVel -= clamp(maxImpact * 0.14, 0.3, 1.8);
      if (!isPreview) {
        events.push({ kind: 'landing', intensity: clamp(maxImpact / 18, 0.25, 1) });
      }
      if (state.airTime > 0.65 || state.airFlips > 0) {
        awardPoints(airPts, 'trick', state.airFlips > 0 ? 'Aterrissagem Perfeita!' : 'Salto Gigante!', 'green');
      }
    }
    state.airTime = 0;
    state.airFlips = 0;
  } else {
    state.airTime = 0;
  }

  // Wheelie (Rear Tires), Moonwalk (Front Tires) & Lateral 2-Wheel Ski Detection!
  const pitchNorm = normAngle(state.pitch);
  const rollNorm = normAngle(state.roll);
  const pitchDeg = pitchNorm * (180 / Math.PI);
  const rollDeg = rollNorm * (180 / Math.PI);
  const slopeDeg = (avgSlope || 0) * 35;

  const isRearWheelie =
    state.rearGrounded && !state.frontGrounded && pitchDeg > 16 + slopeDeg * 0.3 && Math.abs(pitchNorm) < 1.5;
  const isFrontMoonwalk =
    state.frontGrounded && !state.rearGrounded && pitchDeg < -(16 + slopeDeg * 0.3) && Math.abs(pitchNorm) < 1.5;
  const isSideSki =
    leftGrounded !== rightGrounded &&
    !isRearWheelie &&
    !isFrontMoonwalk &&
    Math.abs(rollDeg) > 18 + slopeDeg * 0.3 &&
    Math.abs(rollNorm) < 1.5;

  if (isRearWheelie) {
    state.wheelieActive = true;
    state.moonwalkActive = false;
    state.sideSkiActive = false;
    state.wheelieTime += dt;
    state.score += Math.round(dt * 180 * state.comboMult);
    if (state.lastBalanceMode === -1) {
      state.comboMult = Math.min(5, state.comboMult + 1);
      awardPoints(350, 'trick', 'Troca Rápida · Traseira!', 'cyan');
    }
    state.lastBalanceMode = 1;
    if (state.wheelieTime > 1.2 && Math.floor(state.wheelieTime) > Math.floor(state.wheelieTime - dt)) {
      awardPoints(220, 'trick', `Empinada ${Math.floor(state.wheelieTime)}s!`, 'amber');
    }
  } else if (isFrontMoonwalk) {
    state.moonwalkActive = true;
    state.wheelieActive = false;
    state.sideSkiActive = false;
    state.moonwalkTime += dt;
    state.score += Math.round(dt * 210 * state.comboMult);
    if (state.lastBalanceMode === 1) {
      state.comboMult = Math.min(5, state.comboMult + 1);
      awardPoints(380, 'trick', 'Combo · Invertida!', 'cyan');
    }
    state.lastBalanceMode = -1;
    if (state.moonwalkTime > 1.0 && Math.floor(state.moonwalkTime) > Math.floor(state.moonwalkTime - dt)) {
      awardPoints(260, 'trick', `Invertida / Moonwalk ${Math.floor(state.moonwalkTime)}s!`, 'cyan');
    }
  } else if (isSideSki) {
    state.sideSkiActive = true;
    state.wheelieActive = false;
    state.moonwalkActive = false;
    state.sideSkiTime += dt;
    state.score += Math.round(dt * 230 * state.comboMult);
    state.lastBalanceMode = 2;
    if (state.sideSkiTime > 0.9 && Math.floor(state.sideSkiTime) > Math.floor(state.sideSkiTime - dt)) {
      awardPoints(280, 'trick', `2 Rodas Lateral ${Math.floor(state.sideSkiTime)}s!`, 'green');
    }
  } else {
    state.wheelieActive = false;
    state.moonwalkActive = false;
    state.sideSkiActive = false;
    state.wheelieTime = 0;
    state.moonwalkTime = 0;
    state.sideSkiTime = 0;
    if (anyGrounded) state.lastBalanceMode = 0;
  }

  // Donut / Cavalo de Pau detection
  if (anyGrounded && Math.abs(state.yawVel) > 1.8 && speedHoriz > 4) {
    state.donutTime += dt;
    if (state.donutTime > 1.35) {
      state.donutTime = 0;
      awardPoints(240, 'trick', 'Cavalo de Pau!', 'amber');
    }
  } else {
    state.donutTime = Math.max(0, state.donutTime - dt * 2);
  }

  // Crushed Car Pile Hit Detection
  if (anyGrounded && state.carCrushCooldown <= 0 && speedHoriz > 5) {
    for (const cl of CRUSH_CAR_CLUSTERS) {
      if (Math.hypot(state.x - cl.cx, state.z - cl.cz) < 5.2 && state.y > cl.peakH - 0.5) {
        state.carCrushCooldown = 2.6;
        state.carsCrushed++;
        awardPoints(320, 'crush', 'Esmagou os Carros!', 'amber');
        for (let p = 0; p < 12; p++) {
          state.particles.push({
            x: state.x + (Math.random() - 0.5) * 2.5,
            y: state.y - 0.4,
            z: state.z + (Math.random() - 0.5) * 2.5,
            vx: (Math.random() - 0.5) * 10,
            vy: 3 + Math.random() * 5,
            vz: (Math.random() - 0.5) * 10,
            kind: 'spark',
          });
        }
        break;
      }
    }
  }

  // Aerial Nitro Ring Pass Detection
  for (const r of STUNT_RINGS) {
    if (r.cooldown <= 0 && Math.hypot(state.x - r.x, state.y - r.y, state.z - r.z) < r.radius + 1.45) {
      r.cooldown = 5.0;
      state.ringsTotal++;
      state.nitro = state.nitroMax;
      state.comboMult = Math.min(5, state.comboMult + 1);
      awardPoints(450, 'ring', `Anel Aéreo ×${state.comboMult}!`, 'green');
    }
  }

  // Capotamento detection (real rollover state — player stays capotado until rocking back or pressing R!)
  const isUpsideDown = roofGrounded && (Math.abs(pitchNorm) > 1.65 || Math.abs(rollNorm) > 1.65);
  state.capotado = isUpsideDown;
  if (isUpsideDown && !state.wasCapotado) {
    state.wasCapotado = true;
    state.comboMult = 1;
    if (!isPreview) {
      events.push({ kind: 'crush', label: 'CAPOTOU! (R p/ Desvirar)', points: 0, tone: 'amber' });
    }
  } else if (!isUpsideDown && anyGrounded && Math.abs(pitchNorm) < 0.8 && Math.abs(rollNorm) < 0.8) {
    state.wasCapotado = false;
  }

  // Only auto-reset in background AI preview if stuck on roof; human players rock back or press R!
  if (isUpsideDown) {
    state.upsideDownTimer += dt;
    if (isPreview && state.upsideDownTimer > 2.0) {
      resetTruckPose(state);
    }
  } else {
    state.upsideDownTimer = 0;
  }
}
