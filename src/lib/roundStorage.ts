import {
  openAssetDatabase,
  progressStoreName,
  roundStoreName,
  vocabularyStoreName,
  generateRecordId,
} from './assetDatabase';

export const HSK_STAGES = [
  { id: 'HSK1', label: 'HSK 1', description: 'Sơ cấp · Làm quen' },
  { id: 'HSK2', label: 'HSK 2', description: 'Sơ cấp · Mở rộng' },
  { id: 'HSK3', label: 'HSK 3', description: 'Sơ cấp · Giao tiếp' },
  { id: 'HSK4', label: 'HSK 4', description: 'Trung cấp · Nền tảng' },
  { id: 'HSK5', label: 'HSK 5', description: 'Trung cấp · Nâng cao' },
  { id: 'HSK6', label: 'HSK 6', description: 'Cao cấp' },
  { id: 'HSK7-9', label: 'HSK 7–9', description: 'Cao cấp · Chuyên sâu' },
] as const;

export type HskStageId = (typeof HSK_STAGES)[number]['id'];

export type ArenaRoundConfig = {
  id: HskStageId;
  stageLabel: string;
  arenaTitle: string;
  arenaSubtitle: string;
  arenaDescription: string;
  backdropBlob: Blob | null;
  backdropFileName: string;
  updatedAt: number;
};

export type VocabularyEntry = {
  id: string;
  levelId: HskStageId;
  chinese: string;
  pinyin: string;
  meaning: string;
};

type ProgressRecord = {
  id: 'unlocked-level';
  unlockedLevel: HskStageId;
  updatedAt: number;
};

export function defaultArenaConfig(levelId: HskStageId): ArenaRoundConfig {
  const stage = HSK_STAGES.find((item) => item.id === levelId) ?? HSK_STAGES[0];
  return {
    id: levelId,
    stageLabel: stage.label,
    arenaTitle: 'Không gian võ đài',
    arenaSubtitle: 'Hai võ sĩ · Một thử thách tri thức',
    arenaDescription: stage.description,
    backdropBlob: null,
    backdropFileName: '',
    updatedAt: Date.now(),
  };
}

export async function listArenaConfigs(): Promise<ArenaRoundConfig[]> {
  const database = await openAssetDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(roundStoreName, 'readonly');
    const request = transaction.objectStore(roundStoreName).getAll();
    request.onerror = () => reject(request.error ?? new Error('Không thể đọc cấu hình võ đài.'));
    request.onsuccess = () => {
      database.close();
      resolve(request.result as ArenaRoundConfig[]);
    };
  });
}

export async function getArenaConfig(levelId: HskStageId): Promise<ArenaRoundConfig> {
  const database = await openAssetDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(roundStoreName, 'readonly');
    const request = transaction.objectStore(roundStoreName).get(levelId);
    request.onerror = () => reject(request.error ?? new Error('Không thể đọc cấu hình võ đài.'));
    request.onsuccess = () => {
      database.close();
      resolve((request.result as ArenaRoundConfig | undefined) ?? defaultArenaConfig(levelId));
    };
  });
}

export async function saveArenaConfig(config: ArenaRoundConfig): Promise<void> {
  const database = await openAssetDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(roundStoreName, 'readwrite');
    transaction.objectStore(roundStoreName).put({ ...config, updatedAt: Date.now() });
    transaction.onerror = () => reject(transaction.error ?? new Error('Không thể lưu cấu hình võ đài.'));
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
  });
}

export async function listVocabularyForLevel(levelId: HskStageId): Promise<VocabularyEntry[]> {
  const database = await openAssetDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(vocabularyStoreName, 'readonly');
    const request = transaction.objectStore(vocabularyStoreName).getAll();
    request.onerror = () => reject(request.error ?? new Error('Không thể đọc danh sách từ vựng.'));
    request.onsuccess = () => {
      database.close();
      resolve((request.result as VocabularyEntry[])
        .filter((entry) => entry.levelId === levelId)
        .sort((a, b) => a.chinese.localeCompare(b.chinese)));
    };
  });
}

export async function getVocabularyCounts(): Promise<Record<HskStageId, number>> {
  const database = await openAssetDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(vocabularyStoreName, 'readonly');
    const request = transaction.objectStore(vocabularyStoreName).getAll();
    request.onerror = () => reject(request.error ?? new Error('Không thể đếm danh sách từ vựng.'));
    request.onsuccess = () => {
      database.close();
      const counts = Object.fromEntries(HSK_STAGES.map((stage) => [stage.id, 0])) as Record<HskStageId, number>;
      for (const entry of request.result as VocabularyEntry[]) counts[entry.levelId] += 1;
      resolve(counts);
    };
  });
}

export async function replaceVocabularyForLevel(levelId: HskStageId, entries: Omit<VocabularyEntry, 'id' | 'levelId'>[]): Promise<void> {
  const database = await openAssetDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(vocabularyStoreName, 'readwrite');
    const store = transaction.objectStore(vocabularyStoreName);
    const request = store.getAll();
    request.onerror = () => reject(request.error ?? new Error('Không thể đọc danh sách từ vựng hiện tại.'));
    request.onsuccess = () => {
      const existing = request.result as VocabularyEntry[];
      for (const entry of existing) {
        if (entry.levelId === levelId) store.delete(entry.id);
      }
      for (const entry of entries) {
        store.put({
          ...entry,
          id: generateRecordId(),
          levelId,
        } satisfies VocabularyEntry);
      }
    };
    transaction.onerror = () => reject(transaction.error ?? new Error('Không thể thay thế danh sách từ vựng.'));
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
  });
}

export async function getUnlockedLevel(): Promise<HskStageId> {
  const database = await openAssetDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(progressStoreName, 'readonly');
    const request = transaction.objectStore(progressStoreName).get('unlocked-level');
    request.onerror = () => reject(request.error ?? new Error('Không thể đọc tiến trình cấp đấu.'));
    request.onsuccess = () => {
      database.close();
      resolve((request.result as ProgressRecord | undefined)?.unlockedLevel ?? 'HSK1');
    };
  });
}

export async function saveUnlockedLevel(levelId: HskStageId): Promise<void> {
  const database = await openAssetDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(progressStoreName, 'readwrite');
    transaction.objectStore(progressStoreName).put({
      id: 'unlocked-level',
      unlockedLevel: levelId,
      updatedAt: Date.now(),
    } satisfies ProgressRecord);
    transaction.onerror = () => reject(transaction.error ?? new Error('Không thể lưu tiến trình cấp đấu.'));
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
  });
}
