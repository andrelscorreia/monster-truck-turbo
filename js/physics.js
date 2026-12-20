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
    // Balance trick tracking (Rear Wheelie & Front Moonwalk/Stoppie)
    wheelieTime: 0,
    moonwalkTime: 0,
    wheelieActive: false,
    moonwalkActive: false,
    donutTime: 0,
    lastBalanceMode: 0, // +1 rear, -1 front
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
}

export function computeAiDemoInput(state, elapsed) {
  // Autonomous stunt driver in the background lobby!
  const toCenterAngle = Math.atan2(-state.x, -state.z);
  let diff = normAngle(toCenterAngle - state.yaw);
  const distFromCenter = Math.hypot(state.x, state.z);

  const steer = distFromCenter > 26 ? clamp(diff * 1.4, -1, 1) : Math.sin(elapsed * 0.7) * 0.45;
  let pitchCmd = 0;
  if (state.airborne && state.vy > 1 && state.y > 4.2 && state.airFlips === 0) {
    pitchCmd = 1; // Backflip off central pyramid!
  } else if (!state.airborne && Math.sin(elapsed * 0.55) > 0.55) {
    pitchCmd = 1; // Show off rear wheelie!
  } else if (!state.airborne && Math.sin(elapsed * 0.55) < -0.65) {
    pitchCmd = -1; // Show off front Moonwalk / Stoppie!
  }

  return {
    throttle: 0.85,
    brake: 0,
    steer,
    pitch: pitchCmd,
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
    state.nitro = Math.min(state.nitroMax, state.nitro + (state.wheelieActive || state.moonwalkActive ? 16 : 7.5) * dt);
  }

  const effThrottle = wantNitro ? 1.0 : clamp(input.throttle, 0, 1);
  const effBrake = clamp(input.brake, 0, 1);
  const steerCmd = clamp(input.steer, -1, 1);
  const pitchCmd = clamp(input.pitch, -1, 1); // +1 = rear wheelie / backflip, -1 = front moonwalk / stoppie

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
    { lx: halfTrack, lz: halfWB, isFront: true },
    { lx: -halfTrack, lz: halfWB, isFront: true },
    { lx: halfTrack, lz: -halfWB, isFront: false },
    { lx: -halfTrack, lz: -halfWB, isFront: false },
  ];

  // Transform corners using yaw, pitch (+ = nose UP -> front goes +Y, rear goes -Y), roll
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
  let maxImpact = 0;
  let avgNormalX = 0;
  let avgNormalZ = 0;
  let avgSlope = 0;

  const kSpring = 112 * spec.springStiff; // Soft-but-punchy big-travel monster coil springs!
  const cDamp = 9.2 * Math.sqrt(spec.springStiff);

  for (let i = 0; i < 4; i++) {
    const c = cornersLocal[i];
    // Body-local axle position before suspension travel
    const rx0 = c.lx;
    const ry0 = -restDrop;
    const rz0 = c.lz;

    // Apply roll (around Z) then pitch (+pitch = nose +Z goes UP)
    const rx1 = rx0 * cosR - ry0 * sinR;
    const ry1 = rx0 * sinR + ry0 * cosR;
    const rz1 = rz0;

    const ry2 = ry1 * cosP + rz1 * sinP;
    const rz2 = -ry1 * sinP + rz1 * cosP;
    const rx2 = rx1;

    // Rotate by yaw around Y into world coordinates
    const wx = state.x + rx2 * cosY + rz2 * sinY;
    const wy = state.y + ry2;
    const wz = state.z - rx2 * sinY + rz2 * cosY;

    const surf = sampleArenaSurface(wx, wz);
    const wheelBottom = wy - wheelR;
    const pen = surf.height - wheelBottom;

    // Corner vertical velocity estimate
    const vCornerY = state.vy + state.pitchVel * rz2 - state.rollVel * rx2;

    if (pen > 0 && pen < 1.55) {
      if (c.isFront) frontHitCount++;
      else rearHitCount++;

      avgNormalX += surf.nx;
      avgNormalZ += surf.nz;
      avgSlope += surf.slope;

      if (vCornerY < -maxImpact) maxImpact = -vCornerY;

      const forceN = Math.min(52, Math.max(0, kSpring * pen - cDamp * vCornerY));
      fy += forceN * 0.25 * surf.ny;
      fx += forceN * 0.22 * surf.nx;
      fz += forceN * 0.22 * surf.nz;

      // Pitch moment from wheel contact: gentle enough that Wheelie & Moonwalk balance cleanly
      const momentScale = 0.20;
      pitchTorque += (c.isFront ? 1 : -1) * forceN * momentScale;
      rollTorque += (c.lx > 0 ? -1 : 1) * forceN * 0.20;

      // Anti-bottoming cushion on giant sky landings
      if (pen > 0.72) {
        state.y += (pen - 0.72) * 0.38;
        if (state.vy < -3) state.vy *= 0.65;
      }

      const targetOffset = clamp(pen, -0.32, 0.78);
      state.cornerOffsets[i] += (targetOffset - state.cornerOffsets[i]) * Math.min(1, dt * 22);
      state.cornerComp[i] = clamp(pen / 0.75, 0, 1.25);

      // Tire dirt roost particles when accelerating or sliding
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
      // Mid-air spring droop! The massive wheels drop down cleanly on coil springs when airborne!
      const droopTarget = -0.36;
      state.cornerOffsets[i] += (droopTarget - state.cornerOffsets[i]) * Math.min(1, dt * 9);
      state.cornerComp[i] = Math.max(-0.35, state.cornerComp[i] - dt * 6);
    }
  }

  const prevAirborne = state.airborne;
  state.frontGrounded = frontHitCount > 0;
  state.rearGrounded = rearHitCount > 0;
  const anyGrounded = state.frontGrounded || state.rearGrounded;
  state.airborne = !anyGrounded;

  // --- Horizontal Driving, Steering & Lateral Grip ---
  const vFwd = state.vx * fwdX + state.vz * fwdZ;
  const vRight = state.vx * rightX + state.vz * rightZ;

  // Smooth visual 4-wheel steering
  const targetFrontSteer = -steerCmd * 0.48;
  state.frontSteer += (targetFrontSteer - state.frontSteer) * Math.min(1, dt * 12);
  state.rearSteer = -state.frontSteer * 0.55; // Monster Jam 4-wheel counter steer!

  if (anyGrounded) {
    // Compact top speed so arena jumps throw HIGH instead of flying out of stadium!
    const maxSpeed = (22.5 * spec.power) + (wantNitro ? 6.5 : 0);
    let driveAcc = 0;

    if (effThrottle > 0) {
      const spFactor = Math.max(0.18, 1 - Math.max(0, vFwd) / maxSpeed);
      driveAcc += effThrottle * 24.5 * spec.power * spFactor;
      if (wantNitro) driveAcc += 15.0 * spFactor + 3.5;

      // Natural squat pitch torque on stomp + lift front onto rear wheels!
      pitchTorque += effThrottle * (wantNitro ? 6.8 : 4.2);
    }

    if (effBrake > 0) {
      if (vFwd > 1.8) {
        driveAcc -= effBrake * 26.0;
        // Heavy brake weight transfer pitches nose DOWN onto front wheels!
        pitchTorque -= effBrake * 7.5;
      } else {
        // Reverse (great for Monster Jam Moonwalks on front tires!)
        driveAcc -= effBrake * 13.5;
      }
    }

    // Apply forward drive along surface tangent
    const curSurf = sampleArenaSurface(state.x, state.z);
    const slopeFwdDot = fwdX * curSurf.nx + fwdZ * curSurf.nz;
    fx += fwdX * driveAcc;
    fz += fwdZ * driveAcc;

    // Extra vertical upward kicker pop on short steep dirt ramps so jumps soar through Stunt Rings!
    if (curSurf.slope > 0.22 && vFwd > 7 && slopeFwdDot < -0.12) {
      fy += wantNitro ? 14.5 : 8.5;
    }

    // Lateral tire grip (allows playful dirt drifting / donuts at high steer!)
    const latGrip = Math.abs(steerCmd) > 0.7 && vFwd > 9 ? 5.2 : 8.5;
    fx -= rightX * vRight * latGrip;
    fz -= rightZ * vRight * latGrip;

    // Rolling drag when coasting
    if (effThrottle < 0.1 && effBrake < 0.1) {
      fx -= fwdX * vFwd * 1.1;
      fz -= fwdZ * vFwd * 1.1;
    }

    // 4-wheel arena steering yaw (works even from standstill for crisp donuts!)
    const steerSign = vFwd < -1.5 ? -1 : 1;
    const speedYawBoost = 0.65 + Math.min(1.0, Math.abs(vFwd) / 8) * 0.65;
    const targetYawVel = -steerCmd * 2.55 * steerSign * speedYawBoost;
    state.yawVel += (targetYawVel - state.yawVel) * Math.min(1, dt * 11);
  } else {
    // Mid-air nitro keeps upward hangtime while letting steering trim yaw
    if (wantNitro) {
      fx += fwdX * 4.5;
      fz += fwdZ * 4.5;
      fy += 4.8;
    }
    state.yawVel += (-steerCmd * 1.35 - state.yawVel) * Math.min(1, dt * 3.5);
  }

  // --- Signature Feature: Rear Wheelie & Front-Wheel Moonwalk / Stoppie Balance! ---
  const sens = clamp(balanceSensitivity, 0.5, 1.8) * spec.balanceCtrl;
  const centerSurfPre = sampleArenaSurface(state.x, state.z);
  const nearGround = anyGrounded || state.y < centerSurfPre.height + 2.65;

  if (anyGrounded || nearGround) {
    if (Math.abs(pitchCmd) > 0.08) {
      // Target sweet-spot balance angle: ~52° rear wheelie (+0.92) or ~52° front moonwalk (-0.92)
      const targetBalPitch = pitchCmd * 1.12;
      pitchTorque += (targetBalPitch - state.pitch) * 34.0 * sens;
      pitchTorque -= state.pitchVel * 6.2;
    } else if (effThrottle < 0.25 && effBrake < 0.25 && Math.abs(state.pitch) < 0.45) {
      pitchTorque -= state.pitch * 5.0 + state.pitchVel * 4.2;
    } else {
      pitchTorque -= state.pitchVel * 4.2;
    }

    // Stabilize roll cleanly so turns lean playfully without flipping sideways unintentionally
    const targetRoll = -steerCmd * clamp(vFwd / 24, 0, 0.16);
    rollTorque += (targetRoll - state.roll) * 18.0 - state.rollVel * 5.2;
  } else {
    // High airborne: full crisp backflip / frontflip rotation!
    pitchTorque += pitchCmd * 14.5 * sens - state.pitchVel * 1.4;
    rollTorque += (-state.roll * 6.0) - state.rollVel * 3.0;
  }

  // Integrate linear & angular motion
  state.vx += fx * dt;
  state.vy += fy * dt;
  state.vz += fz * dt;
  state.vx *= 1 - 0.04 * dt;
  state.vz *= 1 - 0.04 * dt;

  state.pitchVel = clamp(state.pitchVel + pitchTorque * dt, -7.8, 7.8);
  state.rollVel = clamp(state.rollVel + rollTorque * dt, -5.0, 5.0);

  state.x += state.vx * dt;
  state.y += state.vy * dt;
  state.z += state.vz * dt;
  state.yaw += state.yawVel * dt;
  state.pitch += state.pitchVel * dt;
  state.roll += state.rollVel * dt;

  // Prevent accidental flat-ground over-rotation when balancing on front/rear tires
  if (nearGround && state.airTime < 0.25) {
    if (state.pitch > 1.24) {
      state.pitch = 1.24;
      if (state.pitchVel > 0) state.pitchVel = 0;
    } else if (state.pitch < -1.24) {
      state.pitch = -1.24;
      if (state.pitchVel < 0) state.pitchVel = 0;
    }
  }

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

  // Floor safety clamp (never sink through arena dirt)
  const centerSurf = sampleArenaSurface(state.x, state.z);
  const minHullY = centerSurf.height + 1.05;
  if (state.y < minHullY) {
    state.y = minHullY;
    if (state.vy < 0) state.vy = -state.vy * 0.25;
  }

  // Chassis secondary spring-bounce heave (gives juicy visible suspension weight on landing & throttle!)
  const avgComp = (state.cornerComp[0] + state.cornerComp[1] + state.cornerComp[2] + state.cornerComp[3]) * 0.25;
  const targetHeave = -clamp(avgComp - 0.15, -0.25, 0.55) * 0.36;
  state.chassisHeaveVel += ((targetHeave - state.chassisHeave) * 115 - state.chassisHeaveVel * 8.2) * dt;
  state.chassisHeave = clamp(state.chassisHeave + state.chassisHeaveVel * dt, -0.34, 0.26);

  // Wheel rotation & engine RPM
  const speedHoriz = Math.hypot(state.vx, state.vz);
  if (anyGrounded) {
    state.wheelSpin += (vFwd / wheelR) * dt;
  } else {
    state.wheelSpin += ((effThrottle * 24 + (wantNitro ? 10 : 2)) * dt);
  }
  const targetRpm = state.airborne
    ? Math.max(0.25, effThrottle * 0.98)
    : clamp(0.14 + speedHoriz / 26 + effThrottle * 0.35, 0.14, 1.15);
  state.rpmRatio += (targetRpm - state.rpmRatio) * Math.min(1, dt * 8);

  // --- Stunt Scoring: Air Flips, Landings, Wheelies, Front Moonwalks, Car Crushes & Rings! ---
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

  // Wheelie (Rear Tires) & Moonwalk/Stoppie (Front Tires) Detection!
  const pitchDeg = normAngle(state.pitch) * (180 / Math.PI);
  const slopeDeg = (avgSlope || 0) * 35;
  const isRearWheelie = state.rearGrounded && !state.frontGrounded && pitchDeg > 18 + slopeDeg * 0.3 && Math.abs(normAngle(state.pitch)) < 1.48;
  const isFrontMoonwalk = state.frontGrounded && !state.rearGrounded && pitchDeg < -(18 + slopeDeg * 0.3) && Math.abs(normAngle(state.pitch)) < 1.48;

  if (isRearWheelie) {
    state.wheelieActive = true;
    state.moonwalkActive = false;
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
  } else {
    state.wheelieActive = false;
    state.moonwalkActive = false;
    state.wheelieTime = 0;
    state.moonwalkTime = 0;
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

  // Auto-upright helper if truck stays turtle-upside-down on its roof
  if (anyGrounded && (Math.abs(normAngle(state.pitch)) > 1.85 || Math.abs(normAngle(state.roll)) > 1.7)) {
    state.upsideDownTimer += dt;
    if (state.upsideDownTimer > 0.75) {
      resetTruckPose(state);
    }
  } else {
    state.upsideDownTimer = 0;
  }
}
