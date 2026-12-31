import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';

const read = (folder, end) => readdirSync(folder, {recursive: true}).filter(name => name.endsWith(end) && !name.startsWith('command/new/')).map(name => readFileSync(`${folder}/${name}`, 'utf8'));

test('some page uses every address the server has, or nobody could get to what it does', () => {
  const served = new Set(read('hb', '.py').flatMap(code => [...code.matchAll(/"\/api\/([\w/]+)"/g)].map(([, path]) => path))), pages = [...read('web', '.js'), ...read('web', '.html')];
  const quoted = (code, words) => new RegExp(`['"\`]${words}['"\`?]`).test(code);
  assert.ok(served.size > 16, [...served].join());
  assert.deepEqual([...served].filter(path => !pages.some(code => { const [, to, rest] = path.match(/(.+\/)(.+)/) ?? []; return quoted(code, path) || (to && quoted(code, to) && quoted(code, rest)); })), []);  // 'sunday/save', or 'today/' + 'save'
});

test('each name that ui.js exports has a line of its own, because ./homebase check looks for them at the start of a line', async () => {
  const listed = [...readFileSync('web/js/ui.js', 'utf8').matchAll(/^export (?:async )?(?:const|let|function|class) ([\w$]+)/gm)].map(([, name]) => name);
  assert.deepEqual(listed.sort(), Object.keys(await import('../../web/js/ui.js')).sort());
});
