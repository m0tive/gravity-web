import ShareLogLine from '../ShareLogLine.tsx';

/** The online pages could not be fetched: no network, or a newer version is up. */
export default function LoadError() {
  return (
    <main className="screen">
      <p>Couldn't load online play. Check your connection and reload.</p>
      <p>
        <a href="#/">Back</a>
      </p>
      <button type="button" onClick={() => window.location.reload()}>
        Reload
      </button>
      <ul className="menu" data-menu>
        <ShareLogLine />
      </ul>
    </main>
  );
}
