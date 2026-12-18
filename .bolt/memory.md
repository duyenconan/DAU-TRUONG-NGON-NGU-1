# Project memory

## Product intent & audience

- "ĐẤU TRƯỜNG NGÔN NGỮ": Vietnamese-language game teaching beginner Chinese vocabulary via turn-based combat on a real 3D fighting stage (Three.js + R3F + Drei). All UI copy in Vietnamese.
- User supplies their own assets: stage backdrop image (`越南古村武术祭坛晨曦 copy.png`), GLB/GLTF character models, per-animation files (Mixamo or similar). PNG/JPG allowed only as avatars, never as fighting characters.
- End goal: upload model → confirm character → upload/test/confirm animations → play a real 3D match fused with Chinese–Vietnamese quizzes.
- Hard constraints: no 2D images in the arena as characters; damage only on valid collision events (never on button press); no fake buttons; no skipping phases; if token-limited, finish current phase to a stable state and report what's missing.
- Asset persistence must use IndexedDB, not temp file paths; saved characters/animations survive reload.
- Scope discipline preferred: report a change plan before editing; never claim unimplemented features (e.g., animations) as done.

## Brand personality & voice

- Vietnamese ancient-village martial-arts folklore tone; cinematic, mystical ("huyền ảo"), high-quality 3D, friendly, no blood/gore.
- Honest status reporting: never claim success for unverified functionality; compatibility errors must state causes.

## Visual design & UX direction

- Stage uses the user's backdrop image as full backdrop; stone arena floor kept; characters remain true 3D. OrbitControls rotate/zoom retained.
- Character placement: player left, NPC right, facing each other, full bodies visible, feet on floor, fighting distance.
- HUD: names, HP bars, score, question (Hán tự, pinyin, 4 answers, 10s countdown), skill buttons, right/wrong notices, skill VFX — never occluding the 3D stage; responsive desktop + mobile.
- Character manager: roster list left (view/select/delete with confirmation), editor panel right (name, avatar, GLB/GLTF upload, 3D preview with orbit/zoom), large "XÁC NHẬN NHÂN VẬT" button; "QUẢN LÝ HOẠT ẢNH" panel with 11 slots appears after confirm. Continue locked with hint when no confirmed character.
- Interactive quiz panel: countdown turns red and blinks at ≤3s; four answer buttons (green correct / red wrong pick / dim others); floating notices "CHÍNH XÁC!", "SAI RỒI!", "HẾT GIỜ!" over the arena; existing visual style preserved.
- Style: minimal panels, smooth transitions, deep atmospheric martial-arts aesthetic.

## Decisions, constraints & rationale

- Stack: vite-react, React + TypeScript + Tailwind, Three.js/R3F/Drei; `@/` alias; lucide-react icons (per `.bolt/prompt`). Global design/style instructions live in `.bolt/prompt`.
- Character confirm flow (mandatory): validate load → persist → mark confirmed → selectable as player/NPC → spawn the exact chosen model; never silently substitute a default model or alter clothing/shape. Skeleton-only models shown in safe idle pose with a notice.
- ArenaScene takes separate player/NPC model inputs with independent fallbacks per side, with clear notice of real model vs fallback.
- Animation storage: shared IndexedDB, versioned animation store. Per-character 11 slots (idle, walk, run, punch, kick, palm, block, dodge, hit, victory, defeat) with upload/preview/replace/delete; shown only for confirmed characters with Skeleton.
- Animation binding: AnimationMixer + useAnimations; bone-name matching tolerating `mixamorig:` prefixed clips; reports "khớp X/Y kênh xương" or failure reason; crossfades (fadeIn) for previews; never fake motion by transforming the whole model.
- Combat core (Phase D) **completed** in `src/App.tsx` + `src/index.css` (controlled edits only, architecture untouched): 100/100 HP; correct answer → NPC −10 HP, player +10 pts; wrong/timeout → player −10 HP; 20 questions shuffled per match; single-answer per question; single `setInterval` per question with proper cleanup on unmount/question change; win (NPC 0 HP), loss (player 0 HP or 20 questions done); "Chơi lại" fully resets match. Character/IndexedDB/ArenaScene systems untouched.
- Phased rollout: A–D done (build/typecheck/lint pass). Next: Phase E — wire ĐẤM/ĐÁ/CHƯỞNG skills to bound animations with real collision/range checks before HP deduction; desktop + mobile testing.

## Open questions & assumptions

- No real rigged GLB yet until user uploads; placeholder mesh bodies remain. Don't alter clothing once provided.
- Backdrop framing under OrbitControls at all angles/zooms — verify at next review.
- Actual Mixamo clip compatibility with the user's chosen model unknown until upload; bone-matching report will reveal it.
- Collision approach (distance-based vs true mesh colliders) and hit-frame mapping — to be fixed in Phase E skill wiring; HP currently deducts via quiz answers only.
- NPC answer behavior: still auto-answers per current mechanism; NPC HP only drops on player-correct answers — confirm intended NPC difficulty in Phase E.
- Question bank may need expansion beyond 20 for replay depth (keep current set; no removal).