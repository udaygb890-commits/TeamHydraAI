import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  Maximize2,
  Minimize2,
  RotateCcw,
  RefreshCw,
  Sparkles,
  Layers,
  Crosshair,
} from 'lucide-react';
import { AgentId, CandidateRecord, ExecutionEvent } from '../../shared/types';
import {
  AgentRuntimeTelemetry,
  buildNeuralTopology,
  CLUSTER_MAP,
  DocumentNodeLayout,
  derivePacketFromEvent,
  evalQuadraticBezier,
  HUB_CENTER,
  NEURAL_CLUSTERS,
  PacketTrajectory,
} from '../../neural/topology';

export type SelectedNeuralTarget =
  | { kind: 'hub' }
  | { kind: 'agent'; agentId: AgentId }
  | { kind: 'document'; candidateId: string }
  | null;

export interface CameraFocusRequest {
  target: SelectedNeuralTarget | 'reset';
  nonce: number;
}

interface NeuralBrainCanvasProps {
  candidates: CandidateRecord[];
  events: ExecutionEvent[];
  agentStates: Record<AgentId, AgentRuntimeTelemetry>;
  documentLayouts: DocumentNodeLayout[];
  selectedTarget: SelectedNeuralTarget;
  onSelectTarget: (target: SelectedNeuralTarget) => void;
  onInspectTarget: (target: SelectedNeuralTarget) => void;
  cameraFocusRequest: CameraFocusRequest | null;
  reducedMotion: boolean;
  autoRotate: boolean;
  isFullscreen: boolean;
  isDistractionFree?: boolean;
  leftInsetPx?: number;
  rightInsetPx?: number;
  onToggleAutoRotate: () => void;
  onToggleReducedMotion: () => void;
  onToggleFullscreen: () => void;
  onToggleDistractionFree?: () => void;
  onSwitchTo2D: () => void;
  onWebglUnavailable: () => void;
}

interface ActivePacket {
  trajectory: PacketTrajectory;
  age: number;
  color: THREE.Color;
}

// Pre-allocated module-scope scratch objects (zero GC per frame)
const _dummy = new THREE.Object3D();
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _projVec = new THREE.Vector3();
const _colorTmp = new THREE.Color();
const _baseColor = new THREE.Color();
const _whiteColor = new THREE.Color(0xffffff);
const _redColor = new THREE.Color(0xf43f5e);
const _emeraldColor = new THREE.Color(0x34d399);
const _raycaster = new THREE.Raycaster();
const _pointer = new THREE.Vector2();

const DEFAULT_CAM_TARGET = new THREE.Vector3(0, 0, 0);
const DEFAULT_CAM_POS = new THREE.Vector3(0, 6.2, 37.5);
const MAX_ACTIVE_PACKETS = 42;

/**
 * Computes optimal overview camera position so all 4 neural clusters, document nodes,
 * and floating labels frame cleanly between open side panels at 1366x768, 1440x900, and 1920x1080.
 */
function computeAutoFramedCamPos(
  containerW: number,
  containerH: number,
  leftInsetPx = 0,
  rightInsetPx = 0
): THREE.Vector3 {
  const usableW = Math.max(containerW - leftInsetPx - rightInsetPx, 460);
  const usableRatio = usableW / Math.max(containerW, 1);
  const aspect = Math.max(containerW / Math.max(containerH, 1), 0.8);
  // Base distance keeps ±13 world units comfortably inside the unobstructed center corridor
  const distForWidth = 25.5 / Math.max(usableRatio * Math.min(aspect / 1.55, 1.15), 0.45);
  const dist = THREE.MathUtils.clamp(distForWidth, 31.5, 45.5);
  const y = THREE.MathUtils.clamp(dist * 0.165, 5.2, 7.6);
  return new THREE.Vector3(0, y, dist);
}

function detectSoftwareWebGL(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = ext
      ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '')
      : String(gl.getParameter(gl.RENDERER) || '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
  } catch {
    return false;
  }
}

