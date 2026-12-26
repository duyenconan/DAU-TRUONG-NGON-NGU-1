const databaseName = 'dau-truong-ngon-ngu-assets';
const databaseVersion = 3;

export const characterStoreName = 'characters';
export const animationStoreName = 'animations';
export const roundStoreName = 'rounds';
export const vocabularyStoreName = 'vocabulary';
export const progressStoreName = 'progress';

export function openAssetDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(databaseName, databaseVersion);
    } catch {
      reject(new Error('Trình duyệt không cho phép lưu trữ cục bộ (IndexedDB). Hãy tắt chế độ ẩn danh hoặc bỏ chặn cookie và thử lại.'));
      return;
    }
    request.onerror = () => reject(request.error ?? new Error('Không thể mở kho tài nguyên.'));
    request.onblocked = () => reject(new Error('Kho tài nguyên đang bị một tab khác giữ. Hãy đóng các tab khác của trang rồi thử lại.'));
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(characterStoreName)) {
        database.createObjectStore(characterStoreName, { keyPath: 'id' });
      }
      if (!database.objectStoreNames.contains(animationStoreName)) {
        database.createObjectStore(animationStoreName, { keyPath: 'key' });
      }
      // Add game configuration stores without modifying existing character/animation stores.
      if (!database.objectStoreNames.contains(roundStoreName)) {
        database.createObjectStore(roundStoreName, { keyPath: 'id' });
      }
      if (!database.objectStoreNames.contains(vocabularyStoreName)) {
        database.createObjectStore(vocabularyStoreName, { keyPath: 'id' });
      }
      if (!database.objectStoreNames.contains(progressStoreName)) {
        database.createObjectStore(progressStoreName, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
  });
}

export function generateRecordId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
