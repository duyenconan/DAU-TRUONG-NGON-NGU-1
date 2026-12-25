import { Component, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, useGLTF, useTexture } from '@react-three/drei';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { checkClipAgainstSkeleton } from '@/lib/animationBinding';
import type { AnimationRecord } from '@/lib/animationStorage';
import type { AnimationSlotId } from '@/lib/animationSlots';
import * as THREE from 'three';

type FighterSide = 'player' | 'npc';

const FIGHTER_BASE_X = 2.25;
const FIGHTER_DASH_DISTANCE = 3.22;
const DASH_DURATION = 0.44;
const ATTACK_START = 0.52;
const IMPACT_TIME = 0.82;
const RETURN_START = 1.18;
const ACTION_DURATION = 1.72;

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
  onModelStatus: (status: string) => void;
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
};

type ModelBoundaryProps = {
  children: ReactNode;
  fallback: ReactNode;
  onError: () => void;
};

type ModelBoundaryState = { hasError: boolean };

export function ArenaScene({ playerModelUrl, npcModelUrl, onModelStatus, paused, battleAction, playerAnimations, npcAnimations }: ArenaSceneProps) {
  return (
    <div className="arena-canvas-shell">
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [0, 5.3, 10.5], fov: 39 }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
      >
        <color attach="background" args={['#78907b']} />
        <fog attach="fog" args={['#78907b', 11, 24]} />
        <ambientLight intensity={0.7} color="#fff2dc" />
        <hemisphereLight intensity={0.55} color="#d9f0ff" groundColor="#3d4834" />
        <directionalLight
          castShadow
          position={[-5, 9, 5]}
          intensity={2.3}
          color="#ffe0a3"
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-10}
          shadow-camera-right={10}
          shadow-camera-top={10}
          shadow-camera-bottom={-10}
        />
        <ReferenceBackdrop />
        <StoneArena />
        <FighterSlot
          side="player"
          modelUrl={playerModelUrl}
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
          onModelStatus={onModelStatus}
          paused={paused}
          animationRecords={npcAnimations}
          actionId={battleAction?.id ?? null}
          actionSlotId={battleAction ? (battleAction.attacker === 'npc' ? battleAction.attackerSlot : battleAction.defenderSlot) : null}
          lungeId={battleAction?.attacker === 'npc' ? battleAction.id : null}
        />
        {battleAction && <PhysicalImpact key={battleAction.id} action={battleAction} paused={paused} />}
        <OrbitControls
          enablePan={false}
          minDistance={7}
          maxDistance={14}
          minPolarAngle={0.8}
          maxPolarAngle={1.45}
          target={[0, 1.35, 0]}
          makeDefault
        />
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
  const color = action.attacker === 'player' ? '#f5c66b' : '#e78985';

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
    <group position={[hitX, 1.55, 0.48]}>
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
              <meshBasicMaterial color={index % 2 ? color : '#fff0c6'} toneMapped={false} />
            </mesh>
          );
        })}
      </group>
      <pointLight ref={impactLight} color={color} intensity={0} distance={2.8} />
    </group>
  );
}

function ReferenceBackdrop() {
  const texture = useTexture('/越南古村武术祭坛晨曦 copy.png');
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;

  return (
    <group>
      <mesh position={[0, 5.8, -13]} renderOrder={-10}>
        <planeGeometry args={[28, 18.66]} />
        <meshBasicMaterial map={texture} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh receiveShadow rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.25, 0]}>
        <planeGeometry args={[40, 40]} />
        <meshStandardMaterial color="#756d5d" roughness={1} />
      </mesh>
    </group>
  );
}

function StoneArena() {
  return (
    <group>
      <mesh receiveShadow castShadow position={[0, -0.02, 0]}>
        <cylinderGeometry args={[5.2, 5.35, 0.24, 12]} />
        <meshStandardMaterial color="#938873" roughness={0.92} />
      </mesh>
      <mesh receiveShadow position={[0, 0.12, 0]}>
        <cylinderGeometry args={[4.85, 4.85, 0.1, 12]} />
        <meshStandardMaterial color="#b4a384" roughness={0.85} />
      </mesh>
      {Array.from({ length: 12 }).map((_, index) => {
        const angle = (index / 12) * Math.PI * 2;
        return (
          <mesh key={angle} receiveShadow position={[Math.cos(angle) * 5.05, 0.45, Math.sin(angle) * 5.05]}>
            <boxGeometry args={[0.18, 0.8, 0.18]} />
            <meshStandardMaterial color="#604e3e" roughness={0.8} />
          </mesh>
        );
      })}
      <mesh position={[0, 0.62, -5.05]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.06, 0.06, 10.1, 8]} />
        <meshStandardMaterial color="#ae654d" roughness={0.65} />
      </mesh>
      <mesh position={[0, 0.62, 5.05]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.06, 0.06, 10.1, 8]} />
        <meshStandardMaterial color="#ae654d" roughness={0.65} />
      </mesh>
      <mesh receiveShadow position={[0, 0.21, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[4.5, 4.58, 12]} />
        <meshStandardMaterial color="#d3b77c" emissive="#5a4322" emissiveIntensity={0.12} />
      </mesh>
    </group>
  );
}

