import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Sky } from 'three/addons/objects/Sky.js';
import type { CricketMatchController, VisualFxEvent } from '../game/matchController';
import { PITCH_CONSTANTS, clamp } from '../game/physics';
import { getStadiumById } from '../game/stadiums';
import type {
  BrowserCapabilities,
  CameraPreset,
  QualityTier,
  RenderBackend,
  StadiumConfig,
  StadiumId,
} from '../game/types';
import { type StadiumTextures, createStadiumTextures } from './proceduralTextures';
import {
  type BuiltStadiumEnvironment,
  type CrowdData,
  type PlayerRig,
  type StumpsRig,
  buildCricketPlayerRig,
  buildStadiumEnvironment,
  buildWicketsRig,
} from './stadium3d';

interface ParticleSlot {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravityScale: number;
  scale: number;
  color: THREE.Color;
}

// Pre-allocated scratch objects for zero-GC render loop
const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();
const _camCurrentLook = new THREE.Vector3(0, 1.0, 2.0);
const _dummy = new THREE.Object3D();
const _ballSpinAxis = new THREE.Vector3(1, 0.25, 0.15).normalize();
const _baseFogColor = new THREE.Color();
const _overcastFogColor = new THREE.Color();
const _pitchTintColor = new THREE.Color();

export class CricketEngine3D {
  private container: HTMLElement;
  private controller: CricketMatchController;
  private caps: BrowserCapabilities;
  private onBackendReady: (backend: RenderBackend) => void;
  private onFallbackTo2D: () => void;

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private sky!: Sky;
  private hemiLight!: THREE.HemisphereLight;
  private sunLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;
  private stadiumEnv!: BuiltStadiumEnvironment;
  private stadiumTextures!: StadiumTextures;
  private currentStadiumId: StadiumId = 'championship';

  private quality: QualityTier;
  private activeBackend: RenderBackend = 'webgl2';
  private cameraPreset: CameraPreset = 'broadcast';
  private frameId = 0;
  private disposed = false;
  private lastTimeMs = performance.now();
  private elapsed = 0;
  private crowdExcitement = 0;
  private victoryFireworkTimer = 0.6;

  // Dynamic actors
  private batterRig!: PlayerRig;
  private nonStrikerRig!: PlayerRig;
  private bowlerRig!: PlayerRig;
  private keeperRig!: PlayerRig;
  private umpireRig!: PlayerRig;
  private umpireFingerMesh!: THREE.Mesh;
  private fielderRigs: Map<string, PlayerRig> = new Map();

