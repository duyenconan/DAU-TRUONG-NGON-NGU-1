import { useCallback, useEffect, useRef, useState } from 'react';
import { ArenaScene } from '@/components/arena/ArenaScene';
import { CharacterManager } from '@/components/characters/CharacterManager';
import { listCharacters, type CharacterRecord } from '@/lib/characterStorage';
import { useObjectUrl } from '@/lib/useObjectUrl';
import { listAnimationsForCharacter, type AnimationRecord } from '@/lib/animationStorage';
import type { AnimationSlotId } from '@/lib/animationSlots';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  DoorOpen,
  FileBox,
  Home,
  Info,
  Languages,
  LockKeyhole,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Settings2,
  Sparkles,
  Swords,
  Target,
  Trophy,
  TimerOff,
  X,
} from 'lucide-react';

type Screen = 'home' | 'tutorial' | 'player' | 'npc' | 'language' | 'manager' | 'battle' | 'result';
type BattleAction = {
  id: number;
  attacker: 'player' | 'npc';
  attackerSlot: AnimationSlotId | null;
  defenderSlot: AnimationSlotId | null;
};

type Question = {
  chinese: string;
  pinyin: string;
  meaning: string;
  options: string[];
  correctIndex: number;
};

const villageImage = '/越南乡村庭院与荷塘晨光.png';
const characterImage = '/Thiet_ke_nhan_vat_Tieu_Nguyet_ao_dai_trang.png';

const questionBank: Question[] = [
  { chinese: '你好', pinyin: 'nǐ hǎo', meaning: 'Xin chào', options: ['Tạm biệt', 'Xin chào', 'Cảm ơn', 'Xin lỗi'], correctIndex: 1 },
  { chinese: '谢谢', pinyin: 'xièxie', meaning: 'Cảm ơn', options: ['Không sao', 'Xin lỗi', 'Cảm ơn', 'Xin chào'], correctIndex: 2 },
  { chinese: '再见', pinyin: 'zàijiàn', meaning: 'Tạm biệt', options: ['Tạm biệt', 'Bạn bè', 'Buổi sáng', 'Xin mời'], correctIndex: 0 },
  { chinese: '对不起', pinyin: 'duìbuqǐ', meaning: 'Xin lỗi', options: ['Đúng rồi', 'Xin lỗi', 'Không có gì', 'Tạm biệt'], correctIndex: 1 },
  { chinese: '没关系', pinyin: 'méi guānxi', meaning: 'Không sao', options: ['Không sao', 'Rất vui', 'Xin chào', 'Tạm biệt'], correctIndex: 0 },
  { chinese: '老师', pinyin: 'lǎoshī', meaning: 'Giáo viên', options: ['Học sinh', 'Bác sĩ', 'Giáo viên', 'Bạn bè'], correctIndex: 2 },
  { chinese: '学生', pinyin: 'xuésheng', meaning: 'Học sinh', options: ['Giáo viên', 'Học sinh', 'Gia đình', 'Bạn bè'], correctIndex: 1 },
  { chinese: '朋友', pinyin: 'péngyou', meaning: 'Bạn bè', options: ['Bạn bè', 'Cha mẹ', 'Anh trai', 'Giáo viên'], correctIndex: 0 },
  { chinese: '家', pinyin: 'jiā', meaning: 'Nhà / gia đình', options: ['Trường học', 'Nhà / gia đình', 'Nước', 'Sách'], correctIndex: 1 },
  { chinese: '水', pinyin: 'shuǐ', meaning: 'Nước', options: ['Cơm', 'Trà', 'Nước', 'Rượu'], correctIndex: 2 },
  { chinese: '茶', pinyin: 'chá', meaning: 'Trà', options: ['Trà', 'Nước', 'Cà phê', 'Sữa'], correctIndex: 0 },
  { chinese: '书', pinyin: 'shū', meaning: 'Sách', options: ['Bút', 'Bàn', 'Sách', 'Ghế'], correctIndex: 2 },
  { chinese: '大', pinyin: 'dà', meaning: 'To, lớn', options: ['Nhỏ', 'Cao', 'To, lớn', 'Dài'], correctIndex: 2 },
  { chinese: '小', pinyin: 'xiǎo', meaning: 'Nhỏ', options: ['To', 'Nhỏ', 'Nhanh', 'Chậm'], correctIndex: 1 },
  { chinese: '好', pinyin: 'hǎo', meaning: 'Tốt, khỏe', options: ['Xấu', 'Mới', 'Tốt, khỏe', 'Cũ'], correctIndex: 2 },
  { chinese: '吃', pinyin: 'chī', meaning: 'Ăn', options: ['Uống', 'Ăn', 'Ngủ', 'Đi'], correctIndex: 1 },
  { chinese: '看', pinyin: 'kàn', meaning: 'Nhìn, xem', options: ['Nghe', 'Nói', 'Nhìn, xem', 'Viết'], correctIndex: 2 },
  { chinese: '今天', pinyin: 'jīntiān', meaning: 'Hôm nay', options: ['Ngày mai', 'Hôm qua', 'Hôm nay', 'Buổi tối'], correctIndex: 2 },
  { chinese: '一', pinyin: 'yī', meaning: 'Số một', options: ['Số một', 'Số hai', 'Số ba', 'Số mười'], correctIndex: 0 },
  { chinese: '爱', pinyin: 'ài', meaning: 'Yêu, yêu thích', options: ['Ghét', 'Yêu, yêu thích', 'Biết', 'Muốn'], correctIndex: 1 },
];

