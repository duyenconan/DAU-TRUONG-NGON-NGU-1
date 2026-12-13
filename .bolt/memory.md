# Project memory

## Product intent & audience

- "ĐẤU TRƯỜNG NGÔN NGỮ": Vietnamese-language game teaching beginner Chinese vocabulary via turn-based combat on a real 3D fighting stage (Three.js + R3F + Drei). All UI copy in Vietnamese.
- User supplies their own assets: stage backdrop image (`越南古村武术祭坛晨曦 copy.png`), GLB/GLTF character models, per-animation files (Mixamo or similar). PNG/JPG allowed only as avatars, never as fighting characters.
- End goal: upload model → confirm character → upload/test/confirm animations → play a real 3D match fused with Chinese–Vietnamese quizzes.
- Hard constraints: no 2D images in the arena as characters; damage only on valid collision events (never on button press); no fake buttons; no skipping phases; if token-limited, finish current phase to a stable state and report what's missing.
- Asset persistence must use IndexedDB, not temp file paths; saved characters/animations survive reload.

## Brand personality & voice

- Vietnamese ancient-village martial-arts folklore tone; cinematic, mystical ("huyền ảo"), high-quality 3D, friendly, no blood/gore.
- Honest status reporting: never claim success for unverified functionality; compatibility errors must state causes.

## Visual design & UX direction

- Stage uses the user's backdrop image as full backdrop; stone arena floor kept; characters remain true 3D. OrbitControls rotate/zoom retained.
- Character placement: player left, NPC right, facing each other, full bodies visible, feet on floor, fighting distance; camera prioritizes both full bodies.
- HUD: names, HP bars, score, question (Hán tự, pinyin, 4 answers, 10s countdown), ĐẤM/ĐÁ/CHƯỞNG skill buttons, right/wrong notices, skill VFX — never occluding the 3D stage; responsive desktop + mobile.
- Character manager: roster list left (view/select/delete with confirmation), editor panel right (name, avatar, GLB/GLTF upload, 3D preview with orbit/zoom, mesh/skeleton/animation counts), large "XÁC NHẬN NHÂN VẬT" button. After confirm, an "QUẢN LÝ HOẠT ẢNH" panel with 11 slot cells appears below the editor frame. Continue buttons locked with "Cần xác nhận nhân vật" hint when no confirmed character exists.
- Style: minimal panels, smooth transitions, deep atmospheric martial-arts aesthetic.

## Decisions, constraints & rationale

- Stack: vite-react, React + TypeScript + Tailwind, Three.js/R3F/Drei; `@/` alias; lucide-react icons (per `.bolt/prompt`). Global design/style instructions live in `.bolt/prompt`.
- Character confirm flow (mandatory): validate load → inspect structure → persist resources → mark confirmed → roster → selectable as player or NPC → spawn the exact chosen model; never silently substitute a default model or alter clothing/shape. Skeleton-only models are confirmable, shown in safe idle pose with a notice.
- ArenaScene takes separate player/NPC model inputs with independent fallbacks: if one side is unselected/broken only that side falls back to placeholder mesh, with a clear notice; match panel states whether each side uses the real model or fallback.
- Animation storage: shared IndexedDB with versioned animation store (refactored `characterStorage.ts` to a common DB + versioned repo).
- Per-character animation manager (11 slots: idle, walk, run, punch, kick, palm, block, dodge, hit, victory, defeat — Đứng yên…Thất bại), each with upload, filename, status, preview, replace, delete (with confirmation); persists across reloads. Shown only when a confirmed character with Skeleton is selected.
- Animation binding: AnimationMixer + useAnimations; bone-name matching against the chosen model's skeleton (tolerates `mixamorig:` prefixed clips); reports "khớp X/Y kênh xương" or the reason of failure. Crossfades (fadeIn) required for previews; never fake motion by transforming the whole model.
- Combat (phase D): skill activation checks animation availability first ("skill not ready" notice). Hit timing → collision/range check → hit-react + FX → HP update → idle; knockback included; no gore.
- Gameplay loop: existing ~20-question MCQ bank (no deletion), 10s timer, correct answer unlocks one skill use, NPC auto-answers per current mechanism.
- Phased rollout: **A (backdrop) done; B (character management/confirm/roster/arena spawn) done; C (animation manager, IndexedDB store, bone matching, crossfade 3D preview) — completed; build/typecheck/lint pass.** Next: D (real combat/collision), E (quiz integration + desktop/mobile testing). Build and verify between phases; don't modify completed parts unnecessarily.

## Open questions & assumptions

- No real rigged GLB yet until user uploads; placeholder mesh bodies remain. Don't alter clothing once provided.
- Whether the `copy` backdrop suffices at all camera angles/zooms under OrbitControls — verify at next review.
- Actual Mixamo clip compatibility with the user's chosen model unknown until upload; bone-matching report will reveal it.
- Collision approach (distance-based vs true mesh colliders) to be fixed in phase D; how bound animations map to hit frames also decided there.
- NPC timer behavior during feedback animations — confirm in phase E.
- Question bank may need expansion beyond 20 for replay depth (keep current set; no removal).