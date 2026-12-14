import { BackUp, Restore } from '../components/BackupButtons';
import ScreenTitle from '../components/ScreenTitle';
import { shortDay } from '../lib/cards';
import './Settings.css';

interface SettingsProps {
  /** Whether the app makes sounds, and how to switch that */
  soundsOn: boolean;
  onToggleSounds: () => void;
  /** The day of the last backup made on this device, or null if none */
  lastBackup: string | null;
  onBackedUp: () => void;
  onBack: () => void;
}

/**
 * What is rarely needed, off Home: sounds, and Back up and Restore.
 * Progress saves itself after every answer, so a backup is only for
 * moving it, and next to Start lesson it would read as a chore.
 */
export default function Settings({
  soundsOn,
  onToggleSounds,
  lastBackup,
  onBackedUp,
  onBack,
}: SettingsProps) {
  return (
    <main className="settings">
      <header>
        <ScreenTitle title="Settings" onBack={onBack} />
      </header>

      <section>
        <button className="link" aria-pressed={soundsOn} onClick={onToggleSounds}>
          {soundsOn ? '🔊 Sounds on' : '🔇 Sounds off'}
        </button>
      </section>

      <section>
        <h2>Backup</h2>
        <p>
          Your progress saves on this device by itself. A backup is a copy to move it to another
          device or app.
        </p>
        <BackUp
          label={lastBackup === null ? 'No backup yet' : `Last backup: ${shortDay(lastBackup)}`}
          onBackedUp={onBackedUp}
        />
        <Restore />
      </section>
    </main>
  );
}
