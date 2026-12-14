// Short sounds, made by the browser itself (the Web Audio API), so there
// are no sound files to download, save for offline use or license: after
// an answer, as a card moves up a level, at the end of a lesson, and a
// tick on every button and link. They can be turned off on Home.

/** One note: a pitch, when it starts and how long it lasts */
export interface Note {
  /** Hertz */
  pitch: number;
  /** Seconds after the sound begins */
  start: number;
  duration: number;
  /** 0 to 1 */
  volume: number;
}

/**
 * Each note of the marimba-like sounds: a short pluck, with a quieter note
 * an octave above that fades sooner, which gives it a wooden ring
 */
function pluck(pitch: number, start: number, duration: number, volume: number): Note[] {
  return [
    { pitch, start, duration, volume },
    { pitch: pitch * 2, start, duration: duration * 0.4, volume: volume * 0.3 },
  ];
}

/**
 * The notes after an answer, like a marimba: three soft plucks rising (G4,
 * C5, E5) for a right one, one low muted pluck (G3) for a wrong one. The
 * low pluck is louder, since phone speakers play low notes more weakly.
 */
export function answerNotes(correct: boolean): Note[] {
  return correct
    ? [
        ...pluck(392, 0, 0.16, 0.16),
        ...pluck(523, 0.08, 0.16, 0.16),
        ...pluck(659, 0.16, 0.26, 0.16),
      ]
    : pluck(196, 0, 0.2, 0.6);
}

/** The same notes, starting some seconds later */
function later(notes: Note[], seconds: number): Note[] {
  return notes.map((note) => ({ ...note, start: note.start + seconds }));
}

/** When a card's new pip is painted after an answer, see StandingLabel.css */
export const LEVEL_UP_DELAY = 0.5;

/**
 * As a card's new pip is painted: one bright pluck (G5), the next note
 * after a right answer's three, or a quick climb to G6 when the card
 * reaches Mastered
 */
export function levelUpNotes(mastered: boolean): Note[] {
  return mastered
    ? [
        ...pluck(784, 0, 0.14, 0.12),
        ...pluck(1047, 0.07, 0.14, 0.12),
        ...pluck(1319, 0.14, 0.14, 0.12),
        ...pluck(1568, 0.21, 0.5, 0.14),
      ]
    : pluck(784, 0, 0.3, 0.12);
}

/**
 * The tune on Lesson complete: C5, E5, G5 and a held C6, with a chord
 * above it (E6 and G6) when every answer was right on the first try. When
 * the lesson made the streak grow, a warm two-note chime (A5, E6) follows.
 */
export function lessonEndNotes(perfect: boolean, streakGrew: boolean): Note[] {
  const tune = [
    ...pluck(523, 0, 0.16, 0.14),
    ...pluck(659, 0.1, 0.16, 0.14),
    ...pluck(784, 0.2, 0.16, 0.14),
    ...pluck(1047, 0.3, 0.5, 0.14),
  ];
  if (perfect) tune.push(...pluck(1319, 0.42, 0.6, 0.1), ...pluck(1568, 0.42, 0.6, 0.1));
  if (!streakGrew) return tune;
  // A moment after the tune's last note begins, so the two are heard apart
  const streak = [...pluck(880, 0, 0.5, 0.12), ...pluck(1319, 0.12, 0.6, 0.12)];
  return [...tune, ...later(streak, perfect ? 0.85 : 0.75)];
}

/** A soft tick: one very short, quiet note, high enough to sound light */
export function tapNotes(): Note[] {
  return [{ pitch: 1200, start: 0, duration: 0.035, volume: 0.05 }];
}

// One for the whole app, made on the first sound: browsers only allow
// sound to start after the player has tapped something
let context: AudioContext | null = null;

function audioContext(): AudioContext | null {
  if (context !== null) return context;
  if (typeof AudioContext === 'undefined') return null;
  // Safari on iPhones: "ambient" sound stays quiet while the phone is set
  // to silent, and never stops music the player is listening to
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (session !== undefined) session.type = 'ambient';
  context = new AudioContext();
  return context;
}

/** Plays notes, each with a quick rise and a soft fade, after a delay in seconds */
export function playNotes(notes: Note[], delay = 0): void {
  const audio = audioContext();
  if (audio === null) return;
  // A phone may have paused it while the app was in the background
  if (audio.state === 'suspended') void audio.resume();
  const begin = audio.currentTime + delay;
  for (const note of notes) {
    const start = begin + note.start;
    const end = start + note.duration;
    // A pure tone (a sine wave), the browser's default
    const oscillator = audio.createOscillator();
    oscillator.frequency.setValueAtTime(note.pitch, start);
    // A quick rise and a soft fade, so the note doesn't click on or off
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(note.volume, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(end);
  }
}

/**
 * Ticks on every tap on a button or link, until the returned function is
 * called. Answer buttons are left out (marked data-own-sound): they play
 * a right or wrong sound instead. Listened for on the whole page, before
 * the button's own handler, so no button needs to know about it.
 */
export function tickOnTaps(): () => void {
  const tick = (event: MouseEvent) => {
    const tapped = event.target instanceof Element ? event.target.closest('button, a[href]') : null;
    if (tapped === null || tapped.closest('[data-own-sound]') !== null) return;
    playNotes(tapNotes());
  };
  document.addEventListener('click', tick, true);
  return () => document.removeEventListener('click', tick, true);
}
