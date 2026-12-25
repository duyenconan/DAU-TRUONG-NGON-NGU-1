import { Component, type ChangeEvent, type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, useGLTF } from '@react-three/drei';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as THREE from 'three';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Eye,
  FileBox,
  ImagePlus,
  LoaderCircle,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { deleteCharacter, listCharacters, saveCharacter, newCharacterId, type CharacterRecord, type SkeletonStatus } from '@/lib/characterStorage';
import { deleteAnimationRecord, listAnimationsForCharacter, saveAnimationRecord, animationKey, type AnimationRecord } from '@/lib/animationStorage';
import { animationSlots, animationSlotLabel, type AnimationSlotId } from '@/lib/animationSlots';
import { type BindingCheck } from '@/lib/animationBinding';
import { AnimationPreviewCanvas, type AnimationPreviewRequest } from './AnimationPreview';
import { useObjectUrl } from '@/lib/useObjectUrl';

type CharacterManagerProps = {
  characters: CharacterRecord[];
  onCharactersChanged: (characters: CharacterRecord[]) => void;
  onBack: () => void;
};

type Inspection = {
  valid: boolean;
  meshCount: number;
  boneCount: number;
  animationCount: number;
  skeletonStatus: SkeletonStatus;
  error?: string;
};

type PreviewBoundaryProps = { children: ReactNode; onError: () => void };
type PreviewBoundaryState = { hasError: boolean };

async function inspectModel(file: File): Promise<Inspection> {
  const temporaryUrl = URL.createObjectURL(file);
  try {
    const gltf = await new GLTFLoader().loadAsync(temporaryUrl);
    let meshCount = 0;
    let boneCount = 0;
    gltf.scene.traverse((object) => {
      if (object instanceof THREE.Mesh) meshCount += 1;
      if (object instanceof THREE.Bone) boneCount += 1;
    });
    if (meshCount === 0) throw new Error('Mô hình không chứa mesh 3D để hiển thị.');
    return {
      valid: true,
      meshCount,
      boneCount,
      animationCount: gltf.animations.length,
      skeletonStatus: boneCount > 0 ? 'found' : 'missing',
    };
  } catch (error) {
    return {
      valid: false,
      meshCount: 0,
      boneCount: 0,
      animationCount: 0,
      skeletonStatus: 'unknown',
      error: error instanceof Error ? error.message : 'Không thể đọc file mô hình.',
    };
  } finally {
    URL.revokeObjectURL(temporaryUrl);
  }
}

