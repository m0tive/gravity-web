import { PauseIcon, SoundIcon } from './icons.tsx';

interface Props {
  /** Put them top left: the stick is on the right. */
  left: boolean;
  muted: boolean;
  onPause: () => void;
  onMute: () => void;
}

/** Pause and mute, on the side away from the stick, where no thumb rests. */
export default function Corner({ left, muted, onPause, onMute }: Props) {
  return (
    <div className={`corner${left ? ' corner--left' : ''}`}>
      <button
        type="button"
        className="icon-button"
        aria-label="Pause"
        // A second finger never makes a click, and pausing mid-flight takes one.
        onPointerUp={(event) => {
          if (event.pointerType !== 'mouse') onPause();
        }}
        onClick={(event) => {
          event.currentTarget.blur();
          onPause();
        }}
      >
        <PauseIcon />
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label="Mute"
        aria-pressed={muted}
        onClick={(event) => {
          // Keep Space for firing.
          event.currentTarget.blur();
          onMute();
        }}
      >
        <SoundIcon muted={muted} />
      </button>
    </div>
  );
}
