/** 2 against 2 is for later: set this to true to offer it. */
const OFFER_TEAMS: boolean = false;

/** In development, `gravity-web:teams` = `1` in localStorage offers it too. */
export const offerTeams = (): boolean =>
  OFFER_TEAMS ||
  (import.meta.env.DEV &&
    typeof localStorage !== 'undefined' &&
    localStorage.getItem('gravity-web:teams') === '1');