export function CharacterManager({ characters, onCharactersChanged, onBack }: CharacterManagerProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [avatarBlob, setAvatarBlob] = useState<Blob | null>(null);
  const [modelFile, setModelFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [inspection, setInspection] = useState<Inspection | null>(null);
  const [modelStatus, setModelStatus] = useState('Chưa có mô hình 3D được chọn.');
  const [isInspecting, setIsInspecting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [animationRecords, setAnimationRecords] = useState<AnimationRecord[]>([]);
  const [preview, setPreview] = useState<AnimationPreviewRequest>({ url: null, blob: null, fileName: null, slotId: null, token: 0 });
  const [bindingNotice, setBindingNotice] = useState('');
  const avatarUrl = useObjectUrl(avatarBlob);
  const editingCharacter = characters.find((character) => character.id === editingId) ?? null;
  const storedModelBlob = editingCharacter?.modelBlob ?? null;
  const activeModelBlob = modelFile ?? storedModelBlob;

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const resetEditor = () => {
    setEditingId(null);
    setName('');
    setAvatarBlob(null);
    setModelFile(null);
    setPreviewUrl(null);
    setInspection(null);
    setModelStatus('Chưa có mô hình 3D được chọn.');
    setErrorMessage('');
    setSuccessMessage('');
    setAnimationRecords([]);
    setPreview({ url: null, blob: null, fileName: null, slotId: null, token: 0 });
    setBindingNotice('');
  };

  const selectCharacter = (character: CharacterRecord) => {
    setEditingId(character.id);
    setName(character.name);
    setAvatarBlob(character.avatarBlob);
    setModelFile(null);
    setInspection({
      valid: true,
      meshCount: 1,
      boneCount: character.skeletonStatus === 'found' ? 1 : 0,
      animationCount: character.animationCount,
      skeletonStatus: character.skeletonStatus,
    });
    setPreviewUrl(URL.createObjectURL(character.modelBlob));
    setModelStatus('Mô hình đã lưu và sẵn sàng xem trước.');
    setErrorMessage('');
    setSuccessMessage('');
    setBindingNotice('');
    setPreview({ url: null, blob: null, fileName: null, slotId: null, token: 0 });
    void listAnimationsForCharacter(character.id).then(setAnimationRecords);
  };

  const handleAvatarChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setErrorMessage('Ảnh đại diện phải là PNG, JPG hoặc WEBP.');
      return;
    }
    setAvatarBlob(file);
    setErrorMessage('');
  };

  const handleModelChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    if (!['model/gltf-binary', 'model/gltf+json', 'application/octet-stream'].includes(file.type) && !/\.(glb|gltf)$/i.test(file.name)) {
      setErrorMessage('Mô hình phải có định dạng GLB hoặc GLTF.');
      return;
    }

    setErrorMessage('');
    setSuccessMessage('');
    setModelFile(file);
    setPreviewUrl(null);
    setInspection(null);
    setIsInspecting(true);
    setModelStatus('Đang kiểm tra cấu trúc mô hình 3D...');
    const result = await inspectModel(file);
    setIsInspecting(false);
    setInspection(result);

    if (!result.valid) {
      setModelStatus(result.error ?? 'Mô hình không hợp lệ.');
      return;
    }

    setPreviewUrl(URL.createObjectURL(file));
    setModelStatus(result.boneCount > 0 ? 'Mô hình hợp lệ, đã tìm thấy Skeleton.' : 'Mô hình hợp lệ nhưng chưa có Skeleton. Có thể xác nhận tư thế đứng yên.');
  };

  const handleConfirm = async () => {
    if (isSaving) return;
    if (!name.trim()) {
      setErrorMessage('Hãy đặt tên cho nhân vật trước khi xác nhận.');
      return;
    }
    if (!activeModelBlob || !inspection?.valid) {
      setErrorMessage('Cần tải một mô hình GLB hoặc GLTF hợp lệ trước khi xác nhận.');
      return;
    }
    setIsSaving(true);

    const now = Date.now();
    const record: CharacterRecord = {
      id: editingCharacter?.id ?? newCharacterId(),
      name: name.trim(),
      avatarBlob,
      modelBlob: activeModelBlob,
      modelFileName: modelFile?.name ?? editingCharacter?.modelFileName ?? 'mô-hình-đã-lưu.glb',
      skeletonStatus: inspection.skeletonStatus,
      animationCount: inspection.animationCount,
      confirmed: true,
      createdAt: editingCharacter?.createdAt ?? now,
      updatedAt: now,
    };

    setErrorMessage('');
    setSuccessMessage('');
    try {
      await saveCharacter(record);
      onCharactersChanged(await listCharacters());
      setEditingId(record.id);
      setModelFile(null);
      setSuccessMessage('Đã xác nhận nhân vật. Nhân vật đã sẵn sàng để chọn vào võ đài.');
      setModelStatus('Nhân vật đã xác nhận và được lưu trên thiết bị này.');
      void listAnimationsForCharacter(record.id).then(setAnimationRecords);
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Không thể lưu nhân vật.';
      setErrorMessage(`Xác nhận chưa thành công: ${reason}`);
      setModelStatus('Đã có lỗi khi lưu. Vui lòng thử lại.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (character: CharacterRecord) => {
    if (!window.confirm(`Xóa nhân vật “${character.name}” khỏi danh sách?`)) return;
    try {
      await deleteCharacter(character.id);
      onCharactersChanged(await listCharacters());
      if (editingId === character.id) resetEditor();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể xóa nhân vật.');
    }
  };

  const handleSlotUpload = async (slotId: AnimationSlotId, event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file || !editingCharacter) return;
    if (!/\.(glb|gltf|fbx)$/i.test(file.name)) {
      setErrorMessage('Hoạt ảnh phải là file FBX, GLB hoặc GLTF chứa một animation clip.');
      return;
    }
    if (!previewUrl) {
      setErrorMessage('Cần có mô hình nhân vật để kiểm tra khớp xương trước khi gắn hoạt ảnh.');
      return;
    }
    setErrorMessage('');
    setBindingNotice('Đang kiểm tra file hoạt ảnh với Skeleton của mô hình...');
    const nextPreview = { url: previewUrl, blob: file, fileName: file.name, slotId, token: Date.now() };
    setPreview(nextPreview);
    try {
      await saveAnimationRecord({
        key: animationKey(editingCharacter.id, slotId),
        characterId: editingCharacter.id,
        slotId,
        fileName: file.name,
        blob: file,
        status: 'ready',
        notice: '',
        matchedTracks: 0,
        totalTracks: 0,
        updatedAt: Date.now(),
      });
      setAnimationRecords(await listAnimationsForCharacter(editingCharacter.id));
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể lưu hoạt ảnh.');
    }
  };

  const handleSlotDelete = async (slotId: AnimationSlotId) => {
    if (!editingCharacter) return;
    if (!window.confirm(`Xóa hoạt ảnh "${animationSlotLabel(slotId)}" của nhân vật này?`)) return;
    try {
      await deleteAnimationRecord(editingCharacter.id, slotId);
      setAnimationRecords(await listAnimationsForCharacter(editingCharacter.id));
      setBindingNotice('');
      setPreview({ url: null, blob: null, fileName: null, slotId: null, token: 0 });
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể xóa hoạt ảnh.');
    }
  };

  const handleBindingChecked = useCallback((check: BindingCheck) => {
    if (check.reason === 'idle') {
      setBindingNotice('');
      return;
    }
    if (check.ok) {
      setBindingNotice(`Hoạt ảnh khớp ${check.matchedTracks}/${check.totalTracks} kênh xương. Đang xem thử trong khung 3D.`);
      return;
    }
    setBindingNotice(`Không chạy được: ${check.reason}`);
  }, []);

  return (
    <section className="manager-screen">
      <header className="manager-header">
        <button className="back-button" onClick={onBack}><ArrowLeft size={17} /> Quay lại</button>
        <div className="manager-heading"><span>GIAI ĐOẠN B · TÀI NGUYÊN</span><h1>Quản lý nhân vật</h1></div>
        <button className="manager-new-button" onClick={resetEditor}><Plus size={16} /> Nhân vật mới</button>
      </header>
      <div className="manager-layout">
        <aside className="character-roster-panel">
          <div className="manager-panel-title"><span>Danh sách đã xác nhận</span><b>{characters.length}</b></div>
          {characters.length === 0 ? (
            <div className="roster-empty"><FileBox size={28} /><strong>Chưa có nhân vật</strong><p>Tải mô hình 3D đầu tiên để đưa vào danh sách lựa chọn.</p></div>
          ) : (
            <div className="character-roster-list">
              {characters.map((character) => <RosterCard key={character.id} character={character} active={character.id === editingId} onSelect={() => selectCharacter(character)} onDelete={() => void handleDelete(character)} />)}
            </div>
          )}
          <div className="roster-rule"><ShieldCheck size={16} /><span>Chỉ nhân vật đã xác nhận mới xuất hiện trong màn chọn và võ đài.</span></div>
        </aside>
        <div className="character-editor-panel">
          <div className="editor-topline"><div><span className="manager-kicker">{editingCharacter ? 'ĐANG CHỈNH SỬA' : 'TẠO NHÂN VẬT'}</span><h2>{editingCharacter ? editingCharacter.name : 'Thêm một chiến binh'}</h2></div>{editingCharacter && <span className="confirmed-badge"><Check size={13} /> ĐÃ XÁC NHẬN</span>}</div>
          <div className="editor-grid">
            <div className="preview-column">
              <div className="model-preview-card">
                {previewUrl && inspection?.valid ? (preview.slotId && preview.blob ? (
                  <PreviewBoundary onError={() => setModelStatus('Không thể hiển thị mô hình xem trước này.')}><AnimationPreviewCanvas preview={preview} onBindingChecked={handleBindingChecked} /></PreviewBoundary>
                ) : (
                  <PreviewBoundary onError={() => setModelStatus('Không thể hiển thị mô hình xem trước này.')}><CharacterModelPreview url={previewUrl} /></PreviewBoundary>
                )) : <div className="preview-placeholder"><FileBox size={32} /><strong>Chưa có mô hình 3D</strong><span>Tải GLB hoặc GLTF để xem toàn thân, xoay và phóng to.</span></div>}
                {isInspecting && <div className="preview-loading"><LoaderCircle size={17} /> Đang đọc mô hình...</div>}
              </div>
              <div className="preview-note"><Eye size={15} /><span>Xem trước là mô hình 3D thật. Ảnh đại diện không được dùng trong võ đài.</span></div>
            </div>
            <div className="editor-fields">
              <label className="manager-field"><span>Tên nhân vật</span><input value={name} onChange={(event) => setName(event.target.value)} placeholder="Ví dụ: Tiểu Nguyệt" /></label>
              <div className="upload-field"><span>Ảnh đại diện <small>PNG · JPG · WEBP</small></span><label className="avatar-upload"><div className="avatar-thumb">{avatarUrl ? <img src={avatarUrl} alt="Ảnh đại diện" /> : <ImagePlus size={20} />}</div><div><strong>{avatarBlob ? 'Đã chọn ảnh đại diện' : 'Chọn ảnh đại diện'}</strong><small>Chỉ dùng để hiển thị trong danh sách</small></div><input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleAvatarChange} /></label></div>
              <div className="upload-field"><span>Mô hình chiến đấu <small>GLB · GLTF</small></span><label className="model-file-upload"><Upload size={17} /><div><strong>{modelFile?.name ?? editingCharacter?.modelFileName ?? 'Tải mô hình 3D'}</strong><small>{modelFile ? 'Đã chọn file mới để kiểm tra' : 'Mô hình gốc không bị thay đổi'}</small></div><input type="file" accept=".glb,.gltf,model/gltf-binary,model/gltf+json" onChange={handleModelChange} /></label></div>
              <div className={`inspection-status ${inspection?.valid ? 'is-ready' : inspection?.error ? 'has-error' : ''}`}><div className="inspection-status-title">{inspection?.valid ? <Check size={16} /> : inspection?.error ? <AlertTriangle size={16} /> : <FileBox size={16} />}<strong>{modelStatus}</strong></div>{inspection?.valid && <div className="inspection-metrics"><span>Mesh <b>{inspection.meshCount}</b></span><span>Skeleton <b>{inspection.skeletonStatus === 'found' ? 'Có' : 'Chưa có'}</b></span><span>Animation <b>{inspection.animationCount}</b></span></div>}</div>
              {errorMessage && <div className="manager-message error"><AlertTriangle size={16} /> {errorMessage}</div>}
              {successMessage && <div className="manager-message success"><Check size={16} /> {successMessage}</div>}
              {!isSaving && !isInspecting && !inspection?.valid && <div className="confirm-blocked-hint"><AlertTriangle size={14} /> {activeModelBlob ? 'Chưa kiểm tra được mô hình — hãy tải lại file GLB/GLTF.' : 'Nút xác nhận mở ra sau khi tải mô hình GLB/GLTF hợp lệ ở trên.'}</div>}
              <button className="confirm-character-button" disabled={isSaving || isInspecting || !inspection?.valid || !activeModelBlob} onClick={() => void handleConfirm()}>{isSaving ? <><LoaderCircle size={18} /> ĐANG LƯU...</> : <><Save size={18} /> XÁC NHẬN NHÂN VẬT</>}</button>
              <p className="confirm-help">Nhân vật không cần có animation để xác nhận. Nếu thiếu Skeleton, nhân vật vẫn có thể đứng yên trong võ đài và sẽ được báo rõ.</p>
            </div>
          </div>
          {editingCharacter && editingCharacter.skeletonStatus === 'found' && (
            <div className="animation-manager-block">
              <div className="animation-manager-title"><span>QUẢN LÝ HOẠT ẢNH · 11 SLOT</span><b>{editingCharacter.name}</b></div>
              {bindingNotice && <div className="animation-binding-notice">{bindingNotice}</div>}
              <div className="animation-slot-grid">
                {animationSlots.map((slot) => {
                  const record = animationRecords.find((item) => item.slotId === slot.id) ?? null;
                  return (
                    <div key={slot.id} className={`animation-slot ${record ? 'filled' : ''} ${preview.slotId === slot.id ? 'previewing' : ''}`}>
                      <div className="animation-slot-head"><strong>{slot.label}</strong><span>{slot.hint}</span></div>
                      {record ? <small className="animation-slot-file" title={record.fileName}>{record.fileName}</small> : <small className="animation-slot-empty">Chưa có</small>}
                      <div className="animation-slot-actions">
                        <label className="animation-slot-upload">{record ? 'Thay' : 'Tải FBX/GLB'}<input type="file" accept=".glb,.gltf,.fbx" onChange={(event) => void handleSlotUpload(slot.id, event)} /></label>
                        {record && <button className="animation-slot-delete" onClick={() => void handleSlotDelete(slot.id)}><Trash2 size={13} /></button>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function RosterCard({ character, active, onSelect, onDelete }: { character: CharacterRecord; active: boolean; onSelect: () => void; onDelete: () => void }) {
  const avatarUrl = useObjectUrl(character.avatarBlob);
  return (
    <div className={`roster-card ${active ? 'active' : ''}`}>
      <button onClick={onSelect} className="roster-select" aria-label={`Chọn ${character.name}`}><div className="roster-avatar">{avatarUrl ? <img src={avatarUrl} alt={character.name} /> : <FileBox size={18} />}</div><div><strong>{character.name}</strong><span>{character.skeletonStatus === 'found' ? 'Có Skeleton' : 'Đứng yên an toàn'} · {character.animationCount} animation</span></div><Check size={16} className="roster-check" /></button>
      <button className="roster-delete" onClick={onDelete} aria-label={`Xóa ${character.name}`}><Trash2 size={15} /></button>
    </div>
  );
}

function CharacterModelPreview({ url }: { url: string }) {
  const gltf = useGLTF(url) as unknown as { scene: THREE.Group };
  const model = useMemo(() => cloneSkinned(gltf.scene) as THREE.Group, [gltf.scene]);
  const placement = useMemo(() => {
    const bounds = new THREE.Box3().setFromObject(model);
    const size = bounds.getSize(new THREE.Vector3());
    const scale = 2.7 / (Math.max(size.x, size.y, size.z) || 1);
    return { scale, y: -bounds.min.y * scale - 1.15 };
  }, [model]);
  return (
    <Canvas shadows camera={{ position: [3.4, 2.1, 4.2], fov: 38 }}>
      <color attach="background" args={['#30463e']} />
      <ambientLight intensity={1.1} color="#fff1dc" />
      <directionalLight castShadow position={[-3, 6, 4]} intensity={2.2} color="#ffe1af" />
      <mesh receiveShadow position={[0, -1.19, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[1.7, 48]} /><meshStandardMaterial color="#b39c75" roughness={0.88} /></mesh>
      <primitive object={model} position={[0, 0, 0]} scale={1} />
      <OrbitControls enablePan={false} minDistance={2.7} maxDistance={7} minPolarAngle={0.65} maxPolarAngle={1.5} target={[0, 0.35, 0]} />
    </Canvas>
  );
}

class PreviewBoundary extends Component<PreviewBoundaryProps, PreviewBoundaryState> {
  state: PreviewBoundaryState = { hasError: false };

  static getDerivedStateFromError(): PreviewBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(): void {
    this.props.onError();
  }

  render() {
    return this.state.hasError ? <div className="preview-placeholder"><X size={28} /><strong>Không thể hiển thị mô hình</strong><span>Hãy thử một file GLB hoặc GLTF khác.</span></div> : this.props.children;
  }
}
