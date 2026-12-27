import { MenuIcon, SoundIcon } from './icons.tsx';

interface Props {
  /** Put them top left: the stick is on the right. */
  left: boolean;
  muted: boolean;
  onMenu: () => void;
  onMute: () => void;
}

/** Menu and mute, on the side away from the stick, where no thumb rests. */
export default function Corner({ left, muted, onMenu, onMute }: Props) {
  return (
    <div className={`corner${left ? ' corner--left' : ''}`}>
      <button
        type="button"
        className="icon-button"
        aria-label="Menu"
        // A second finger never makes a click, and opening the menu mid-flight takes one.
        onPointerUp={(event) => {
          if (event.pointerType !== 'mouse') onMenu();
        }}
        onClick={(event) => {
          event.currentTarget.blur();
          onMenu();
        }}
      >
        <MenuIcon />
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