function FighterSlot({ side, modelUrl, onModelStatus, paused, animationRecords, actionId, actionSlotId, lungeId }: { side: FighterSide; modelUrl: string | null; onModelStatus: (status: string) => void; paused: boolean; animationRecords: AnimationRecord[]; actionId: number | null; actionSlotId: AnimationSlotId | null; lungeId: number | null }) {
  const label = side === 'player' ? 'người chơi' : 'đối thủ';
  if (!modelUrl) {
    return <ProceduralFighter side={side} position={[side === 'player' ? -FIGHTER_BASE_X : FIGHTER_BASE_X, 0.28, 0]} />;
  }
  return (
    <ModelBoundary
      key={modelUrl + side}
      fallback={<ProceduralFighter side={side} position={[side === 'player' ? -FIGHTER_BASE_X : FIGHTER_BASE_X, 0.28, 0]} />}
      onError={() => onModelStatus(`Không đọc được mô hình của ${label}. Đang tạm dùng mẫu 3D dự phòng cho bên đó.`)}
    >
      <UploadedModel url={modelUrl} side={side} onStatus={onModelStatus} reportStatus={side === 'player'} paused={paused} animationRecords={animationRecords} actionId={actionId} actionSlotId={actionSlotId} lungeId={lungeId} />
    </ModelBoundary>
  );
}

