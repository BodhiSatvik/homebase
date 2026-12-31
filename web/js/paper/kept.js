// What stays in this window's own storage and never goes into the user's files: the fireflies found so far, what was filled in, and words on their way to the list.
import {Words} from '../ui.js';

export const kept = {found: [], games: {}, ...JSON.parse(localStorage.getItem('paper') ?? '{}')};
export const keep = change => { Object.assign(kept, change); localStorage.setItem('paper', JSON.stringify(kept)); };
/** Words that aren't in the list yet, in either section: "went <key>" for how a find went. */
export const typed = new Words('paper');
