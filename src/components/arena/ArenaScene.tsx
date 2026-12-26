import { Component, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { checkClipAgainstSkeleton } from '@/lib/animationBinding';
import type { AnimationRecord } from '@/lib/animationStorage';
import type { AnimationSlotId } from '@/lib/animationSlots';
import * as THREE from 'three';

function ResponsiveArenaCamera() {
  const { camera, size } = useThree();

  useEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    const portrait = size.width / Math.max(size.height, 1) < 0.82;
    camera.fov = portrait ? 76 : 35;
    camera.position.set(0, portrait ? 5.3 : 5.55, portrait ? 8.7 : 9.55);
    camera.lookAt(0, 1.75, 0);
    camera.updateProjectionMatrix();
  }, [camera, size.width, size.height]);

  return null;
}

type FighterSide = 'player' | 'npc';

const FIGHTER_BASE_X = 2.25;
const FIGHTER_BASE_Z = 0.38;
const INTRO_DISTANCE = 2.8;
const INTRO_DURATION = 2.65;
const FIGHTER_DASH_DISTANCE = 3.55;
const DASH_DURATION = 0.44;
const ATTACK_START = 0.52;
const IMPACT_TIME = 0.82;
const RETURN_START = 1.18;
const ACTION_DURATION = 1.72;


// /* Ambient integration pass: upright roots and village-matched lighting */

function applyNeutralGuardPoseToBones(
  model: THREE.Group,
  bindPose: { bone: THREE.Bone; position: THREE.Vector3; quaternion: THREE.Quaternion; scale: THREE.Vector3 }[],
): boolean {
  const normalize = (name: string) => name
    .replace(/^mixamorig:?/i, '')
    .replace(/[^a-z0-9]/gi, '')
    .toLowerCase();
  const byName = new Map<string, (typeof bindPose)[number]>();
  for (const entry of bindPose) byName.set(normalize(entry.bone.name), entry);
  const pick = (aliases: string[]) => aliases
    .map((alias) => byName.get(alias))
    .find((entry): entry is (typeof bindPose)[number] => Boolean(entry));

  const applyLocalZ = (entry: (typeof bindPose)[number] | undefined, angle: number) => {
    if (!entry) return;
    const swing = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), angle);
    entry.bone.quaternion.copy(entry.quaternion).multiply(swing);
  };

  // A relaxed A-pose keeps the arms lowered and slightly ready, never stretched into a T.
  const leftUpperArm = pick(['leftarm', 'leftupperarm', 'upperarml', 'arml', 'bip01lupperarm', 'bip001lupperarm', 'jbiplupperarm']);
  const rightUpperArm = pick(['rightarm', 'rightupperarm', 'upperarmr', 'armr', 'bip01rupperarm', 'bip001rupperarm', 'jbiprupperarm']);
  const leftForearm = pick(['leftforearm', 'leftlowerarm', 'forearml', 'lowerarml', 'bip01lforearm', 'bip001lforearm', 'jbipllowerarm']);
  const rightForearm = pick(['rightforearm', 'rightlowerarm', 'forearmr', 'lowerarmr', 'bip01rforearm', 'bip001rforearm', 'jbiprlowerarm']);
  const leftShoulder = pick(['leftshoulder', 'leftclavicle', 'shoulderl', 'claviclel']);
  const rightShoulder = pick(['rightshoulder', 'rightclavicle', 'shoulderr', 'clavicler']);

  applyLocalZ(leftShoulder, 0.08);
  applyLocalZ(rightShoulder, -0.08);
  applyLocalZ(leftUpperArm, 0.68);
  applyLocalZ(rightUpperArm, -0.68);
  applyLocalZ(leftForearm, 0.16);
  applyLocalZ(rightForearm, -0.16);

  model.updateMatrixWorld(true);
  return Boolean(leftUpperArm || rightUpperArm);
}

function applyFlashPartyMaterialStyle(model: THREE.Group, side: FighterSide): void {
  const rimVector = side === 'player'
    ? new THREE.Vector3(0.92, 0.75, 0.48)
    : new THREE.Vector3(0.58, 0.76, 0.5);
  const cacheKey = side === 'player' ? 'flash-party-cyan-v1' : 'flash-party-coral-v1';

  model.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;

    const enhanceMaterial = (source: THREE.Material): THREE.Material => {
      const material = source.clone();
      if (material instanceof THREE.MeshStandardMaterial) {
        // Keep the GLB/FBX base color and all authored texture maps intact.
        // A slightly smoother surface gives the characters a polished, toy-like finish.
        material.roughness = Math.max(material.roughness, 0.42);
        material.metalness = Math.min(material.metalness, 0.18);
        if (material.map) material.map.colorSpace = THREE.SRGBColorSpace;
        if (material.emissiveMap) material.emissiveMap.colorSpace = THREE.SRGBColorSpace;

        const originalCacheKey = material.customProgramCacheKey();
        material.onBeforeCompile = (shader) => {
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <output_fragment>',
            `
              float partyLuminance = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
              outgoingLight = mix(vec3(partyLuminance), outgoingLight, 1.08) * 1.12 + vec3(0.018, 0.016, 0.012);
              float partyFacing = max(dot(normalize(normal), normalize(vViewPosition)), 0.0);
              float partyRim = pow(1.0 - partyFacing, 2.25);
              outgoingLight += vec3(${rimVector.x.toFixed(3)}, ${rimVector.y.toFixed(3)}, ${rimVector.z.toFixed(3)}) * partyRim * 0.15;
              #include <output_fragment>
            `,
          );
        };
        material.customProgramCacheKey = () => `${originalCacheKey}|${cacheKey}`;
        material.needsUpdate = true;
      }
      return material;
    };

    object.material = Array.isArray(object.material)
      ? object.material.map(enhanceMaterial)
      : enhanceMaterial(object.material);
  });
}