export const NeuralBrainCanvas: React.FC<NeuralBrainCanvasProps> = ({
  candidates,
  events,
  agentStates,
  documentLayouts,
  selectedTarget,
  onSelectTarget,
  onInspectTarget,
  cameraFocusRequest,
  reducedMotion,
  autoRotate,
  isFullscreen,
  isDistractionFree,
  leftInsetPx,
  rightInsetPx,
  onToggleAutoRotate,
  onToggleReducedMotion,
  onToggleFullscreen,
  onToggleDistractionFree,
  onSwitchTo2D,
  onWebglUnavailable,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const labelRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const hoverLabelRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [hoveredInfo, setHoveredInfo] = useState<{
    title: string;
    subtitle: string;
    accentHex: string;
  } | null>(null);

  const topology = useMemo(() => buildNeuralTopology(202604), []);

  // Keep latest React state inside refs so the Three.js scene never tears down on updates
  const liveStateRef = useRef({
    candidates,
    agentStates,
    documentLayouts,
    selectedTarget,
    reducedMotion,
    autoRotate,
    leftInsetPx,
    rightInsetPx,
    onSelectTarget,
    onInspectTarget,
  });

  useEffect(() => {
    liveStateRef.current = {
      candidates,
      agentStates,
      documentLayouts,
      selectedTarget,
      reducedMotion,
      autoRotate,
      leftInsetPx,
      rightInsetPx,
      onSelectTarget,
      onInspectTarget,
    };
  }, [
    candidates,
    agentStates,
    documentLayouts,
    selectedTarget,
    reducedMotion,
    autoRotate,
    leftInsetPx,
    rightInsetPx,
    onSelectTarget,
    onInspectTarget,
  ]);

  // Track genuinely new SSE events for luminous data packets (never fabricate packets)
  const seenEventIdsRef = useRef<Set<string>>(new Set());
  const initializedEventsRef = useRef(false);
  const pendingPacketsRef = useRef<PacketTrajectory[]>([]);

  useEffect(() => {
    if (!initializedEventsRef.current) {
      events.forEach((ev) => seenEventIdsRef.current.add(ev.id));
      initializedEventsRef.current = true;
      return;
    }

    for (const ev of events) {
      if (seenEventIdsRef.current.has(ev.id)) continue;
      seenEventIdsRef.current.add(ev.id);
      const traj = derivePacketFromEvent(ev);
      if (traj) {
        pendingPacketsRef.current.push(traj);
        if (pendingPacketsRef.current.length > MAX_ACTIVE_PACKETS) {
          pendingPacketsRef.current.shift();
        }
      }
    }
  }, [events]);

  // Smooth camera transition ref
  const cameraGoalRef = useRef<{
    active: boolean;
    pos: THREE.Vector3;
    target: THREE.Vector3;
  }>({
    active: false,
    pos: new THREE.Vector3(0, 6.2, 37.5),
    target: DEFAULT_CAM_TARGET.clone(),
  });

  const requestCameraFocus = (target: SelectedNeuralTarget | 'reset') => {
    const container = mountRef.current;
    const cw = container?.clientWidth || 1440;
    const ch = container?.clientHeight || 820;

    if (target === 'reset' || target === null) {
      const framed = computeAutoFramedCamPos(
        cw,
        ch,
        liveStateRef.current.leftInsetPx,
        liveStateRef.current.rightInsetPx
      );
      cameraGoalRef.current.pos.copy(framed);
      cameraGoalRef.current.target.copy(DEFAULT_CAM_TARGET);
      cameraGoalRef.current.active = true;
      return;
    }
    if (target.kind === 'hub') {
      cameraGoalRef.current.pos.set(0, 4.2, 16.5);
      cameraGoalRef.current.target.set(0, 0, 0);
      cameraGoalRef.current.active = true;
      return;
    }
    if (target.kind === 'agent') {
      const cluster = CLUSTER_MAP[target.agentId];
      cameraGoalRef.current.target.set(
        cluster.center[0],
        cluster.center[1],
        cluster.center[2]
      );
      cameraGoalRef.current.pos.set(
        cluster.center[0] + cluster.cameraOffset[0],
        cluster.center[1] + cluster.cameraOffset[1],
        cluster.center[2] + cluster.cameraOffset[2]
      );
      cameraGoalRef.current.active = true;
      return;
    }
    if (target.kind === 'document') {
      const doc = liveStateRef.current.documentLayouts.find(
        (d) => d.candidateId === target.candidateId
      );
      if (doc) {
        const [x, y, z] = doc.position;
        const dirLen = Math.hypot(x, z) || 1;
        cameraGoalRef.current.target.set(x, y, z);
        cameraGoalRef.current.pos.set(
          x + (x / dirLen) * 8.5,
          y + 2.8,
          z + (z / dirLen) * 8.5
        );
        cameraGoalRef.current.active = true;
      }
    }
  };

  useEffect(() => {
    if (!cameraFocusRequest) return;
    requestCameraFocus(cameraFocusRequest.target);
  }, [cameraFocusRequest]);

  // Mount Three.js engine once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Test WebGL support safely before initializing renderer
    const probeCanvas = document.createElement('canvas');
    const probeGl =
      probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!probeGl) {
      onWebglUnavailable();
      return;
    }
    const isSoftwareGl = detectSoftwareWebGL(probeGl);

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: false,
        powerPreference: isSoftwareGl ? 'low-power' : 'high-performance',
      });
    } catch {
      onWebglUnavailable();
      return;
    }

    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = false;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.setAttribute('aria-label', 'Interactive 3D Multi-Agent Neural Brain');
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x05060a);
    scene.fog = new THREE.FogExp2(0x05060a, 0.0125);

    const camera = new THREE.PerspectiveCamera(46, width / height, 0.2, 160);
    camera.position.copy(DEFAULT_CAM_POS);

    // Subtle procedural studio environment for metallic & crystal reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.72;
    pmrem.dispose();

    // Cinematic atmospheric lighting (3-point + hemisphere)
    const hemiLight = new THREE.HemisphereLight(0x94a3b8, 0x090b14, 0.75);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xe2e8f0, 1.35);
    keyLight.position.set(14, 18, 20);
    scene.add(keyLight);

    const violetRim = new THREE.PointLight(0xa855f7, 26, 42, 1.6);
    violetRim.position.set(-14, 7, 8);
    scene.add(violetRim);

    const cyanRim = new THREE.PointLight(0x22d3ee, 24, 42, 1.6);
    cyanRim.position.set(14, 7, 6);
    scene.add(cyanRim);

    const emeraldFill = new THREE.PointLight(0x10b981, 18, 38, 1.7);
    emeraldFill.position.set(12, -8, -8);
    scene.add(emeraldFill);

    const amberFill = new THREE.PointLight(0xf59e0b, 18, 38, 1.7);
    amberFill.position.set(-12, -8, -8);
    scene.add(amberFill);

    // OrbitControls — full 360 rotation, drag, zoom, pan
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.enablePan = true;
    controls.enableZoom = true;
    controls.minDistance = 8.5;
    controls.maxDistance = 60;
    controls.autoRotateSpeed = 0.42;
    controls.target.copy(DEFAULT_CAM_TARGET);
    controls.update();

    // Cancel programmatic camera focus immediately when user grabs controls
    const onControlStart = () => {
      cameraGoalRef.current.active = false;
    };
    controls.addEventListener('start', onControlStart);

    // Post-processing (restrained bloom on real GPUs only; direct render on software WebGL)
    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    if (!isSoftwareGl) {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        0.42,
        0.48,
        0.72
      );
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
    }

    const raycastTargets: THREE.Object3D[] = [];
    const disposableGeometries: THREE.BufferGeometry[] = [];
    const disposableMaterials: THREE.Material[] = [];

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      disposableGeometries.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      disposableMaterials.push(m);
      return m;
    };

    // 1. Distant Atmospheric Depth Field (subtle starfield / synaptic mist)
    {
      const count = 320;
      const positions = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      let s = 918273;
      const nextRand = () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
      };
      const palette = [0x475569, 0x7c3aed, 0x0891b2, 0x059669, 0xd97706];
      for (let i = 0; i < count; i++) {
        const theta = nextRand() * Math.PI * 2;
        const phi = Math.acos(2 * nextRand() - 1);
        const r = 28 + nextRand() * 34;
        positions[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
        positions[i * 3 + 1] = Math.sin(phi) * Math.sin(theta) * r;
        positions[i * 3 + 2] = Math.cos(phi) * r;
        _colorTmp.setHex(palette[i % palette.length]);
        colors[i * 3] = _colorTmp.r * 0.55;
        colors[i * 3 + 1] = _colorTmp.g * 0.55;
        colors[i * 3 + 2] = _colorTmp.b * 0.55;
      }
      const bgGeo = trackGeo(new THREE.BufferGeometry());
      bgGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      bgGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const bgMat = trackMat(
        new THREE.PointsMaterial({
          size: 0.19,
          vertexColors: true,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
        })
      );
      scene.add(new THREE.Points(bgGeo, bgMat));
    }

    // 2. Fine Branching Neural Filaments (intra-cluster dendrites + curved hub bridges)
    {
      const segCount = topology.filaments.length;
      const positions = new Float32Array(segCount * 6);
      const colors = new Float32Array(segCount * 6);
      for (let i = 0; i < segCount; i++) {
        const f = topology.filaments[i];
        positions[i * 6] = f.start[0];
        positions[i * 6 + 1] = f.start[1];
        positions[i * 6 + 2] = f.start[2];
        positions[i * 6 + 3] = f.end[0];
        positions[i * 6 + 4] = f.end[1];
        positions[i * 6 + 5] = f.end[2];

        _colorTmp.set(f.colorHex);
        const intensity = f.opacity * 1.45;
        colors[i * 6] = _colorTmp.r * intensity;
        colors[i * 6 + 1] = _colorTmp.g * intensity;
        colors[i * 6 + 2] = _colorTmp.b * intensity;
        colors[i * 6 + 3] = _colorTmp.r * intensity;
        colors[i * 6 + 4] = _colorTmp.g * intensity;
        colors[i * 6 + 5] = _colorTmp.b * intensity;
      }
      const filGeo = trackGeo(new THREE.BufferGeometry());
      filGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      filGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const filMat = trackMat(
        new THREE.LineBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: 0.68,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      scene.add(new THREE.LineSegments(filGeo, filMat));
    }

    // 3. Instanced Decorative Neural Particles (448 cluster neurons + 64 hub halo particles)
    const particleGeo = trackGeo(new THREE.IcosahedronGeometry(1, 0));
    const particleMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.9,
      })
    );
    const particleInstanced = new THREE.InstancedMesh(
      particleGeo,
      particleMat,
      topology.particles.length
    );
    particleInstanced.frustumCulled = false;

    topology.particles.forEach((p, idx) => {
      _dummy.position.set(p.position[0], p.position[1], p.position[2]);
      _dummy.scale.setScalar(p.baseRadius);
      _dummy.rotation.set(0, 0, 0);
      _dummy.updateMatrix();
      particleInstanced.setMatrixAt(idx, _dummy.matrix);
      _colorTmp.set(p.colorHex);
      particleInstanced.setColorAt(idx, _colorTmp);
    });
    particleInstanced.instanceMatrix.needsUpdate = true;
    if (particleInstanced.instanceColor) {
      particleInstanced.instanceColor.needsUpdate = true;
    }
    scene.add(particleInstanced);

    // 4. Central Orchestration Hub (Composite Multi-Part Controller Assembly)
    const hubGroup = new THREE.Group();
    hubGroup.position.set(HUB_CENTER[0], HUB_CENTER[1], HUB_CENTER[2]);

    const hubCoreGeo = trackGeo(new THREE.IcosahedronGeometry(1.12, 1));
    const hubCoreMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.35,
        metalness: 0.85,
        roughness: 0.18,
      })
    );
    const hubCoreMesh = new THREE.Mesh(hubCoreGeo, hubCoreMat);
    hubGroup.add(hubCoreMesh);

    const hubCageGeo = trackGeo(new THREE.IcosahedronGeometry(1.52, 0));
    const hubCageMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x94a3b8,
        wireframe: true,
        transparent: true,
        opacity: 0.42,
      })
    );
    const hubCageMesh = new THREE.Mesh(hubCageGeo, hubCageMat);
    hubGroup.add(hubCageMesh);

    const hubRingMatA = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        emissive: 0x8b5cf6,
        emissiveIntensity: 0.45,
        metalness: 0.8,
        roughness: 0.25,
      })
    );
    const hubRingA = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(2.05, 0.036, 12, 48)),
      hubRingMatA
    );
    hubRingA.rotation.x = Math.PI * 0.38;
    hubGroup.add(hubRingA);

    const hubRingMatB = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        emissive: 0x22d3ee,
        emissiveIntensity: 0.4,
        metalness: 0.8,
        roughness: 0.25,
      })
    );
    const hubRingB = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(2.45, 0.024, 10, 48)),
      hubRingMatB
    );
    hubRingB.rotation.y = Math.PI * 0.28;
    hubRingB.rotation.x = -Math.PI * 0.22;
    hubGroup.add(hubRingB);

    const hubHitGeo = trackGeo(new THREE.SphereGeometry(2.55, 12, 12));
    const hitMat = trackMat(
      new THREE.MeshBasicMaterial({
        visible: false,
      })
    );
    const hubHitMesh = new THREE.Mesh(hubHitGeo, hitMat);
    hubHitMesh.userData = { target: { kind: 'hub' } as SelectedNeuralTarget };
    hubGroup.add(hubHitMesh);
    raycastTargets.push(hubHitMesh);
    scene.add(hubGroup);

    // 5. Four Specialised Functional Agent Cores (Composite Multi-Part Assemblies)
    interface AgentCoreRig {
      agentId: AgentId;
      group: THREE.Group;
      coreMat: THREE.MeshStandardMaterial;
      coreMesh: THREE.Mesh;
      cageMesh: THREE.Mesh;
      innerRing: THREE.Mesh;
      outerRing: THREE.Mesh;
      statusRingMat: THREE.MeshBasicMaterial;
      statusRing: THREE.Mesh;
      baseColor: THREE.Color;
    }

    const agentRigs: Record<AgentId, AgentCoreRig> = {} as Record<
      AgentId,
      AgentCoreRig
    >;

    const coreOctaGeo = trackGeo(new THREE.OctahedronGeometry(1.02, 1));
    const cageIcoGeo = trackGeo(new THREE.IcosahedronGeometry(1.58, 0));
    const innerRingGeo = trackGeo(new THREE.TorusGeometry(1.96, 0.034, 10, 44));
    const outerRingGeo = trackGeo(new THREE.TorusGeometry(2.38, 0.022, 10, 48));
    const statusRingGeo = trackGeo(new THREE.TorusGeometry(2.85, 0.04, 10, 56));
    const agentHitGeo = trackGeo(new THREE.SphereGeometry(2.9, 12, 12));

    for (const cluster of NEURAL_CLUSTERS) {
      const group = new THREE.Group();
      group.position.set(cluster.center[0], cluster.center[1], cluster.center[2]);

      const baseCol = new THREE.Color(cluster.colorHex);
      const accentCol = new THREE.Color(cluster.accentHex);

      const coreMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: accentCol,
          emissive: baseCol,
          emissiveIntensity: 0.72,
          metalness: 0.75,
          roughness: 0.22,
        })
      );
      const coreMesh = new THREE.Mesh(coreOctaGeo, coreMat);
      group.add(coreMesh);

      const cageMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: accentCol,
          wireframe: true,
          transparent: true,
          opacity: 0.42,
        })
      );
      const cageMesh = new THREE.Mesh(cageIcoGeo, cageMat);
      group.add(cageMesh);

      const innerRingMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xe2e8f0,
          emissive: baseCol,
          emissiveIntensity: 0.55,
          metalness: 0.85,
          roughness: 0.2,
        })
      );
      const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
      innerRing.rotation.x = Math.PI * 0.35;
      group.add(innerRing);

      const outerRingMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: accentCol,
          transparent: true,
          opacity: 0.5,
        })
      );
      const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
      outerRing.rotation.y = Math.PI * 0.4;
      outerRing.rotation.x = -Math.PI * 0.18;
      group.add(outerRing);

      const statusRingMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: accentCol,
          transparent: true,
          opacity: 0.22,
        })
      );
      const statusRing = new THREE.Mesh(statusRingGeo, statusRingMat);
      statusRing.rotation.x = Math.PI * 0.5;
      group.add(statusRing);

      const hitMesh = new THREE.Mesh(agentHitGeo, hitMat);
      hitMesh.userData = {
        target: { kind: 'agent', agentId: cluster.id } as SelectedNeuralTarget,
      };
      group.add(hitMesh);
      raycastTargets.push(hitMesh);

      scene.add(group);
      agentRigs[cluster.id] = {
        agentId: cluster.id,
        group,
        coreMat,
        coreMesh,
        cageMesh,
        innerRing,
        outerRing,
        statusRingMat,
        statusRing,
        baseColor: baseCol,
      };
    }

    // 6. Dynamic Live Document Nodes Container (1-to-1 with real uploaded documents)
    const docGroupRoot = new THREE.Group();
    scene.add(docGroupRoot);

    const docPrismGeo = trackGeo(new THREE.OctahedronGeometry(0.46, 0));
    docPrismGeo.scale(0.84, 1.38, 0.84);
    const docHaloGeo = trackGeo(new THREE.TorusGeometry(0.72, 0.026, 8, 28));
    const docHitGeo = trackGeo(new THREE.SphereGeometry(0.95, 10, 10));

    interface DocumentVisualEntry {
      candidateId: string;
      group: THREE.Group;
      prismMat: THREE.MeshStandardMaterial;
      haloMat: THREE.MeshBasicMaterial;
      haloMesh: THREE.Mesh;
      hitMesh: THREE.Mesh;
      tetherLine: THREE.Line;
      tetherPositions: Float32Array;
      tetherMat: THREE.LineBasicMaterial;
      targetPos: THREE.Vector3;
      anchorPos: THREE.Vector3;
      phase: number;
    }

    const docEntries = new Map<string, DocumentVisualEntry>();

    const syncDocumentNodes = (layouts: DocumentNodeLayout[]) => {
      const activeIds = new Set(layouts.map((l) => l.candidateId));

      // Remove deleted documents cleanly
      for (const [id, entry] of docEntries.entries()) {
        if (!activeIds.has(id)) {
          docGroupRoot.remove(entry.group);
          docGroupRoot.remove(entry.tetherLine);
          entry.prismMat.dispose();
          entry.haloMat.dispose();
          entry.tetherMat.dispose();
          entry.tetherLine.geometry.dispose();
          const idx = raycastTargets.indexOf(entry.hitMesh);
          if (idx !== -1) raycastTargets.splice(idx, 1);
          docEntries.delete(id);
        }
      }

      // Create or update existing documents
      layouts.forEach((layout, i) => {
        let entry = docEntries.get(layout.candidateId);
        if (!entry) {
          const group = new THREE.Group();
          group.position.set(
            layout.position[0],
            layout.position[1],
            layout.position[2]
          );

          const prismMat = new THREE.MeshStandardMaterial({
            color: new THREE.Color(layout.colorHex),
            emissive: new THREE.Color(layout.colorHex),
            emissiveIntensity: 0.85,
            metalness: 0.45,
            roughness: 0.18,
          });
          const prismMesh = new THREE.Mesh(docPrismGeo, prismMat);
          group.add(prismMesh);

          const haloMat = new THREE.MeshBasicMaterial({
            color: layout.selectedForReview ? 0xfbbf24 : new THREE.Color(layout.colorHex),
            transparent: true,
            opacity: 0.72,
          });
          const haloMesh = new THREE.Mesh(docHaloGeo, haloMat);
          haloMesh.rotation.x = Math.PI * 0.46;
          group.add(haloMesh);

          const hitMesh = new THREE.Mesh(docHitGeo, hitMat);
          hitMesh.userData = {
            target: {
              kind: 'document',
              candidateId: layout.candidateId,
            } as SelectedNeuralTarget,
          };
          group.add(hitMesh);
          raycastTargets.push(hitMesh);

          const tetherPositions = new Float32Array(6);
          const tetherGeo = new THREE.BufferGeometry();
          tetherGeo.setAttribute(
            'position',
            new THREE.BufferAttribute(tetherPositions, 3)
          );
          const tetherMat = new THREE.LineBasicMaterial({
            color: new THREE.Color(layout.colorHex),
            transparent: true,
            opacity: 0.52,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          });
          const tetherLine = new THREE.Line(tetherGeo, tetherMat);
          tetherLine.frustumCulled = false;

          docGroupRoot.add(group);
          docGroupRoot.add(tetherLine);

          entry = {
            candidateId: layout.candidateId,
            group,
            prismMat,
            haloMat,
            haloMesh,
            hitMesh,
            tetherLine,
            tetherPositions,
            tetherMat,
            targetPos: new THREE.Vector3(...layout.position),
            anchorPos: new THREE.Vector3(...layout.anchorPosition),
            phase: i * 0.65,
          };
          docEntries.set(layout.candidateId, entry);
        }

        entry.targetPos.set(
          layout.position[0],
          layout.position[1],
          layout.position[2]
        );
        entry.anchorPos.set(
          layout.anchorPosition[0],
          layout.anchorPosition[1],
          layout.anchorPosition[2]
        );
        entry.prismMat.color.set(layout.colorHex);
        entry.prismMat.emissive.set(layout.colorHex);
        entry.tetherMat.color.set(layout.colorHex);
        entry.haloMat.color.set(
          layout.selectedForReview ? '#FBBF24' : layout.colorHex
        );
      });
    };

    // 7. Genuine SSE Luminous Data Packets (InstancedMesh pool)
    const packetGeo = trackGeo(new THREE.SphereGeometry(0.24, 10, 10));
    const packetMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
      })
    );
    const packetInstanced = new THREE.InstancedMesh(
      packetGeo,
      packetMat,
      MAX_ACTIVE_PACKETS
    );
    packetInstanced.frustumCulled = false;
    packetInstanced.count = 0;
    scene.add(packetInstanced);

    const activePackets: ActivePacket[] = [];

    // 8. Pointer / Raycast Interactions (click, double-click, throttled hover)
    let pointerDownPos = { x: 0, y: 0 };
    let hoveredTarget: SelectedNeuralTarget = null;
    let lastHoverCheck = 0;

    const pickTarget = (clientX: number, clientY: number): SelectedNeuralTarget => {
      const rect = renderer.domElement.getBoundingClientRect();
      _pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_pointer, camera);
      const hits = _raycaster.intersectObjects(raycastTargets, false);
      if (hits.length === 0) return null;
      return (hits[0].object.userData?.target as SelectedNeuralTarget) || null;
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      const moved = Math.hypot(
        e.clientX - pointerDownPos.x,
        e.clientY - pointerDownPos.y
      );
      if (moved > 6) return; // Dragged camera, not a click
      const picked = pickTarget(e.clientX, e.clientY);
      liveStateRef.current.onSelectTarget(picked);
      if (picked) {
        requestCameraFocus(picked);
      }
    };

    const onDoubleClick = (e: MouseEvent) => {
      const picked = pickTarget(e.clientX, e.clientY);
      if (picked) {
        liveStateRef.current.onSelectTarget(picked);
        liveStateRef.current.onInspectTarget(picked);
        requestCameraFocus(picked);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverCheck < 50) return;
      lastHoverCheck = now;

      const picked = pickTarget(e.clientX, e.clientY);
      hoveredTarget = picked;
      renderer.domElement.style.cursor = picked ? 'pointer' : 'grab';

      if (!picked) {
        setHoveredInfo(null);
      } else if (picked.kind === 'hub') {
        setHoveredInfo({
          title: 'Orchestration Hub',
          subtitle: 'LangGraph State Controller (Not an AI Agent)',
          accentHex: '#94A3B8',
        });
      } else if (picked.kind === 'agent') {
        const c = CLUSTER_MAP[picked.agentId];
        const st = liveStateRef.current.agentStates[picked.agentId];
        setHoveredInfo({
          title: c.label,
          subtitle: `${st.state.toUpperCase()} · ${st.completedCount} processed · Double-click to inspect`,
          accentHex: c.accentHex,
        });
      } else if (picked.kind === 'document') {
        const doc = liveStateRef.current.documentLayouts.find(
          (d) => d.candidateId === picked.candidateId
        );
        if (doc) {
          setHoveredInfo({
            title: doc.fileName,
            subtitle: `Document Node · ${doc.status.toUpperCase()} · Double-click to open report`,
            accentHex: doc.colorHex,
          });
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('dblclick', onDoubleClick);
    renderer.domElement.addEventListener('pointermove', onPointerMove);

    // WebGL context loss resilience
    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    // ResizeObserver for collapsible panels & fullscreen transitions
    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(Math.floor(entry.contentRect.width), 240);
      const h = Math.max(Math.floor(entry.contentRect.height), 240);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (composer) {
        composer.setSize(w, h);
      }
      if (bloomPass) {
        bloomPass.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    // Software WebGL fence-sync pacing helper
    const gl = renderer.getContext();
    let disposed = false;
    let rafId = 0;
    let timerId = 0;

    const afterDraw = (next: () => void) => {
      if (disposed) return;
      if (!isSoftwareGl) {
        rafId = requestAnimationFrame(next);
        return;
      }
      const gl2 = gl as WebGL2RenderingContext;
      if (typeof gl2.fenceSync === 'function') {
        const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (sync) {
          gl2.flush();
          const poll = () => {
            if (disposed) {
              gl2.deleteSync(sync);
              return;
            }
            const status = gl2.clientWaitSync(sync, 0, 0);
            if (status === gl2.TIMEOUT_EXPIRED) {
              timerId = window.setTimeout(poll, 16);
              return;
            }
            gl2.deleteSync(sync);
            timerId = window.setTimeout(next, 80);
          };
          timerId = window.setTimeout(poll, 16);
          return;
        }
      }
      timerId = window.setTimeout(next, 90);
    };

    // Projection helper for floating DOM labels (zero React state updates per frame)
    const projectLabel = (
      worldPos: THREE.Vector3,
      el: HTMLDivElement | null,
      offsetY = -26
    ) => {
      if (!el) return;
      _projVec.copy(worldPos).project(camera);
      if (_projVec.z > 1) {
        el.style.opacity = '0';
        return;
      }
      const cw = container.clientWidth;
      const ch = container.clientHeight;
      const sx = (_projVec.x * 0.5 + 0.5) * cw;
      const sy = (-_projVec.y * 0.5 + 0.5) * ch + offsetY;
      el.style.opacity = '1';
      el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
    };

    let lastTime = performance.now();
    let elapsed = 0;

    const tick = () => {
      if (disposed) return;

      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;

      const {
        agentStates: liveAgents,
        documentLayouts: liveDocs,
        selectedTarget: liveSelected,
        reducedMotion: isReduced,
        autoRotate: wantsAutoRotate,
      } = liveStateRef.current;

      if (!isReduced) {
        elapsed += dt;
      }

      // Sync dynamic document nodes with live uploaded documents
      syncDocumentNodes(liveDocs);

      // Drain newly arrived genuine SSE packets into active pool
      while (pendingPacketsRef.current.length > 0) {
        const nextTraj = pendingPacketsRef.current.shift();
        if (!nextTraj) break;
        activePackets.push({
          trajectory: nextTraj,
          age: 0,
          color: new THREE.Color(nextTraj.colorHex),
        });
        if (activePackets.length > MAX_ACTIVE_PACKETS) {
          activePackets.shift();
        }
      }

      // Auto-rotate when enabled, not reduced motion, not software GL, and not focusing
      controls.autoRotate =
        wantsAutoRotate && !isReduced && !isSoftwareGl && !cameraGoalRef.current.active;

      // Smooth damped camera focus transition
      if (cameraGoalRef.current.active) {
        const lambda = isReduced ? 18 : 5.2;
        camera.position.x = THREE.MathUtils.damp(
          camera.position.x,
          cameraGoalRef.current.pos.x,
          lambda,
          dt
        );
        camera.position.y = THREE.MathUtils.damp(
          camera.position.y,
          cameraGoalRef.current.pos.y,
          lambda,
          dt
        );
        camera.position.z = THREE.MathUtils.damp(
          camera.position.z,
          cameraGoalRef.current.pos.z,
          lambda,
          dt
        );
        controls.target.x = THREE.MathUtils.damp(
          controls.target.x,
          cameraGoalRef.current.target.x,
          lambda,
          dt
        );
        controls.target.y = THREE.MathUtils.damp(
          controls.target.y,
          cameraGoalRef.current.target.y,
          lambda,
          dt
        );
        controls.target.z = THREE.MathUtils.damp(
          controls.target.z,
          cameraGoalRef.current.target.z,
          lambda,
          dt
        );

        if (
          camera.position.distanceTo(cameraGoalRef.current.pos) < 0.08 &&
          controls.target.distanceTo(cameraGoalRef.current.target) < 0.08
        ) {
          cameraGoalRef.current.active = false;
        }
      }

      controls.update();

      // Animate Central Orchestration Hub
      const anyProcessing = Object.values(liveAgents).some(
        (a) => a.state === 'processing'
      );
      if (!isReduced) {
        const hubSpeed = anyProcessing ? 1.3 : 0.32;
        hubCoreMesh.rotation.y += dt * 0.35 * hubSpeed;
        hubCageMesh.rotation.x -= dt * 0.22 * hubSpeed;
        hubRingA.rotation.z += dt * 0.45 * hubSpeed;
        hubRingB.rotation.z -= dt * 0.36 * hubSpeed;
      }
      hubCoreMat.emissiveIntensity = anyProcessing
        ? 0.78 + Math.sin(elapsed * 4.5) * 0.22
        : 0.36 + Math.sin(elapsed * 1.4) * 0.08;

      // Animate the 4 Specialised Agent Cores according to live execution state
      for (const cluster of NEURAL_CLUSTERS) {
        const rig = agentRigs[cluster.id];
        const telemetry = liveAgents[cluster.id];
        const isSelected =
          liveSelected?.kind === 'agent' && liveSelected.agentId === cluster.id;

        let spinMult = 0.35;
        let emissiveTarget = 0.62 + Math.sin(elapsed * 1.6 + cluster.center[0]) * 0.14;

        if (telemetry.state === 'processing') {
          spinMult = 2.15;
          emissiveTarget = 1.45 + Math.sin(elapsed * 6.0) * 0.35;
          rig.coreMat.emissive.copy(rig.baseColor);
          rig.statusRingMat.color.copy(rig.baseColor);
          rig.statusRingMat.opacity = 0.65 + Math.sin(elapsed * 5.2) * 0.25;
        } else if (telemetry.state === 'failed') {
          spinMult = 0.85;
          emissiveTarget = 1.15 + Math.sin(elapsed * 5.0) * 0.3;
          rig.coreMat.emissive.copy(_redColor);
          rig.statusRingMat.color.copy(_redColor);
          rig.statusRingMat.opacity = 0.85;
        } else if (telemetry.state === 'completed') {
          spinMult = 0.55;
          emissiveTarget = 0.95;
          rig.coreMat.emissive.copy(rig.baseColor);
          rig.statusRingMat.color.copy(_emeraldColor);
          rig.statusRingMat.opacity = 0.62;
        } else {
          rig.coreMat.emissive.copy(rig.baseColor);
          rig.statusRingMat.color.copy(rig.baseColor);
          rig.statusRingMat.opacity = isSelected ? 0.58 : 0.18;
        }

        rig.coreMat.emissiveIntensity = isSelected
          ? Math.max(emissiveTarget, 1.25)
          : emissiveTarget;

        if (!isReduced) {
          rig.coreMesh.rotation.y += dt * 0.65 * spinMult;
          rig.coreMesh.rotation.x += dt * 0.32 * spinMult;
          rig.cageMesh.rotation.y -= dt * 0.38 * spinMult;
          rig.innerRing.rotation.z += dt * 0.72 * spinMult;
          rig.outerRing.rotation.z -= dt * 0.48 * spinMult;
          rig.statusRing.scale.setScalar(
            telemetry.state === 'processing'
              ? 1.0 + Math.sin(elapsed * 4.2) * 0.09
              : isSelected
                ? 1.08
                : 1.0
          );
        }
      }

      // Subtle breathing of organic decorative particles
      if (!isReduced) {
        const particles = topology.particles;
        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          const clusterProcessing =
            p.clusterId !== 'hub' &&
            liveAgents[p.clusterId]?.state === 'processing';
          const pulseFreq = clusterProcessing ? 4.4 : 1.15;
          const pulseAmp = clusterProcessing ? 0.36 : 0.14;
          const drift = Math.sin(elapsed * pulseFreq + p.phase);
          _dummy.position.set(
            p.position[0],
            p.position[1] + drift * (clusterProcessing ? 0.08 : 0.04),
            p.position[2]
          );
          _dummy.scale.setScalar(p.baseRadius * (1 + drift * pulseAmp));
          _dummy.updateMatrix();
          particleInstanced.setMatrixAt(i, _dummy.matrix);

          if (clusterProcessing) {
            _baseColor.set(p.colorHex).lerp(_whiteColor, 0.25 + drift * 0.15);
            particleInstanced.setColorAt(i, _baseColor);
          }
        }
        particleInstanced.instanceMatrix.needsUpdate = true;
        if (particleInstanced.instanceColor && anyProcessing) {
          particleInstanced.instanceColor.needsUpdate = true;
        }
      }

      // Animate Dynamic Document Nodes & Live Tethers
      for (const entry of docEntries.values()) {
        const isDocSelected =
          liveSelected?.kind === 'document' &&
          liveSelected.candidateId === entry.candidateId;

        const lerpAmt = isReduced ? 1 : Math.min(1, dt * 4.5);
        entry.group.position.lerp(entry.targetPos, lerpAmt);

        const bob = isReduced ? 0 : Math.sin(elapsed * 1.9 + entry.phase) * 0.16;
        const posY = entry.group.position.y + bob;
        if (!isReduced) {
          entry.group.rotation.y += dt * (isDocSelected ? 1.6 : 0.65);
          entry.haloMesh.rotation.z -= dt * 0.85;
        }
        entry.group.scale.setScalar(isDocSelected ? 1.32 : 1.0);
        entry.prismMat.emissiveIntensity = isDocSelected ? 1.4 : 0.85;

        // Update tether line from document node to its active agent / hub
        const tp = entry.tetherPositions;
        tp[0] = entry.group.position.x;
        tp[1] = posY;
        tp[2] = entry.group.position.z;
        tp[3] = entry.anchorPos.x;
        tp[4] = entry.anchorPos.y;
        tp[5] = entry.anchorPos.z;
        entry.tetherLine.geometry.attributes.position.needsUpdate = true;
      }

      // Animate Genuine SSE Luminous Data Packets
      let visiblePackets = 0;
      for (let i = activePackets.length - 1; i >= 0; i--) {
        const pkt = activePackets[i];
        pkt.age += dt;
        const t = pkt.age / pkt.trajectory.durationSec;
        if (t >= 1) {
          activePackets.splice(i, 1);
          continue;
        }
        const pt = evalQuadraticBezier(
          pkt.trajectory.from,
          pkt.trajectory.control,
          pkt.trajectory.to,
          t
        );
        _dummy.position.set(pt[0], pt[1], pt[2]);
        const scale = Math.sin(t * Math.PI) * 1.35 + 0.35;
        _dummy.scale.setScalar(scale);
        _dummy.updateMatrix();
        packetInstanced.setMatrixAt(visiblePackets, _dummy.matrix);
        packetInstanced.setColorAt(visiblePackets, pkt.color);
        visiblePackets++;
      }
      packetInstanced.count = visiblePackets;
      if (visiblePackets > 0) {
        packetInstanced.instanceMatrix.needsUpdate = true;
        if (packetInstanced.instanceColor) {
          packetInstanced.instanceColor.needsUpdate = true;
        }
      }

      // Render frame
      if (composer) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }

      // Project floating DOM labels smoothly without React re-renders
      _vecA.set(HUB_CENTER[0], HUB_CENTER[1] + 2.75, HUB_CENTER[2]);
      projectLabel(_vecA, labelRefs.current['hub'] || null, -8);

      for (const cluster of NEURAL_CLUSTERS) {
        _vecA.set(
          cluster.center[0],
          cluster.center[1] + 3.1,
          cluster.center[2]
        );
        projectLabel(_vecA, labelRefs.current[cluster.id] || null, -8);
      }

      // Project hovered or selected document label
      const focusDocId =
        hoveredTarget?.kind === 'document'
          ? hoveredTarget.candidateId
          : liveSelected?.kind === 'document'
            ? liveSelected.candidateId
            : null;
      if (focusDocId && hoverLabelRef.current) {
        const entry = docEntries.get(focusDocId);
        if (entry) {
          _vecB.copy(entry.group.position);
          _vecB.y += 1.25;
          projectLabel(_vecB, hoverLabelRef.current, -10);
        }
      } else if (hoverLabelRef.current) {
        hoverLabelRef.current.style.opacity = '0';
      }

      afterDraw(tick);
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('dblclick', onDoubleClick);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      for (const entry of docEntries.values()) {
        entry.prismMat.dispose();
        entry.haloMat.dispose();
        entry.tetherMat.dispose();
        entry.tetherLine.geometry.dispose();
      }
      docEntries.clear();

      disposableGeometries.forEach((g) => g.dispose());
      disposableMaterials.forEach((m) => m.dispose());
      envTarget.dispose();
      composer?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [topology, onWebglUnavailable]);

  const selectedDocLayout =
    selectedTarget?.kind === 'document'
      ? documentLayouts.find((d) => d.candidateId === selectedTarget.candidateId)
      : null;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#05060A] select-none">
      {/* Dedicated WebGL canvas mount point */}
      <div ref={mountRef} className="h-full w-full" />

      {/* Projected Floating Semantic Agent & Hub Labels (pointer-events-none so orbit drag works everywhere) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {/* Central Orchestration Hub Label */}
        <div
          ref={(el) => {
            labelRefs.current['hub'] = el;
          }}
          className="absolute left-0 top-0 opacity-0 transition-opacity duration-150 will-change-transform"
        >
          <div className="rounded-md border border-slate-500/35 bg-[#070910]/88 px-2.5 py-1 text-center shadow-lg">
            <div className="font-display text-[11px] font-semibold tracking-wide text-slate-100 whitespace-nowrap">
              Orchestration Hub
            </div>
            <div className="font-mono text-[9px] text-slate-400 whitespace-nowrap">
              LangGraph Controller
            </div>
          </div>
        </div>

        {/* 4 Specialised Agent Labels */}
        {NEURAL_CLUSTERS.map((cluster) => {
          const st = agentStates[cluster.id];
          const isSelected =
            selectedTarget?.kind === 'agent' &&
            selectedTarget.agentId === cluster.id;
          return (
            <div
              key={cluster.id}
              ref={(el) => {
                labelRefs.current[cluster.id] = el;
              }}
              className="absolute left-0 top-0 opacity-0 transition-opacity duration-150 will-change-transform"
            >
              <div
                className="rounded-md border bg-[#070910]/90 px-2.5 py-1.5 shadow-xl"
                style={{
                  borderColor:
                    st.state === 'failed'
                      ? 'rgba(244,63,94,0.65)'
                      : isSelected || st.state === 'processing'
                        ? cluster.accentHex
                        : 'rgba(255,255,255,0.14)',
                }}
              >
                <div className="flex items-center gap-1.5 whitespace-nowrap">
                  <span
                    className="h-1.5 w-1.5 rounded-full shrink-0"
                    style={{
                      backgroundColor:
                        st.state === 'failed'
                          ? '#F43F5E'
                          : st.state === 'completed'
                            ? '#34D399'
                            : cluster.accentHex,
                    }}
                  />
                  <span className="font-display text-[11px] font-semibold text-white">
                    {cluster.label}
                  </span>
                </div>
                <div className="mt-0.5 flex items-center justify-between gap-2 font-mono text-[10px] text-slate-400 tabular-nums whitespace-nowrap">
                  <span
                    className={
                      st.state === 'processing'
                        ? 'text-cyan-300'
                        : st.state === 'failed'
                          ? 'text-rose-400'
                          : st.state === 'completed'
                            ? 'text-emerald-400'
                            : 'text-slate-400'
                    }
                  >
                    {st.state}
                  </span>
                  <span>
                    {st.activeCount > 0
                      ? `${st.activeCount} active`
                      : `${st.completedCount} done`}
                  </span>
                </div>
              </div>
            </div>
          );
        })}

        {/* Floating Document Node Label when hovered or selected */}
        <div
          ref={hoverLabelRef}
          className="absolute left-0 top-0 opacity-0 transition-opacity duration-100 will-change-transform"
        >
          {selectedDocLayout && (
            <div
              className="rounded-md border bg-[#070910]/92 px-2.5 py-1 text-center shadow-lg"
              style={{ borderColor: selectedDocLayout.colorHex }}
            >
              <div className="font-mono text-[10px] font-semibold text-white whitespace-nowrap">
                {selectedDocLayout.shortLabel}
              </div>
              <div className="font-mono text-[9px] text-slate-400 uppercase whitespace-nowrap">
                {selectedDocLayout.status} · double-click to inspect
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Compact Centered Camera & Focus Toolbar (clear of left/right panels, no backdrop-blur over WebGL) */}
      <div className="absolute left-1/2 top-3 z-10 flex -translate-x-1/2 items-center gap-1 rounded-lg border border-white/[0.1] bg-[#080A12]/92 p-1 shadow-xl">
        <button
          type="button"
          onClick={() => requestCameraFocus('reset')}
          title="Reset camera overview"
          className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-medium text-slate-300 transition-colors hover:bg-white/[0.08] hover:text-white whitespace-nowrap"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Reset</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onSelectTarget({ kind: 'hub' });
            requestCameraFocus({ kind: 'hub' });
          }}
          title="Focus Orchestration Hub"
          className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-medium text-slate-300 transition-colors hover:bg-white/[0.08] hover:text-white whitespace-nowrap"
        >
          <Crosshair className="h-3.5 w-3.5 text-slate-300" aria-hidden="true" />
          <span className="hidden md:inline">Hub</span>
        </button>

        <span aria-hidden="true" className="h-4 w-px bg-white/10" />

        {NEURAL_CLUSTERS.map((cluster, idx) => (
          <button
            key={cluster.id}
            type="button"
            onClick={() => {
              onSelectTarget({ kind: 'agent', agentId: cluster.id });
              requestCameraFocus({ kind: 'agent', agentId: cluster.id });
            }}
            title={`Focus ${cluster.label}`}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1.5 font-mono text-[11px] font-medium transition-colors whitespace-nowrap ${
              selectedTarget?.kind === 'agent' &&
              selectedTarget.agentId === cluster.id
                ? 'bg-white/[0.14] text-white'
                : 'text-slate-300 hover:bg-white/[0.08] hover:text-white'
            }`}
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: cluster.accentHex }}
            />
            <span>A{idx + 1}</span>
          </button>
        ))}

        <span aria-hidden="true" className="h-4 w-px bg-white/10" />

        <button
          type="button"
          onClick={onToggleAutoRotate}
          title={autoRotate ? 'Pause idle auto-rotation' : 'Enable idle auto-rotation'}
          aria-pressed={autoRotate}
          className={`inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
            autoRotate
              ? 'bg-violet-500/20 text-violet-200'
              : 'text-slate-400 hover:bg-white/[0.08] hover:text-white'
          }`}
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden lg:inline">Orbit</span>
        </button>

        <button
          type="button"
          onClick={onToggleReducedMotion}
          title={reducedMotion ? 'Disable reduced motion' : 'Enable reduced motion'}
          aria-pressed={reducedMotion}
          className={`inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
            reducedMotion
              ? 'bg-amber-500/20 text-amber-200'
              : 'text-slate-400 hover:bg-white/[0.08] hover:text-white'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden lg:inline">{reducedMotion ? 'Calm' : 'Motion'}</span>
        </button>

        <button
          type="button"
          onClick={onSwitchTo2D}
          title="Switch to 2D neural map fallback"
          className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-medium text-slate-400 transition-colors hover:bg-white/[0.08] hover:text-white whitespace-nowrap"
        >
          <Layers className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden xl:inline">2D</span>
        </button>

        <button
          type="button"
          onClick={onToggleFullscreen}
          title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          className="inline-flex items-center rounded-md px-2 py-1.5 text-slate-300 transition-colors hover:bg-white/[0.08] hover:text-white"
        >
          {isFullscreen ? (
            <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Subtle Hover Tooltip positioned cleanly below centered camera toolbar */}
      {hoveredInfo && (
        <div className="pointer-events-none absolute left-1/2 top-14 z-10 -translate-x-1/2 rounded-lg border border-white/12 bg-[#080A12]/94 px-3.5 py-1.5 text-center shadow-xl">
          <div
            className="font-display text-xs font-semibold"
            style={{ color: hoveredInfo.accentHex }}
          >
            {hoveredInfo.title}
          </div>
          <div className="font-mono text-[10px] text-slate-300">
            {hoveredInfo.subtitle}
          </div>
        </div>
      )}

      {/* Subtle Interaction Hint cleanly above Bottom Telemetry Bar */}
      <div className="pointer-events-none absolute bottom-14 left-1/2 z-10 hidden -translate-x-1/2 items-center gap-2.5 text-[10px] text-slate-500 sm:flex whitespace-nowrap">
        <span>Drag 360°</span>
        <span aria-hidden="true">·</span>
        <span>Scroll zoom</span>
        <span aria-hidden="true">·</span>
        <span>Right-drag pan</span>
        <span aria-hidden="true">·</span>
        <span>Double-click node to inspect</span>
      </div>

      {/* WebGL Context Lost Notice */}
      {contextLost && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#05060A]/95 p-6 text-center">
          <div className="max-w-sm rounded-xl border border-amber-500/35 bg-[#0D1018] p-5">
            <h2 className="font-display text-sm font-semibold text-white">
              WebGL Context Interrupted
            </h2>
            <p className="mt-1.5 text-xs text-slate-400">
              Your browser temporarily paused the 3D graphics context. You can wait for automatic recovery or switch to the 2D neural map.
            </p>
            <button
              type="button"
              onClick={onSwitchTo2D}
              className="mt-4 rounded-lg bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-500"
            >
              Switch to 2D Neural Map
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
