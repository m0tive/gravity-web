import { devTeams } from './devOnly.ts';

/** 2 against 2 is for later: set this to true to offer it. */
const OFFER_TEAMS: boolean = false;

export const offerTeams = (): boolean => OFFER_TEAMS || devTeams();
