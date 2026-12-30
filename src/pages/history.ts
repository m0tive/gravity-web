/**
 * What is behind us in the browser's history, for leaving a game without leaving it there, and so
 * that Back during play always has somewhere to come back from. The router numbers its entries.
 */

interface State {
  location: { pathname: string; key: string };
  historyAction: string;
}

export interface Router {
  state: State;
  subscribe(fn: (state: State) => void): unknown;
  navigate(to: number): Promise<void> | void;
  navigate(to: string, options: { replace: boolean }): Promise<void> | void;
}

/** How long a step back may take before the page is changed where it stands instead. */
const STEP_MS = 500;

let router: Router | null = null;
/** The page of each entry this run of the page has been on. */
const seen: (string | undefined)[] = [];
let leaving = false;
/** The way out now being taken, so that a second press waits for it too. */
let going: Promise<void> = Promise.resolve();

const index = (): number => (window.history.state as { idx?: number } | null)?.idx ?? 0;

/** True while we are the ones going back, which is not to be stopped. */
export const isLeaving = () => leaving;

export function trackHistory(of: Router): void {
  router = of;
  seen.length = 0;
  let was = of.state.location;
  const look = ({ location, historyAction }: State) => {
    if (location === was) return;
    const still = location.pathname === was.pathname && location.key !== was.key;
    was = location;
    seen[index()] = location.pathname;
    if (historyAction === 'PUSH') seen.length = index() + 1;
    // Back onto the second copy made for a game that is over: that is no step, so take another.
    else if (historyAction === 'POP' && still && !leaving) window.history.back();
  };
  seen[index()] = was.pathname;
  of.subscribe(look);
}

/**
 * A page opened from a link has nothing of ours behind it, so Back would leave the site before
 * anything could stop it. A second copy of the entry gives it something to come back from.
 */
export function makeRoomBehind(): void {
  if (!router || window.history.state === null || index() !== 0) return;
  window.history.pushState({ ...(window.history.state as object), idx: 1 }, '');
  // Through the router, so that it counts from the new entry.
  void router.navigate(router.state.location.pathname, { replace: true });
}

/**
 * Go to `path`, taking the entries since it was last shown with us: Back from there must not lead
 * into the game again. Where it was never shown, the oldest entry we know of becomes it.
 */
export function leaveTo(path: string): Promise<void> {
  if (!leaving) going = go(path);
  return going;
}

async function go(path: string): Promise<void> {
  if (!router) return;
  leaving = true;
  const here = index();
  let to = here - 1;
  while (to >= 0 && seen[to] !== path) to--;
  if (to < 0) {
    to = here;
    while (to > 0 && seen[to - 1] !== undefined) to--;
  }
  try {
    if (to < here) {
      const late = new Promise<void>((resolve) => setTimeout(resolve, STEP_MS));
      await Promise.race([router.navigate(to - here), late]);
    }
    if (router.state.location.pathname !== path) {
      await router.navigate(path, { replace: true });
    }
  } finally {
    leaving = false;
  }
}