function shuffleQuestions(): Question[] {
  return [...questionBank].sort(() => Math.random() - 0.5);
}

function preferredAnimationSlot(records: AnimationRecord[], choices: AnimationSlotId[], sequence = 0): AnimationSlotId | null {
  const available = choices.filter((slotId) => records.some((record) => record.slotId === slotId && record.status === 'ready'));
  return available.length > 0 ? available[sequence % available.length] : null;
}

function App() {
  const [screen, setScreen] = useState<Screen>('home');
  const [questions, setQuestions] = useState<Question[]>(shuffleQuestions);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [playerHp, setPlayerHp] = useState(100);
  const [npcHp, setNpcHp] = useState(100);
  const [score, setScore] = useState(0);
  const [answeredIndex, setAnsweredIndex] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<'correct' | 'wrong' | 'timeout' | null>(null);
  const [battleOver, setBattleOver] = useState(false);
  const [paused, setPaused] = useState(false);
  const [battleAction, setBattleAction] = useState<BattleAction | null>(null);
  const battleActionRef = useRef(0);
  const [battleSession, setBattleSession] = useState(0);
  const battleSessionRef = useRef(0);
  const [characters, setCharacters] = useState<CharacterRecord[]>([]);
  const [playerAnimations, setPlayerAnimations] = useState<AnimationRecord[]>([]);
  const [npcAnimations, setNpcAnimations] = useState<AnimationRecord[]>([]);
  const [animationsLoadedFor, setAnimationsLoadedFor] = useState<{ player: string | null; npc: string | null }>({ player: null, npc: null });
  const [playerCharacterId, setPlayerCharacterId] = useState<string | null>(null);
  const [npcCharacterId, setNpcCharacterId] = useState<string | null>(null);
  const [managerReturnScreen, setManagerReturnScreen] = useState<'player' | 'npc'>('player');
  const currentQuestion = questions[questionIndex] ?? questionBank[0];
  const selectedPlayerCharacter = characters.find((character) => character.id === playerCharacterId) ?? null;
  const selectedNpcCharacter = characters.find((character) => character.id === npcCharacterId) ?? null;
  const playerModelUrl = useObjectUrl(selectedPlayerCharacter?.modelBlob);
  const npcModelUrl = useObjectUrl(selectedNpcCharacter?.modelBlob);
  const battleAssetsReady = animationsLoadedFor.player === playerCharacterId
    && animationsLoadedFor.npc === npcCharacterId
    && (!selectedPlayerCharacter?.modelBlob || Boolean(playerModelUrl))
    && (!selectedNpcCharacter?.modelBlob || Boolean(npcModelUrl));

  useEffect(() => {
    let active = true;
    setAnimationsLoadedFor({ player: null, npc: null });
    const loadSelectedAnimations = async () => {
      try {
        const [playerRecords, npcRecords] = await Promise.all([
          playerCharacterId ? listAnimationsForCharacter(playerCharacterId) : Promise.resolve([]),
          npcCharacterId ? listAnimationsForCharacter(npcCharacterId) : Promise.resolve([]),
        ]);
        if (!active) return;
        setPlayerAnimations(playerRecords);
        setNpcAnimations(npcRecords);
        setAnimationsLoadedFor({ player: playerCharacterId, npc: npcCharacterId });
      } catch {
        if (!active) return;
        setPlayerAnimations([]);
        setNpcAnimations([]);
        setAnimationsLoadedFor({ player: playerCharacterId, npc: npcCharacterId });
      }
    };
    void loadSelectedAnimations();
    return () => { active = false; };
  }, [playerCharacterId, npcCharacterId]);

  useEffect(() => {
    let active = true;
    void listCharacters().then((savedCharacters) => {
      if (!active) return;
      setCharacters(savedCharacters);
      if (savedCharacters.length > 0) {
        setPlayerCharacterId((current) => current ?? savedCharacters[0].id);
        setNpcCharacterId((current) => current ?? savedCharacters[0].id);
      }
    });
    return () => { active = false; };
  }, []);

  const openCharacterManager = (returnScreen: 'player' | 'npc') => {
    setManagerReturnScreen(returnScreen);
    setScreen('manager');
  };

  const startBattle = () => {
    setQuestions(shuffleQuestions());
    setQuestionIndex(0);
    setPlayerHp(100);
    setNpcHp(100);
    setScore(0);
    setAnsweredIndex(null);
    setFeedback(null);
    setBattleOver(false);
    setPaused(false);
    setBattleAction(null);
    battleSessionRef.current += 1;
    setBattleSession((session) => session + 1);
    setScreen('battle');
  };

  const finishBattle = useCallback((finalPlayerHp: number, finalNpcHp: number, finalScore: number) => {
    setBattleOver(true);
    setPaused(false);
    setPlayerHp(finalPlayerHp);
    setNpcHp(finalNpcHp);
    setScore(finalScore);
    setScreen('result');
  }, []);

  return (
    <main className="game-shell">
      {screen === 'home' && <HomeScreen onStart={() => setScreen('tutorial')} />}
      {screen === 'tutorial' && <TutorialScreen onContinue={() => setScreen('player')} />}
      {screen === 'player' && <CharacterScreen type="player" characters={characters} selectedCharacterId={playerCharacterId} onSelect={setPlayerCharacterId} onManage={() => openCharacterManager('player')} onBack={() => setScreen('tutorial')} onContinue={() => setScreen('npc')} />}
      {screen === 'npc' && <CharacterScreen type="npc" characters={characters} selectedCharacterId={npcCharacterId} onSelect={setNpcCharacterId} onManage={() => openCharacterManager('npc')} onBack={() => setScreen('player')} onContinue={() => setScreen('language')} />}
      {screen === 'language' && <LanguageScreen onBack={() => setScreen('npc')} onStart={startBattle} />}
      {screen === 'manager' && <CharacterManager characters={characters} onCharactersChanged={setCharacters} onBack={() => setScreen(managerReturnScreen)} />}
      {screen === 'battle' && (
        <BattleScreen
          key={battleSession}
          assetsReady={battleAssetsReady}
          question={currentQuestion}
          questionNumber={questionIndex + 1}
          totalQuestions={questions.length}
          playerHp={playerHp}
          npcHp={npcHp}
          score={score}
          answeredIndex={answeredIndex}
          feedback={feedback}
          battleOver={battleOver}
          paused={paused}
          onTogglePause={() => setPaused((value) => !value)}
          onRestart={startBattle}
          onBackHome={() => {
            battleSessionRef.current += 1;
            setPaused(false);
            setBattleAction(null);
            setBattleOver(false);
            setScreen('home');
          }}
          battleAction={battleAction}
          playerAnimations={playerAnimations}
          npcAnimations={npcAnimations}
          onAnswer={(optionIndex) => {
            if (answeredIndex !== null || battleOver || paused) return;
            const isCorrect = optionIndex === currentQuestion.correctIndex;
            const nextScore = isCorrect ? score + 10 : score;
            const nextNpcHp = Math.max(0, isCorrect ? npcHp - 10 : npcHp);
            const nextPlayerHp = isCorrect ? playerHp : Math.max(0, playerHp - 10);
            setAnsweredIndex(optionIndex);
            setFeedback(isCorrect ? 'correct' : 'wrong');
            battleActionRef.current += 1;
            setBattleAction({
              id: battleActionRef.current,
              attacker: isCorrect ? 'player' : 'npc',
              attackerSlot: isCorrect
                ? preferredAnimationSlot(playerAnimations, ['punch', 'kick'], battleActionRef.current)
                : preferredAnimationSlot(npcAnimations, ['punch', 'kick'], battleActionRef.current),
              defenderSlot: isCorrect
                ? preferredAnimationSlot(npcAnimations, ['hit', 'block'])
                : preferredAnimationSlot(playerAnimations, ['hit', 'block']),
            });
            setScore(nextScore);
            const session = battleSessionRef.current;
            // Apply damage when the arena punch or kick connects with the defender, not at answer selection.
            window.setTimeout(() => {
              if (session !== battleSessionRef.current) return;
              if (isCorrect) setNpcHp(nextNpcHp);
              else setPlayerHp(nextPlayerHp);
            }, 820);
            window.setTimeout(() => {
              if (session !== battleSessionRef.current) return;
              if (nextNpcHp <= 0 || nextPlayerHp <= 0 || questionIndex + 1 >= questions.length) {
                finishBattle(nextPlayerHp, nextNpcHp, nextScore);
                return;
              }
              setQuestionIndex((index) => index + 1);
              setAnsweredIndex(null);
              setFeedback(null);
            }, 1850);
          }}
          onTimeout={() => {
            if (answeredIndex !== null || battleOver || paused) return;
            const nextPlayerHp = Math.max(0, playerHp - 10);
            setAnsweredIndex(-1);
            setFeedback('timeout');
            battleActionRef.current += 1;
            setBattleAction({
              id: battleActionRef.current,
              attacker: 'npc',
              attackerSlot: preferredAnimationSlot(npcAnimations, ['punch', 'kick'], battleActionRef.current),
              defenderSlot: preferredAnimationSlot(playerAnimations, ['hit', 'block']),
            });
            const session = battleSessionRef.current;
            // Timeout counterattack damage lands when the punch or kick connects.
            window.setTimeout(() => {
              if (session !== battleSessionRef.current) return;
              setPlayerHp(nextPlayerHp);
            }, 820);
            window.setTimeout(() => {
              if (session !== battleSessionRef.current) return;
              if (nextPlayerHp <= 0 || questionIndex + 1 >= questions.length) {
                finishBattle(nextPlayerHp, npcHp, score);
                return;
              }
              setQuestionIndex((index) => index + 1);
              setAnsweredIndex(null);
              setFeedback(null);
            }, 1850);
          }}
          playerModelUrl={playerModelUrl}
          npcModelUrl={npcModelUrl}
          playerCharacterName={selectedPlayerCharacter?.name ?? 'Mẫu 3D Giai đoạn A'}
          npcCharacterName={selectedNpcCharacter?.name ?? 'Mẫu 3D Giai đoạn A'}
        />
      )}
      {screen === 'result' && (
        <ResultScreen won={npcHp <= 0} score={score} onPlayAgain={startBattle} />
      )}
    </main>
  );
}

