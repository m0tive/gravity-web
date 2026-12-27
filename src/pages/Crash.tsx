import { useLocation, useNavigate, useRouteError } from 'react-router';
import Emblem from './Emblem.tsx';
import { itemProps } from './menu.ts';
import LoadError from './online/LoadError.tsx';
import ShareLogLine from './ShareLogLine.tsx';
import { useMenuKeys } from './useMenuKeys.ts';

/** The browser's words for a part of the game that could not be fetched. */
const NOT_FETCHED =
  /dynamically imported module|Importing a module script failed|Unable to preload/i;

/** What shows in place of a page that has thrown. */
export default function Crash() {
  const error = useRouteError();
  return error instanceof Error && NOT_FETCHED.test(error.message) ? <LoadError /> : <Wrong />;
}

function Wrong() {
  const navigate = useNavigate();
  const home = useLocation().pathname === '/';
  const menu = useMenuKeys();
  const back = () => {
    // Nowhere to go from the title screen but a fresh page.
    if (home) window.location.reload();
    else void navigate('/', { replace: true });
  };
  return (
    <main className="screen">
      <Emblem />
      <h1>Something went wrong</h1>
      <ul className="menu" ref={menu} data-menu>
        <li className="tone-green">
          <button {...itemProps} type="button" onClick={back}>
            Back to the start
          </button>
        </li>
        <ShareLogLine />
      </ul>
    </main>
  );
}
