import type {
  BallPhysicsState,
  DeliveryConfig,
  DeliveryType,
  ShotInput,
  TimingQuality,
  Vec3,
} from './types';

export const PITCH_CONSTANTS = {
  length: 20.12,
  halfLength: 10.06,
  poppingCreaseZ: 8.84,
  batterStumpsZ: 10.06,
  bowlerStumpsZ: -10.06,
  pitchHalfWidth: 1.525,
  stumpHeight: 0.711,
  stumpHalfSpan: 0.1143,
  stumpRadius: 0.019,
  ballRadius: 0.036,
  boundaryRadius: 66.0,
  stadiumRadius: 88.0,
  gravity: 9.81,
  airDrag: 0.0042,
  batterHitZoneZ: 9.15,
};

export const DELIVERY_PRESETS: Record<
  DeliveryType,
  { label: string; paceKmh: number; swingAccel: number; spinImpulseX: number; defaultZ: number; defaultX: number }
> = {
  fast: { label: 'Express Seam', paceKmh: 144, swingAccel: 0.35, spinImpulseX: 0.4, defaultZ: 4.2, defaultX: 0.12 },
  inswing: { label: 'Inswinger', paceKmh: 136, swingAccel: -3.2, spinImpulseX: -0.6, defaultZ: 4.8, defaultX: 0.32 },
  outswing: { label: 'Outswinger', paceKmh: 135, swingAccel: 3.1, spinImpulseX: 0.65, defaultZ: 4.6, defaultX: -0.15 },
  offspin: { label: 'Off Spin', paceKmh: 88, swingAccel: 0.4, spinImpulseX: -3.6, defaultZ: 6.1, defaultX: 0.35 },
  legspin: { label: 'Leg Spin', paceKmh: 84, swingAccel: -0.5, spinImpulseX: 3.9, defaultZ: 6.2, defaultX: -0.32 },
  yorker: { label: 'Yorker', paceKmh: 146, swingAccel: -1.1, spinImpulseX: 0.2, defaultZ: 8.6, defaultX: 0.04 },
  bouncer: { label: 'Bouncer', paceKmh: 142, swingAccel: 0.2, spinImpulseX: 0.2, defaultZ: -1.2, defaultX: 0.08 },
};

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function createDeliveryState(config: DeliveryConfig): BallPhysicsState {
  const speedMs = clamp(config.paceKmh, 65, 160) / 3.6;
  const startPos: Vec3 = {
    x: config.releaseX,
    y: 2.08,
    z: -9.85,
  };

  const targetX = clamp(config.targetX, -1.25, 1.25);
  const targetZ = clamp(config.targetZ, -2.5, 9.2);
  const dz = Math.max(4.0, targetZ - startPos.z);

  // Estimate flight time so ball pitches cleanly at targetX, targetZ under gravity & swing
  const approxVz = speedMs * 0.96;
  const tFlight = dz / approxVz;

  const vz = dz / tFlight;
  // y(t) = y0 + vy*t - 0.5*g*t^2 = ballRadius
  const vy = (PITCH_CONSTANTS.ballRadius - startPos.y + 0.5 * PITCH_CONSTANTS.gravity * tFlight * tFlight) / tFlight;
  // x(t) = x0 + vx*t + 0.5*swingAccel*t^2 = targetX
  const vx = (targetX - startPos.x - 0.5 * config.swingAccel * tFlight * tFlight) / tFlight;

  return {
    pos: { ...startPos },
    vel: { x: vx, y: vy, z: vz },
    spin: {
      x: config.spinImpulseX * 12,
      y: config.spinImpulseX * 18,
      z: config.swingAccel * 8,
    },
    radius: PITCH_CONSTANTS.ballRadius,
    active: true,
    hasBouncedOnPitch: false,
    bounces: 0,
    hitByBat: false,
    caughtInAir: false,
    hitBoundary: 0,
    hitStumps: false,
    swingAccel: config.swingAccel,
    spinImpulseX: config.spinImpulseX,
    age: 0,
    maxDistance: 0,
    trail: [{ ...startPos }],
  };
}

