import { animationStoreName, openAssetDatabase } from './assetDatabase';
import type { AnimationSlotId } from './animationSlots';

export type AnimationRecord = {
  key: string;
  characterId: string;
  slotId: AnimationSlotId;
  fileName: string;
  blob: Blob;
  status: 'ready' | 'incompatible';
  notice: string;
  matchedTracks: number;
  totalTracks: number;
  updatedAt: number;
};

export function animationKey(characterId: string, slotId: AnimationSlotId): string {
  return `${characterId}::${slotId}`;
}

export async function listAnimationsForCharacter(characterId: string): Promise<AnimationRecord[]> {
  const database = await openAssetDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(animationStoreName, 'readonly');
    const request = transaction.objectStore(animationStoreName).getAll();
    request.onerror = () => reject(request.error ?? new Error('Không thể đọc danh sách hoạt ảnh.'));
    request.onsuccess = () => {
      database.close();
      resolve((request.result as AnimationRecord[]).filter((record) => record.characterId === characterId));
    };
  });
}

export async function saveAnimationRecord(record: AnimationRecord): Promise<void> {
  const database = await openAssetDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(animationStoreName, 'readwrite');
    transaction.objectStore(animationStoreName).put(record);
    transaction.onerror = () => reject(transaction.error ?? new Error('Không thể lưu hoạt ảnh.'));
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
  });
}

export async function deleteAnimationRecord(characterId: string, slotId: AnimationSlotId): Promise<void> {
  const database = await openAssetDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(animationStoreName, 'readwrite');
    transaction.objectStore(animationStoreName).delete(animationKey(characterId, slotId));
    transaction.onerror = () => reject(transaction.error ?? new Error('Không thể xóa hoạt ảnh.'));
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
  });
}