type HomeScreenProps = { onStart: () => void };

function HomeScreen({ onStart }: HomeScreenProps) {
  return (
    <section className="home-screen" style={{ backgroundImage: `url("${villageImage}")` }}>
      <div className="scene-wash" />
      <header className="brand-mark">
        <div className="brand-seal"><Swords size={21} /></div>
        <span>VÂN NAM · 01</span>
      </header>
      <div className="home-copy">
        <p className="eyebrow"><span className="eyebrow-line" /> Học tiếng Trung qua chiến đấu</p>
        <h1>Đấu trường<br /><em>ngôn ngữ</em></h1>
        <p className="home-description">Bước qua cổng làng, rèn từ vựng và bảo vệ ngôi làng bằng trí nhớ của bạn.</p>
        <button className="primary-button home-start" onClick={onStart}>
          <span>Bắt đầu hành trình</span><ArrowRight size={18} />
        </button>
      </div>
      <button className="village-gate" onClick={onStart} aria-label="Mở cổng Đấu trường ngôn ngữ">
        <div className="gate-sign">ĐẤU TRƯỜNG<br /><strong>NGÔN NGỮ</strong></div>
        <div className="gate-arch"><DoorOpen size={30} /><span>Mở cổng</span></div>
      </button>
      <div className="home-caption">
        <span>Thung lũng Hoa Sen</span><span className="caption-dot" /><span>Một buổi sớm thanh bình</span>
      </div>
      <div className="scroll-note"><span>Khám phá</span><div className="scroll-line" /></div>
    </section>
  );
}