function FighterAccent({ color, paused }: { color: string; paused: boolean }) {
  const ringRef = useRef<THREE.Mesh>(null);
  const elapsedRef = useRef(0);

  useFrame((_, delta) => {
    if (paused || !ringRef.current) return;
    elapsedRef.current += delta;
    const pulse = 1 + Math.sin(elapsedRef.current * 2.4) * 0.035;
    ringRef.current.scale.set(pulse, pulse, 1);
    const material = ringRef.current.material as THREE.MeshBasicMaterial;
    material.opacity = 0.075 + (Math.sin(elapsedRef.current * 2.4) + 1) * 0.012;
  });

  return (
    <mesh ref={ringRef} position={[0, 0.025, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.72, 0.84, 64]} />
      <meshBasicMaterial color={color} transparent opacity={0.085} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function easeOutCubic(value: number): number {
  const t = clamp01(value);
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutCubic(value: number): number {
  const t = clamp01(value);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

type BattleAction = { id: number; attacker: FighterSide; attackerSlot: AnimationSlotId | null; defenderSlot: AnimationSlotId | null } | null;

type ArenaSceneProps = {
  playerModelUrl: string | null;
  npcModelUrl: string | null;
  backdropUrl?: string | null;
  onModelStatus: (status: string) => void;
  onIntroComplete: () => void;
  paused: boolean;
  battleAction: BattleAction;
  playerAnimations: AnimationRecord[];
  npcAnimations: AnimationRecord[];
};

type UploadedModelProps = {
  url: string;
  side: FighterSide;
  onStatus: (status: string) => void;
  reportStatus?: boolean;
  paused: boolean;
  animationRecords: AnimationRecord[];
  actionId: number | null;
  actionSlotId: AnimationSlotId | null;
  lungeId: number | null;
  onIntroComplete: () => void;
};

type ModelBoundaryProps = {
  children: ReactNode;
  fallback: ReactNode;
  onError: () => void;
};

type ModelBoundaryState = { hasError: boolean };

export function ArenaScene({ playerModelUrl, npcModelUrl, backdropUrl, onModelStatus, onIntroComplete, paused, battleAction, playerAnimations, npcAnimations }: ArenaSceneProps) {
  const introCompletions = useRef(new Set<FighterSide>());
  const handleFighterIntroComplete = useCallback((side: FighterSide) => {
    if (introCompletions.current.has(side)) return;
    introCompletions.current.add(side);
    if (introCompletions.current.size === 2) onIntroComplete();
  }, [onIntroComplete]);
  return (
    <div className="arena-canvas-shell" style={backdropUrl ? { backgroundImage: `url("${backdropUrl}")` } : undefined}>
      <Canvas
        shadows
        dpr={[1.25, 2]}
        camera={{ position: [0, 5.55, 9.55], fov: 35 }}
        gl={{ antialias: true, powerPreference: 'high-performance', alpha: true, precision: 'highp' }}
        onCreated={({ camera }) => {
          camera.position.set(0, 5.55, 9.55);
          camera.lookAt(0, 1.75, 0);
          if (camera instanceof THREE.PerspectiveCamera) {
            camera.fov = 35;
            camera.updateProjectionMatrix();
          }
        }}
      >
        <ResponsiveArenaCamera />
        <ambientLight intensity={0.94} color="#fff4e3" />
        <hemisphereLight intensity={1.08} color="#f1f2df" groundColor="#766348" />
        {/* const ARENA_CAMERA_POLISH = 'front-fill-rim-v1';: softer frontal fill and a subtle warm rim make uploaded materials read more clearly. */}
        <directionalLight position={[0, 5.5, 8]} intensity={0.92} color="#fff2df" />
        <directionalLight position={[0, 6, -5]} intensity={0.68} color="#e2ebd1" />
        <directionalLight
          castShadow
          position={[-5, 9, 5]}
          intensity={2.1}
          color="#ffe5b5"
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-10}
          shadow-camera-right={10}
          shadow-camera-top={10}
          shadow-camera-bottom={-10}
          shadow-bias={-0.00015}
          shadow-normalBias={0.025}
        />
        <mesh receiveShadow rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.018, 0]}>
          <planeGeometry args={[70, 70]} />
          <shadowMaterial transparent opacity={0.26} />
        </mesh>
        <FighterSlot
          side="player"
          modelUrl={playerModelUrl}
          onIntroComplete={() => handleFighterIntroComplete("player")}
          onModelStatus={onModelStatus}
          paused={paused}
          animationRecords={playerAnimations}
          actionId={battleAction?.id ?? null}
          actionSlotId={battleAction ? (battleAction.attacker === 'player' ? battleAction.attackerSlot : battleAction.defenderSlot) : null}
          lungeId={battleAction?.attacker === 'player' ? battleAction.id : null}
        />
        <FighterSlot
          side="npc"
          modelUrl={npcModelUrl}
          onIntroComplete={() => handleFighterIntroComplete("npc")}
          onModelStatus={onModelStatus}
          paused={paused}
          animationRecords={npcAnimations}
          actionId={battleAction?.id ?? null}
          actionSlotId={battleAction ? (battleAction.attacker === 'npc' ? battleAction.attackerSlot : battleAction.defenderSlot) : null}
          lungeId={battleAction?.attacker === 'npc' ? battleAction.id : null}
        />
        {battleAction && <PhysicalImpact key={battleAction.id} action={battleAction} paused={paused} />}

      </Canvas>
    </div>
  );
}


function PhysicalImpact({ action, paused }: { action: Exclude<BattleAction, null>; paused: boolean }) {
  const ringOuter = useRef<THREE.Mesh>(null);
  const ringInner = useRef<THREE.Mesh>(null);
  const flash = useRef<THREE.Mesh>(null);
  const sparks = useRef<THREE.Group>(null);
  const impactLight = useRef<THREE.PointLight>(null);
  const elapsed = useRef(0);
  const direction = action.attacker === 'player' ? 1 : -1;
  const defenderX = action.attacker === 'player' ? FIGHTER_BASE_X : -FIGHTER_BASE_X;
  const hitX = defenderX - direction * 0.43;
  const color = action.attacker === 'player' ? '#e7c37e' : '#c98e74';

  useFrame((_, delta) => {
    if (paused) return;
    elapsed.current += delta;
    const t = elapsed.current - IMPACT_TIME;
    const progress = clamp01(t / 0.5);
    const fade = 1 - progress;

    if (ringOuter.current) {
      ringOuter.current.visible = t >= 0 && t < 0.5;
      ringOuter.current.scale.setScalar(0.35 + easeOutCubic(progress) * 1.55);
      (ringOuter.current.material as THREE.MeshStandardMaterial).opacity = fade;
    }
    if (ringInner.current) {
      ringInner.current.visible = t >= 0 && t < 0.34;
      ringInner.current.scale.setScalar(0.45 + easeOutCubic(clamp01(t / 0.34)) * 0.95);
      (ringInner.current.material as THREE.MeshStandardMaterial).opacity = 1 - clamp01(t / 0.34);
    }
    if (flash.current) {
      flash.current.visible = t >= 0 && t < 0.16;
      flash.current.scale.setScalar(0.5 + easeOutCubic(clamp01(t / 0.16)) * 1.2);
      (flash.current.material as THREE.MeshBasicMaterial).opacity = 1 - clamp01(t / 0.16);
    }
    if (sparks.current) {
      sparks.current.visible = t >= 0 && t < 0.32;
      sparks.current.rotation.z = t * 1.8;
      sparks.current.scale.setScalar(0.35 + easeOutCubic(clamp01(t / 0.32)) * 1.35);
    }
    if (impactLight.current) {
      impactLight.current.intensity = t >= 0 && t < 0.22 ? 4.8 * (1 - clamp01(t / 0.22)) : 0;
    }
  });

  return (
    <group position={[hitX, 1.55, FIGHTER_BASE_Z + 0.18]}>
      <mesh ref={flash} visible={false}>
        <sphereGeometry args={[0.2, 18, 16]} />
        <meshBasicMaterial color="#fff2d2" transparent opacity={1} toneMapped={false} />
      </mesh>
      <mesh ref={ringOuter} visible={false}>
        <torusGeometry args={[0.31, 0.055, 10, 28]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={2.6} transparent opacity={1} toneMapped={false} />
      </mesh>
      <mesh ref={ringInner} rotation={[0, 0, Math.PI / 4]} visible={false}>
        <torusGeometry args={[0.21, 0.035, 8, 24]} />
        <meshStandardMaterial color="#fff0c6" emissive={color} emissiveIntensity={2.2} transparent opacity={1} toneMapped={false} />
      </mesh>
      <group ref={sparks} visible={false}>
        {Array.from({ length: 8 }, (_, index) => {
          const angle = (index / 8) * Math.PI * 2;
          return (
            <mesh key={index} position={[Math.cos(angle) * 0.27, Math.sin(angle) * 0.27, 0]} rotation={[0, 0, angle]}>
              <capsuleGeometry args={[0.018, 0.16, 3, 6]} />
              <meshBasicMaterial color={index % 2 ? color : '#fff0c6'} toneMapped={true} />
            </mesh>
          );
        })}
      </group>
      <pointLight ref={impactLight} color={color} intensity={0} distance={2.8} />
    </group>
  );
}

function FighterSlot({ side, modelUrl, onModelStatus, onIntroComplete, paused, animationRecords, actionId, actionSlotId, lungeId }: { side: FighterSide; modelUrl: string | null; onModelStatus: (status: string) => void; onIntroComplete: () => void; paused: boolean; animationRecords: AnimationRecord[]; actionId: number | null; actionSlotId: AnimationSlotId | null; lungeId: number | null }) {
  const label = side === 'player' ? 'người chơi' : 'đối thủ';
  if (!modelUrl) {
    return <ProceduralFighter side={side} position={[side === 'player' ? -FIGHTER_BASE_X : FIGHTER_BASE_X, 0, FIGHTER_BASE_Z]} onIntroComplete={onIntroComplete} />;
  }
  return (
    <ModelBoundary
      key={modelUrl + side}
      fallback={<ProceduralFighter side={side} position={[side === 'player' ? -FIGHTER_BASE_X : FIGHTER_BASE_X, 0, FIGHTER_BASE_Z]} onIntroComplete={onIntroComplete} />}
      onError={() => { onModelStatus(`Không đọc được mô hình của ${label}. Đang tạm dùng mẫu 3D dự phòng cho bên đó.`); onIntroComplete(); }}
    >
      <UploadedModel url={modelUrl} side={side} onIntroComplete={onIntroComplete} onStatus={onModelStatus} reportStatus={side === 'player'} paused={paused} animationRecords={animationRecords} actionId={actionId} actionSlotId={actionSlotId} lungeId={lungeId} />
    </ModelBoundary>
  );
}

function ProceduralFighter({ side, position, onIntroComplete }: { side: FighterSide; position: [number, number, number]; onIntroComplete: () => void }) {
  useEffect(() => { const timer = window.setTimeout(onIntroComplete, INTRO_DURATION * 1000); return () => window.clearTimeout(timer); }, [onIntroComplete]);
  const isPlayer = side === 'player';
  const skin = '#f4b89a';
  const hair = '#2e211e';
  const dress = isPlayer ? '#f1ece2' : '#d5e6d0';
  const accent = isPlayer ? '#c97759' : '#547d63';

  return (
    <group position={position} rotation={[0, isPlayer ? Math.PI / 2 : -Math.PI / 2, 0]}>
      <mesh castShadow receiveShadow position={[0, 0.15, 0]}>
        <cylinderGeometry args={[0.5, 0.6, 0.08, 18]} />
        <meshStandardMaterial color="#624a39" roughness={0.85} />
      </mesh>
      <mesh castShadow position={[0, 0.92, 0]}>
        <coneGeometry args={[0.61, 1.12, 16]} />
        <meshStandardMaterial color={dress} roughness={0.78} />
      </mesh>
      <mesh castShadow position={[0, 1.55, 0]}>
        <capsuleGeometry args={[0.32, 0.56, 8, 16]} />
        <meshStandardMaterial color={dress} roughness={0.72} />
      </mesh>
      <mesh castShadow position={[0, 2.13, 0]}>
        <sphereGeometry args={[0.35, 20, 16]} />
        <meshStandardMaterial color={skin} roughness={0.7} />
      </mesh>
      <mesh castShadow scale={[1.04, 0.86, 1.03]} position={[0, 2.24, -0.03]}>
        <sphereGeometry args={[0.37, 20, 16]} />
        <meshStandardMaterial color={hair} roughness={0.82} />
      </mesh>
      <mesh castShadow position={[0, 2.17, 0.285]} scale={[0.8, 0.42, 0.24]}>
        <sphereGeometry args={[0.32, 16, 12]} />
        <meshStandardMaterial color={hair} roughness={0.82} />
      </mesh>
      <mesh castShadow position={[-0.41, 1.56, 0]} rotation={[0, 0, -0.18]}>
        <capsuleGeometry args={[0.1, 0.58, 6, 12]} />
        <meshStandardMaterial color={dress} roughness={0.72} />
      </mesh>
      <mesh castShadow position={[0.41, 1.56, 0]} rotation={[0, 0, 0.18]}>
        <capsuleGeometry args={[0.1, 0.58, 6, 12]} />
        <meshStandardMaterial color={dress} roughness={0.72} />
      </mesh>
      <mesh castShadow position={[-0.48, 1.2, 0]}>
        <sphereGeometry args={[0.12, 12, 10]} />
        <meshStandardMaterial color={skin} roughness={0.72} />
      </mesh>
      <mesh castShadow position={[0.48, 1.2, 0]}>
        <sphereGeometry args={[0.12, 12, 10]} />
        <meshStandardMaterial color={skin} roughness={0.72} />
      </mesh>
      <mesh castShadow position={[-0.18, 0.34, 0]} rotation={[0, 0, -0.08]}>
        <capsuleGeometry args={[0.13, 0.5, 6, 12]} />
        <meshStandardMaterial color="#413c3a" roughness={0.85} />
      </mesh>
      <mesh castShadow position={[0.18, 0.34, 0]} rotation={[0, 0, 0.08]}>
        <capsuleGeometry args={[0.13, 0.5, 6, 12]} />
        <meshStandardMaterial color="#413c3a" roughness={0.85} />
      </mesh>
      <mesh castShadow position={[0, 1.7, 0.33]} scale={[0.55, 0.08, 0.08]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color={accent} roughness={0.6} />
      </mesh>
      <mesh castShadow position={[0, 1.02, -0.03]} rotation={[0, 0, Math.PI / 2]}>
        <torusGeometry args={[0.47, 0.035, 8, 20, Math.PI]} />
        <meshStandardMaterial color={accent} roughness={0.62} />
      </mesh>
    </group>
  );
}

function removeRootMotion(clip: THREE.AnimationClip, includePelvisRotation = false): THREE.AnimationClip {
  const rootNames = new Set(['root', 'hips', 'pelvis', 'armature', 'rootnode']);
  const tracks = clip.tracks.filter((track) => {
    const separator = track.name.lastIndexOf('.');
    if (separator <= 0) return true;
    const boneName = track.name.slice(0, separator)
      .replace(/^mixamorig:?/i, '')
      .replace(/[^a-z0-9]/gi, '')
      .toLowerCase();
    const property = track.name.slice(separator + 1).toLowerCase();
    if (!rootNames.has(boneName)) return true;
    if (property === 'position') return false;
    if (includePelvisRotation && property === 'quaternion') return false;
    return true;
  });
  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}

async function loadAnimationRecord(record: AnimationRecord): Promise<THREE.AnimationClip | null> {
  const objectUrl = URL.createObjectURL(record.blob);
  try {
    if (record.fileName.toLowerCase().endsWith('.fbx')) {
      const fbx = await new FBXLoader().loadAsync(objectUrl) as THREE.Group & { animations?: THREE.AnimationClip[] };
      return fbx.animations?.[0] ?? null;
    }
    const gltf = await new GLTFLoader().loadAsync(objectUrl);
    return gltf.animations[0] ?? null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function UploadedModel({ url, side, onStatus, onIntroComplete, reportStatus = false, paused, animationRecords, actionId, actionSlotId, lungeId }: UploadedModelProps) {
  const gltf = useGLTF(url) as unknown as { scene: THREE.Group; animations: THREE.AnimationClip[] };
  const model = useMemo(() => {
    const cloned = cloneSkinned(gltf.scene) as THREE.Group;
    // Normalize the imported scene root: keep its heading, but remove accidental roll/pitch.
    // This does not alter the uploaded skeleton, mesh geometry, or authored textures.
    cloned.rotation.x = 0;
    cloned.rotation.z = 0;
    cloned.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.castShadow = true;
        object.receiveShadow = true;
        // Skinned GLB files can have an inaccurate static bounding sphere.
        object.frustumCulled = false;
      }
    });
    applyFlashPartyMaterialStyle(cloned, side);
    cloned.updateMatrixWorld(true);
    return cloned;
  }, [gltf.scene, side]);
  const modelPlacement = useMemo(() => {
    model.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(model);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const height = Math.max(size.y, 0.001);
    const scale = 2.45 / height;

    return {
      scale,
      offset: [
        -center.x * scale,
        -bounds.min.y * scale,
        -center.z * scale,
      ] as [number, number, number],
    };
  }, [model]);

  // Load the animation clips saved in this character's 11 animation slots.
  const mixer = useMemo(() => new THREE.AnimationMixer(model), [model]);
  const bindPose = useMemo(() => {
    const bones: { bone: THREE.Bone; position: THREE.Vector3; quaternion: THREE.Quaternion; scale: THREE.Vector3 }[] = [];
    model.traverse((object) => {
      if ((object as THREE.Bone).isBone) {
        const bone = object as THREE.Bone;
        bones.push({ bone, position: bone.position.clone(), quaternion: bone.quaternion.clone(), scale: bone.scale.clone() });
      }
    });
    return bones;
  }, [model]);
  const proceduralWalkRig = useMemo(() => {
    const normalize = (name: string) => name.replace(/^mixamorig:?/i, '').replace(/[^a-z0-9]/gi, '').toLowerCase();
    const bones = new Map<string, THREE.Bone>();
    model.traverse((object) => {
      if ((object as THREE.Bone).isBone) bones.set(normalize(object.name), object as THREE.Bone);
    });
    const pick = (names: string[]) => names.map((name) => bones.get(name)).find(Boolean) ?? null;
    const leftUpper = pick(['leftupleg', 'leftupperleg', 'leftthigh']);
    const rightUpper = pick(['rightupleg', 'rightupperleg', 'rightthigh']);
    const leftLower = pick(['leftleg', 'leftlowerleg', 'leftcalf']);
    const rightLower = pick(['rightleg', 'rightlowerleg', 'rightcalf']);
    const entries: { bone: THREE.Bone; base: THREE.Quaternion; kind: 'thigh' | 'shin'; phase: number }[] = [];
    if (leftUpper) entries.push({ bone: leftUpper, base: leftUpper.quaternion.clone(), kind: 'thigh', phase: 0 });
    if (rightUpper) entries.push({ bone: rightUpper, base: rightUpper.quaternion.clone(), kind: 'thigh', phase: Math.PI });
    if (leftLower) entries.push({ bone: leftLower, base: leftLower.quaternion.clone(), kind: 'shin', phase: Math.PI });
    if (rightLower) entries.push({ bone: rightLower, base: rightLower.quaternion.clone(), kind: 'shin', phase: 0 });
    return entries;
  }, [model]);

  const restoreBindPose = () => {
    mixer.stopAllAction();
    for (const item of bindPose) {
      item.bone.position.copy(item.position);
      item.bone.quaternion.copy(item.quaternion);
      item.bone.scale.copy(item.scale);
    }
    // A bind pose may be a T-pose; always convert the fallback into a neutral guard stance.
    applyNeutralGuardPoseToBones(model, bindPose);
  };

  const idleActionRef = useRef<THREE.AnimationAction | null>(null);
  const attackActionRef = useRef<THREE.AnimationAction | null>(null);
  const introStartedRef = useRef(false);
  const [slotClips, setSlotClips] = useState<Partial<Record<AnimationSlotId, THREE.AnimationClip>>>({});
  const [clipsReady, setClipsReady] = useState(false);

  useEffect(() => {
    let active = true;
    setClipsReady(false);
    const loadAll = async () => {
      const entries = await Promise.all(animationRecords
        .filter((record) => record.status === 'ready')
        .map(async (record) => {
          try {
            return [record.slotId, await loadAnimationRecord(record)] as const;
          } catch {
            return [record.slotId, null] as const;
          }
        }));
      if (!active) return;
      const next: Partial<Record<AnimationSlotId, THREE.AnimationClip>> = {};
      for (const [slotId, clip] of entries) {
        if (clip) next[slotId] = clip;
      }
      setSlotClips(next);
      setClipsReady(true);
    };
    void loadAll();
    return () => { active = false; };
  }, [animationRecords]);

  useEffect(() => {
    const embeddedIdleCandidates = gltf.animations.filter((clip) => /idle|stand|breath|neutral|rest/i.test(clip.name));
    const idleCandidates = [
      ...(slotClips.idle ? [slotClips.idle] : []),
      ...embeddedIdleCandidates,
    ];
    let normalizedIdle: THREE.AnimationClip | null = null;
    let lastReason = 'Không có Idle hợp lệ trong slot tải lên hoặc trong mô hình.';

    for (const clip of idleCandidates) {
      const binding = checkClipAgainstSkeleton(clip, model);
      if (binding.normalizedClip && binding.matchedTracks > 0) {
        normalizedIdle = removeRootMotion(binding.normalizedClip, true);
        break;
      }
      lastReason = binding.reason;
    }

    if (!normalizedIdle) {
      if (!introStartedRef.current) restoreBindPose();
      if (reportStatus) onStatus(`Không có Idle hợp lệ; đã dùng tư thế thủ thế dự phòng. ${lastReason}`);
      return;
    }

    // Start unkeyed bones from the relaxed guard pose, then play the authored Idle clip.
    if (!introStartedRef.current) restoreBindPose();
    const action = mixer.clipAction(normalizedIdle);
    action.reset().fadeIn(0.24).play();
    idleActionRef.current = action;

    return () => {
      action.fadeOut(0.15);
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
      idleActionRef.current = null;
      attackActionRef.current = null;
    };
  }, [gltf.animations, mixer, model, slotClips.idle, onStatus, reportStatus]);

  const fighterRoot = useRef<THREE.Group>(null);
  const introElapsedRef = useRef<number | null>(null);
  const introAnimationRef = useRef<THREE.AnimationAction | null>(null);
  const introCompletionRef = useRef(onIntroComplete);
  introCompletionRef.current = onIntroComplete;
  const entryStartX = (side === 'player' ? -FIGHTER_BASE_X : FIGHTER_BASE_X)
    - (side === 'player' ? 1 : -1) * INTRO_DISTANCE;
  const actionElapsedRef = useRef<number | null>(null);
  const attackAnimationRef = useRef<THREE.AnimationAction | null>(null);
  const approachAnimationRef = useRef<THREE.AnimationAction | null>(null);
  const pendingAttackClipRef = useRef<THREE.AnimationClip | null>(null);
  const pendingApproachClipRef = useRef<THREE.AnimationClip | null>(null);
  const attackAnimationStartedRef = useRef(false);
  const approachAnimationStartedRef = useRef(false);
  const baseX = side === 'player' ? -FIGHTER_BASE_X : FIGHTER_BASE_X;
  const attackDirection = side === 'player' ? 1 : -1;
  const isAttacker = lungeId !== null;

  useLayoutEffect(() => {
    if (!clipsReady || introStartedRef.current || !fighterRoot.current) return;
    introStartedRef.current = true;
    introElapsedRef.current = 0;
    fighterRoot.current.position.set(entryStartX, 0, FIGHTER_BASE_Z);

    // The entry begins from a clean guard stance, then plays the uploaded Walk/Run clip in place.
    restoreBindPose();
    introAnimationRef.current = null;
    if (idleActionRef.current) idleActionRef.current.stop();

    const movementClip = slotClips.walk ?? slotClips.run ?? gltf.animations.find((clip) => /walk|run/i.test(clip.name)) ?? null;
    if (movementClip) {
      const binding = checkClipAgainstSkeleton(movementClip, model);
      if (binding.ok && binding.normalizedClip) {
        const walk = mixer.clipAction(removeRootMotion(binding.normalizedClip));
        walk.reset();
        walk.setLoop(THREE.LoopRepeat, Infinity);
        walk.fadeIn(0.2).play();
        introAnimationRef.current = walk;
      }
    }
  }, [clipsReady, slotClips.walk, slotClips.run, mixer, model, entryStartX]);

  useEffect(() => {
    actionElapsedRef.current = actionId === null ? null : 0;
    attackAnimationStartedRef.current = false;
    approachAnimationStartedRef.current = false;
    pendingAttackClipRef.current = null;
    pendingApproachClipRef.current = null;

    attackAnimationRef.current?.stop();
    attackAnimationRef.current = null;
    approachAnimationRef.current?.stop();
    approachAnimationRef.current = null;

    if (actionId !== null) {
      if (idleActionRef.current) idleActionRef.current.reset().fadeIn(0.12).play();
      else mixer.stopAllAction();
    }
  }, [actionId, mixer]);

  useEffect(() => {
    if (actionId === null || !actionSlotId) {
      pendingAttackClipRef.current = null;
      return;
    }

    const sourceClip = slotClips[actionSlotId];
    if (!sourceClip) {
      pendingAttackClipRef.current = null;
      return;
    }

    const binding = checkClipAgainstSkeleton(sourceClip, model);
    if (!binding.ok || !binding.normalizedClip) {
      pendingAttackClipRef.current = null;
      if (reportStatus) onStatus(`Hoạt ảnh ${actionSlotId} chưa khớp Skeleton: ${binding.reason}`);
      return;
    }

    pendingAttackClipRef.current = removeRootMotion(binding.normalizedClip);
  }, [actionId, actionSlotId, slotClips, model, onStatus, reportStatus]);

  useEffect(() => {
    if (actionId === null || !isAttacker) {
      pendingApproachClipRef.current = null;
      return;
    }

    const sourceClip = slotClips.run ?? slotClips.walk ?? null;
    if (!sourceClip) {
      pendingApproachClipRef.current = null;
      return;
    }

    const binding = checkClipAgainstSkeleton(sourceClip, model);
    pendingApproachClipRef.current = binding.ok && binding.normalizedClip
      ? removeRootMotion(binding.normalizedClip)
      : null;
  }, [actionId, isAttacker, slotClips.run, slotClips.walk, model]);

  useFrame((_, delta) => {
    if (!paused) {
      mixer.update(delta);
      if (actionElapsedRef.current !== null) actionElapsedRef.current += delta;
    }

    if (!fighterRoot.current) return;

    // Keep only the scene/model roots upright after animation mixer updates.
    // Bone-level performance animations remain untouched.
    fighterRoot.current.rotation.x = 0;
    fighterRoot.current.rotation.z = 0;
    model.rotation.x = 0;
    model.rotation.z = 0;

    if (introElapsedRef.current !== null) {
      if (!paused) introElapsedRef.current += delta;
      const progress = clamp01((introElapsedRef.current ?? 0) / INTRO_DURATION);
      const eased = easeInOutCubic(progress);
      fighterRoot.current.position.x = entryStartX + (baseX - entryStartX) * eased;
      fighterRoot.current.position.y = 0;
      fighterRoot.current.rotation.z = 0;

      if (!introAnimationRef.current && proceduralWalkRig.length > 0) {
        const cycle = (introElapsedRef.current ?? 0) * Math.PI * 2 * 1.25;
        for (const leg of proceduralWalkRig) {
          const stride = Math.sin(cycle + leg.phase);
          const angle = leg.kind === 'thigh'
            ? stride * 0.28
            : Math.max(0, stride) * 0.36;
          const swing = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), angle);
          leg.bone.quaternion.copy(leg.base).multiply(swing);
        }
        model.updateMatrixWorld(true);
      }

      if (progress >= 1) {
        fighterRoot.current.position.x = baseX;
        introAnimationRef.current?.fadeOut(0.18);
        introAnimationRef.current = null;
        if (idleActionRef.current) {
          idleActionRef.current.reset().fadeIn(0.25).play();
        } else {
          restoreBindPose();
        }
        fighterRoot.current.position.set(baseX, 0, FIGHTER_BASE_Z);
        fighterRoot.current.rotation.set(0, side === 'player' ? Math.PI / 2 : -Math.PI / 2, 0);
        introElapsedRef.current = null;
        introCompletionRef.current();
      }
      return;
    }

    const elapsed = actionElapsedRef.current;

    if (elapsed === null || actionId === null) {
      fighterRoot.current.position.x = baseX;
      fighterRoot.current.position.y = 0;
      fighterRoot.current.rotation.z = 0;
      return;
    }

    if (isAttacker) {
      // Rush in, hold close during the physical strike, then return to guard.
      if (elapsed < DASH_DURATION) {
        const approach = easeOutCubic(elapsed / DASH_DURATION);
        fighterRoot.current.position.x = baseX + attackDirection * FIGHTER_DASH_DISTANCE * approach;
        fighterRoot.current.rotation.z = 0;

        if (!approachAnimationStartedRef.current && pendingApproachClipRef.current) {
          idleActionRef.current?.fadeOut(0.1);
          const runAction = mixer.clipAction(pendingApproachClipRef.current);
          runAction.reset();
          runAction.setLoop(THREE.LoopRepeat, Infinity);
          runAction.fadeIn(0.08).play();
          approachAnimationRef.current = runAction;
          approachAnimationStartedRef.current = true;
        }
      } else if (elapsed < RETURN_START) {
        fighterRoot.current.position.x = baseX + attackDirection * FIGHTER_DASH_DISTANCE;
        fighterRoot.current.rotation.z = 0;
      } else {
        if (approachAnimationRef.current) {
          approachAnimationRef.current.fadeOut(0.1);
          approachAnimationRef.current.stop();
          approachAnimationRef.current = null;
        }
        const retreat = easeInOutCubic((elapsed - RETURN_START) / (ACTION_DURATION - RETURN_START));
        fighterRoot.current.position.x = baseX + attackDirection * FIGHTER_DASH_DISTANCE * (1 - retreat);
        fighterRoot.current.rotation.z = 0;
      }

      if (elapsed >= ATTACK_START && !attackAnimationStartedRef.current) {
        if (approachAnimationRef.current) {
          approachAnimationRef.current.fadeOut(0.1);
          approachAnimationRef.current.stop();
          approachAnimationRef.current = null;
        }
        const clip = pendingAttackClipRef.current;
        if (clip) {
          idleActionRef.current?.fadeOut(0.12);
          const attack = mixer.clipAction(clip);
          attack.reset();
          attack.setLoop(THREE.LoopOnce, 1);
          attack.clampWhenFinished = false;
          attack.fadeIn(0.1).play();
          attackAnimationRef.current = attack;
          attackAnimationStartedRef.current = true;
        } else if (!actionSlotId) {
          attackAnimationStartedRef.current = true;
        }
      }
    } else {
      // The defender reacts when the incoming strike connects.
      const recoilElapsed = elapsed - IMPACT_TIME;
      const recoilDirection = side === 'player' ? -1 : 1;
      const stagger = recoilElapsed < 0
        ? 0
        : recoilElapsed < 0.14
          ? easeOutCubic(recoilElapsed / 0.14)
          : 1 - easeInOutCubic((recoilElapsed - 0.14) / 0.62);
      // A readable hit reaction: shove backward, lean away and briefly lift the body.
      fighterRoot.current.position.x = baseX + recoilDirection * 0.58 * stagger;
      fighterRoot.current.position.y = 0;
      fighterRoot.current.rotation.z = 0;

      if (elapsed >= IMPACT_TIME && !attackAnimationStartedRef.current) {
        const clip = pendingAttackClipRef.current;
        if (clip) {
          idleActionRef.current?.fadeOut(0.1);
          const hit = mixer.clipAction(clip);
          hit.reset();
          hit.setLoop(THREE.LoopOnce, 1);
          hit.clampWhenFinished = false;
          hit.fadeIn(0.1).play();
          attackAnimationRef.current = hit;
          attackAnimationStartedRef.current = true;
        } else if (!actionSlotId) {
          attackAnimationStartedRef.current = true;
        }
      }
    }

    if (elapsed >= ACTION_DURATION) {
      fighterRoot.current.position.x = baseX;
      fighterRoot.current.position.y = 0;
      fighterRoot.current.rotation.z = 0;
      attackAnimationRef.current?.stop();
      attackAnimationRef.current = null;
      approachAnimationRef.current?.stop();
      approachAnimationRef.current = null;
      if (idleActionRef.current) {
        idleActionRef.current.reset().fadeIn(0.24).play();
      } else {
        restoreBindPose();
      }
      actionElapsedRef.current = null;
      attackAnimationStartedRef.current = false;
      approachAnimationStartedRef.current = false;
    }
  });

  useEffect(() => () => {
    introAnimationRef.current?.stop();
  }, []);

  useEffect(() => {
    if (!reportStatus) return;
    onStatus(gltf.animations.length > 0 ? 'Đã tải mô hình 3D. Có sẵn hoạt ảnh xương.' : 'Đã tải mô hình 3D. Mô hình chưa có hoạt ảnh xương.');
  }, [gltf.animations.length, onStatus, reportStatus]);

  return (
    <group
      ref={fighterRoot}
      position={[entryStartX, 0, FIGHTER_BASE_Z]}
      visible={clipsReady}
      rotation={[0, side === 'player' ? Math.PI / 2 : -Math.PI / 2, 0]}
    >
      <FighterAccent color={side === 'player' ? '#d9b879' : '#9eae78'} paused={paused} />
      <pointLight position={[0.62, 2.05, -0.72]} color="#f6e5c7" intensity={0.38} distance={4.2} decay={2} />
      <pointLight position={[-0.48, 1.05, 0.72]} color="#d8e2c4" intensity={0.2} distance={3.5} decay={2} />
      <mesh position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[0.92, 0.44, 1]} renderOrder={-1}>
        <planeGeometry args={[1.8, 1.8]} />
        <shaderMaterial
          transparent
          depthWrite={false}
          vertexShader={`varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`}
          fragmentShader={`varying vec2 vUv; void main() { float d = length((vUv - 0.5) * 2.0); float a = (1.0 - smoothstep(0.08, 1.0, d)) * 0.22; gl_FragColor = vec4(0.055, 0.045, 0.035, a); }`}
        />
      </mesh>
      <group position={modelPlacement.offset} scale={modelPlacement.scale}>
        <primitive object={model} />
      </group>
    </group>
  );
}

class ModelBoundary extends Component<ModelBoundaryProps, ModelBoundaryState> {
  state: ModelBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ModelBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(): void {
    this.props.onError();
  }

  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}
