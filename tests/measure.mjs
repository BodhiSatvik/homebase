// How fast Homebase is, and what an open window costs while nobody is there. Prints Markdown: the middle of 5 runs, and the lowest and highest. About 4 minutes.
// node tests/measure.mjs ; run it twice, before and after a change, with the Mac doing the same things. A difference smaller than the range is no difference.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {loadavg} from 'node:os';

const RUNS = 5, middle = list => list.toSorted((a, b) => a - b)[list.length >> 1], wait = s => new Promise(done => setTimeout(done, s * 1000));
const say = (list, unit = 'ms') => !list.length ? 'not in the rail' : `${middle(list)} ${unit} (${Math.min(...list)} to ${Math.max(...list)})`, load = () => loadavg()[0].toFixed(1);
const loads = [load()], runs = [];
for (let i = 0; i < RUNS; i++) {
  execFileSync('tests/e2e.sh', ['look'], {env: {...process.env, AT_ONCE: '1'}, stdio: ['ignore', 'ignore', 'inherit']});  // throws if a page fails: a time from a broken page means nothing
  runs.push(JSON.parse(readFileSync('build/e2e.json')));
  loads.push(load());
}
const all = (key, name) => runs.map(r => r[key][name]?.ms).filter(ms => ms !== undefined);
console.log(`${new Date().toLocaleString('en-US')}, load ${loads.join(', ')}\n\n| Page | From nothing | From the rail |\n|---|---|---|`);
for (const page of Object.keys(runs[0].ready)) console.log(`| ${page} | ${say(all('ready', page))} | ${say(all('switch', page))} |`);
console.log(`\nThe very first page of a new window and a new server, Home: ${say(all('first', 'home'))}`);
console.log('\n| GET | As the page sees it |\n|---|---|');
for (const path of Object.keys(runs[0].gets)) console.log(`| ${path} | ${say(all('gets', path))} |`);

const {test, open, go, pids} = await import('./e2e/hand.mjs');
const ps = (what, pid) => execFileSync('ps', ['-o', what + '=', '-p', String(pid)], {encoding: 'utf8'}).trim();
const spent = pid => ps('time', pid).split(':').reduce((sum, part) => sum * 60 + +part, 0);  // seconds of processor time so far
const memory = pid => +execFileSync('footprint', [String(pid)], {encoding: 'utf8'}).match(/Footprint: (\d+) MB/)[1];  // what Activity Monitor calls Memory
test('idle', async () => {
  console.log('\n| Idle, nobody touching it | Page process | Drawing process |\n|---|---|---|');
  async function idle(name) {
    await wait(12);  // the scene slows down 8 seconds after the last move of the pointer
    const both = await pids(), used = [[], []];
    for (let i = 0; i < RUNS; i++) {
      const before = both.map(spent), at = performance.now();
      await wait(10);
      both.forEach((pid, k) => used[k].push(+((spent(pid) - before[k]) / (performance.now() - at) * 1e5).toFixed(1)));
    }
    console.log(`| ${name} | ${say(used[0], '% of one core')}, ${memory(both[0])} MB | ${say(used[1], '% of one core')}, ${memory(both[1])} MB |`);
  }
  await open('home');
  await idle('Home');
  for (const page of ['Week', 'Garden', 'Scout', 'Sunday', 'Settings', 'Home']) await go(page);
  await idle('Home, after every page was open once');
  await go('Scout');
  await idle('Scout, which has no moving picture');
  console.log(`\nLoad at the end: ${load()}`);
}, 600_000);