function TutorialScreen({ onContinue }: { onContinue: () => void }) {
  const rules = [
    ['10 giây', 'Mỗi câu hỏi có một khoảng thời gian giới hạn để trả lời.'],
    ['Đáp đúng', 'Gây 10 sát thương lên NPC và tiếp tục thử thách.'],
    ['Đáp sai', 'Không gây sát thương. Hết giờ cũng được tính là sai.'],
    ['Phản công', 'NPC sẽ tự động trả lời đúng sau mỗi 10 giây và tấn công bạn.'],
  ];
  return (
    <section className="dark-screen tutorial-screen">
      <div className="ambient-orb orb-one" /><div className="ambient-orb orb-two" />
      <TopNav step="01 / 05" title="Luật chơi" onBack={() => undefined} />
      <div className="tutorial-layout">
        <div className="tutorial-intro">
          <div className="section-icon"><BookOpen size={22} /></div>
          <p className="eyebrow warm">Trước khi xuất trận</p>
          <h2>Trí nhớ là<br /><em>vũ khí của bạn.</em></h2>
          <p>Hãy học cách vận hành trận đấu trước khi bước vào sân. Mỗi câu trả lời đúng sẽ đưa bạn đến gần chiến thắng hơn.</p>
        </div>
        <div className="rules-card">
          <div className="card-heading"><span>Quy tắc trận đấu</span><span className="rule-count">4 điều</span></div>
          {rules.map(([title, description], index) => (
            <div className="rule-row" key={title}>
              <span className="rule-number">0{index + 1}</span>
              <div><strong>{title}</strong><p>{description}</p></div>
            </div>
          ))}
          <div className="rules-footer"><Shield size={17} /><span>Hạ HP của NPC về 0 để giành chiến thắng.</span></div>
        </div>
      </div>
      <div className="screen-footer"><span>ĐẤU TRƯỜNG NGÔN NGỮ</span><button className="primary-button" onClick={onContinue}>Tôi đã hiểu, tiếp tục <ArrowRight size={17} /></button></div>
    </section>
  );
}

