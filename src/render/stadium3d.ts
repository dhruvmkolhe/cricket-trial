import * as THREE from 'three';
import { PITCH_CONSTANTS } from '../game/physics';
import { getStadiumById } from '../game/stadiums';
import type { StadiumConfig } from '../game/types';
import type { StadiumTextures } from './proceduralTextures';

export interface PlayerRig {
  root: THREE.Group;
  torso: THREE.Group;
  headGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  batGroup?: THREE.Group;
  jerseyMat: THREE.MeshStandardMaterial;
  helmetMat: THREE.MeshStandardMaterial;
}

export interface StumpsRig {
  root: THREE.Group;
  stumps: THREE.Mesh[];
  bails: THREE.Mesh[];
}

export interface CrowdData {
  mesh: THREE.InstancedMesh;
  basePositions: Float32Array;
  phases: Float32Array;
  count: number;
}

export function buildCricketPlayerRig(options: {
  jerseyColor: string;
  secondaryColor: string;
  helmetColor: string;
  hasHelmet: boolean;
  hasPads: boolean;
  hasBat: boolean;
  shadowDiscMap: THREE.CanvasTexture;
  castShadow: boolean;
}): PlayerRig {
  const root = new THREE.Group();

  const jerseyMat = new THREE.MeshStandardMaterial({
    color: options.jerseyColor,
    roughness: 0.78,
    metalness: 0.04,
  });
  const trouserMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.82,
    metalness: 0.04,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: '#d89b72',
    roughness: 0.68,
    metalness: 0.02,
  });
  const padMat = new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    roughness: 0.42,
    metalness: 0.05,
  });
  const helmetMat = new THREE.MeshStandardMaterial({
    color: options.helmetColor,
    roughness: 0.24,
    metalness: 0.25,
  });
  const cleatMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.65,
    metalness: 0.1,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: options.secondaryColor,
    roughness: 0.55,
    metalness: 0.1,
  });

  // Contact shadow grounding disc
  const shadowDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 1.15),
    new THREE.MeshBasicMaterial({
      map: options.shadowDiscMap,
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
    }),
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.02;
  root.add(shadowDisc);

  // Legs (pivoted at hip y = 0.84)
  const buildLeg = (side: -1 | 1) => {
    const legGroup = new THREE.Group();
    legGroup.position.set(side * 0.13, 0.84, 0);

    const upperLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.072, 0.42, 10), trouserMat);
    upperLeg.position.y = -0.21;
    upperLeg.castShadow = options.castShadow;
    legGroup.add(upperLeg);

    const lowerLeg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.06, 0.38, 10),
      options.hasPads ? padMat : trouserMat,
    );
    lowerLeg.position.y = -0.58;
    lowerLeg.castShadow = options.castShadow;
    legGroup.add(lowerLeg);

    if (options.hasPads) {
      const kneeRoll = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.15), padMat);
      kneeRoll.position.set(0, -0.41, -0.02);
      kneeRoll.castShadow = options.castShadow;
      legGroup.add(kneeRoll);
    }

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.25), cleatMat);
    shoe.position.set(0, -0.79, -0.04);
    shoe.castShadow = options.castShadow;
    legGroup.add(shoe);

    return legGroup;
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);
  root.add(leftLeg, rightLeg);

  // Torso (pivoted at waist y = 0.86)
  const torso = new THREE.Group();
  torso.position.y = 0.86;

  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.17, 0.56, 12), jerseyMat);
  chest.position.y = 0.28;
  chest.scale.set(1.18, 1, 0.72);
  chest.castShadow = options.castShadow;
  torso.add(chest);

  const collarStripe = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.21, 0.07, 12), accentMat);
  collarStripe.position.y = 0.54;
  collarStripe.scale.set(1.15, 1, 0.72);
  torso.add(collarStripe);

  // Head + Helmet/Cap
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.66;

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 10), skinMat);
  head.position.y = 0.08;
  head.castShadow = options.castShadow;
  headGroup.add(head);

  if (options.hasHelmet) {
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.142, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
      helmetMat,
    );
    dome.position.y = 0.095;
    dome.castShadow = options.castShadow;
    headGroup.add(dome);

    const peak = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.02, 0.11), helmetMat);
    peak.position.set(0, 0.1, -0.14);
    headGroup.add(peak);

    const grill = new THREE.Mesh(
      new THREE.TorusGeometry(0.11, 0.01, 6, 12, Math.PI),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.8, roughness: 0.25 }),
    );
    grill.position.set(0, 0.04, -0.09);
    grill.rotation.x = Math.PI / 2;
    headGroup.add(grill);
  } else {
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.132, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
      helmetMat,
    );
    cap.position.y = 0.095;
    headGroup.add(cap);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.018, 0.11), helmetMat);
    brim.position.set(0, 0.1, -0.13);
    headGroup.add(brim);
  }
  torso.add(headGroup);

  // Arms
  const buildArm = (side: -1 | 1) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.26, 0.52, 0);

    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, 0.24, 10), jerseyMat);
    sleeve.position.y = -0.11;
    sleeve.castShadow = options.castShadow;
    arm.add(sleeve);

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.042, 0.25, 10), skinMat);
    forearm.position.y = -0.34;
    forearm.castShadow = options.castShadow;
    arm.add(forearm);

    const glove = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 8, 8),
      options.hasPads ? padMat : skinMat,
    );
    glove.position.y = -0.48;
    arm.add(glove);

    return arm;
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);
  torso.add(leftArm, rightArm);

  let batGroup: THREE.Group | undefined;
  if (options.hasBat) {
    batGroup = new THREE.Group();
    batGroup.position.set(0.02, -0.47, -0.04);

    const gripMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.9, metalness: 0.05 });
    const willowMat = new THREE.MeshStandardMaterial({ color: '#ead3a7', roughness: 0.48, metalness: 0.02 });
    const stickerMat = new THREE.MeshStandardMaterial({ color: options.secondaryColor, roughness: 0.35, metalness: 0.15 });

    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.021, 0.28, 10), gripMat);
    handle.position.y = -0.12;
    batGroup.add(handle);

    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.56, 0.045), willowMat);
    blade.position.y = -0.52;
    blade.castShadow = options.castShadow;
    batGroup.add(blade);

    const sticker = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.24, 0.049), stickerMat);
    sticker.position.y = -0.46;
    batGroup.add(sticker);

    rightArm.add(batGroup);
  }

  root.add(torso);

  return {
    root,
    torso,
    headGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    batGroup,
    jerseyMat,
    helmetMat,
  };
}

