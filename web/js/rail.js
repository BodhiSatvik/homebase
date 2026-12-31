// Every page there is. One of Homebase's own is one entry here and files of its own: js/pages/<id>.js and css/<id>.css, hb/<id>.py with add(app), tests/demo_<id>.py with fill(root, today).
// The user's own pages and the board come from local.js.
// The rail, the menus, Settings, the server and the tests all find it from there. The Guide needs a chapter for it (guide/chapters.js), a place (guide/shore.js) and a picture (guide/art.js).
// `there` is what stands on the page only once its data is there, and `icon` its path on 24 by 24. `url` marks a project that runs on its own and opens over the page area, and `off` is what is said
// when it doesn't. `first` is the place such a program opens at, and `ids` what the board's tickets begin with. A `foot` page is one that is seldom opened: it stands above Settings. An own page also brings its `js` and `css`.
import {BOARD, LOCAL} from './local.js';

/** The rail, from the top. Its order is also ⌘1 to ⌘9. */
export const PAGES = [
  {id: 'home', name: 'Home', there: '.tile', icon: 'M4 11l8-6.5L20 11M6 9.5V19h12V9.5M10 19v-5h4v5'},
  {id: 'week', name: 'Week', there: '.day-col', icon: 'M4.500 6.500h15v13h-15zM4.500 10.500h15M8.500 4v4M15.500 4v4'},
  {id: 'garden', name: 'Garden', there: 'button.day', icon: 'M12 20v-8M12 13c-4 0-6-2.500-6-6 4 0 6 2.500 6 6zM12 11c0-3 1.800-5 5.500-5 0 3.500-2 5-5.500 5zM5 20h14'},
  ...(BOARD ? [BOARD] : []),
  null,
  ...LOCAL.filter(p => !p.foot),
  null,
  {id: 'scout', name: 'Scout', there: '.prose :is(p, li)', icon: 'M4.500 5.500h12v11.500a2 2 0 0 0 4 0v-7.500h-4M18.500 19h-12a2 2 0 0 1-2-2v-11.500M8 9h5M8 12.500h5M8 16h5'},
  {id: 'sunday', name: 'Sunday', there: '.field', icon: 'M4 17h16M7 17a5 5 0 0 1 10 0M12 6v2.500M5.500 9.500l1.600 1.600M18.500 9.500l-1.600 1.600M8 20h8'},
  ...LOCAL.filter(p => p.foot),
];
/** Never hidden, and without a number. */
export const SETTINGS = {id: 'settings', name: 'Settings', there: '.scenes canvas', icon: 'M5 8h8M17 8h2M5 16h2M11 16h8M15 6v4M9 14v4'};
export const GUIDE = {id: 'guide', name: 'Guide', there: '.spread > *'};
/** The pages that Homebase draws itself, the user's own among them. */
export const OURS = [...PAGES.filter(p => p && !p.url), SETTINGS, GUIDE];