  private batterStumps!: StumpsRig;
  private bowlerStumps!: StumpsRig;
  private ballMesh!: THREE.Mesh;
  private ballShadowDisc!: THREE.Mesh;
  private pitchMarkerGroup!: THREE.Group;
  private pitchMarkerOuterRing!: THREE.Mesh;
  private shotArrowGroup!: THREE.Group;
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private pitchPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.022);
  private pointerHitVec = new THREE.Vector3();
  private isPointerAiming = false;

  // Trajectory ribbon (Line) & Hawkeye DRS overlays
  private trailGeometry!: THREE.BufferGeometry;
  private trailPositions!: Float32Array;
  private trailLine!: THREE.Line;
  private drsActualGeo!: THREE.BufferGeometry;
  private drsActualPositions!: Float32Array;
  private drsActualLine!: THREE.Line;
  private drsProjectedGeo!: THREE.BufferGeometry;
  private drsProjectedPositions!: Float32Array;
  private drsProjectedLine!: THREE.Line;
  private drsPitchRing!: THREE.Mesh;
  private drsImpactRing!: THREE.Mesh;

  // Crowd, Weather & Pooled Particles
  private crowdData!: CrowdData;
  private rainMesh!: THREE.InstancedMesh;
  private rainCoords!: Float32Array;
  private readonly rainCount = 160;
  private pitchCoversGroup!: THREE.Group;
  private particleMesh!: THREE.InstancedMesh;
  private particles: ParticleSlot[] = [];
  private particleCursor = 0;

  private lastTeamColorsKey = '';
  private resizeObserver: ResizeObserver | null = null;

  constructor(options: {
    container: HTMLElement;
    controller: CricketMatchController;
    caps: BrowserCapabilities;
    quality: QualityTier;
    cameraPreset: CameraPreset;
    onBackendReady: (backend: RenderBackend) => void;
    onFallbackTo2D: () => void;
  }) {
    this.container = options.container;
    this.controller = options.controller;
    this.caps = options.caps;
    this.quality = options.quality;
    this.cameraPreset = options.cameraPreset;
    this.onBackendReady = options.onBackendReady;
    this.onFallbackTo2D = options.onFallbackTo2D;

    this.init();
  }

  private init(): void {
    const canvas = document.createElement('canvas');
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.setAttribute('data-testid', 'cricket-3d-canvas');
    this.container.appendChild(canvas);

    // WebGL2 with explicit WebGL1 fallback
    const ctxAttribs: WebGLContextAttributes = {
      antialias: !this.caps.isSoftwareGl && this.quality !== 'low',
      powerPreference: 'high-performance',
      alpha: false,
      depth: true,
      stencil: false,
    };

    let gl: WebGL2RenderingContext | WebGLRenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl2', ctxAttribs) as WebGL2RenderingContext | null;
      if (gl) {
        this.activeBackend = 'webgl2';
      } else {
        gl = (canvas.getContext('webgl', ctxAttribs) ||
          canvas.getContext('experimental-webgl', ctxAttribs)) as WebGLRenderingContext | null;
        this.activeBackend = gl ? 'webgl1' : 'canvas2d';
      }
    } catch {
      gl = null;
    }

    if (!gl) {
      canvas.remove();
      this.onFallbackTo2D();
      return;
    }

    canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas,
        context: gl,
        antialias: !this.caps.isSoftwareGl && this.quality !== 'low',
        powerPreference: 'high-performance',
      });

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.applyQualitySettings();

    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.renderer.setSize(width, height, false);

    this.scene = new THREE.Scene();
    const initialStadium = getStadiumById(this.controller.stadiumId);
    this.currentStadiumId = initialStadium.id;
    this.scene.fog = new THREE.FogExp2(initialStadium.fogColor, initialStadium.fogDensity);

    this.camera = new THREE.PerspectiveCamera(44, width / height, 0.25, 650);
    this.camera.position.set(22, 10.5, -42);
    this.camera.lookAt(0, 6.5, 22);

    // Studio environment map via RoomEnvironment (required for realistic metal/leather highlights)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Procedural Sky dome
    this.sky = new Sky();
    this.sky.scale.setScalar(450);
    const skyUniforms = this.sky.material.uniforms;
    skyUniforms['mieCoefficient'].value = 0.004;
    skyUniforms['mieDirectionalG'].value = 0.82;
    this.scene.add(this.sky);

    // 3-Point Warm/Cool Lighting Rig
    this.hemiLight = new THREE.HemisphereLight(
      initialStadium.hemiSkyColor,
      initialStadium.hemiGroundColor,
      initialStadium.hemiIntensity,
    );
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(initialStadium.sunColor, initialStadium.sunIntensity);
    this.sunLight.position.set(42, 62, -32);
    this.sunLight.castShadow = !this.caps.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 160;
    const d = 38;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight('#a5d8ff', 0.55);
    this.rimLight.position.set(-40, 26, 48);
    this.scene.add(this.rimLight);

    // Procedural textures & Stadium geometry
    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const textures = createStadiumTextures(maxAniso, initialStadium);
    this.stadiumTextures = textures;
    this.stadiumEnv = buildStadiumEnvironment(
      this.scene,
      textures,
      this.caps.isSoftwareGl,
      initialStadium,
    );
    this.crowdData = this.stadiumEnv.crowd;
    this.applyStadiumAtmosphere(initialStadium);

    // Stumps at both ends
    const castShadow = !this.caps.isSoftwareGl;
    this.batterStumps = buildWicketsRig(castShadow);
    this.batterStumps.root.position.set(0, 0.022, PITCH_CONSTANTS.batterStumpsZ);
    this.scene.add(this.batterStumps.root);

    this.bowlerStumps = buildWicketsRig(castShadow);
    this.bowlerStumps.root.position.set(0, 0.022, PITCH_CONSTANTS.bowlerStumpsZ);
    this.scene.add(this.bowlerStumps.root);

    // Cricket Ball (scaled slightly 1.5x visually at distance? Keep realistic 0.055m so it's readable in 3D!)
    const ballGeo = new THREE.SphereGeometry(0.058, 16, 14);
    const ballMat = new THREE.MeshPhysicalMaterial({
      map: textures.ballMap,
      bumpMap: textures.ballBumpMap,
      bumpScale: 0.006,
      roughness: 0.28,
      metalness: 0.05,
      clearcoat: 0.65,
      clearcoatRoughness: 0.25,
    });
    this.ballMesh = new THREE.Mesh(ballGeo, ballMat);
    this.ballMesh.castShadow = castShadow;
    this.scene.add(this.ballMesh);

    this.ballShadowDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(0.42, 0.42),
      new THREE.MeshBasicMaterial({
        map: textures.shadowDiscMap,
        transparent: true,
        depthWrite: false,
        opacity: 0.72,
      }),
    );
    this.ballShadowDisc.rotation.x = -Math.PI / 2;
    this.ballShadowDisc.position.y = 0.035;
    this.scene.add(this.ballShadowDisc);

    // Ball trajectory trail
    const maxTrail = 72;
    this.trailPositions = new Float32Array(maxTrail * 3);
    this.trailGeometry = new THREE.BufferGeometry();
    this.trailGeometry.setAttribute('position', new THREE.BufferAttribute(this.trailPositions, 3));
    this.trailGeometry.setDrawRange(0, 0);
    const trailMat = new THREE.LineBasicMaterial({
      color: '#fbbf24',
      transparent: true,
      opacity: 0.8,
    });
    this.trailLine = new THREE.Line(this.trailGeometry, trailMat);
    this.trailLine.frustumCulled = false;
    this.scene.add(this.trailLine);

    // Hawkeye 3D DRS Replay & Projected Trajectory Lines
    const maxDrsPts = 180;
    this.drsActualPositions = new Float32Array(maxDrsPts * 3);
    this.drsActualGeo = new THREE.BufferGeometry();
    this.drsActualGeo.setAttribute('position', new THREE.BufferAttribute(this.drsActualPositions, 3));
    this.drsActualGeo.setDrawRange(0, 0);
    this.drsActualLine = new THREE.Line(
      this.drsActualGeo,
      new THREE.LineBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.95 }),
    );
    this.drsActualLine.frustumCulled = false;
    this.drsActualLine.visible = false;
    this.scene.add(this.drsActualLine);

    this.drsProjectedPositions = new Float32Array(maxDrsPts * 3);
    this.drsProjectedGeo = new THREE.BufferGeometry();
    this.drsProjectedGeo.setAttribute('position', new THREE.BufferAttribute(this.drsProjectedPositions, 3));
    this.drsProjectedGeo.setDrawRange(0, 0);
    this.drsProjectedLine = new THREE.Line(
      this.drsProjectedGeo,
      new THREE.LineBasicMaterial({ color: '#ef4444', transparent: true, opacity: 0.95 }),
    );
    this.drsProjectedLine.frustumCulled = false;
    this.drsProjectedLine.visible = false;
    this.scene.add(this.drsProjectedLine);

    this.drsPitchRing = new THREE.Mesh(
      new THREE.RingGeometry(0.11, 0.18, 24),
      new THREE.MeshBasicMaterial({
        color: '#38bdf8',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
      }),
    );
    this.drsPitchRing.rotation.x = -Math.PI / 2;
    this.drsPitchRing.visible = false;
    this.scene.add(this.drsPitchRing);

    this.drsImpactRing = new THREE.Mesh(
      new THREE.RingGeometry(0.08, 0.13, 24),
      new THREE.MeshBasicMaterial({
        color: '#fbbf24',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.95,
      }),
    );
    this.drsImpactRing.visible = false;
    this.scene.add(this.drsImpactRing);

    // High-contrast 3D Bowling Target Reticle (clear red bullseye + white/amber ring + dark halo)
    this.pitchMarkerGroup = new THREE.Group();
    this.pitchMarkerGroup.position.set(0, 0.065, 5.0);
    this.pitchMarkerGroup.renderOrder = 6;

    const haloMat = new THREE.MeshBasicMaterial({
      color: '#091610',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    const haloRing = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.56, 32), haloMat);
    haloRing.rotation.x = -Math.PI / 2;
    haloRing.renderOrder = 6;

    const outerRingMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -5,
    });
    this.pitchMarkerOuterRing = new THREE.Mesh(new THREE.RingGeometry(0.37, 0.49, 32), outerRingMat);
    this.pitchMarkerOuterRing.rotation.x = -Math.PI / 2;
    this.pitchMarkerOuterRing.position.y = 0.004;
    this.pitchMarkerOuterRing.renderOrder = 7;

    const bullseyeMat = new THREE.MeshBasicMaterial({
      color: '#dc2626',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.98,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -6,
      polygonOffsetUnits: -6,
    });
    const bullseye = new THREE.Mesh(new THREE.CircleGeometry(0.22, 24), bullseyeMat);
    bullseye.rotation.x = -Math.PI / 2;
    bullseye.position.y = 0.008;
    bullseye.renderOrder = 8;

    const tickGeo = new THREE.PlaneGeometry(0.08, 0.24);
    const tickMat = new THREE.MeshBasicMaterial({
      color: '#f59e0b',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.98,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -6,
      polygonOffsetUnits: -6,
    });
    const tickOffsets: Array<[number, number, number]> = [
      [0, -0.58, 0],
      [0, 0.58, 0],
      [-0.58, 0, Math.PI / 2],
      [0.58, 0, Math.PI / 2],
    ];
    this.pitchMarkerGroup.add(haloRing, this.pitchMarkerOuterRing, bullseye);
    for (const [tx, tz, rotZ] of tickOffsets) {
      const tick = new THREE.Mesh(tickGeo, tickMat);
      tick.rotation.x = -Math.PI / 2;
      tick.rotation.z = rotZ;
      tick.position.set(tx, 0.008, tz);
      tick.renderOrder = 8;
      this.pitchMarkerGroup.add(tick);
    }
    this.scene.add(this.pitchMarkerGroup);

    // Shot direction indicator arc on pitch in front of batter
    this.shotArrowGroup = new THREE.Group();
    this.shotArrowGroup.position.set(0, 0.052, PITCH_CONSTANTS.batterHitZoneZ);
    const arrowLine = new THREE.Mesh(
      new THREE.PlaneGeometry(0.28, 4.4),
      new THREE.MeshBasicMaterial({
        color: '#0284c7',
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    arrowLine.rotation.x = -Math.PI / 2;
    arrowLine.position.z = -2.4;
    const arrowTip = new THREE.Mesh(
      new THREE.ConeGeometry(0.42, 0.85, 4),
      new THREE.MeshBasicMaterial({ color: '#f59e0b', transparent: true, opacity: 0.96 }),
    );
    arrowTip.rotation.x = -Math.PI / 2;
    arrowTip.rotation.y = Math.PI / 4;
    arrowTip.position.z = -4.8;
    this.shotArrowGroup.add(arrowLine, arrowTip);
    this.scene.add(this.shotArrowGroup);

    // Build Players
    this.batterRig = buildCricketPlayerRig({
      jerseyColor: '#1d4ed8',
      secondaryColor: '#f59e0b',
      helmetColor: '#1e3a8a',
      hasHelmet: true,
      hasPads: true,
      hasBat: true,
      shadowDiscMap: textures.shadowDiscMap,
      castShadow,
    });
    this.batterRig.root.position.set(-0.32, 0, PITCH_CONSTANTS.batterHitZoneZ);
    this.scene.add(this.batterRig.root);

    this.nonStrikerRig = buildCricketPlayerRig({
      jerseyColor: '#1d4ed8',
      secondaryColor: '#f59e0b',
      helmetColor: '#1e3a8a',
      hasHelmet: true,
      hasPads: true,
      hasBat: true,
      shadowDiscMap: textures.shadowDiscMap,
      castShadow,
    });
    this.nonStrikerRig.root.position.set(1.68, 0, -PITCH_CONSTANTS.poppingCreaseZ);
    this.nonStrikerRig.root.rotation.y = Math.PI;
    this.scene.add(this.nonStrikerRig.root);

    this.umpireRig = buildCricketPlayerRig({
      jerseyColor: '#f8fafc',
      secondaryColor: '#0f172a',
      helmetColor: '#0f172a',
      hasHelmet: false,
      hasPads: false,
      hasBat: false,
      shadowDiscMap: textures.shadowDiscMap,
      castShadow,
    });
    this.umpireRig.root.position.set(-0.45, 0, -12.6);
    this.umpireRig.root.rotation.y = Math.PI;
    this.umpireFingerMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.018, 0.16, 8),
      new THREE.MeshStandardMaterial({ color: '#e2b591', roughness: 0.6 }),
    );
    this.umpireFingerMesh.position.set(0, -0.57, 0);
    this.umpireFingerMesh.visible = false;
    this.umpireRig.rightArm.add(this.umpireFingerMesh);
    this.scene.add(this.umpireRig.root);

    this.bowlerRig = buildCricketPlayerRig({
      jerseyColor: '#ca8a04',
      secondaryColor: '#14532d',
      helmetColor: '#14532d',
      hasHelmet: false,
      hasPads: false,
      hasBat: false,
      shadowDiscMap: textures.shadowDiscMap,
      castShadow,
    });
    this.scene.add(this.bowlerRig.root);

    this.keeperRig = buildCricketPlayerRig({
      jerseyColor: '#ca8a04',
      secondaryColor: '#14532d',
      helmetColor: '#14532d',
      hasHelmet: true,
      hasPads: true,
      hasBat: false,
      shadowDiscMap: textures.shadowDiscMap,
      castShadow,
    });
    this.scene.add(this.keeperRig.root);

    for (const f of this.controller.fielders) {
      if (f.role === 'bowler') {
        this.fielderRigs.set(f.id, this.bowlerRig);
      } else if (f.role === 'keeper') {
        this.fielderRigs.set(f.id, this.keeperRig);
      } else {
        const rig = buildCricketPlayerRig({
          jerseyColor: '#ca8a04',
          secondaryColor: '#14532d',
          helmetColor: '#14532d',
          hasHelmet: false,
          hasPads: false,
          hasBat: false,
          shadowDiscMap: textures.shadowDiscMap,
          castShadow: false,
        });
        this.fielderRigs.set(f.id, rig);
        this.scene.add(rig.root);
      }
    }

    // Pooled Particle Ring Buffer (140 particles)
    const pCount = 140;
    const pGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
    const pMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, pCount);
    this.particleMesh.frustumCulled = false;
    for (let i = 0; i < pCount; i++) {
      this.particles.push({
        active: false,
        life: 0,
        maxLife: 1,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        gravityScale: 1,
        scale: 0,
        color: new THREE.Color('#ffffff'),
      });
      _dummy.position.set(0, -50, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, this.particles[i].color);
    }
    this.particleMesh.computeBoundingSphere();
    this.scene.add(this.particleMesh);

    // Pooled 3D Rain Streaks (InstancedMesh, zero-GC)
    const rainGeo = new THREE.BoxGeometry(0.028, 1.35, 0.028);
    const rainMat = new THREE.MeshBasicMaterial({
      color: '#cbd5e1',
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, this.rainCount);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    this.rainCoords = new Float32Array(this.rainCount * 3);
    for (let i = 0; i < this.rainCount; i++) {
      const rx = ((i * 37) % 56) - 28;
      const ry = ((i * 19) % 24) + 1;
      const rz = ((i * 53) % 64) - 32;
      this.rainCoords[i * 3] = rx;
      this.rainCoords[i * 3 + 1] = ry;
      this.rainCoords[i * 3 + 2] = rz;
      _dummy.position.set(rx, ry, rz);
      _dummy.rotation.set(0, 0, -0.09);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();
      this.rainMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.rainMesh.computeBoundingSphere();
    this.scene.add(this.rainMesh);

    // Protective Blue Pitch Covers (shown during Rain Delays)
    this.pitchCoversGroup = new THREE.Group();
    const coverMat = new THREE.MeshStandardMaterial({
      color: '#0284c7',
      roughness: 0.32,
      metalness: 0.08,
    });
    const tarp = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.14, 21.8), coverMat);
    tarp.position.set(0, 0.09, 0);
    const ridge = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, 21.8, 8),
      new THREE.MeshStandardMaterial({ color: '#e0f2fe', roughness: 0.45 }),
    );
    ridge.rotation.x = Math.PI / 2;
    ridge.position.set(0, 0.18, 0);
    this.pitchCoversGroup.add(tarp, ridge);
    this.pitchCoversGroup.visible = false;
    this.scene.add(this.pitchCoversGroup);

    if (!this.caps.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);

      if (typeof ResizeObserver !== 'undefined') {
        this.resizeObserver = new ResizeObserver(() => this.handleResize());
        this.resizeObserver.observe(this.container);
      }
      window.addEventListener('resize', this.handleResize);

      this.onBackendReady(this.activeBackend);
      this.lastTimeMs = performance.now();
      this.tick();
    } catch {
      this.dispose();
      canvas.remove();
      this.onFallbackTo2D();
    }
  }

  private updateBowlingAimFromPointer(clientX: number, clientY: number): void {
    const ctrl = this.controller;
    if (ctrl.screen !== 'playing' || ctrl.playerRole !== 'bowling' || ctrl.phase !== 'pre_delivery') {
      return;
    }
    const canvas = this.renderer?.domElement;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.pitchPlane, this.pointerHitVec);
    if (!hit) return;

    if (Math.abs(hit.x) <= 3.6 && hit.z >= -4.5 && hit.z <= 11.5) {
      ctrl.setBowlingTarget(hit.x, hit.z);
    }
  }

  private handlePointerDown = (e: PointerEvent): void => {
    const ctrl = this.controller;
    if (ctrl.screen === 'playing' && ctrl.playerRole === 'bowling' && ctrl.phase === 'pre_delivery') {
      this.isPointerAiming = true;
      this.updateBowlingAimFromPointer(e.clientX, e.clientY);
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.isPointerAiming) return;
    this.updateBowlingAimFromPointer(e.clientX, e.clientY);
  };

  private handlePointerUp = (): void => {
    this.isPointerAiming = false;
  };

  public setQuality(quality: QualityTier): void {
    this.quality = quality;
    this.applyQualitySettings();
  }

  public setCameraPreset(preset: CameraPreset): void {
    this.cameraPreset = preset;
  }

  private applyQualitySettings(): void {
    if (!this.renderer) return;
    if (this.caps.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      return;
    }
    const dpr = window.devicePixelRatio || 1;
    if (this.quality === 'high') {
      this.renderer.setPixelRatio(Math.min(dpr, 2));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    } else if (this.quality === 'medium') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.35));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
    } else {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
    }
    if (this.sunLight) {
      this.sunLight.castShadow = this.renderer.shadowMap.enabled;
    }
  }

  public triggerFx(fx: VisualFxEvent): void {
    if (fx.type === 'boundary' || fx.type === 'wicket' || fx.type === 'firework') {
      this.crowdExcitement = 1.0;
    } else if (fx.type === 'bat_hit' && fx.intensity > 0.8) {
      this.crowdExcitement = Math.max(this.crowdExcitement, 0.55);
    }

    if (fx.type === 'firework') {
      const fwColors = [fx.colorHex ?? 0xfbbf24, 0x38bdf8, 0xf43f5e, 0x34d399, 0xfef08a];
      const burstCount = 30;
      for (let i = 0; i < burstCount; i++) {
        const slot = this.particles[this.particleCursor];
        this.particleCursor = (this.particleCursor + 1) % this.particles.length;

        const theta = (i / burstCount) * Math.PI * 2 + Math.random() * 0.25;
        const phi = 0.3 + Math.random() * 1.9;
        const speed = 7.5 + Math.random() * 6.5;

        slot.active = true;
        slot.life = 0;
        slot.maxLife = 1.55 + Math.random() * 0.35;
        slot.x = fx.x;
        slot.y = fx.y;
        slot.z = fx.z;
        slot.vx = Math.sin(phi) * Math.cos(theta) * speed;
        slot.vz = Math.sin(phi) * Math.sin(theta) * speed;
        slot.vy = Math.cos(phi) * speed * 0.85 + 4.2;
        slot.gravityScale = 0.42;
        slot.scale = 0.36;
        slot.color.setHex(fwColors[i % fwColors.length]);
      }
      return;
    }

    const burstCount = fx.type === 'boundary' ? 28 : fx.type === 'stumps' ? 18 : fx.type === 'bat_hit' ? 14 : 6;
    const baseColor = fx.colorHex ?? (fx.type === 'bounce' ? 0xd2b48c : 0xfbbf24);

    for (let i = 0; i < burstCount; i++) {
      const slot = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % this.particles.length;

      slot.active = true;
      slot.life = 0;
      slot.maxLife = fx.type === 'boundary' ? 1.35 : 0.65;
      slot.x = fx.x;
      slot.y = Math.max(0.08, fx.y);
      slot.z = fx.z;

      const angle = (i / burstCount) * Math.PI * 2 + Math.random() * 0.4;
      const speed = (fx.type === 'boundary' ? 8 : 3.8) * (0.4 + Math.random() * 0.8);
      slot.vx = Math.cos(angle) * speed;
      slot.vz = Math.sin(angle) * speed;
      slot.vy = (fx.type === 'boundary' ? 7.5 : 3.2) * (0.4 + Math.random() * 0.8);
      slot.gravityScale = 1.0;
      slot.scale = fx.type === 'boundary' ? 0.24 : 0.14;
      slot.color.setHex(baseColor);
    }
  }

  private applyStadiumAtmosphere(stadium: StadiumConfig): void {
    this.scene.fog = new THREE.FogExp2(stadium.fogColor, stadium.fogDensity);

    if (stadium.timeOfDay === 'night') {
      this.sky.visible = false;
      this.scene.background = new THREE.Color(stadium.skyColor);
    } else {
      this.sky.visible = true;
      this.scene.background = null;
      const skyUniforms = this.sky.material.uniforms;
      skyUniforms['turbidity'].value = stadium.turbidity;
      skyUniforms['rayleigh'].value = stadium.rayleigh;
      const phi = THREE.MathUtils.degToRad(90 - stadium.sunElevationDeg);
      const theta = THREE.MathUtils.degToRad(stadium.sunAzimuthDeg);
      const sunVec = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
      skyUniforms['sunPosition'].value.copy(sunVec);
    }

    this.hemiLight.color.set(stadium.hemiSkyColor);
    this.hemiLight.groundColor.set(stadium.hemiGroundColor);
    this.hemiLight.intensity = stadium.hemiIntensity;

    this.sunLight.color.set(stadium.sunColor);
    this.sunLight.intensity = stadium.sunIntensity;

    this.rimLight.color.set(
      stadium.timeOfDay === 'night'
        ? '#38bdf8'
        : stadium.timeOfDay === 'dusk'
          ? '#fda4af'
          : '#a5d8ff',
    );
    this.rimLight.intensity = stadium.timeOfDay === 'night' ? 0.85 : 0.55;
  }

  private syncStadiumEnvironment(): void {
    const nextId = this.controller.stadiumId;
    if (nextId === this.currentStadiumId) return;
    this.currentStadiumId = nextId;

    const stadium = getStadiumById(nextId);

    // Dispose old stadium meshes & materials cleanly
    this.scene.remove(this.stadiumEnv.rootGroup);
    this.stadiumEnv.rootGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
        obj.geometry?.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material?.dispose();
        }
      }
    });

    // Dispose old stadium-only textures (keep ballMap, ballBumpMap, shadowDiscMap used on actors)
    this.stadiumTextures.outfieldMap.dispose();
    this.stadiumTextures.pitchMap.dispose();
    this.stadiumTextures.pitchBumpMap.dispose();
    this.stadiumTextures.boundaryBannerMap.dispose();
    this.stadiumTextures.scoreboardMap.dispose();

    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const nextTextures = createStadiumTextures(maxAniso, stadium);
    // Keep original ball/shadow textures on persistent ball & actor meshes
    nextTextures.ballMap.dispose();
    nextTextures.ballBumpMap.dispose();
    nextTextures.shadowDiscMap.dispose();
    nextTextures.ballMap = this.stadiumTextures.ballMap;
    nextTextures.ballBumpMap = this.stadiumTextures.ballBumpMap;
    nextTextures.shadowDiscMap = this.stadiumTextures.shadowDiscMap;

    this.stadiumTextures = nextTextures;
    this.stadiumEnv = buildStadiumEnvironment(
      this.scene,
      nextTextures,
      this.caps.isSoftwareGl,
      stadium,
    );
    this.crowdData = this.stadiumEnv.crowd;
    this.applyStadiumAtmosphere(stadium);
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.onFallbackTo2D();
  };

  private handleContextRestored = (): void => {
    // Re-trigger sizing if restored
    this.handleResize();
  };

  private handleResize = (): void => {
    if (this.disposed || !this.renderer || !this.camera) return;
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    if (this.scene) {
      this.renderer.render(this.scene, this.camera);
    }
  };

  private syncTeamUniforms(): void {
    const snap = this.controller.getSnapshot();
    const key = `${snap.battingTeam.id}_${snap.bowlingTeam.id}`;
    if (key === this.lastTeamColorsKey) return;
    this.lastTeamColorsKey = key;

    this.batterRig.jerseyMat.color.set(snap.battingTeam.primaryColor);
    this.batterRig.helmetMat.color.set(snap.battingTeam.helmetColor);
    this.nonStrikerRig.jerseyMat.color.set(snap.battingTeam.primaryColor);
    this.nonStrikerRig.helmetMat.color.set(snap.battingTeam.helmetColor);

    this.fielderRigs.forEach((rig) => {
      rig.jerseyMat.color.set(snap.bowlingTeam.primaryColor);
      rig.helmetMat.color.set(snap.bowlingTeam.helmetColor);
    });
  }

  private updateActorsAndProps(dt: number): void {
    const ctrl = this.controller;
    const ball = ctrl.ball;

    // 1. Update ball mesh + shadow + spin
    this.ballMesh.position.set(ball.pos.x, ball.pos.y, ball.pos.z);
    const ballSpeed = Math.hypot(ball.vel.x, ball.vel.y, ball.vel.z);
    if (ball.active && ballSpeed > 0.2) {
      this.ballMesh.rotateOnAxis(_ballSpinAxis, dt * Math.min(45, ballSpeed * 1.4));
    } else if (ctrl.phase === 'highlight_replay' && ctrl.highlightReplay.playing) {
      this.ballMesh.rotateOnAxis(_ballSpinAxis, dt * 12 * ctrl.highlightReplay.speed);
    }
    this.ballShadowDisc.position.set(ball.pos.x, 0.035, ball.pos.z);
    const shadowScale = clamp(1.0 - ball.pos.y * 0.08, 0.35, 1.0);
    this.ballShadowDisc.scale.setScalar(shadowScale);
    (this.ballShadowDisc.material as THREE.MeshBasicMaterial).opacity = ball.pos.y < 14 ? 0.68 * shadowScale : 0;

    // 2. Update ball trajectory trail & 3D Hawkeye DRS overlay
    const trailLen = ball.trail.length;
    if (
      trailLen >= 2 &&
      (ctrl.phase === 'ball_in_flight' ||
        ctrl.phase === 'ball_hit' ||
        ctrl.phase === 'dead_ball' ||
        ctrl.phase === 'highlight_replay')
    ) {
      for (let i = 0; i < trailLen; i++) {
        this.trailPositions[i * 3] = ball.trail[i].x;
        this.trailPositions[i * 3 + 1] = ball.trail[i].y;
        this.trailPositions[i * 3 + 2] = ball.trail[i].z;
      }
      this.trailGeometry.attributes.position.needsUpdate = true;
      this.trailGeometry.setDrawRange(0, trailLen);
      this.trailLine.visible = true;
    } else {
      this.trailLine.visible = false;
    }

    if (ctrl.phase === 'drs_review' && ctrl.drs.active) {
      this.ballMesh.rotateOnAxis(_ballSpinAxis, dt * 6.5);
      const rFrames = ctrl.drs.replayFrames;
      const actualCount = Math.min(180, rFrames.length);
      if (actualCount >= 2) {
        for (let i = 0; i < actualCount; i++) {
          this.drsActualPositions[i * 3] = rFrames[i].pos.x;
          this.drsActualPositions[i * 3 + 1] = rFrames[i].pos.y;
          this.drsActualPositions[i * 3 + 2] = rFrames[i].pos.z;
        }
        this.drsActualGeo.attributes.position.needsUpdate = true;
        this.drsActualGeo.setDrawRange(0, actualCount);
        this.drsActualLine.visible = true;
      } else {
        this.drsActualLine.visible = false;
      }

      const hawkeye = ctrl.drs.hawkeye;
      if (hawkeye && ctrl.drs.replayProgress >= 0.3) {
        const projCount = Math.min(180, hawkeye.projectedFrames.length);
        if (projCount >= 2) {
          for (let i = 0; i < projCount; i++) {
            this.drsProjectedPositions[i * 3] = hawkeye.projectedFrames[i].x;
            this.drsProjectedPositions[i * 3 + 1] = hawkeye.projectedFrames[i].y;
            this.drsProjectedPositions[i * 3 + 2] = hawkeye.projectedFrames[i].z;
          }
          this.drsProjectedGeo.attributes.position.needsUpdate = true;
          this.drsProjectedGeo.setDrawRange(0, projCount);
          const projMat = this.drsProjectedLine.material as THREE.LineBasicMaterial;
          projMat.color.set(
            hawkeye.wicketVerdict === 'hitting'
              ? '#ef4444'
              : hawkeye.wicketVerdict === 'umpires_call'
                ? '#f59e0b'
                : '#10b981',
          );
          this.drsProjectedLine.visible = true;
        } else {
          this.drsProjectedLine.visible = false;
        }

        this.drsPitchRing.position.set(hawkeye.pitchPoint.x, 0.045, hawkeye.pitchPoint.z);
        this.drsPitchRing.visible = true;
        this.drsImpactRing.position.set(hawkeye.impactPoint.x, hawkeye.impactPoint.y, hawkeye.impactPoint.z);
        this.drsImpactRing.visible = true;
      } else {
        this.drsProjectedLine.visible = false;
        this.drsPitchRing.visible = false;
        this.drsImpactRing.visible = false;
      }
    } else {
      this.drsActualLine.visible = false;
      this.drsProjectedLine.visible = false;
      this.drsPitchRing.visible = false;
      this.drsImpactRing.visible = false;
    }

    // 3. Pitch target marker & shot direction arrow
    const showPitchMarker =
      ctrl.screen === 'playing' &&
      ((ctrl.playerRole === 'bowling' && (ctrl.phase === 'pre_delivery' || ctrl.phase === 'run_up')) ||
        (ctrl.playerRole === 'batting' && (ctrl.phase === 'ball_in_flight' || ctrl.phase === 'run_up')));
    this.pitchMarkerGroup.visible = showPitchMarker;
    this.pitchMarkerGroup.position.set(ctrl.aimTargetX, 0.065, ctrl.aimTargetZ);
    const markerPulse = 1 + Math.sin(this.elapsed * 5.2) * 0.09;
    this.pitchMarkerGroup.scale.setScalar(ctrl.playerRole === 'batting' ? 0.65 * markerPulse : markerPulse);
    this.pitchMarkerOuterRing.rotation.z = this.elapsed * 0.85;

    const showShotArrow =
      ctrl.screen === 'playing' &&
      ctrl.playerRole === 'batting' &&
      (ctrl.phase === 'pre_delivery' || ctrl.phase === 'run_up' || ctrl.phase === 'ball_in_flight');
    this.shotArrowGroup.visible = showShotArrow;
    this.shotArrowGroup.rotation.y = (-ctrl.selectedShotAngleDeg * Math.PI) / 180;

    // 4. Animate Batter stance, swing & celebration
    const cel = ctrl.activeCelebration;
    const stadium = getStadiumById(this.currentStadiumId);
    const isBatterCelebrating =
      cel !== null && (cel.actorRole === 'batter' || cel.actorRole === 'team');
    const isBowlerCelebrating =
      cel !== null && (cel.actorRole === 'bowler' || cel.actorRole === 'team');

    const idleBreath = Math.sin(this.elapsed * 3.2) * 0.02;
    const batterHop = isBatterCelebrating ? Math.abs(Math.sin(this.elapsed * 7.4)) * 0.36 : 0;
    this.batterRig.root.position.set(-0.28, batterHop, PITCH_CONSTANTS.batterHitZoneZ);
    this.batterRig.root.rotation.y = Math.PI * 0.42; // Side-on stance facing -Z bowler

    if (ctrl.batterSwingTimer > 0) {
      const p = 1 - ctrl.batterSwingTimer / 0.42;
      const swingCurve = Math.sin(p * Math.PI);
      this.batterRig.torso.rotation.y = -swingCurve * 1.15;
      this.batterRig.rightArm.rotation.x = -0.7 + swingCurve * 2.1;
      this.batterRig.leftArm.rotation.x = -0.6 + swingCurve * 1.9;
      if (this.batterRig.batGroup) {
        this.batterRig.batGroup.rotation.x = -0.4 + swingCurve * 1.4;
      }
    } else if (isBatterCelebrating) {
      // Raise bat skyward in celebration!
      const wave = Math.sin(this.elapsed * 8.5) * 0.22;
      this.batterRig.torso.rotation.y = 0.05 + wave * 0.4;
      this.batterRig.torso.position.y = 0.86;
      this.batterRig.rightArm.rotation.x = -2.45 + wave;
      this.batterRig.leftArm.rotation.x = -2.25 - wave * 0.5;
      if (this.batterRig.batGroup) {
        this.batterRig.batGroup.rotation.x = -0.22;
      }
    } else {
      this.batterRig.torso.rotation.y = 0.15;
      this.batterRig.torso.position.y = 0.86 + idleBreath;
      this.batterRig.rightArm.rotation.x = -0.65;
      this.batterRig.leftArm.rotation.x = -0.55;
      if (this.batterRig.batGroup) {
        this.batterRig.batGroup.rotation.x = -0.25;
      }
    }

    // Non-striker celebration pose
    if (isBatterCelebrating) {
      const nsHop = Math.abs(Math.sin(this.elapsed * 6.8 + 0.7)) * 0.32;
      this.nonStrikerRig.root.position.y = nsHop;
      this.nonStrikerRig.rightArm.rotation.x = -2.35 + Math.sin(this.elapsed * 9) * 0.2;
      this.nonStrikerRig.leftArm.rotation.x = -2.1;
    } else {
      this.nonStrikerRig.root.position.y = 0;
      this.nonStrikerRig.rightArm.rotation.x = -0.45;
      this.nonStrikerRig.leftArm.rotation.x = -0.35;
    }

    // 5. Animate Bowler run-up, release & wicket/victory celebration
    if (ctrl.phase === 'run_up') {
      const p = ctrl.bowlerRunUpProgress;
      const zPos = -18.0 + p * 8.15;
      this.bowlerRig.root.position.set(0.42, 0, zPos);
      this.bowlerRig.root.rotation.y = Math.PI; // Running toward +Z batter
      const stride = Math.sin(p * Math.PI * 10);
      this.bowlerRig.leftLeg.rotation.x = stride * 0.65;
      this.bowlerRig.rightLeg.rotation.x = -stride * 0.65;
      this.bowlerRig.rightArm.rotation.x = p > 0.72 ? -(p - 0.72) * 18 : stride * 0.5;
      this.bowlerRig.leftArm.rotation.x = -stride * 0.45;
    } else if (isBowlerCelebrating) {
      const bHop = Math.abs(Math.sin(this.elapsed * 8.2)) * 0.44;
      const pump = Math.sin(this.elapsed * 11) * 0.25;
      this.bowlerRig.root.position.set(
        ctrl.fielders[1]?.pos.x ?? -0.45,
        bHop,
        ctrl.fielders[1]?.pos.z ?? -10.4,
      );
      this.bowlerRig.root.rotation.y = Math.PI;
      this.bowlerRig.leftLeg.rotation.x = 0.12;
      this.bowlerRig.rightLeg.rotation.x = -0.12;
      this.bowlerRig.rightArm.rotation.x = -2.55 + pump;
      this.bowlerRig.leftArm.rotation.x = -2.45 - pump;
    } else if (ctrl.umpire.signal === 'appealing') {
      // Bowler throws arms up appealing to umpire
      this.bowlerRig.root.position.set(
        ctrl.fielders[1]?.pos.x ?? -0.45,
        0,
        ctrl.fielders[1]?.pos.z ?? -10.4,
      );
      this.bowlerRig.root.rotation.y = Math.PI;
      this.bowlerRig.leftLeg.rotation.x = 0;
      this.bowlerRig.rightLeg.rotation.x = 0;
      this.bowlerRig.rightArm.rotation.x = -2.45 + Math.sin(this.elapsed * 12) * 0.14;
      this.bowlerRig.leftArm.rotation.x = -2.35 - Math.sin(this.elapsed * 12) * 0.14;
    } else {
      this.bowlerRig.root.position.set(
        ctrl.fielders[1]?.pos.x ?? -0.45,
        0,
        ctrl.fielders[1]?.pos.z ?? -10.4,
      );
      this.bowlerRig.root.rotation.y = Math.PI;
      this.bowlerRig.leftLeg.rotation.x = 0;
      this.bowlerRig.rightLeg.rotation.x = 0;
      this.bowlerRig.rightArm.rotation.x = 0;
      this.bowlerRig.leftArm.rotation.x = 0;
    }

    // 5b. Animate Umpire Signals (Appealing, Out, Not Out, Four, Six, Wide)
    const umpSig = ctrl.umpire.signal;
    const armDamp = clamp(dt * 12, 0, 1);
    let targetTorsoX = 0;
    let targetHeadX = 0;
    let targetHeadY = ctrl.phase === 'ball_in_flight' || ctrl.phase === 'ball_hit' ? clamp(ball.pos.x * 0.08, -0.22, 0.22) : 0;
    let targetLArmX = 0;
    let targetLArmZ = -0.06;
    let targetRArmX = 0;
    let targetRArmZ = 0.06;

    if (umpSig === 'appealing') {
      targetTorsoX = 0.16;
      targetHeadX = 0.06;
      targetHeadY = Math.sin(this.elapsed * 6.5) * 0.14;
      targetLArmX = -0.62;
      targetLArmZ = -0.18;
      targetRArmX = -0.62;
      targetRArmZ = 0.18;
    } else if (umpSig === 'out') {
      targetHeadX = -0.06;
      targetHeadY = 0;
      targetRArmX = -0.12;
      targetRArmZ = 2.94; // Authoritative raised finger straight overhead
      targetLArmX = 0;
      targetLArmZ = -0.06;
    } else if (umpSig === 'not_out') {
      targetHeadY = Math.sin(this.elapsed * 14) * 0.46; // Firm side-to-side head shake
      targetLArmX = -0.78;
      targetLArmZ = -0.66;
      targetRArmX = -0.78;
      targetRArmZ = 0.66;
    } else if (umpSig === 'wide') {
      targetLArmZ = -1.55;
      targetRArmZ = 1.55;
    } else if (umpSig === 'six') {
      targetLArmZ = -2.86;
      targetRArmZ = 2.86;
    } else if (umpSig === 'four') {
      targetRArmX = -0.62;
      targetRArmZ = 1.15 + Math.sin(this.elapsed * 11) * 0.45;
    }

    this.umpireFingerMesh.visible = umpSig === 'out';
    this.umpireRig.torso.rotation.x = THREE.MathUtils.lerp(this.umpireRig.torso.rotation.x, targetTorsoX, armDamp);
    this.umpireRig.headGroup.rotation.x = THREE.MathUtils.lerp(this.umpireRig.headGroup.rotation.x, targetHeadX, armDamp);
    this.umpireRig.headGroup.rotation.y = THREE.MathUtils.lerp(this.umpireRig.headGroup.rotation.y, targetHeadY, armDamp);
    this.umpireRig.leftArm.rotation.x = THREE.MathUtils.lerp(this.umpireRig.leftArm.rotation.x, targetLArmX, armDamp);
    this.umpireRig.leftArm.rotation.z = THREE.MathUtils.lerp(this.umpireRig.leftArm.rotation.z, targetLArmZ, armDamp);
    this.umpireRig.rightArm.rotation.x = THREE.MathUtils.lerp(this.umpireRig.rightArm.rotation.x, targetRArmX, armDamp);
    this.umpireRig.rightArm.rotation.z = THREE.MathUtils.lerp(this.umpireRig.rightArm.rotation.z, targetRArmZ, armDamp);

    // 6. Update all fielders & wicketkeeper (with celebratory jumps on wickets/victory)
    let fielderIdx = 0;
    for (const f of ctrl.fielders) {
      fielderIdx++;
      if (f.role === 'bowler') continue;
      const rig = this.fielderRigs.get(f.id);
      if (!rig) continue;

      const fHop = isBowlerCelebrating
        ? Math.abs(Math.sin(this.elapsed * 7.6 + fielderIdx * 0.7)) * 0.28
        : 0;
      rig.root.position.set(f.pos.x, fHop, f.pos.z);
      // Face toward the pitch/ball
      const lookX = ctrl.phase === 'ball_hit' ? ball.pos.x : 0;
      const lookZ = ctrl.phase === 'ball_hit' ? ball.pos.z : PITCH_CONSTANTS.batterHitZoneZ;
      rig.root.lookAt(lookX, 0, lookZ);
      rig.root.rotateY(Math.PI);

      const fSpeed = Math.hypot(f.vel.x, f.vel.z);
      if (fSpeed > 0.5) {
        const stride = Math.sin(this.elapsed * 14);
        rig.leftLeg.rotation.x = stride * 0.65;
        rig.rightLeg.rotation.x = -stride * 0.65;
      } else {
        rig.leftLeg.rotation.x = 0;
        rig.rightLeg.rotation.x = 0;
      }

      if (isBowlerCelebrating) {
        rig.rightArm.rotation.x = -2.35 + Math.sin(this.elapsed * 9.5 + fielderIdx) * 0.2;
        rig.leftArm.rotation.x = -2.2;
      } else if (umpSig === 'appealing' && (f.role === 'keeper' || f.id === 'slip')) {
        rig.rightArm.rotation.x = -2.4 + Math.sin(this.elapsed * 11) * 0.14;
        rig.leftArm.rotation.x = -2.3;
      } else {
        rig.rightArm.rotation.x = 0;
        rig.leftArm.rotation.x = 0;
      }
    }

    // 7. Stumps shatter animation
    if (ctrl.stumpsBrokenEnd === 'batter') {
      const t = Math.min(1, ctrl.stumpsBreakTimer * 3.2);
      this.batterStumps.stumps[1].rotation.x = t * 1.15;
      this.batterStumps.stumps[1].position.z = t * 0.45;
      this.batterStumps.stumps[2].rotation.z = -t * 0.85;
      this.batterStumps.bails.forEach((b, idx) => {
        b.position.y = PITCH_CONSTANTS.stumpHeight + t * 0.9 - t * t * 0.85;
        b.position.z = t * (0.9 + idx * 0.3);
        b.position.x = (idx === 0 ? -1 : 1) * t * 0.55;
        b.rotation.y = t * 6;
      });
    } else {
      this.batterStumps.stumps.forEach((st, idx) => {
        st.rotation.set(0, 0, 0);
        st.position.set([-PITCH_CONSTANTS.stumpHalfSpan, 0, PITCH_CONSTANTS.stumpHalfSpan][idx], PITCH_CONSTANTS.stumpHeight * 0.5, 0);
      });
      this.batterStumps.bails.forEach((b, idx) => {
        b.position.set(idx === 0 ? -0.057 : 0.057, PITCH_CONSTANTS.stumpHeight + 0.014, 0);
        b.rotation.set(0, 0, Math.PI / 2);
      });
    }

    // 8. Animate Crowd Spectators & Stadium Celebration Pulse
    if (cel) {
      const targetExcitement = cel.type === 'four' ? 0.65 : 0.96;
      this.crowdExcitement = Math.max(this.crowdExcitement, targetExcitement);
      this.stadiumEnv.scoreboardMat.emissiveIntensity =
        0.72 + Math.abs(Math.sin(this.elapsed * 8.5)) * 0.78;
      this.stadiumEnv.lampEmissiveMat.emissiveIntensity =
        (stadium.timeOfDay === 'night' ? 1.9 : 1.05) + Math.abs(Math.sin(this.elapsed * 10.5)) * 0.65;
    } else {
      if (this.crowdExcitement > 0) {
        this.crowdExcitement = Math.max(0, this.crowdExcitement - dt * 0.45);
      }
      this.stadiumEnv.scoreboardMat.emissiveIntensity = 0.55;
      this.stadiumEnv.lampEmissiveMat.emissiveIntensity = stadium.timeOfDay === 'night' ? 1.8 : 0.9;
    }

    // Periodic celebratory fireworks behind the victory screen
    if (ctrl.screen === 'gameover' && cel?.type === 'victory') {
      this.victoryFireworkTimer -= dt;
      if (this.victoryFireworkTimer <= 0) {
        this.victoryFireworkTimer = 1.2;
        const colors = [0xfbbf24, 0x38bdf8, 0xf43f5e, 0x34d399];
        const fxColor = colors[Math.floor(this.elapsed * 3) % colors.length];
        this.triggerFx({
          type: 'firework',
          x: Math.sin(this.elapsed * 1.9) * 28,
          y: 23 + (Math.cos(this.elapsed * 2.3) + 1) * 3.5,
          z: 56,
          intensity: 1.2,
          colorHex: fxColor,
        });
      }
    }

    const waveSpeed = 2.4 + this.crowdExcitement * 7.5;
    const waveAmp = 0.08 + this.crowdExcitement * 0.52;
    const bp = this.crowdData.basePositions;
    const ph = this.crowdData.phases;
    for (let i = 0; i < this.crowdData.count; i++) {
      const bob = Math.abs(Math.sin(this.elapsed * waveSpeed + ph[i])) * waveAmp;
      _dummy.position.set(bp[i * 3], bp[i * 3 + 1] + bob, bp[i * 3 + 2]);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.crowdData.mesh.setMatrixAt(i, _dummy.matrix);
    }
    this.crowdData.mesh.instanceMatrix.needsUpdate = true;

    // 9. Update Pooled Particles
    let particlesDirty = false;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      particlesDirty = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _dummy.position.set(0, -50, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.vy -= 9.81 * p.gravityScale * dt;
      p.x += p.vx * dt;
      p.y = Math.max(0.05, p.y + p.vy * dt);
      p.z += p.vz * dt;
      const shrink = 1 - p.life / p.maxLife;
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.life * 6, p.life * 4, 0);
      _dummy.scale.setScalar(p.scale * shrink);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, p.color);
    }
    if (particlesDirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }

    // 10. Dynamic Weather Atmosphere (Visibility Fog, Sky Haze, Light Damping, Rain Streaks, Pitch Covers)
    const weather = ctrl.weather;
    if (this.scene.fog instanceof THREE.FogExp2) {
      const targetFogDensity = stadium.fogDensity * weather.fogMultiplier;
      this.scene.fog.density = THREE.MathUtils.damp(this.scene.fog.density, targetFogDensity, 3.0, dt);

      _baseFogColor.set(stadium.fogColor);
      _overcastFogColor.set(stadium.timeOfDay === 'night' ? '#1e293b' : '#7b8a99');
      const hazeBlend = clamp((1 - weather.visibilityFactor) * 1.15, 0, 0.85);
      this.scene.fog.color.copy(_baseFogColor).lerp(_overcastFogColor, hazeBlend);
    }

    this.sunLight.intensity = THREE.MathUtils.damp(
      this.sunLight.intensity,
      Math.max(0.75, stadium.sunIntensity * weather.lightMultiplier),
      3.0,
      dt,
    );
    this.hemiLight.intensity = THREE.MathUtils.damp(
      this.hemiLight.intensity,
      Math.max(0.45, stadium.hemiIntensity * weather.lightMultiplier),
      3.0,
      dt,
    );

    if (this.sky.visible) {
      const targetTurbidity = stadium.turbidity + (1 - weather.visibilityFactor) * 14;
      this.sky.material.uniforms['turbidity'].value = THREE.MathUtils.damp(
        this.sky.material.uniforms['turbidity'].value,
        targetTurbidity,
        2.5,
        dt,
      );
    }

    this.pitchCoversGroup.visible =
      ctrl.phase === 'rain_delay' || weather.condition === 'rain_delay';

    const pitchCond = ctrl.pitchCondition;
    _pitchTintColor.set(pitchCond.tintColor);
    this.stadiumEnv.pitchMat.color.lerp(_pitchTintColor, clamp(dt * 3.0, 0, 1));
    this.stadiumEnv.pitchMat.roughness = clamp(0.84 + pitchCond.pitchWear * 0.14, 0.82, 0.98);

    if (weather.rainIntensity > 0.05) {
      this.rainMesh.visible = true;
      const activeStreaks = Math.min(
        this.rainCount,
        Math.max(24, Math.floor(this.rainCount * weather.rainIntensity)),
      );
      for (let i = 0; i < this.rainCount; i++) {
        if (i >= activeStreaks) {
          _dummy.position.set(0, -60, 0);
          _dummy.scale.setScalar(0.001);
          _dummy.updateMatrix();
          this.rainMesh.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        let rx = this.rainCoords[i * 3] - dt * 2.4;
        let ry = this.rainCoords[i * 3 + 1] - dt * (22 + weather.rainIntensity * 8);
        const rz = this.rainCoords[i * 3 + 2];
        if (ry < 0) {
          ry += 24;
          rx = ((i * 37) % 56) - 28;
        }
        if (rx < -28) rx += 56;
        this.rainCoords[i * 3] = rx;
        this.rainCoords[i * 3 + 1] = ry;

        _dummy.position.set(rx, ry, rz);
        _dummy.rotation.set(0, 0, -0.09);
        _dummy.scale.set(1, 0.8 + weather.rainIntensity * 0.6, 1);
        _dummy.updateMatrix();
        this.rainMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.rainMesh.instanceMatrix.needsUpdate = true;
    } else {
      this.rainMesh.visible = false;
    }
  }

  private updateCamera(dt: number): void {
    const ctrl = this.controller;
    const ball = ctrl.ball;

    if (ctrl.screen === 'title') {
      // Sweeping stadium vista framing the pitch, grandstands, scoreboard tower, floodlights & sky
      const orbitAngle = -0.45 + Math.sin(this.elapsed * 0.16) * 0.55;
      const radius = 48;
      _camTargetPos.set(Math.sin(orbitAngle) * radius, 11.5 + Math.sin(this.elapsed * 0.28) * 1.5, -Math.cos(orbitAngle) * radius);
      _camTargetLook.set(-6, 6.2, 22);
      this.camera.position.lerp(_camTargetPos, 1 - Math.exp(-3.5 * dt));
      _camCurrentLook.lerp(_camTargetLook, 1 - Math.exp(-3.5 * dt));
      this.camera.lookAt(_camCurrentLook);
      return;
    }

    // Third Umpire DRS slow-motion Hawkeye tracking camera
    if (ctrl.phase === 'drs_review' && ctrl.drs.active) {
      const targetFov = 36;
      if (Math.abs(this.camera.fov - targetFov) > 0.1) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
        this.camera.updateProjectionMatrix();
      }
      if (ctrl.drs.appealReason === 'caught_behind' && ctrl.drs.replayProgress >= 0.45) {
        // Side-on close-up angle near batter's bat & keeper for UltraEdge review
        _camTargetPos.set(2.35, 1.35, 11.4);
        _camTargetLook.set(-0.05, 0.72, 9.2);
      } else {
        // Classic down-the-pitch Hawkeye bowler-to-stumps tracking camera
        _camTargetPos.set(1.05, 1.55, -2.5);
        _camTargetLook.set(ball.pos.x * 0.4, 0.48, Math.max(4.5, ball.pos.z * 0.65 + 3.5));
      }
      const dampFactor = 1 - Math.exp(-5.5 * dt);
      this.camera.position.lerp(_camTargetPos, dampFactor);
      _camCurrentLook.lerp(_camTargetLook, dampFactor);
      this.camera.lookAt(_camCurrentLook);
      return;
    }

    // Highlight broadcast replay camera tracking ball from pitch release into outfield
    if (ctrl.phase === 'highlight_replay' && ctrl.highlightReplay.active) {
      const bDist = Math.hypot(ball.pos.x, ball.pos.z);
      if (bDist <= 15 && ball.pos.z <= 13) {
        _camTargetPos.set(2.1, 2.35, -18.5);
        _camTargetLook.set(ball.pos.x * 0.6, Math.max(0.45, ball.pos.y), Math.max(-2, ball.pos.z * 0.8 + 2));
      } else {
        const scaleOut = clamp(bDist / 45, 0.25, 1.0);
        _camTargetPos.set(
          ball.pos.x * 0.45 + 14 * scaleOut,
          10.5 + ball.pos.y * 0.45 + 9 * scaleOut,
          ball.pos.z * 0.45 - 23,
        );
        _camTargetLook.set(ball.pos.x, Math.max(0.7, ball.pos.y * 0.55), ball.pos.z);
      }
      const dampFactor = 1 - Math.exp(-6.5 * dt);
      this.camera.position.lerp(_camTargetPos, dampFactor);
      _camCurrentLook.lerp(_camTargetLook, dampFactor);
      this.camera.lookAt(_camCurrentLook);
      return;
    }

    // Dynamic chase camera when ball is hit into outfield
    if (ctrl.phase === 'ball_hit' && (this.cameraPreset === 'broadcast' || this.cameraPreset === 'chase')) {
      const bDist = Math.hypot(ball.pos.x, ball.pos.z);
      const scaleOut = clamp(bDist / 45, 0.2, 1.0);
      _camTargetPos.set(
        ball.pos.x * 0.45 + 14 * scaleOut,
        11 + ball.pos.y * 0.45 + 10 * scaleOut,
        ball.pos.z * 0.45 - 24,
      );
      _camTargetLook.set(ball.pos.x, Math.max(0.8, ball.pos.y * 0.5), ball.pos.z);
      const targetFov = 46 + clamp(Math.hypot(ball.vel.x, ball.vel.z) * 0.15, 0, 7);
      if (Math.abs(this.camera.fov - targetFov) > 0.1) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
        this.camera.updateProjectionMatrix();
      }
    } else {
      if (Math.abs(this.camera.fov - 44) > 0.1) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 44, 5, dt);
        this.camera.updateProjectionMatrix();
      }
      switch (this.cameraPreset) {
        case 'batter':
          _camTargetPos.set(-0.6, 2.35, 14.8);
          _camTargetLook.set(0, 1.0, -6.5);
          break;
        case 'bowler':
          _camTargetPos.set(0.6, 3.1, -19.5);
          _camTargetLook.set(0, 0.9, 8.5);
          break;
        case 'aerial':
          _camTargetPos.set(0, 62, -42);
          _camTargetLook.set(0, 0, 0);
          break;
        case 'chase':
        case 'broadcast':
        default:
          if (ctrl.playerRole === 'batting') {
            _camTargetPos.set(1.4, 5.2, -21.5);
            _camTargetLook.set(0, 0.9, 7.5);
          } else {
            _camTargetPos.set(-1.1, 4.4, -20.0);
            _camTargetLook.set(ctrl.aimTargetX * 0.5, 0.6, 6.0);
          }
          break;
      }
    }

    const dampFactor = 1 - Math.exp(-7.5 * dt);
    this.camera.position.lerp(_camTargetPos, dampFactor);
    _camCurrentLook.lerp(_camTargetLook, dampFactor);
    this.camera.lookAt(_camCurrentLook);

    // Trauma-based rotational camera shake on clean SIX or bowled
    if (ctrl.cameraTrauma > 0.01) {
      const shake = ctrl.cameraTrauma * ctrl.cameraTrauma * 0.025;
      this.camera.rotation.z += Math.sin(this.elapsed * 53) * shake;
      this.camera.rotation.x += Math.cos(this.elapsed * 47) * shake * 0.7;
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext();
    if ('fenceSync' in gl && typeof gl.fenceSync === 'function') {
      const gl2 = gl as WebGL2RenderingContext;
      const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl2.flush();
      const poll = () => {
        if (this.disposed) return;
        const state = sync ? gl2.getSyncParameter(sync, gl2.SYNC_STATUS) : gl2.SIGNALED;
        if (state === gl2.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl2.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      gl.finish();
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;
    try {
      const now = performance.now();
      const rawDt = Math.max(0.001, (now - this.lastTimeMs) / 1000);
      this.lastTimeMs = now;
      const swMaxDt =
        this.controller.phase === 'drs_review' || this.controller.phase === 'dead_ball' ? 0.26 : 0.14;
      const totalDt = this.caps.isSoftwareGl ? Math.min(rawDt, swMaxDt) : Math.min(rawDt, 0.05);
      const stepChunks = totalDt > 0.05 ? Math.ceil(totalDt / 0.045) : 1;
      const dt = totalDt / stepChunks;
      this.elapsed += totalDt;

      for (let i = 0; i < stepChunks; i++) {
        this.controller.step(dt);
      }
      this.syncStadiumEnvironment();
      this.syncTeamUniforms();
      this.updateActorsAndProps(totalDt);
      this.updateCamera(totalDt);

      this.renderer.render(this.scene, this.camera);

      if (this.caps.isSoftwareGl) {
        this.afterDraw(this.tick);
      } else {
        this.frameId = requestAnimationFrame(this.tick);
      }
    } catch {
      this.dispose();
      this.onFallbackTo2D();
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    this.resizeObserver?.disconnect();

    if (this.stadiumTextures) {
      this.stadiumTextures.outfieldMap.dispose();
      this.stadiumTextures.pitchMap.dispose();
      this.stadiumTextures.pitchBumpMap.dispose();
      this.stadiumTextures.boundaryBannerMap.dispose();
      this.stadiumTextures.scoreboardMap.dispose();
      this.stadiumTextures.ballMap.dispose();
      this.stadiumTextures.ballBumpMap.dispose();
      this.stadiumTextures.shadowDiscMap.dispose();
    }

    if (this.renderer) {
      const canvas = this.renderer.domElement;
      canvas.removeEventListener('pointerdown', this.handlePointerDown);
      canvas.removeEventListener('webglcontextlost', this.handleContextLost);
      canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
      this.scene?.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material?.dispose();
          }
        }
      });
      this.renderer.dispose();
      this.renderer.forceContextLoss();
      canvas.remove();
    }
  }
}
