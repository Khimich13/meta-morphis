// A backup: everything the app has saved on this device, in one file the
// player keeps. It moves progress and lists from a Safari tab to the Home
// Screen app (whose storage is its own, see homeScreen.ts), to a new
// phone, or to a new web address.
//
// The saved values go in as they are, with the version of their shape,
// so restoring an older backup runs the same steps that bring a phone's
// own saved data up to date (see storage.ts).

import { isInstalled } from './homeScreen';
import { daysBetween, localDay, type Progress } from './progress';
import { allSaved, replaceSaved, saveLastBackup, VERSION } from './storage';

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
export async function restoreBackup(backup: Backup): Promise<boolean> {
  if (!(await replaceSaved({ version: backup.version, values: backup.saved }))) return false;
  // The backup holds the day of the one before it: this one is the
  // last backup now, as everything since it is gone from the device
  await saveLastBackup(backup.made);
  return true;
}

/** How long after the last backup, or the first lesson if none, Home reminds the player */
export const REMIND_AFTER_DAYS = 30;
/** How many cards seen before there is enough to lose for a reminder */
export const REMIND_FROM_SEEN = 100;

/**
 * Whether Home reminds the player to back up: only once there is
 * something to lose, so a new player isn't nagged
 */
export function remindToBackUp(
  progress: Progress,
  lastBackup: string | null,
  today: string = localDay(),
): boolean {
  if (Object.keys(progress.cards).length < REMIND_FROM_SEEN) return false;
  const since = lastBackup ?? progress.lessonDays.at(0);
  return since !== undefined && daysBetween(since, today) >= REMIND_AFTER_DAYS;
}

/** What came of handing over a backup */
export type Given = 'given' | 'declined' | 'failed';

/**
 * Hands a backup of everything saved to the player, and on success keeps
 * today as the last backup's day. Declined: the player closed the share
 * sheet, and no backup was made.
 *
 * In the Home Screen app on iPhone, a download takes over the app's only
 * window with no way back, so it goes to the share sheet instead (Save
 * to Files, AirDrop, Messages). The share sheet opens only straight from
 * a tap, so call this in the tap, before anything waits.
 */
export async function giveBackup(): Promise<Given> {
  const { name, text } = makeBackup();
  const file = new File([text], name, { type: 'application/json' });
  // Only the file: iOS was reported to fail with a title or text beside it
  if (isInstalled() && 'canShare' in navigator && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
    } catch (error) {
      // AbortError: the player closed the share sheet
      return error instanceof DOMException && error.name === 'AbortError' ? 'declined' : 'failed';
    }
    void saveLastBackup(localDay());
    return 'given';
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // Not at once: Safari may still be reading it
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  // A download can't tell whether it was kept: taken as kept
  void saveLastBackup(localDay());
  return 'given';
}