type CharacterScreenProps = {
  type: 'player' | 'npc';
  characters: CharacterRecord[];
  selectedCharacterId: string | null;
  onSelect: (characterId: string) => void;
  onManage: () => void;
  onBack: () => void;
  onContinue: () => void;
};

function CharacterScreen({ type, characters, selectedCharacterId, onSelect, onManage, onBack, onContinue }: CharacterScreenProps) {
  const isPlayer = type === 'player';
  const canContinue = Boolean(selectedCharacterId && characters.some((character) => character.id === selectedCharacterId));
  return (
    <section className="selection-screen">
      <div className="selection-bg" />
      <TopNav step={isPlayer ? '02 / 05' : '03 / 05'} title={isPlayer ? 'Chọn người chiến đấu' : 'Chọn đối thủ'} onBack={onBack} />
      <div className="selection-content">
        <div className="selection-copy">
          <p className="eyebrow warm">{isPlayer ? 'Nhân vật của bạn' : 'Kẻ canh giữ cổng làng'}</p>
          <h2>{isPlayer ? 'Ai sẽ mang tri thức\nra trận?' : 'Gặp gỡ\nđối thủ đầu tiên.'}</h2>
          <p>{isPlayer ? 'Chọn một chiến binh đã xác nhận để bắt đầu hành trình chinh phục tiếng Trung.' : 'Mỗi đối thủ là một cơ hội để bạn củng cố những từ vựng vừa học.'}</p>
          <div className="character-roster-select">
            {characters.length === 0 ? <div className="character-selection-empty"><FileBox size={20} /><span>Chưa có nhân vật đã xác nhận.</span></div> : characters.map((character) => <CharacterOption key={character.id} character={character} selected={character.id === selectedCharacterId} onSelect={() => onSelect(character.id)} />)}
          </div>
          <button className="manager-open-button" onClick={onManage}><Settings2 size={16} /> Quản lý nhân vật</button>
          <button className="primary-button selection-continue" disabled={!canContinue} onClick={onContinue}>{canContinue ? (isPlayer ? 'Chọn nhân vật này' : 'Chọn đối thủ này') : 'Cần xác nhận nhân vật'} <ArrowRight size={17} /></button>
        </div>
        <div className="hero-character">
          <div className="character-glow" />
          <img src={characterImage} alt="Tiểu Nguyệt trong tà áo dài trắng" />
          <div className="character-tag"><Sparkles size={14} /><span>Tiểu Nguyệt</span><small>Áo dài trắng · Mẫu thiết kế</small></div>
        </div>
      </div>
      <div className="selection-progress"><span className="active" /><span className={isPlayer ? '' : 'active'} /><span /><span /><span /></div>
    </section>
  );
}

function CharacterOption({ character, selected, onSelect }: { character: CharacterRecord; selected: boolean; onSelect: () => void }) {
  const avatarUrl = useObjectUrl(character.avatarBlob);
  return <button className={`character-option ${selected ? 'selected' : ''}`} onClick={onSelect}><div className="selection-check">{selected && <Check size={14} />}</div><div className="mini-portrait">{avatarUrl ? <img src={avatarUrl} alt={character.name} /> : <FileBox size={19} />}</div><div><strong>{character.name}</strong><span>{character.skeletonStatus === 'found' ? 'Có Skeleton' : 'Đứng yên an toàn'} · Đã xác nhận</span></div><ChevronRight size={19} className="selector-arrow" /></button>;
}

