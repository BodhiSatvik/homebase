import test from 'node:test';
import assert from 'node:assert/strict';
import {md} from '../../web/js/md.js';

const is = (text, want) => assert.equal(String(md(text)).replace(/\n\s*/g, ''), want);

test('nothing in a note can turn into markup or a script link', () => {
  is('<img src=x onerror=alert(1)>', '<p>&#60;img src=x onerror=alert(1)&#62;</p>');
  is('[go](javascript:alert(1))', '<p>go)</p>');
  is('[go](https://a.b/"onclick="x)', '<p><a href="https://a.b/&#34;onclick=&#34;x" target="_blank" rel="noopener">go</a></p>');
  is('**<b>**', '<p><b>&#60;b&#62;</b></p>');
});

test('words, links and file names', () => {
  is('`inkwell --from a.png -o well-made`', '<p><code>inkwell <span>--from</span> a.png <span>-o</span> well-made</code></p>');  // a flag never breaks between its dashes
  is('a **b** and *c* `d*e*`', '<p>a <b>b</b> and <em>c</em> <code>d*e*</code></p>');
  is('see https://www.x.com/a. Then', '<p>see <a href="https://www.x.com/a" target="_blank" rel="noopener">x.com/a</a>. Then</p>');
  is('[[notes/spring/A long walk|the series]] and ![[pics/Shot 1.png]]', '<p>the series and <small class="file">Shot 1.png</small></p>');
  is('2 * 3 * 4', '<p>2 * 3 * 4</p>');
});

test('lines, headings, lists inside lists, and callouts', () => {
  is('one\ntwo\n\nthree', '<p>one<br>two</p><p>three</p>');
  is('---\ngenerated: true\n---\n# Title\ntext', '<h2>Title</h2><p>text</p>');
  is('* a\n\t* b\n\t\t* c\n* d', '<ul><li>a<ul><li>b<ul><li>c</li></ul></li></ul></li><li>d</li></ul>');
  is('1. a\n2. b\n   more', '<ol start="1"><li>a</li><li>b<br>more</li></ol>');
  is('> [!tip] Weekend pick\n> **Why:** x', '<blockquote><b>Weekend pick</b><p><b>Why:</b> x</p></blockquote>');
});

test('odd line endings and a stray % never stop the page', () => {
  assert.equal(String(md('### 1. Chart tool\u2028for slides\r\nMore')), '<h4>1. Chart tool</h4><p>for slides<br>More</p>');
  assert.match(String(md('![x](https://a.io/50%off.png)')), /50%off\.png/);
});
