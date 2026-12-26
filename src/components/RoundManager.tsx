import { useEffect, useMemo, useState } from 'react';
import { Check, Download, FileSpreadsheet, ImagePlus, Save, Trash2, Upload, Users } from 'lucide-react';
import {
  HSK_STAGES,
  defaultArenaConfig,
  getArenaConfig,
  getVocabularyCounts,
  listVocabularyForLevel,
  replaceVocabularyForLevel,
  saveArenaConfig,
  type ArenaRoundConfig,
  type HskStageId,
  type VocabularyEntry,
} from '@/lib/roundStorage';

type RoundManagerProps = { onManageCharacters: () => void; initialLevel?: HskStageId };

const BUILT_IN_HSK1_WORDS: Omit<VocabularyEntry, 'id' | 'levelId'>[] = [
  { chinese: '你好', pinyin: 'nǐ hǎo', meaning: 'Xin chào' },
  { chinese: '谢谢', pinyin: 'xièxie', meaning: 'Cảm ơn' },
  { chinese: '再见', pinyin: 'zàijiàn', meaning: 'Tạm biệt' },
  { chinese: '对不起', pinyin: 'duìbuqǐ', meaning: 'Xin lỗi' },
  { chinese: '没关系', pinyin: 'méi guānxi', meaning: 'Không sao' },
  { chinese: '老师', pinyin: 'lǎoshī', meaning: 'Giáo viên' },
  { chinese: '学生', pinyin: 'xuésheng', meaning: 'Học sinh' },
  { chinese: '朋友', pinyin: 'péngyou', meaning: 'Bạn bè' },
  { chinese: '家', pinyin: 'jiā', meaning: 'Nhà / gia đình' },
  { chinese: '水', pinyin: 'shuǐ', meaning: 'Nước' },
  { chinese: '茶', pinyin: 'chá', meaning: 'Trà' },
  { chinese: '书', pinyin: 'shū', meaning: 'Sách' },
  { chinese: '大', pinyin: 'dà', meaning: 'To, lớn' },
  { chinese: '小', pinyin: 'xiǎo', meaning: 'Nhỏ' },
  { chinese: '好', pinyin: 'hǎo', meaning: 'Tốt, khỏe' },
  { chinese: '吃', pinyin: 'chī', meaning: 'Ăn' },
  { chinese: '看', pinyin: 'kàn', meaning: 'Nhìn, xem' },
  { chinese: '今天', pinyin: 'jīntiān', meaning: 'Hôm nay' },
  { chinese: '一', pinyin: 'yī', meaning: 'Số một' },
  { chinese: '爱', pinyin: 'ài', meaning: 'Yêu, yêu thích' },
];

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function parseDelimitedText(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"') {
      if (quoted && text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === delimiter && !quoted) {
      row.push(cell.trim());
      cell = '';
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[index + 1] === '\n') index += 1;
      row.push(cell.trim());
      if (row.some((value) => value.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }
  row.push(cell.trim());
  if (row.some((value) => value.length > 0)) rows.push(row);
  return rows;
}

function parseVocabularyFile(text: string, fileName: string): Omit<VocabularyEntry, 'id' | 'levelId'>[] {
  if (fileName.toLowerCase().endsWith('.json') || text.trimStart().startsWith('[')) {
    const raw = JSON.parse(text) as Array<Record<string, unknown>>;
    return raw.map((item) => ({
      chinese: String(item.chinese ?? item.hanzi ?? item.word ?? '').trim(),
      pinyin: String(item.pinyin ?? item.pronunciation ?? '').trim(),
      meaning: String(item.meaning ?? item.vietnamese ?? item.translation ?? '').trim(),
    })).filter((item) => item.chinese && item.meaning);
  }

  const cleanText = text.replace(/^\uFEFF/, '');
  const firstLine = cleanText.split(/\r?\n/, 1)[0] ?? '';
  const semicolonSeparated = firstLine.split(';').length > firstLine.split(',').length;
  const delimiter = fileName.toLowerCase().endsWith('.tsv') ? '\t' : semicolonSeparated ? ';' : ',';
  const rows = parseDelimitedText(cleanText, delimiter);
  if (rows.length === 0) return [];
  const first = rows[0].map(normalizeHeader);
  const isChineseColumn = (cell: string) => ['chinese', 'hanzi', '中文', '汉字', '词语', '单词', 'tu tieng trung', 'tieng trung', 'tu vung tieng trung', 'chu han', 'han tu', 'word'].includes(cell)
    || cell.includes('chinese') || cell.includes('hanzi');
  const isPinyinColumn = (cell: string) => ['pinyin', 'pronunciation', 'phien am'].includes(cell) || cell.includes('pinyin');
  const isMeaningColumn = (cell: string) => ['meaning', 'vietnamese', 'translation', 'definition', 'nghia', 'nghia viet', 'nghia tieng viet', 'tieng viet', '释义', '越南语'].includes(cell)
    || cell.includes('meaning') || cell.includes('translation');
  const hasHeader = first.some(isChineseColumn) && first.some(isMeaningColumn);
  const dataRows = hasHeader ? rows.slice(1) : rows;
  const chineseIndex = hasHeader ? Math.max(0, first.findIndex(isChineseColumn)) : 0;
  const pinyinIndex = hasHeader ? first.findIndex(isPinyinColumn) : 1;
  const meaningIndex = hasHeader ? Math.max(0, first.findIndex(isMeaningColumn)) : 2;

  return dataRows.map((row) => ({
    chinese: (row[chineseIndex] ?? '').trim(),
    pinyin: pinyinIndex >= 0 ? (row[pinyinIndex] ?? '').trim() : '',
    meaning: (row[meaningIndex] ?? '').trim(),
  })).filter((item) => item.chinese && item.meaning);
}

export function RoundManager({ onManageCharacters, initialLevel = 'HSK1' }: RoundManagerProps) {
  const [selectedLevel, setSelectedLevel] = useState<HskStageId>(initialLevel);
  const [config, setConfig] = useState<ArenaRoundConfig>(defaultArenaConfig('HSK1'));
  const [counts, setCounts] = useState<Record<HskStageId, number>>(() =>
    Object.fromEntries(HSK_STAGES.map((stage) => [stage.id, 0])) as Record<HskStageId, number>);
  const [backdropPreview, setBackdropPreview] = useState<string | null>(null);
  const [pendingVocabulary, setPendingVocabulary] = useState<Omit<VocabularyEntry, 'id' | 'levelId'>[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void getVocabularyCounts().then((next) => { if (active) setCounts(next); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    void getArenaConfig(selectedLevel).then((next) => {
      if (active) {
        setConfig(next);
        setPendingVocabulary([]);
        setMessage('');
      }
    }).catch((error: unknown) => {
      if (active) setMessage(error instanceof Error ? error.message : 'Không thể tải cấu hình cấp đấu.');
    });
    return () => { active = false; };
  }, [selectedLevel]);

  useEffect(() => {
    if (!config.backdropBlob) {
      setBackdropPreview(null);
      return;
    }
    const url = URL.createObjectURL(config.backdropBlob);
    setBackdropPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [config.backdropBlob]);

  const selectedLabel = useMemo(
    () => HSK_STAGES.find((stage) => stage.id === selectedLevel)?.label ?? selectedLevel,
    [selectedLevel],
  );

  const saveStage = async () => {
    setBusy(true);
    setMessage('');
    try {
      await saveArenaConfig(config);
      setMessage('Đã lưu tên và hình nền võ đài cho ' + selectedLabel + '.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không thể lưu cấu hình.');
    } finally {
      setBusy(false);
    }
  };

  const chooseBackdrop = (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setMessage('Vui lòng chọn một tệp hình ảnh.');
      return;
    }
    setConfig((current) => ({ ...current, backdropBlob: file, backdropFileName: file.name }));
    setMessage('Đã chọn ảnh. Nhấn “Lưu võ đài” để áp dụng cho cấp này.');
  };

  const downloadVocabularyTemplate = async () => {
    setBusy(true);
    setMessage('');
    try {
      const savedEntries = await listVocabularyForLevel(selectedLevel);
      const entries = savedEntries.length > 0
        ? savedEntries
        : selectedLevel === 'HSK1'
          ? BUILT_IN_HSK1_WORDS
          : [];
      const escapeCsvCell = (value: string) => '"' + value.replace(/"/g, '""') + '"';
      const lines = [
        ['chinese', 'pinyin', 'meaning'].join(','),
        ...entries.map((entry) => [
          escapeCsvCell(entry.chinese),
          escapeCsvCell(entry.pinyin),
          escapeCsvCell(entry.meaning),
        ].join(',')),
      ];
      const blob = new Blob(['\uFEFF', lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'tu-vung-' + selectedLevel.toLowerCase() + '-mau.csv';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage(entries.length > 0
        ? 'Đã tải mẫu CSV gồm ' + entries.length + ' từ hiện có của ' + selectedLabel + '. Bạn có thể sửa, thêm dòng rồi tải lên lại.'
        : 'Đã tải mẫu CSV trống cho ' + selectedLabel + '. Hãy thêm từ vựng vào các dòng bên dưới tiêu đề.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không thể tạo tệp mẫu từ vựng.');
    } finally {
      setBusy(false);
    }
  };

  const chooseVocabulary = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    setMessage('');
    try {
      const parsed = parseVocabularyFile(await file.text(), file.name);
      const distinct = new Map<string, Omit<VocabularyEntry, 'id' | 'levelId'>>();
      for (const entry of parsed) {
        const key = entry.chinese + '|' + entry.meaning;
        distinct.set(key, entry);
      }
      const values = [...distinct.values()];
      const distinctMeanings = new Set(values.map((entry) => entry.meaning.trim()).filter(Boolean));
      if (values.length < 4 || distinctMeanings.size < 4) {
        throw new Error('Danh sách cần ít nhất 4 từ và 4 nghĩa tiếng Việt khác nhau để tạo câu hỏi trắc nghiệm.');
      }
      setPendingVocabulary(values);
      setMessage('Đã đọc ' + values.length + ' từ. Kiểm tra rồi nhấn “Lưu bộ từ vựng”.');
    } catch (error) {
      setPendingVocabulary([]);
      setMessage(error instanceof Error ? error.message : 'Không đọc được tệp từ vựng.');
    } finally {
      setBusy(false);
    }
  };

  const saveVocabulary = async () => {
    if (pendingVocabulary.length < 4) return;
    setBusy(true);
    setMessage('');
    try {
      await replaceVocabularyForLevel(selectedLevel, pendingVocabulary);
      const next = await getVocabularyCounts();
      setCounts(next);
      setPendingVocabulary([]);
      setMessage('Đã lưu ' + next[selectedLevel] + ' từ cho ' + selectedLabel + '.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không thể lưu bộ từ vựng.');
    } finally {
      setBusy(false);
    }
  };

  const clearBackdrop = () => {
    setConfig((current) => ({ ...current, backdropBlob: null, backdropFileName: '' }));
    setMessage('Đã bỏ ảnh riêng. Cấp đấu sẽ dùng hình nền mặc định.');
  };

  return (
    <section className="round-manager-screen">
      <header className="round-manager-header creator-header">
        <div className="creator-header-title"><span>KHÔNG GIAN NHÀ PHÁT TRIỂN</span><h1>Bảng điều khiển người tạo game</h1><small>Quản lý nội dung, nhân vật và thiết kế từng giai đoạn trước khi phát hành.</small></div>
        <div className="creator-header-actions">
          <button className="arena-secondary-button" onClick={onManageCharacters}><Users size={16} /> Quản lý nhân vật 3D</button>
          <div className="round-manager-pill">7 cấp HSK · Toàn quyền chỉnh sửa</div>
        </div>
      </header>

      <div className="round-manager-layout">
        <aside className="round-level-list">
          <div className="round-panel-kicker">DANH SÁCH GIAI ĐOẠN</div>
          {HSK_STAGES.map((stage, index) => (
            <button key={stage.id} className={selectedLevel === stage.id ? 'round-level-button active' : 'round-level-button'} onClick={() => setSelectedLevel(stage.id)}>
              <span className="round-level-number">0{index + 1}</span>
              <span className="round-level-name"><strong>{stage.label}</strong><small>{stage.description}</small></span>
              <span className="round-level-count">{stage.id === 'HSK1' && (counts[stage.id] ?? 0) === 0 ? BUILT_IN_HSK1_WORDS.length + ' từ mẫu' : (counts[stage.id] ?? 0) + ' từ'}</span>
            </button>
          ))}
          <p className="round-level-help">Mỗi cấp có hình nền, tiêu đề và danh sách từ vựng riêng. Cài đặt được lưu trên thiết bị này.</p>
        </aside>

        <div className="round-editor">
          <section className="round-editor-section">
            <div className="round-section-heading"><div><span>01 · THIẾT KẾ SÂN ĐẤU</span><h2>{selectedLabel}</h2></div><span className="round-saved-count">{selectedLevel === 'HSK1' && (counts[selectedLevel] ?? 0) === 0 ? BUILT_IN_HSK1_WORDS.length + ' từ mẫu tích hợp' : (counts[selectedLevel] ?? 0) + ' từ đã lưu'}</span></div>
            <label className="round-field">Tên hiển thị giai đoạn
              <input value={config.stageLabel} onChange={(event) => setConfig((current) => ({ ...current, stageLabel: event.target.value }))} maxLength={48} placeholder="Ví dụ: HSK 1 · Khởi đầu" />
            </label>
            <label className="round-field">Tên võ đài
              <input value={config.arenaTitle} onChange={(event) => setConfig((current) => ({ ...current, arenaTitle: event.target.value }))} maxLength={64} placeholder="Ví dụ: Sân đình làng cổ" />
            </label>
            <label className="round-field">Dòng chữ phụ bên dưới
              <input value={config.arenaSubtitle} onChange={(event) => setConfig((current) => ({ ...current, arenaSubtitle: event.target.value }))} maxLength={100} placeholder="Ví dụ: Trận đấu kiến thức sơ cấp" />
            </label>
            <label className="round-field">Mô tả giai đoạn
              <textarea value={config.arenaDescription} onChange={(event) => setConfig((current) => ({ ...current, arenaDescription: event.target.value }))} maxLength={140} rows={2} placeholder="Mô tả ngắn cho cấp đấu này" />
            </label>

            <div className="round-field">Ảnh nền võ đài
              {backdropPreview ? <div className="round-backdrop-preview" style={{ backgroundImage: 'url("' + backdropPreview + '")' }}><span>{config.backdropFileName || 'Ảnh nền tùy chỉnh'}</span></div> : <div className="round-backdrop-empty"><ImagePlus size={24} /><span>Chưa có ảnh riêng · dùng sân mặc định</span></div>}
              <div className="round-upload-actions">
                <label className="round-upload-button"><Upload size={15} /> Chọn ảnh
                  <input type="file" accept="image/*" onChange={(event) => chooseBackdrop(event.target.files?.[0])} />
                </label>
                {config.backdropBlob && <button className="round-clear-button" type="button" onClick={clearBackdrop}><Trash2 size={14} /> Bỏ ảnh riêng</button>}
              </div>
            </div>
            <button className="primary-button round-save-button" onClick={() => void saveStage()} disabled={busy}><Save size={16} /> Lưu võ đài cho {selectedLabel}</button>
          </section>

          <section className="round-editor-section vocabulary-section">
            <div className="round-section-heading"><div><span>02 · NGÂN HÀNG TỪ VỰNG</span><h2>Danh sách {selectedLabel}</h2></div><FileSpreadsheet size={22} /></div>
            <p className="round-vocabulary-help">Tải mẫu để nhận danh sách từ đang có của cấp này, chỉnh sửa hoặc thêm từ tùy ý trong Excel/Google Sheets rồi lưu thành CSV UTF-8. Sau đó tải tệp đã sửa lên để cập nhật ngân hàng từ vựng.</p>
            <div className="round-vocabulary-actions">
              <button className="round-upload-button round-vocabulary-upload" type="button" onClick={() => void downloadVocabularyTemplate()} disabled={busy}><Download size={16} /> Tải mẫu có từ hiện tại</button>
              <label className="round-upload-button round-vocabulary-upload"><Upload size={16} /> Tải lên tệp đã chỉnh sửa
                <input type="file" accept=".csv,.tsv,.txt,.json,text/csv,text/plain,application/json" onChange={(event) => void chooseVocabulary(event.target.files?.[0])} />
              </label>
            </div>
            <div className="round-format-example">
              <code>chinese,pinyin,meaning</code>
              <code>Chữ Hán · Pinyin · Nghĩa tiếng Việt</code>
            </div>
            {pendingVocabulary.length > 0 && (
              <div className="round-import-preview">
                <div><Check size={16} /> Đã nhận {pendingVocabulary.length} từ</div>
                <p>{pendingVocabulary.slice(0, 5).map((entry) => entry.chinese + ' · ' + entry.meaning).join('  /  ')}</p>
                <button className="primary-button round-save-button" onClick={() => void saveVocabulary()} disabled={busy}><Save size={16} /> Lưu bộ từ vựng</button>
              </div>
            )}
            <p className="round-replace-warning">Khi lưu bộ mới cho cấp này, danh sách từ cũ của chính cấp đó sẽ được thay thế. Các cấp HSK khác và dữ liệu võ sĩ không bị ảnh hưởng.</p>
          </section>
          {message && <div className="round-manager-message" role="status">{message}</div>}
        </div>
      </div>
    </section>
  );
}