function LanguageScreen({ onBack, onStart }: { onBack: () => void; onStart: () => void }) {
  return (
    <section className="dark-screen language-screen">
      <TopNav step="04 / 05" title="Thiết lập trận đấu" onBack={onBack} />
      <div className="language-content">
        <div className="language-copy"><div className="section-icon"><Languages size={23} /></div><p className="eyebrow warm">Sẵn sàng chưa?</p><h2>Ngôn ngữ của<br /><em>tri thức mới.</em></h2><p>Bạn sẽ học từ vựng tiếng Trung qua những câu hỏi ngắn, dễ nhớ và đầy thử thách.</p></div>
        <div className="language-card">
          <div className="language-card-title"><span>Cấu hình ngôn ngữ</span><LockKeyhole size={16} /></div>
          <div className="language-field"><span>Ngôn ngữ giao diện</span><strong>Tiếng Việt</strong><Check size={17} /></div>
          <div className="language-field"><span>Ngôn ngữ học</span><strong>中文 <small>Tiếng Trung</small></strong><Check size={17} /></div>
          <div className="language-field"><span>Giải thích câu hỏi</span><strong>Tiếng Việt</strong><Check size={17} /></div>
          <div className="language-tip"><Info size={17} /><span>Tất cả câu hỏi đều có pinyin và nghĩa tiếng Việt đi kèm.</span></div>
          <button className="primary-button language-start" onClick={onStart}>Vào đấu trường <Swords size={17} /></button>
        </div>
      </div>
      <div className="language-motif"><span>中</span><span>文</span><span>学</span></div>
    </section>
  );
}

type BattleScreenProps = {
  assetsReady: boolean;
  question: Question;
  questionNumber: number;
  totalQuestions: number;
  playerHp: number;
  npcHp: number;
  score: number;
  answeredIndex: number | null;
  feedback: 'correct' | 'wrong' | 'timeout' | null;
  battleOver: boolean;
  paused: boolean;
  onTogglePause: () => void;
  onRestart: () => void;
  onBackHome: () => void;
  battleAction: BattleAction | null;
  playerAnimations: AnimationRecord[];
  npcAnimations: AnimationRecord[];
  onAnswer: (optionIndex: number) => void;
  onTimeout: () => void;
  playerModelUrl: string | null;
  npcModelUrl: string | null;
  playerCharacterName: string;
  npcCharacterName: string;
};

const roundSeconds = 10;