export function buildWicketsRig(castShadow: boolean): StumpsRig {
  const root = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({
    color: '#f3d9a4',
    roughness: 0.45,
    metalness: 0.05,
  });
  const bailMat = new THREE.MeshStandardMaterial({
    color: '#dc2626',
    roughness: 0.35,
    metalness: 0.1,
  });

  const stumps: THREE.Mesh[] = [];
  const xs = [-PITCH_CONSTANTS.stumpHalfSpan, 0, PITCH_CONSTANTS.stumpHalfSpan];
  const stumpGeo = new THREE.CylinderGeometry(
    PITCH_CONSTANTS.stumpRadius,
    PITCH_CONSTANTS.stumpRadius,
    PITCH_CONSTANTS.stumpHeight,
    10,
  );

  for (const x of xs) {
    const stump = new THREE.Mesh(stumpGeo, woodMat);
    stump.position.set(x, PITCH_CONSTANTS.stumpHeight * 0.5, 0);
    stump.castShadow = castShadow;
    root.add(stump);
    stumps.push(stump);
  }

  const bails: THREE.Mesh[] = [];
  const bailGeo = new THREE.CylinderGeometry(0.013, 0.013, 0.105, 8);
  [-0.057, 0.057].forEach((bx) => {
    const bail = new THREE.Mesh(bailGeo, bailMat);
    bail.rotation.z = Math.PI / 2;
    bail.position.set(bx, PITCH_CONSTANTS.stumpHeight + 0.014, 0);
    bail.castShadow = castShadow;
    root.add(bail);
    bails.push(bail);
  });

  return { root, stumps, bails };
}

export interface BuiltStadiumEnvironment {
  rootGroup: THREE.Group;
  crowd: CrowdData;
  pitchMat: THREE.MeshStandardMaterial;
  sightScreenGlowMat: THREE.MeshStandardMaterial;
  scoreboardMat: THREE.MeshStandardMaterial;
  lampEmissiveMat: THREE.MeshStandardMaterial;
}