function checkSegmentStumpsCollision(p0: Vec3, p1: Vec3, stumpsZ: number, ballRadius: number): boolean {
  // Quick Z crossing check
  const minZ = Math.min(p0.z, p1.z) - ballRadius;
  const maxZ = Math.max(p0.z, p1.z) + ballRadius;
  if (stumpsZ < minZ || stumpsZ > maxZ) return false;

  const dz = p1.z - p0.z;
  const t = Math.abs(dz) < 1e-6 ? 0.5 : clamp((stumpsZ - p0.z) / dz, 0, 1);
  const hitX = p0.x + (p1.x - p0.x) * t;
  const hitY = p0.y + (p1.y - p0.y) * t;

  const maxX = PITCH_CONSTANTS.stumpHalfSpan + PITCH_CONSTANTS.stumpRadius + ballRadius * 0.85;
  const maxY = PITCH_CONSTANTS.stumpHeight + ballRadius * 0.7;

  return Math.abs(hitX) <= maxX && hitY >= 0 && hitY <= maxY;
}

export interface PhysicsStepResult {
  bouncedThisStep: boolean;
  bouncedOnPitch: boolean;
  hitStumpsEnd: 'batter' | 'bowler' | null;
  crossedBoundary: 4 | 6 | 0;
  stopped: boolean;
}

