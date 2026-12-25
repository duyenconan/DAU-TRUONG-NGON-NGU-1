import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, useGLTF } from '@react-three/drei';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import * as THREE from 'three';
import { AnimationMixer, AnimationClip, Box3, Vector3, type Object3D } from 'three';
import { checkClipAgainstSkeleton, type BindingCheck } from '@/lib/animationBinding';

export type AnimationPreviewRequest = {
  url: string | null;
  blob: Blob | null;
  fileName: string | null;
  slotId: string | null;
  token: number;
};

async function loadClipFromBlob(blob: Blob, fileName: string | null): Promise<AnimationClip> {
  const temporaryUrl = URL.createObjectURL(blob);
  try {
    if (fileName?.toLowerCase().endsWith('.fbx')) {
      const fbx = await new FBXLoader().loadAsync(temporaryUrl) as THREE.Group & { animations?: AnimationClip[] };
      const clip = fbx.animations?.[0];
      if (!clip) throw new Error('File FBX không chứa animation clip.');
      return clip;
    }
    const gltf = await new GLTFLoader().loadAsync(temporaryUrl);
    if (gltf.animations.length === 0) throw new Error('File không chứa hoạt ảnh nào.');
    return gltf.animations[0];
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : 'Không đọc được file hoạt ảnh.');
  } finally {
    URL.revokeObjectURL(temporaryUrl);
  }
}

type PreviewRigProps = {
  url: string;
  playingSlot: string | null;
  clipBlob: Blob | null;
  clipFileName: string | null;
  onBindingChecked: (check: BindingCheck) => void;
};

function PreviewRig({ url, playingSlot, clipBlob, clipFileName, onBindingChecked }: PreviewRigProps) {
  const gltf = useGLTF(url) as unknown as { scene: Object3D };
  const model = useMemo(() => cloneSkinned(gltf.scene), [gltf.scene]);
  const mixerRef = useRef<AnimationMixer | null>(null);
  const [placement, setPlacement] = useState<{ scale: number; y: number } | null>(null);

  useEffect(() => {
    const bounds = new Box3().setFromObject(model);
    const size = bounds.getSize(new Vector3());
    const scale = 2.7 / (Math.max(size.x, size.y, size.z) || 1);
    setPlacement({ scale, y: -bounds.min.y * scale - 1.15 });
  }, [model]);

  useEffect(() => {
    const skeletonOk = (() => {
      let found = false;
      model.traverse((object) => {
        if ((object as { isBone?: boolean }).isBone) found = true;
      });
      return found;
    })();
    if (!skeletonOk) {
      onBindingChecked({ ok: false, matchedTracks: 0, totalTracks: 0, normalizedClip: null, reason: 'Mô hình chưa có Skeleton nên chưa thể chạy hoạt ảnh.' });
      return;
    }
    if (!playingSlot || !clipBlob) {
      onBindingChecked({ ok: false, matchedTracks: 0, totalTracks: 0, normalizedClip: null, reason: 'idle' });
      return;
    }
    let cancelled = false;
    loadClipFromBlob(clipBlob, clipFileName)
      .then((clip) => {
        if (cancelled) return;
        const check = checkClipAgainstSkeleton(clip, model);
        onBindingChecked(check);
        if (!check.ok || !check.normalizedClip) return;
        const mixer = new AnimationMixer(model);
        mixerRef.current = mixer;
        const action = mixer.clipAction(check.normalizedClip);
        action.reset().fadeIn(0.25).play();
      })
      .catch((error: Error) => {
        if (cancelled) return;
        onBindingChecked({ ok: false, matchedTracks: 0, totalTracks: 0, normalizedClip: null, reason: error.message });
      });
    return () => {
      cancelled = true;
      mixerRef.current?.stopAllAction();
      mixerRef.current = null;
    };
  }, [model, playingSlot, clipBlob, clipFileName, onBindingChecked]);

  useFrame((_, delta) => {
    mixerRef.current?.update(delta);
  });

  return (
    <>
      <mesh receiveShadow position={[0, -1.19, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1.7, 48]} />
        <meshStandardMaterial color="#b39c75" roughness={0.88} />
      </mesh>
      <primitive object={model} position={[0, placement?.y ?? -1.15, 0]} scale={placement?.scale ?? 1} />
    </>
  );
}

type AnimationPreviewCanvasProps = {
  preview: AnimationPreviewRequest;
  onBindingChecked: (check: BindingCheck) => void;
};

export function AnimationPreviewCanvas({ preview, onBindingChecked }: AnimationPreviewCanvasProps) {
  if (!preview.url) return null;
  return (
    <Canvas shadows camera={{ position: [3.4, 2.1, 4.2], fov: 38 }}>
      <color attach="background" args={['#30463e']} />
      <ambientLight intensity={1.1} color="#fff1dc" />
      <directionalLight castShadow position={[-3, 6, 4]} intensity={2.2} color="#ffe1af" />
      <PreviewRig
        key={`${preview.url}-${preview.slotId ?? 'none'}`}
        url={preview.url}
        playingSlot={preview.slotId}
        clipBlob={preview.blob}
        clipFileName={preview.fileName}
        onBindingChecked={onBindingChecked}
      />
      <OrbitControls enablePan={false} minDistance={2.7} maxDistance={7} minPolarAngle={0.65} maxPolarAngle={1.5} target={[0, 0.35, 0]} />
    </Canvas>
  );
}