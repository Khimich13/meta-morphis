import { useRef, useState } from 'react';

import { type Backup, giveBackup, readBackup, restoreBackup } from '../lib/backup';
import { shortDay } from '../lib/cards';
import './BackupButtons.css';

/**
 * A line on the backup, and Back up at its end (see backup.ts): in
 * Settings, "Last backup: Dec 13", and on Home's reminder, how long ago.
 * The share sheet opens only straight from a tap, so the tap hands the
 * backup over itself, with nothing before it.
 */
export function BackUp({ label, onBackedUp }: { label: string; onBackedUp: () => void }) {
  // What went wrong last, if anything
  const [problem, setProblem] = useState<string | null>(null);

  async function backUp() {
    setProblem(null);
    const given = await giveBackup();
    if (given === 'given') onBackedUp();
    else if (given === 'failed') setProblem("Couldn't save the backup.");
  }

  return (
    <div className="backup">
      <p className="backup-line">
        {label} ·{' '}
        <button className="link" onClick={() => void backUp()}>
          Back up
        </button>
      </p>
      {problem !== null && (
        <p className="backup-problem" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}

/**
 * Restore, in Settings and on the first screen of a fresh app. It asks
 * once more right here, in its own place, as Delete list does in its
 * menu: it replaces everything saved on this device.
 */
export function Restore({ label = 'Restore' }: { label?: string }) {
  const picker = useRef<HTMLInputElement>(null);
  // The backup picked, waiting for Replace or Cancel
  const [picked, setPicked] = useState<Backup | null>(null);
  // What went wrong last, if anything
  const [problem, setProblem] = useState<string | null>(null);

  async function readPicked(input: HTMLInputElement) {
    const file = input.files?.[0];
    // Emptied, so picking the same file again still counts as a change
    input.value = '';
    if (file === undefined) return;
    const read = readBackup(await file.text());
    if ('backup' in read) setPicked(read.backup);
    else setProblem(read.problem);
  }

  async function replace(backup: Backup) {
    // Every screen read the old values when it opened: start afresh
    if (await restoreBackup(backup)) location.reload();
    else {
      setPicked(null);
      setProblem("Couldn't restore: this device's storage is full or switched off.");
    }
  }

  if (picked !== null) {
    return (
      <div className="backup" role="group" aria-label="Restore">
        <p>
          Replace your progress and lists on this device with the backup from{' '}
          {shortDay(picked.made)}?
        </p>
        <div className="backup-row">
          <button className="danger" onClick={() => void replace(picked)}>
            Replace
          </button>
          <button onClick={() => setPicked(null)}>Cancel</button>
        </div>
      </div>
    );
  }

  return (
    <div className="backup">
      <button
        className="link"
        onClick={() => {
          setProblem(null);
          picker.current?.click();
        }}
      >
        {label}
      </button>
      {/* Opened by Restore. Out of sight, not display: none, which some
          versions of iOS won't open a file picker for. */}
      <input
        ref={picker}
        className="backup-picker"
        type="file"
        accept=".json,application/json"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => void readPicked(event.currentTarget)}
      />
      {problem !== null && (
        <p className="backup-problem" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}
