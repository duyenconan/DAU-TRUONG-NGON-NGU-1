import * as THREE from 'three';

export type BindingCheck = {
  ok: boolean;
  matchedTracks: number;
  totalTracks: number;
  normalizedClip: THREE.AnimationClip | null;
  reason: string;
};

export function checkClipAgainstSkeleton(clip: THREE.AnimationClip, model: THREE.Object3D): BindingCheck {
  const boneNames = new Set<string>();
  const normalizedBoneNames = new Map<string, string>();
  const normalizeBoneName = (name: string) =>
    name.replace(/^mixamorig:?/i, '').replace(/[^a-z0-9]/gi, '').toLowerCase();

  model.traverse((object) => {
    if ((object as THREE.Bone).isBone) {
      boneNames.add(object.name);
      normalizedBoneNames.set(normalizeBoneName(object.name), object.name);
    }
  });

  const fail = (reason: string): BindingCheck => ({
    ok: false,
    matchedTracks: 0,
    totalTracks: clip.tracks.length,
    normalizedClip: null,
    reason,
  });

  if (boneNames.size === 0) {
    return fail('Mô hình nhân vật chưa có Skeleton nên chưa thể chạy hoạt ảnh.');
  }

  let totalTracks = 0;
  const keptTracks: THREE.KeyframeTrack[] = [];
  for (const track of clip.tracks) {
    const separator = track.name.lastIndexOf('.');
    if (separator <= 0) continue;
    totalTracks += 1;
    const nodeName = track.name.slice(0, separator);
    const property = track.name.slice(separator + 1);
    // FBX and GLB exports often spell Mixamo bones differently.
    // Match normalized names, then retarget the track to the exact target-bone name.
    const targetBoneName = boneNames.has(nodeName)
      ? nodeName
      : normalizedBoneNames.get(normalizeBoneName(nodeName));
    if (!targetBoneName) continue;
    const clonedTrack = track.clone();
    clonedTrack.name = `${targetBoneName}.${property}`;
    keptTracks.push(clonedTrack);
  }

  if (totalTracks === 0 || keptTracks.length === 0) {
    return fail('Tên xương trong file hoạt ảnh không khớp với Skeleton của mô hình đã chọn (không retarget được kênh nào).');
  }

  return {
    ok: true,
    matchedTracks: keptTracks.length,
    totalTracks,
    normalizedClip: new THREE.AnimationClip(clip.name || 'hoat-anh', clip.duration, keptTracks),
    reason: '',
  };
}