export function stepBallPhysics(
  ball: BallPhysicsState,
  dt: number,
  pitchWear = 0.25,
  pitchBounceScale = 1.0,
  spinFrictionScale = 1.0,
): PhysicsStepResult {
  const result: PhysicsStepResult = {
    bouncedThisStep: false,
    bouncedOnPitch: false,
    hitStumpsEnd: null,
    crossedBoundary: 0,
    stopped: false,
  };

  if (!ball.active || dt <= 0) {
    result.stopped = true;
    return result;
  }

  const prevPos: Vec3 = { ...ball.pos };
  ball.age += dt;

  // Aerodynamic drag
  const speedSq =
    ball.vel.x * ball.vel.x + ball.vel.y * ball.vel.y + ball.vel.z * ball.vel.z;
  const speed = Math.sqrt(speedSq);
  const dragScale = PITCH_CONSTANTS.airDrag * speed;

  // Magnus lateral swing applies mainly in the air before first bounce (or slightly after on hit)
  const lateralSwing = !ball.hitByBat && !ball.hasBouncedOnPitch ? ball.swingAccel : 0;

  const ax = -dragScale * ball.vel.x + lateralSwing;
  const ay = -PITCH_CONSTANTS.gravity - dragScale * ball.vel.y;
  const az = -dragScale * ball.vel.z;

  ball.vel.x += ax * dt;
  ball.vel.y += ay * dt;
  ball.vel.z += az * dt;

  ball.pos.x += ball.vel.x * dt;
  ball.pos.y += ball.vel.y * dt;
  ball.pos.z += ball.vel.z * dt;

  // Check stump collisions before clamping ground
  if (!ball.hitStumps) {
    if (checkSegmentStumpsCollision(prevPos, ball.pos, PITCH_CONSTANTS.batterStumpsZ, ball.radius)) {
      ball.hitStumps = true;
      result.hitStumpsEnd = 'batter';
      // Deflect off stumps
      ball.vel.z *= -0.25;
      ball.vel.x += (ball.pos.x >= 0 ? 1 : -1) * 2.2;
      ball.vel.y = Math.max(1.5, Math.abs(ball.vel.y) * 0.5);
    } else if (
      ball.hitByBat &&
      checkSegmentStumpsCollision(prevPos, ball.pos, PITCH_CONSTANTS.bowlerStumpsZ, ball.radius)
    ) {
      ball.hitStumps = true;
      result.hitStumpsEnd = 'bowler';
      ball.vel.z *= -0.35;
    }
  }

  // Ground collision & rolling friction
  if (ball.pos.y <= ball.radius) {
    const onPitch =
      Math.abs(ball.pos.x) <= PITCH_CONSTANTS.pitchHalfWidth &&
      Math.abs(ball.pos.z) <= PITCH_CONSTANTS.halfLength + 1.2;

    ball.pos.y = ball.radius;

    if (ball.vel.y < -0.45) {
      result.bouncedThisStep = true;
      result.bouncedOnPitch = onPitch;
      ball.bounces += 1;

      const restitution = onPitch ? clamp((0.72 + (1 - pitchWear) * 0.05) * pitchBounceScale, 0.50, 0.88) : 0.46;
      ball.vel.y = -ball.vel.y * restitution;

      if (onPitch && !ball.hasBouncedOnPitch && !ball.hitByBat) {
        ball.hasBouncedOnPitch = true;
        // Apply spin deviation & surface friction grip on pitch bounce
        const spinGrip = clamp(spinFrictionScale, 0.5, 2.0);
        ball.vel.x += ball.spinImpulseX * (0.85 + pitchWear * 0.35) * spinGrip;
        const paceRetention = clamp(0.95 - (spinGrip - 1) * 0.055 - pitchWear * 0.03, 0.84, 0.96);
        ball.vel.z *= paceRetention;
      } else {
        const pitchBounceRetention = clamp(0.96 - (spinFrictionScale - 1) * 0.03, 0.89, 0.98);
        ball.vel.x *= onPitch ? pitchBounceRetention : 0.84;
        ball.vel.z *= onPitch ? pitchBounceRetention : 0.84;
      }
    } else {
      ball.vel.y = 0;
      const rollingDrag = onPitch ? 1.8 * clamp(0.75 + spinFrictionScale * 0.25, 0.75, 1.45) : 4.6;
      const horizSpeed = Math.hypot(ball.vel.x, ball.vel.z);
      if (horizSpeed > 0.05) {
        const drop = Math.max(0, horizSpeed - rollingDrag * dt) / horizSpeed;
        ball.vel.x *= drop;
        ball.vel.z *= drop;
      } else {
        ball.vel.x = 0;
        ball.vel.z = 0;
      }
    }
  }

  const radialDist = Math.hypot(ball.pos.x, ball.pos.z);
  if (radialDist > ball.maxDistance) {
    ball.maxDistance = radialDist;
  }

  // Check boundary crossing after bat contact
  if (ball.hitByBat && ball.hitBoundary === 0 && radialDist >= PITCH_CONSTANTS.boundaryRadius) {
    const isSix = ball.bounces === 0 && ball.pos.y > ball.radius + 0.05;
    ball.hitBoundary = isSix ? 6 : 4;
    result.crossedBoundary = ball.hitBoundary;
  }

  // Record trail point every ~0.35m for crisp rendering
  const lastTrail = ball.trail[ball.trail.length - 1];
  if (
    !lastTrail ||
    Math.hypot(ball.pos.x - lastTrail.x, ball.pos.y - lastTrail.y, ball.pos.z - lastTrail.z) > 0.45
  ) {
    ball.trail.push({ ...ball.pos });
    if (ball.trail.length > 72) {
      ball.trail.shift();
    }
  }

  // Check if dead/stopped
  const totalSpeed = Math.hypot(ball.vel.x, ball.vel.y, ball.vel.z);
  if (ball.pos.y <= ball.radius + 0.02 && totalSpeed < 0.35 && ball.age > 0.4) {
    ball.active = false;
    result.stopped = true;
  }

  return result;
}

export interface BatImpactResult {
  connected: boolean;
  timing: TimingQuality;
  exitSpeedMs: number;
  isLofted: boolean;
  edgeCatchRisk: number;
}

