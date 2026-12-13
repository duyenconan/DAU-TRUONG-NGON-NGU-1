import { characterStoreName, openAssetDatabase, generateRecordId } from './assetDatabase';

export type SkeletonStatus = 'found' | 'missing' | 'unknown';

export type CharacterRecord = {
  id: string;
  name: string;
  avatarBlob: Blob | null;
  modelBlob: Blob;
  modelFileName: string;
  skeletonStatus: SkeletonStatus;
  animationCount: number;
  confirmed: boolean;
  createdAt: number;
  updatedAt: number;
};

export async function listCharacters(): Promise<CharacterRecord[]> {
  const database = await openAssetDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(characterStoreName, 'readonly');
    const request = transaction.objectStore(characterStoreName).getAll();
    request.onerror = () => reject(request.error ?? new Error('Không thể đọc danh sách nhân vật.'));
    request.onsuccess = () => {
      database.close();
      resolve((request.result as CharacterRecord[]).sort((a, b) => b.updatedAt - a.updatedAt));
    };
  });
}

export async function saveCharacter(character: CharacterRecord): Promise<void> {
  const database = await openAssetDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(characterStoreName, 'readwrite');
    const request = transaction.objectStore(characterStoreName).put(character);
    request.onerror = () => reject(request.error ?? new Error('Không thể lưu nhân vật (dữ liệu có thể vượt giới hạn dung lượng của trình duyệt).'));
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
  });
}

export async function deleteCharacter(characterId: string): Promise<void> {
  const database = await openAssetDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(characterStoreName, 'readwrite');
    transaction.objectStore(characterStoreName).delete(characterId);
    transaction.onerror = () => reject(transaction.error ?? new Error('Không thể xóa nhân vật.'));
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
  });
}

export { generateRecordId as newCharacterId };
