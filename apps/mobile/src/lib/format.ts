export const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

export const formatClock = (seconds: number) => {
  const s = Math.max(0, seconds);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

export const formatDuration = (seconds: number) =>
  `${Math.floor(seconds / 60)} phút ${seconds % 60} giây`;
