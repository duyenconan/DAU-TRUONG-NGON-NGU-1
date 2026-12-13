export type AnimationSlotId =
  | 'idle'
  | 'walk'
  | 'run'
  | 'punch'
  | 'kick'
  | 'palm'
  | 'block'
  | 'dodge'
  | 'hit'
  | 'victory'
  | 'defeat';

export const animationSlots: { id: AnimationSlotId; label: string; hint: string }[] = [
  { id: 'idle', label: 'Đứng yên', hint: 'Tư thế chờ trong võ đài' },
  { id: 'walk', label: 'Đi bộ', hint: 'Di chuyển chậm trên sân' },
  { id: 'run', label: 'Chạy', hint: 'Di chuyển nhanh trên sân' },
  { id: 'punch', label: 'Đấm', hint: 'Kỹ năng ĐẤM' },
  { id: 'kick', label: 'Đá', hint: 'Kỹ năng ĐÁ' },
  { id: 'palm', label: 'Chưởng', hint: 'Kỹ năng CHƯỞNG' },
  { id: 'block', label: 'Đỡ đòn', hint: 'Phòng thủ khi bị tấn công' },
  { id: 'dodge', label: 'Né', hint: 'Tránh đòn đối thủ' },
  { id: 'hit', label: 'Trúng đòn', hint: 'Phản ứng khi dính đòn' },
  { id: 'victory', label: 'Chiến thắng', hint: 'Tượng trần khi thắng trận' },
  { id: 'defeat', label: 'Thất bại', hint: 'Tượng trần khi thua trận' },
];

export function animationSlotLabel(slotId: AnimationSlotId): string {
  return animationSlots.find((slot) => slot.id === slotId)?.label ?? slotId;
}