export function evaluateBatBallImpact(
  ball: BallPhysicsState,
  shot: ShotInput,
  batterX = 0,
  timingAssistScale = 1.0,
): BatImpactResult {
  const scale = clamp(timingAssistScale, 0.88, 1.25);
  const absTiming = Math.abs(shot.timingOffsetSec) / scale;
  const lateralGap = Math.abs(ball.pos.x - batterX);
  const heightOk = ball.pos.y >= 0.02 && ball.pos.y <= 1.85;

  if (!heightOk || lateralGap > 1.08 || absTiming > 0.29) {
    return {
      connected: false,
      timing: 'miss',
      exitSpeedMs: 0,
      isLofted: false,
      edgeCatchRisk: 0,
    };
  }

  let timing: TimingQuality = 'good';
  let powerFactor = 0.86;
  let angleErrorDeg = 0;
  let loftBoostDeg = 0;
  let edgeCatchRisk = 0.05;

  if (absTiming <= 0.075 && lateralGap <= 0.68) {
    timing = 'perfect';
    powerFactor = 1.08;
    angleErrorDeg = (shot.timingOffsetSec / (0.075 * scale)) * 3.5;
    edgeCatchRisk = 0.01;
  } else if (absTiming <= 0.145 && lateralGap <= 0.85) {
    timing = 'good';
    powerFactor = 0.86;
    angleErrorDeg = (shot.timingOffsetSec / (0.145 * scale)) * 9;
    edgeCatchRisk = 0.06;
  } else if (absTiming <= 0.22 && lateralGap <= 0.98) {
    timing = shot.timingOffsetSec < 0 ? 'early' : 'late';
    powerFactor = 0.62;
    angleErrorDeg = (shot.timingOffsetSec / (0.22 * scale)) * 20;
    loftBoostDeg = 8;
    edgeCatchRisk = 0.22;
  } else {
    timing = 'edge';
    powerFactor = 0.36;
    // Edges deflect behind square toward slips/keeper (+Z)
    const edgeAngle = (ball.pos.x >= batterX ? 144 : -144) * (Math.PI / 180);
    const edgeSpeed = clamp(Math.hypot(ball.vel.x, ball.vel.z) * 0.56, 11, 22);
    ball.vel.x = Math.sin(edgeAngle) * edgeSpeed;
    ball.vel.z = -Math.cos(edgeAngle) * edgeSpeed;
    ball.vel.y = 4.4 + Math.abs(ball.vel.y) * 0.22;
    ball.hitByBat = true;
    ball.bounces = 0;
    return {
      connected: true,
      timing: 'edge',
      exitSpeedMs: edgeSpeed,
      isLofted: true,
      edgeCatchRisk: 0.62,
    };
  }

  const incomingSpeed = Math.hypot(ball.vel.x, ball.vel.y, ball.vel.z);
  const footBonus = shot.footwork === 'front' ? 1.04 : 1.01;
  const baseExitSpeed = (19 + incomingSpeed * 0.38) * powerFactor * footBonus;

  const finalAngleRad = ((shot.directionDeg + angleErrorDeg) * Math.PI) / 180;
  const elevationDeg = shot.lofted
    ? timing === 'perfect'
      ? 30
      : timing === 'good'
        ? 36
        : 45
    : clamp(3.5 + loftBoostDeg + (ball.pos.y > 0.95 ? 7 : 0), 2, 20);

  const elevRad = (elevationDeg * Math.PI) / 180;
  const horizSpeed = baseExitSpeed * Math.cos(elevRad);

  // Convention: 0 deg = straight down ground (-Z), +90 deg = off-side (+X), -90 deg = leg-side (-X)
  ball.vel.x = Math.sin(finalAngleRad) * horizSpeed;
  ball.vel.z = -Math.cos(finalAngleRad) * horizSpeed;
  ball.vel.y = baseExitSpeed * Math.sin(elevRad);

  ball.hitByBat = true;
  ball.bounces = 0;
  ball.swingAccel = 0;

  return {
    connected: true,
    timing,
    exitSpeedMs: baseExitSpeed,
    isLofted: shot.lofted || elevationDeg > 14,
    edgeCatchRisk: shot.lofted ? (timing === 'perfect' ? 0.06 : 0.32) : edgeCatchRisk,
  };
}

export function predictBallLandingPoint(ball: BallPhysicsState): Vec3 {
  // Quick analytical/stepped preview for fielder pursuit & pitch bounce reticle
  const sim: BallPhysicsState = {
    ...ball,
    pos: { ...ball.pos },
    vel: { ...ball.vel },
    spin: { ...ball.spin },
    trail: [],
  };
  for (let i = 0; i < 160; i++) {
    const res = stepBallPhysics(sim, 0.03, 0.25);
    if (res.bouncedThisStep || res.stopped || Math.hypot(sim.pos.x, sim.pos.z) > PITCH_CONSTANTS.boundaryRadius) {
      return { ...sim.pos };
    }
  }
  return { ...sim.pos };
}