function BattleScreen({ assetsReady, question, questionNumber, totalQuestions, playerHp, npcHp, score, answeredIndex, feedback, battleOver, paused, onTogglePause, onRestart, onBackHome, battleAction, playerAnimations, npcAnimations, onAnswer, onTimeout, playerModelUrl, npcModelUrl, playerCharacterName, npcCharacterName }: BattleScreenProps) {
  const [modelStatus, setModelStatus] = useState('Mô hình đã chọn sẽ xuất hiện nguyên trạng trong võ đài.');
  const handleModelStatus = useCallback((status: string) => setModelStatus(status), []);
  const [timeLeft, setTimeLeft] = useState(roundSeconds);
  const [introComplete, setIntroComplete] = useState(false);
  const [showRestartConfirm, setShowRestartConfirm] = useState(false);
  const [showHomeConfirm, setShowHomeConfirm] = useState(false);

  useEffect(() => {
    setTimeLeft(roundSeconds);
  }, [questionNumber]);

  useEffect(() => {
    if (!assetsReady || !introComplete || battleOver || paused || showRestartConfirm || answeredIndex !== null) return;
    const interval = window.setInterval(() => {
      setTimeLeft((seconds) => {
        if (seconds <= 1) {
          window.clearInterval(interval);
          return 0;
        }
        return seconds - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [assetsReady, introComplete, battleOver, paused, showRestartConfirm, answeredIndex, questionNumber]);

  useEffect(() => {
    if (!assetsReady || !introComplete || battleOver || paused || showRestartConfirm || answeredIndex !== null || timeLeft > 0) return;
    onTimeout();
  }, [assetsReady, introComplete, battleOver, paused, showRestartConfirm, answeredIndex, timeLeft, onTimeout]);

  const timerUrgent = timeLeft <= 3;
  const isAnswered = answeredIndex !== null;

  return (
    <section className="battle-3d-screen">
      {assetsReady ? (
        <ArenaScene playerModelUrl={playerModelUrl} npcModelUrl={npcModelUrl} onModelStatus={handleModelStatus} onIntroComplete={() => setIntroComplete(true)} paused={paused} battleAction={battleAction} playerAnimations={playerAnimations} npcAnimations={npcAnimations} />
      ) : (
        <div className="arena-assets-loading">ĐANG CHUẨN BỊ VÕ SĨ...</div>
      )}
      <div className="arena-vignette" />
      <header className="battle-header arena-header">
        <div className="battle-brand"><div className="brand-seal small"><Swords size={17} /></div><span>ĐẤU TRƯỜNG <b>NGÔN NGỮ</b></span></div>
        <div className="round-pill"><span className="live-dot" /> VÕ ĐÀI 3D <span className="round-divider" /> GIAI ĐOẠN 01</div>
        <div className="arena-header-right">
          <div className="score-pill"><Target size={16} /> <strong>{String(score).padStart(3, '0')}</strong><span>ĐIỂM</span></div>
          <div className="arena-battle-actions">
            <button
              className="arena-action-button"
              onClick={onTogglePause}
              disabled={isAnswered || battleOver || showRestartConfirm || showHomeConfirm}
              aria-label={paused ? 'Tiếp tục trận đấu' : 'Tạm dừng trận đấu'}
              title={isAnswered ? 'Đợi câu trả lời được xử lý xong' : undefined}
            >
              {paused ? <Play size={15} /> : <Pause size={15} />}
              <span>{paused ? 'Tiếp tục' : 'Tạm dừng'}</span>
            </button>
            <button
              className="arena-action-button home"
              onClick={() => setShowHomeConfirm(true)}
              aria-label="Về màn hình đầu tiên"
              title="Về màn hình đầu tiên"
            >
              <Home size={15} />
              <span>Trang đầu</span>
            </button>
            <button
              className="arena-action-button restart"
              onClick={() => setShowRestartConfirm(true)}
              disabled={showHomeConfirm}
              aria-label="Chơi lại từ đầu"
              title="Chơi lại từ đầu"
            >
              <RotateCcw size={15} />
              <span>Chơi lại</span>
            </button>
          </div>
        </div>
      </header>
      <div className="arena-fighter-hud arena-player-hud"><span>CHIẾN BINH</span><strong>{playerCharacterName}</strong><div className="arena-hp-track"><i style={{ width: `${playerHp}%` }} /></div><small>HP {playerHp} / 100</small></div>
      <div className="arena-fighter-hud arena-npc-hud"><span>ĐỐI THỦ</span><strong>{npcCharacterName}</strong><div className="arena-hp-track npc"><i style={{ width: `${npcHp}%` }} /></div><small>HP {npcHp} / 100</small></div>
      <div className="arena-stage-badge"><span>GIAI ĐOẠN 1</span><strong>Không gian võ đài</strong><small>Hai mô hình 3D đang đứng đối diện</small></div>
      <aside className="arena-model-panel">
        <div className="arena-panel-title"><span>NHÂN VẬT TRONG VÕ ĐÀI</span><Shield size={15} /></div>
        <p>{modelStatus}</p>
        <div className="arena-selected-model"><span>Người chơi</span><strong>{playerCharacterName}</strong><small>{playerModelUrl ? 'Mô hình GLB/GLTF đã xác nhận' : 'Đang dùng mẫu 3D Giai đoạn A'}</small></div>
        <div className="arena-selected-model"><span>Đối thủ</span><strong>{npcCharacterName}</strong><small>{npcModelUrl ? 'Mô hình GLB/GLTF đã xác nhận' : 'Đang dùng mẫu 3D Giai đoạn A'}</small></div>
        <small className="model-help">Muốn thay mô hình, quay lại mục Quản lý nhân vật để xác nhận tài nguyên mới.</small>
      </aside>
      <div className="arena-question-panel">
        <div className="arena-question-label">
          <span>CÂU {String(questionNumber).padStart(2, '0')} / {String(totalQuestions).padStart(2, '0')}</span>
          <span className={`question-timer ${timerUrgent && !isAnswered ? 'urgent' : ''}`}><b>{String(timeLeft).padStart(2, '0')}s</b></span>
        </div>
        <strong>{question.chinese}</strong><em>{question.pinyin}</em>
        <div className="arena-answer-grid">
          {question.options.map((option, index) => {
            const isCorrectOption = index === question.correctIndex;
            const isChosen = answeredIndex === index;
            const stateClass = isAnswered
              ? isCorrectOption
                ? 'answer-correct'
                : isChosen
                  ? 'answer-wrong'
                  : 'answer-muted'
              : '';
            return (
              <button
                key={option}
                className={`answer-button ${stateClass}`}
                disabled={isAnswered || battleOver || paused}
                onClick={() => onAnswer(index)}
              >
                <span>{String.fromCharCode(65 + index)}</span>
                {option}
                {isAnswered && isCorrectOption && <Check size={15} />}
                {isAnswered && isChosen && !isCorrectOption && <X size={15} />}
              </button>
            );
          })}
        </div>
        {feedback === 'correct' && <div className="battle-feedback feedback-correct"><span className="feedback-icon"><Check size={16} /></span><strong>CHÍNH XÁC! NPC MẤT 10 HP</strong></div>}
        {feedback === 'wrong' && <div className="battle-feedback feedback-incorrect"><span className="feedback-icon"><X size={16} /></span><strong>SAI RỒI! BẠN MẤT 10 HP</strong></div>}
        {feedback === 'timeout' && <div className="battle-feedback feedback-timeout"><span className="feedback-icon"><TimerOff size={16} /></span><strong>HẾT GIỜ! BẠN MẤT 10 HP</strong></div>}
      </div>
      <div className="arena-controls-hint"><span>Kéo để xoay góc nhìn</span><span>Cuộn để phóng to / thu nhỏ</span></div>
      {paused && (
        <div className="arena-overlay" role="dialog" aria-modal="true" aria-labelledby="pause-title">
          <div className="arena-dialog">
            <p className="eyebrow warm">TẠM NGHỈ</p>
            <h2 id="pause-title">Trận đấu đang<br /><em>tạm dừng.</em></h2>
            <p>Thời gian câu hỏi được giữ nguyên. Bạn có thể tiếp tục khi sẵn sàng.</p>
            <div className="arena-dialog-actions">
              <button className="primary-button" onClick={onTogglePause}><Play size={16} /> Tiếp tục trận đấu</button>
              <button className="arena-secondary-button" onClick={() => setShowRestartConfirm(true)}><RotateCcw size={15} /> Chơi lại từ đầu</button>
            </div>
          </div>
        </div>
      )}
      {showHomeConfirm && (
        <div className="arena-overlay" role="dialog" aria-modal="true" aria-labelledby="home-title">
          <div className="arena-dialog">
            <p className="eyebrow warm">QUAY VỀ BAN ĐẦU</p>
            <h2 id="home-title">Về màn hình<br /><em>đầu tiên?</em></h2>
            <p>Trận đấu hiện tại sẽ kết thúc. Nhân vật đã tạo và lưu vẫn được giữ nguyên.</p>
            <div className="arena-dialog-actions">
              <button className="primary-button" onClick={onBackHome}><Home size={16} /> Về màn hình đầu tiên</button>
              <button className="arena-secondary-button" onClick={() => setShowHomeConfirm(false)}><X size={15} /> Ở lại trận đấu</button>
            </div>
          </div>
        </div>
      )}
      {showRestartConfirm && (
        <div className="arena-overlay" role="dialog" aria-modal="true" aria-labelledby="restart-title">
          <div className="arena-dialog">
            <p className="eyebrow warm">BẮT ĐẦU LẠI</p>
            <h2 id="restart-title">Chơi lại từ<br /><em>đầu trận?</em></h2>
            <p>HP, điểm số và câu hỏi sẽ được đặt lại. Nhân vật đã chọn vẫn được giữ nguyên.</p>
            <div className="arena-dialog-actions">
              <button className="primary-button" onClick={onRestart}><RotateCcw size={16} /> Xác nhận chơi lại</button>
              <button className="arena-secondary-button" onClick={() => setShowRestartConfirm(false)}><X size={15} /> Tiếp tục trận hiện tại</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}


function ResultScreen({ won, score, onPlayAgain }: { won: boolean; score: number; onPlayAgain: () => void }) {
  return (
    <section className={`result-screen ${won ? 'result-win' : 'result-lose'}`} style={{ backgroundImage: `url("${villageImage}")` }}>
      <div className="result-overlay" />
      <div className="result-card">
        <div className="result-icon">{won ? <Trophy size={34} /> : <Shield size={34} />}</div>
        <p className="eyebrow warm">{won ? 'Chiến thắng vang dội' : 'Trận đấu kết thúc'}</p>
        <h2>{won ? <>Ngôi làng được<br /><em>bảo vệ!</em></> : <>Hãy luyện tập<br /><em>thêm một chút.</em></>}</h2>
        <p>{won ? 'Mỗi từ vựng là một bước tiến. Bạn đã chứng minh trí nhớ của mình.' : 'Đừng nản lòng. Mỗi lần thử lại là một lần bạn ghi nhớ thêm.'}</p>
        <div className="result-score"><span>ĐIỂM SỐ</span><strong>{String(score).padStart(3, '0')}</strong></div>
        <button className="primary-button" onClick={onPlayAgain}><RotateCcw size={17} /> Chơi lại từ đầu</button>
      </div>
    </section>
  );
}

function TopNav({ step, title, onBack }: { step: string; title: string; onBack: () => void }) {
  return <header className="top-nav"><button className="back-button" onClick={onBack}><ArrowLeft size={17} /> Quay lại</button><div className="step-label"><span>{step}</span><b>{title}</b></div><div className="top-nav-logo">ĐẤU TRƯỜNG <em>NGÔN NGỮ</em></div></header>;
}

export default App;
