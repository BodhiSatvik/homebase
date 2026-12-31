// Scroll bars that always show, as macOS draws them while a mouse is connected or when System Settings says so.
import assert from 'node:assert/strict';
process.env.BARS = 'Always';
const {test, open, size, quickAdd, ask} = await import('./hand.mjs');

/** The text fields in sight that lose part of their height to a scroll bar. */
const cut = () => ask(() => [...document.querySelectorAll('textarea')].filter(hand.shown).filter(t => t.offsetHeight - t.clientHeight > 3).map(t => `${t.ariaLabel ?? t.name}: ${t.clientHeight} of ${t.offsetHeight}`));

test('an empty text field shows all of itself at every size you can pick, in quick add and on Sunday', async () => {
  for (const zoom of [1, 1.1, 1.25]) {
    await size(1280 * zoom, 800 * zoom);
    await open('home');
    assert.ok(await ask(() => { const box = Object.assign(document.createElement('div'), {style: 'width:99px;height:99px;overflow:scroll'}); document.body.append(box); const bar = box.offsetWidth - box.clientWidth; box.remove(); return bar > 5; }), 'the test needs bars that take room');
    await quickAdd();
    await size(1280 * zoom, 800 * zoom, zoom);
    await new Promise(r => setTimeout(r, 200));
    assert.deepEqual(await cut(), [], `Home and quick add, ${zoom} times as large`);
    await size(1280 * zoom, 800 * zoom);
    await open('sunday');
    await size(1280 * zoom, 800 * zoom, zoom);
    await new Promise(r => setTimeout(r, 200));
    assert.deepEqual(await cut(), [], `Sunday, ${zoom} times as large`);
  }
});