export function buildStadiumEnvironment(
  scene: THREE.Scene,
  textures: StadiumTextures,
  isSoftwareGl: boolean,
  stadium: StadiumConfig = getStadiumById('championship'),
): BuiltStadiumEnvironment {
  const stadiumGroup = new THREE.Group();

  // Outer parkland ground extending to horizon (prevents floating box void)
  const outerPark = new THREE.Mesh(
    new THREE.CircleGeometry(320, 48),
    new THREE.MeshStandardMaterial({ color: stadium.outerParkColor, roughness: 0.95, metalness: 0 }),
  );
  outerPark.rotation.x = -Math.PI / 2;
  outerPark.position.y = -0.08;
  outerPark.receiveShadow = !isSoftwareGl;
  stadiumGroup.add(outerPark);

  // Main playable stadium outfield turf
  const outfield = new THREE.Mesh(
    new THREE.CircleGeometry(72, 64),
    new THREE.MeshStandardMaterial({
      map: textures.outfieldMap,
      roughness: 0.86,
      metalness: 0.0,
    }),
  );
  outfield.rotation.x = -Math.PI / 2;
  outfield.position.y = 0;
  outfield.receiveShadow = !isSoftwareGl;
  stadiumGroup.add(outfield);

  // Rolled clay cricket pitch (offset Y by +0.02 to prevent Z-fighting)
  const pitchMat = new THREE.MeshStandardMaterial({
    map: textures.pitchMap,
    bumpMap: textures.pitchBumpMap,
    bumpScale: 0.015,
    roughness: 0.9,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const pitch = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 22.56),
    pitchMat,
  );
  pitch.rotation.x = -Math.PI / 2;
  pitch.position.y = 0.022;
  pitch.receiveShadow = !isSoftwareGl;
  stadiumGroup.add(pitch);

  // Boundary cushion rope (66m radius)
  const rope = new THREE.Mesh(
    new THREE.TorusGeometry(PITCH_CONSTANTS.boundaryRadius, 0.22, 8, 96),
    new THREE.MeshStandardMaterial({
      color: '#f8fafc',
      roughness: 0.5,
      metalness: 0.05,
    }),
  );
  rope.rotation.x = Math.PI / 2;
  rope.position.y = 0.2;
  stadiumGroup.add(rope);

  // Perimeter LED advertising wall (71.5m radius)
  const adWall = new THREE.Mesh(
    new THREE.CylinderGeometry(71.5, 71.5, 1.35, 64, 1, true),
    new THREE.MeshStandardMaterial({
      map: textures.boundaryBannerMap,
      side: THREE.DoubleSide,
      roughness: 0.4,
      metalness: 0.1,
    }),
  );
  adWall.position.y = 0.68;
  stadiumGroup.add(adWall);

  // Stepped stadium seating tiers (6 concrete risers across lower & upper bowls)
  for (let t = 0; t < 6; t++) {
    const rInner = 73.5 + t * 4.0;
    const rOuter = rInner + 4.1;
    const yBottom = 0.8 + t * 3.1;
    const stepWall = new THREE.Mesh(
      new THREE.CylinderGeometry(rOuter, rInner, 3.2, 48, 1, true),
      new THREE.MeshStandardMaterial({
        color: stadium.bowlColor,
        roughness: 0.85,
        side: THREE.DoubleSide,
      }),
    );
    stepWall.position.y = yBottom + 1.6;
    stadiumGroup.add(stepWall);

    const stepDeck = new THREE.Mesh(
      new THREE.RingGeometry(rInner, rOuter, 48),
      new THREE.MeshStandardMaterial({ color: '#243247', roughness: 0.88, side: THREE.DoubleSide }),
    );
    stepDeck.rotation.x = Math.PI / 2;
    stepDeck.position.y = yBottom + 0.1;
    stadiumGroup.add(stepDeck);
  }

  // Stadium Architecture Roof / Landmark Silhouette per Venue
  if (stadium.id === 'heritage') {
    // Royal Heritage: open-air classic stands with cream trim ring + grand clock-tower pavilion
    const trimRing = new THREE.Mesh(
      new THREE.RingGeometry(95, 99, 48),
      new THREE.MeshStandardMaterial({ color: '#f3e8d2', roughness: 0.7, side: THREE.DoubleSide }),
    );
    trimRing.rotation.x = Math.PI / 2;
    trimRing.position.y = 19.6;
    stadiumGroup.add(trimRing);

    // Heritage Clock Tower on pavilion wing
    const clockTower = new THREE.Mesh(
      new THREE.BoxGeometry(6.5, 36, 6.5),
      new THREE.MeshStandardMaterial({ color: '#7c2d12', roughness: 0.75 }),
    );
    clockTower.position.set(27, 18, 94);
    stadiumGroup.add(clockTower);

    const spire = new THREE.Mesh(
      new THREE.ConeGeometry(4.8, 10, 4),
      new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.5, metalness: 0.3 }),
    );
    spire.rotation.y = Math.PI / 4;
    spire.position.set(27, 41, 94);
    stadiumGroup.add(spire);

    const clockFace = new THREE.Mesh(
      new THREE.CircleGeometry(2.1, 20),
      new THREE.MeshStandardMaterial({ color: '#fef3c7', emissive: '#fef3c7', emissiveIntensity: 0.35 }),
    );
    clockFace.rotation.y = Math.PI;
    clockFace.position.set(27, 30, 90.6);
    stadiumGroup.add(clockFace);
  } else if (stadium.id === 'harbor') {
    // Harbor Twilight: iconic twin curved white sail canopies on East & West wings
    [-1, 1].forEach((side) => {
      const sail = new THREE.Mesh(
        new THREE.CylinderGeometry(86, 98, 22, 24, 1, true, side > 0 ? -0.9 : Math.PI - 0.9, 1.8),
        new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4, side: THREE.DoubleSide }),
      );
      sail.position.y = 24;
      sail.rotation.z = side * 0.08;
      stadiumGroup.add(sail);
    });
  } else if (stadium.id === 'floodlight') {
    // Mumbai Night Arena: full glowing steel halo canopy + neon LED stadium crown
    const roofRing = new THREE.Mesh(
      new THREE.RingGeometry(80, 104, 48),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.45, metalness: 0.5, side: THREE.DoubleSide }),
    );
    roofRing.rotation.x = Math.PI / 2;
    roofRing.position.y = 22.8;
    stadiumGroup.add(roofRing);

    const neonHalo = new THREE.Mesh(
      new THREE.TorusGeometry(80.5, 0.45, 8, 72),
      new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        emissive: '#38bdf8',
        emissiveIntensity: 1.6,
      }),
    );
    neonHalo.rotation.x = Math.PI / 2;
    neonHalo.position.y = 22.6;
    stadiumGroup.add(neonHalo);
  } else {
    // Championship Oval: crisp white ring canopy roof
    const roofRing = new THREE.Mesh(
      new THREE.RingGeometry(82, 102, 48),
      new THREE.MeshStandardMaterial({ color: stadium.roofColor, roughness: 0.45, metalness: 0.3, side: THREE.DoubleSide }),
    );
    roofRing.rotation.x = Math.PI / 2;
    roofRing.position.y = 22.5;
    stadiumGroup.add(roofRing);
  }

  // Sightscreen at bowler end (-Z) & batter end (+Z)
  const sightScreenGlowMat = new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    roughness: 0.7,
    metalness: 0.0,
  });
  const sightFrameMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.4, metalness: 0.6 });

  [-70, 70].forEach((sz) => {
    const sGroup = new THREE.Group();
    sGroup.position.set(0, 0, sz);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(16, 6.2, 0.5), sightScreenGlowMat);
    panel.position.y = 3.5;
    sGroup.add(panel);
    [-7.6, 7.6].forEach((px) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.45, 7, 0.7), sightFrameMat);
      post.position.set(px, 3.5, 0);
      sGroup.add(post);
    });
    stadiumGroup.add(sGroup);
  });

  // Grand Pavilion & Scoreboard Tower (iconic silhouette landmark at +Z far end behind batter)
  const pavilionGroup = new THREE.Group();
  pavilionGroup.position.set(0, 0, 96);
  pavilionGroup.rotation.y = Math.PI;
  const pavColor = stadium.id === 'heritage' ? '#7c2d12' : '#1e293b';
  const pavBase = new THREE.Mesh(
    new THREE.BoxGeometry(38, 22, 10),
    new THREE.MeshStandardMaterial({ color: pavColor, roughness: 0.65, metalness: 0.2 }),
  );
  pavBase.position.y = 11;
  pavilionGroup.add(pavBase);

  const scoreboardMat = new THREE.MeshStandardMaterial({
    map: textures.scoreboardMap,
    emissive: '#ffffff',
    emissiveMap: textures.scoreboardMap,
    emissiveIntensity: stadium.timeOfDay === 'night' ? 0.9 : 0.55,
    roughness: 0.25,
  });
  const scoreboardScreen = new THREE.Mesh(new THREE.PlaneGeometry(26, 11.5), scoreboardMat);
  scoreboardScreen.position.set(0, 29.5, 2.2);
  pavilionGroup.add(scoreboardScreen);

  const sbBacking = new THREE.Mesh(
    new THREE.BoxGeometry(27.5, 12.8, 1.5),
    new THREE.MeshStandardMaterial({ color: '#090d16', roughness: 0.4, metalness: 0.7 }),
  );
  sbBacking.position.set(0, 29.5, 1.3);
  pavilionGroup.add(sbBacking);
  stadiumGroup.add(pavilionGroup);

  // Floodlight Towers around the stadium rim (6 towers at night arena, 4 elsewhere)
  const towerPositions: Array<[number, number]> =
    stadium.id === 'floodlight'
      ? [
          [72, -62],
          [-72, -62],
          [94, 0],
          [-94, 0],
          [72, 62],
          [-72, 62],
        ]
      : [
          [68, -68],
          [-68, -68],
          [68, 68],
          [-68, 68],
        ];
  const steelMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.75, roughness: 0.35 });
  const lampEmissiveMat = new THREE.MeshStandardMaterial({
    color: '#fffbeb',
    emissive: stadium.timeOfDay === 'night' ? '#e0f2fe' : '#fef3c7',
    emissiveIntensity: stadium.timeOfDay === 'night' ? 3.2 : 2.0,
    roughness: 0.2,
  });

  towerPositions.forEach(([tx, tz]) => {
    const tower = new THREE.Group();
    tower.position.set(tx, 0, tz);
    tower.lookAt(0, 0, 0);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 1.45, 44, 8), steelMat);
    mast.position.y = 22;
    tower.add(mast);

    const headFrame = new THREE.Mesh(new THREE.BoxGeometry(9.5, 5.2, 0.9), steelMat);
    headFrame.position.set(0, 44, 0.4);
    tower.add(headFrame);

    const lightBank = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 4.4), lampEmissiveMat);
    lightBank.position.set(0, 44, 0.92);
    tower.add(lightBank);

    stadiumGroup.add(tower);
  });

  // Outer treeline beyond stadium bowl (InstancedMesh)
  const treeCount = 44;
  const trunkGeo = new THREE.CylinderGeometry(0.6, 0.9, 6, 7);
  const canopyGeo = new THREE.ConeGeometry(4.5, 12, 8);
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#452b18', roughness: 0.92 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: '#1b4d2b', roughness: 0.88 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, treeCount);
  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();

  for (let i = 0; i < treeCount; i++) {
    const ang = (i / treeCount) * Math.PI * 2;
    const rad = 114 + (i % 3) * 14;
    const s = 0.85 + ((i * 7) % 10) * 0.03;
    dummy.position.set(Math.cos(ang) * rad, 3 * s, Math.sin(ang) * rad);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);

    dummy.position.y = 10 * s;
    dummy.updateMatrix();
    canopies.setMatrixAt(i, dummy.matrix);
    cTmp.setHSL(0.36 + (i % 5) * 0.015, 0.45, 0.22 + (i % 3) * 0.04);
    canopies.setColorAt(i, cTmp);
  }
  trunks.computeBoundingSphere();
  canopies.computeBoundingSphere();
  stadiumGroup.add(trunks, canopies);

  // Dense Seated Instanced Crowd seated atop the 6 stepped tiers (1200 spectators)
  const crowdCount = 1200;
  const specGeo = new THREE.CylinderGeometry(0.32, 0.36, 1.1, 6);
  const specMat = new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0.05 });
  const crowdMesh = new THREE.InstancedMesh(specGeo, specMat, crowdCount);
  const basePositions = new Float32Array(crowdCount * 3);
  const phases = new Float32Array(crowdCount);
  const palette = ['#1d4ed8', '#f59e0b', '#dc2626', '#f8fafc', '#15803d', '#38bdf8', '#e11d48'];

  for (let i = 0; i < crowdCount; i++) {
    const tier = i % 6;
    const rowCount = crowdCount / 6;
    const idxInTier = Math.floor(i / 6);
    const angle = (idxInTier / rowCount) * Math.PI * 2 + tier * 0.045;
    const radius = 74.2 + tier * 4.0;
    const y = 2.0 + tier * 3.1;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;

    basePositions[i * 3] = x;
    basePositions[i * 3 + 1] = y;
    basePositions[i * 3 + 2] = z;
    phases[i] = (i * 1.37) % (Math.PI * 2);

    dummy.position.set(x, y, z);
    dummy.scale.set(1, 0.88 + (i % 4) * 0.07, 1);
    dummy.updateMatrix();
    crowdMesh.setMatrixAt(i, dummy.matrix);

    cTmp.set(palette[(i + tier) % palette.length]);
    crowdMesh.setColorAt(i, cTmp);
  }
  crowdMesh.computeBoundingSphere();
  stadiumGroup.add(crowdMesh);

  scene.add(stadiumGroup);

  return {
    rootGroup: stadiumGroup,
    crowd: {
      mesh: crowdMesh,
      basePositions,
      phases,
      count: crowdCount,
    },
    pitchMat,
    sightScreenGlowMat,
    scoreboardMat,
    lampEmissiveMat,
  };
}
