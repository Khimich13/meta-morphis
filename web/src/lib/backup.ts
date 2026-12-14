// A backup: everything the app has saved on this device, in one file the
// player keeps. It moves progress and lists from a Safari tab to the Home
// Screen app (whose storage is its own, see homeScreen.ts), to a new
// phone, or to a new web address.
//
// The saved values go in as they are, with the version of their shape,
// so restoring an older backup runs the same steps that bring a phone's
// own saved data up to date (see storage.ts).

import { localDay } from './progress';
import { allSaved, replaceSaved, VERSION } from './storage';

/** What a backup file holds */
export interface Backup {
  /** Tells a backup from any other file */
  app: 'MetaMorphis';
  /** The version of the saved data's shape */
  version: number;
  /** The day it was made: "2026-12-13" */
  made: string;
  /** The saved text, by key */
  saved: Record<string, string>;
}

/** A backup of everything saved, as a file's name and its text */
export function makeBackup(today: string = localDay()): { name: string; text: string } {
  const { version, values } = allSaved();
  const backup: Backup = { app: 'MetaMorphis', version, made: today, saved: values };
  return { name: `metamorphis-backup-${today}.json`, text: JSON.stringify(backup) };
}

/** A file's text read as a backup, or what is wrong with it, to show the player */
export type ReadBackup = { backup: Backup } | { problem: string };

export function readBackup(text: string): ReadBackup {
  const notOne = { problem: "This file isn't a MetaMorphis backup." };
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return notOne;
  }
  if (typeof file !== 'object' || file === null) return notOne;
  const { app, version, made, saved } = file as Record<string, unknown>;
  if (
    app !== 'MetaMorphis' ||
    typeof version !== 'number' ||
    !Number.isInteger(version) ||
    version < 1 ||
    typeof made !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(made) ||
    typeof saved !== 'object' ||
    saved === null ||
    !Object.values(saved).every((value) => typeof value === 'string')
  ) {
    return notOne;
  }
  // No step turns a newer shape into an older one
  if (version > VERSION) {
    return {
      problem:
        'This backup is from a newer version of MetaMorphis. Close the app and open it again to update it, then restore.',
    };
  }
  return { backup: { app, version, made, saved: saved as Record<string, string> } };
}

/**
 * Puts the backup in place of everything saved on this device. False when
 * storage is full or switched off, and then nothing changed. Reload the
 * page after it, as the screens hold what they read before.
 */
export function restoreBackup(backup: Backup): boolean {
  return replaceSaved({ version: backup.version, values: backup.saved });
}

/**
 * Hands a backup of everything saved to the player: false when it could
 * not be done, true when it was, or the player turned it down.
 *
 * In the Home Screen app on iPhone, a download takes over the app's only
 * window with no way back, so it goes to the share sheet instead (Save
 * to Files, AirDrop, Messages). The share sheet opens only straight from
 * a tap, so call this in the tap, before anything waits.
 */
export async function giveBackup(): Promise<boolean> {
  const { name, text } = makeBackup();
  const file = new File([text], name, { type: 'application/json' });
  const installed = matchMedia('(display-mode: standalone)').matches;
  // Only the file: iOS was reported to fail with a title or text beside it
  if (installed && 'canShare' in navigator && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (error) {
      // AbortError: the player closed the share sheet
      return error instanceof DOMException && error.name === 'AbortError';
    }
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // Not at once: Safari may still be reading it
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}