function ProceduralFighter({ side, position }: { side: FighterSide; position: [number, number, number] }) {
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

function UploadedModel({ url, side, onStatus, reportStatus = false, paused, animationRecords, actionId, actionSlotId, lungeId }: UploadedModelProps) {
  const gltf = useGLTF(url) as unknown as { scene: THREE.Group; animations: THREE.AnimationClip[] };
  const model = useMemo(() => {
    const cloned = cloneSkinned(gltf.scene) as THREE.Group;
    cloned.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.castShadow = true;
        object.receiveShadow = true;
        // Skinned GLB files can have an inaccurate static bounding sphere.
        object.frustumCulled = false;
      }
    });
    cloned.updateMatrixWorld(true);
    return cloned;
  }, [gltf.scene]);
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
  const idleActionRef = useRef<THREE.AnimationAction | null>(null);
  const attackActionRef = useRef<THREE.AnimationAction | null>(null);
  const [slotClips, setSlotClips] = useState<Partial<Record<AnimationSlotId, THREE.AnimationClip>>>({});

  useEffect(() => {
    let active = true;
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
    };
    void loadAll();
    return () => { active = false; };
  }, [animationRecords]);

  useEffect(() => {
    const idleCandidates = slotClips.idle
      ? [slotClips.idle, ...gltf.animations]
      : gltf.animations;
    let normalizedIdle: THREE.AnimationClip | null = null;
    let lastReason = 'Chưa có hoạt ảnh đứng yên phù hợp.';

    for (const clip of idleCandidates) {
      const binding = checkClipAgainstSkeleton(clip, model);
      if (binding.normalizedClip && binding.matchedTracks > 0) {
        normalizedIdle = binding.normalizedClip;
        break;
      }
      lastReason = binding.reason;
    }

    if (!normalizedIdle) {
      guardPoseActiveRef.current = true;
      if (reportStatus) onStatus(`Chưa có Idle khớp Skeleton — đang dùng tư thế thủ tự nhiên: ${lastReason}`);
      return;
    }

    const idleTracksBothArms = normalizedIdle.tracks.some((track) => /leftarm|leftupperarm/i.test(track.name))
      && normalizedIdle.tracks.some((track) => /rightarm|rightupperarm/i.test(track.name));
    // If the idle file animates the body but leaves either arm in a T-pose, blend in the guard posture.
    guardPoseActiveRef.current = !idleTracksBothArms;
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

  const guardPose = useMemo(() => {
    const normalize = (name: string) => name.replace(/^mixamorig:?/i, '').replace(/[^a-z0-9]/gi, '').toLowerCase();
    const bones = new Map<string, THREE.Bone>();
    model.traverse((object) => {
      if ((object as THREE.Bone).isBone) bones.set(normalize(object.name), object as THREE.Bone);
    });
    const pick = (names: string[]) => names.map((name) => bones.get(name)).find(Boolean) ?? null;
    const entries: { bone: THREE.Bone; base: THREE.Quaternion; angle: number }[] = [];
    const leftUpper = pick(['leftarm', 'leftupperarm', 'upperarmleft', 'upperarml']);
    const rightUpper = pick(['rightarm', 'rightupperarm', 'upperarmright', 'upperarmr']);
    const leftFore = pick(['leftforearm', 'leftlowerarm', 'lowerarmleft', 'forearmleft', 'lowerarml']);
    const rightFore = pick(['rightforearm', 'rightlowerarm', 'lowerarmright', 'forearmright', 'lowerarmr']);
    if (leftUpper) entries.push({ bone: leftUpper, base: leftUpper.quaternion.clone(), angle: 0.72 });
    if (rightUpper) entries.push({ bone: rightUpper, base: rightUpper.quaternion.clone(), angle: -0.72 });
    if (leftFore) entries.push({ bone: leftFore, base: leftFore.quaternion.clone(), angle: -0.34 });
    if (rightFore) entries.push({ bone: rightFore, base: rightFore.quaternion.clone(), angle: 0.34 });
    return entries;
  }, [model]);
  const guardPoseActiveRef = useRef(false);
  const fighterRoot = useRef<THREE.Group>(null);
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

    if (actionId !== null) idleActionRef.current?.reset().fadeIn(0.12).play();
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

    pendingAttackClipRef.current = binding.normalizedClip;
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
    pendingApproachClipRef.current = binding.ok ? binding.normalizedClip : null;
  }, [actionId, isAttacker, slotClips.run, slotClips.walk, model]);

  useFrame((state, delta) => {
    if (!paused) {
      mixer.update(delta);
      if (actionElapsedRef.current !== null) actionElapsedRef.current += delta;
    }

    if (!fighterRoot.current) return;
    if (guardPoseActiveRef.current && actionElapsedRef.current === null) {
      const breath = Math.sin(state.clock.elapsedTime * 1.5) * 0.025;
      for (const entry of guardPose) {
        const adjustment = new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(0, 0, 1),
          entry.angle + (entry.angle > 0 ? breath : -breath),
        );
        entry.bone.quaternion.copy(entry.base).multiply(adjustment);
      }
      model.updateMatrixWorld(true);
    }
    const elapsed = actionElapsedRef.current;

    if (elapsed === null || actionId === null) {
      fighterRoot.current.position.x = baseX;
      fighterRoot.current.position.y = 0.28;
      fighterRoot.current.rotation.z = 0;
      return;
    }

    if (isAttacker) {
      // Rush in, hold close during the physical strike, then return to guard.
      if (elapsed < DASH_DURATION) {
        const approach = easeOutCubic(elapsed / DASH_DURATION);
        fighterRoot.current.position.x = baseX + attackDirection * FIGHTER_DASH_DISTANCE * approach;
        fighterRoot.current.rotation.z = -attackDirection * 0.085 * approach;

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
        fighterRoot.current.rotation.z = -attackDirection * 0.11;
      } else {
        if (approachAnimationRef.current) {
          approachAnimationRef.current.fadeOut(0.1);
          approachAnimationRef.current.stop();
          approachAnimationRef.current = null;
        }
        const retreat = easeInOutCubic((elapsed - RETURN_START) / (ACTION_DURATION - RETURN_START));
        fighterRoot.current.position.x = baseX + attackDirection * FIGHTER_DASH_DISTANCE * (1 - retreat);
        fighterRoot.current.rotation.z = -attackDirection * 0.11 * (1 - retreat);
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
          attack.clampWhenFinished = true;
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
      fighterRoot.current.position.y = 0.28 + 0.13 * stagger;
      fighterRoot.current.rotation.z = -recoilDirection * 0.24 * stagger;

      if (elapsed >= IMPACT_TIME && !attackAnimationStartedRef.current) {
        const clip = pendingAttackClipRef.current;
        if (clip) {
          idleActionRef.current?.fadeOut(0.1);
          const hit = mixer.clipAction(clip);
          hit.reset();
          hit.setLoop(THREE.LoopOnce, 1);
          hit.clampWhenFinished = true;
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
      fighterRoot.current.position.y = 0.28;
      fighterRoot.current.rotation.z = 0;
      attackAnimationRef.current?.stop();
      attackAnimationRef.current = null;
      approachAnimationRef.current?.stop();
      approachAnimationRef.current = null;
      idleActionRef.current?.reset().fadeIn(0.18).play();
      actionElapsedRef.current = null;
      attackAnimationStartedRef.current = false;
      approachAnimationStartedRef.current = false;
    }
  });

  useEffect(() => {
    if (!reportStatus) return;
    onStatus(gltf.animations.length > 0 ? 'Đã tải mô hình 3D. Có sẵn hoạt ảnh xương.' : 'Đã tải mô hình 3D. Mô hình chưa có hoạt ảnh xương.');
  }, [gltf.animations.length, onStatus, reportStatus]);

  return (
    <group
      ref={fighterRoot}
      position={[baseX, 0.28, 0]}
      rotation={[0, side === 'player' ? Math.PI / 2 : -Math.PI / 2, 0]}
    >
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
