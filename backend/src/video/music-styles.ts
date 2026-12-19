export const MUSIC_STYLES = {
  brazilian_phonk: 'Brazilian Phonk / Montagem with aggressive 808 cowbell, syncopated drums and a punchy sub-bass drop',
  drift_phonk: 'Drift Phonk at 130 BPM with dark Memphis cowbell and heavy distorted 808s',
  dark_trap: 'Dark Tech-Trap with a tense cinematic build into a crisp trap beat drop',
  jersey_club: 'Jersey Club / Viral Bounce with a fast, bouncy kick pattern and energetic syncopation',
  cinematic_bass: 'Cinematic Bass Drop with a dramatic orchestral riser into a deep sub hit',
} as const;

export type ReelMusicGenre = keyof typeof MUSIC_STYLES;
export const MUSIC_STYLE_OPTIONS = ['auto', ...Object.keys(MUSIC_STYLES)];

export function isReelMusicGenre(value: unknown): value is ReelMusicGenre {
  return typeof value === 'string' && Object.hasOwn(MUSIC_STYLES, value);
}
