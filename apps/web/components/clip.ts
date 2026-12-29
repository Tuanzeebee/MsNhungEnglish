type ClipSection = {
  audio_url?: string | null;
  audio_start_ms?: number | null;
  audio_end_ms?: number | null;
};
export type Clip = { src: string; start: number; end: number };

/**
 * The part of an audio file a group plays. A group with its own audio and both marks (copied from another
 * exam) plays its part of that file; otherwise its part of the exam's audio, when useExamAudio.
 */
export function clipOf(
  s: ClipSection,
  examAudio: string | null | undefined,
  useExamAudio: boolean,
): Clip | null {
  if (s.audio_start_ms == null || s.audio_end_ms == null) return null;
  const src = s.audio_url || (useExamAudio ? examAudio : null);
  return src ? { src, start: s.audio_start_ms, end: s.audio_end_ms } : null;
}
