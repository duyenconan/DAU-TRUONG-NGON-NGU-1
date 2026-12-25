import { Component, type ReactNode, useEffect, useMemo } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, useGLTF, useTexture } from '@react-three/drei';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import * as THREE from 'three';

type FighterSide = 'player' | 'npc';

type ArenaSceneProps = {
  playerModelUrl: string | null;
  npcModelUrl: string | null;
  onModelStatus: (status: string) => void;
  paused: boolean;
};

type UploadedModelProps = {
  url: string;
  side: FighterSide;
  onStatus: (status: string) => void;
  reportStatus?: boolean;
  paused: boolean;
};

type ModelBoundaryProps = {
  children: ReactNode;
  fallback: ReactNode;
  onError: () => void;
};

type ModelBoundaryState = { hasError: boolean };

export function ArenaScene({ playerModelUrl, npcModelUrl, onModelStatus, paused }: ArenaSceneProps) {
  return (
    <div className="arena-canvas-shell">
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [8.6, 5.2, 9.2], fov: 39 }}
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
        <FighterSlot side="player" modelUrl={playerModelUrl} onModelStatus={onModelStatus} paused={paused} />
        <FighterSlot side="npc" modelUrl={npcModelUrl} onModelStatus={onModelStatus} paused={paused} />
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

function FighterSlot({ side, modelUrl, onModelStatus, paused }: { side: FighterSide; modelUrl: string | null; onModelStatus: (status: string) => void; paused: boolean }) {
  const label = side === 'player' ? 'người chơi' : 'đối thủ';
  if (!modelUrl) {
    return <ProceduralFighter side={side} position={[side === 'player' ? -2.25 : 2.25, 0.28, 0]} />;
  }
  return (
    <ModelBoundary
      key={modelUrl + side}
      fallback={<ProceduralFighter side={side} position={[side === 'player' ? -2.25 : 2.25, 0.28, 0]} />}
      onError={() => onModelStatus(`Không đọc được mô hình của ${label}. Đang tạm dùng mẫu 3D dự phòng cho bên đó.`)}
    >
      <UploadedModel url={modelUrl} side={side} onStatus={onModelStatus} reportStatus={side === 'player'} paused={paused} />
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
    <group position={position} rotation={[0, isPlayer ? -Math.PI / 2 : Math.PI / 2, 0]}>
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

function UploadedModel({ url, side, onStatus, reportStatus = false, paused }: UploadedModelProps) {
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

  // Play the animation embedded in the uploaded GLB (for example, Breathing Idle).
  const mixer = useMemo(() => new THREE.AnimationMixer(model), [model]);

  useEffect(() => {
    const idleClip = gltf.animations[0];
    if (!idleClip) return;

    const action = mixer.clipAction(idleClip);
    action.reset().fadeIn(0.2).play();

    return () => {
      action.fadeOut(0.15);
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
    };
  }, [gltf.animations, mixer, model]);

  useFrame((_, delta) => {
    if (!paused) mixer.update(delta);
  }, [mixer, paused]);

  useEffect(() => {
    if (!reportStatus) return;
    onStatus(gltf.animations.length > 0 ? 'Đã tải mô hình 3D. Có sẵn hoạt ảnh xương.' : 'Đã tải mô hình 3D. Mô hình chưa có hoạt ảnh xương.');
  }, [gltf.animations.length, onStatus, reportStatus]);

  return (
    <group
      position={[side === 'player' ? -2.25 : 2.25, 0.28, 0]}
      rotation={[0, side === 'player' ? -Math.PI / 2 : Math.PI / 2, 0]}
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
