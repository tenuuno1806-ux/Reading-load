// Step 3: show the list, add up the time and split it across the days.
import { measure, originsFor, countWords, formatMinutes, daysUntil, WORDS_PER_PAGE } from './reader.js';

const $ = id => document.getElementById(id);
const DEPTH = { Skim: 0.5, Read: 1, Study: 1.75 }; // multiplies the reading time

const id = new URLSearchParams(location.search).get('scan');
const scan = (await chrome.storage.session.get(id))[id] || { page: '', links: [], error: 'This scan has expired. Click the extension icon on your course page again.' };
const saved = await chrome.storage.local.get({ speed: 200 });
const newItem = link => ({ ...link, words: 0, note: '', failed: false, busy: false, depth: 'Read' });
const items = scan.links.map(newItem);

const speed = () => Math.min(1000, Math.max(50, Number($('speed').value) || 200));
const minutes = item => item.words / speed() * DEPTH[item.depth];

function element(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function row(item) {
  const time = element('span', { className: 'time' });
  const note = element('span', { className: 'note' });
  const check = element('input', { type: 'checkbox', checked: item.selected, ariaLabel: `Include ${item.title}` });
  const depth = element('select', { ariaLabel: `How closely to read ${item.title}` },
    ...Object.keys(DEPTH).map(name => element('option', { textContent: name })));
  const pages = element('input', { type: 'number', min: 1, max: 5000, placeholder: 'Pages', ariaLabel: `Pages in ${item.title}` });
  const li = element('li', {}, check,
    element('div', {}, element('a', { className: 'title', href: item.url, target: '_blank', rel: 'noreferrer', textContent: item.title }), note),
    element('div', { className: 'side' }, pages, depth, time));

  check.onchange = () => { item.selected = check.checked; update(); };
  depth.onchange = () => { item.depth = depth.value; update(); };
  pages.oninput = () => { item.words = Math.max(0, Number(pages.value) || 0) * WORDS_PER_PAGE; update(); };

  item.refresh = () => {
    check.checked = item.selected;
    depth.value = item.depth;
    li.classList.toggle('off', !item.selected);
    note.textContent = item.busy ? 'Reading…' : item.note || new URL(item.url).hostname;
    note.classList.toggle('warn', item.failed && !item.words);
    pages.hidden = !item.failed;
    depth.hidden = !item.words;
    time.hidden = !item.words;
    time.textContent = item.words ? formatMinutes(minutes(item)) : '';
  };
  return li;
}

function update() {
  items.forEach(item => item.refresh());
  const chosen = items.filter(item => item.selected);
  const total = chosen.filter(item => item.words).reduce((sum, item) => sum + minutes(item), 0);
  const missing = chosen.filter(item => !item.words).length;
  const working = items.some(item => item.busy);
  $('estimate').disabled = working || !chosen.length;
  $('estimate').textContent = working ? 'Reading…' : 'Estimate time';

  if (!total) {
    $('total').textContent = 'Pick your readings';
    $('daily').textContent = 'Tick the ones you need to read, then estimate the time.';
    return;
  }
  $('total').textContent = `About ${formatMinutes(total)}`;
  const parts = [];
  if ($('due').value) {
    const days = daysUntil($('due').value);
    if (days === 0) parts.push('That date has passed. Pick a new one.');
    else if (days === 1) parts.push('All of it is due today.');
    else parts.push(`${formatMinutes(total / days)} a day for ${days} days, starting today.`);
  } else {
    parts.push('Add a finish date to split it into days.');
  }
  if (missing) parts.push(`${missing} ${missing === 1 ? 'reading is' : 'readings are'} not counted yet.`);
  $('daily').textContent = parts.join(' ');
}

// Links inside a Google Doc only become visible once we've opened it.
function addLinks(item, found) {
  const fresh = found.filter(link => !items.some(other => other.url === link.url)).slice(0, 200).map(newItem);
  if (!fresh.length) return;
  items.push(...fresh);
  $('list').append(...fresh.map(row));
  item.note += `. ${fresh.length} ${fresh.length === 1 ? 'link' : 'links'} found, listed below: tick any you need to read`;
}

$('estimate').onclick = async () => {
  const todo = items.filter(item => item.selected && !item.words);
  if (!todo.length) return update();

  // Ask only for the sites these readings are on.
  const origins = [...new Set(todo.flatMap(item => originsFor(item.url)))];
  const allowed = await chrome.permissions.request({ origins }).catch(() => false);

  todo.forEach(item => { item.busy = allowed; item.failed = !allowed; item.note = allowed ? '' : 'No permission to open it. Enter the pages'; });
  update();
  if (!allowed) return;

  for (const item of todo) {
    try {
      const { found = [], ...result } = await measure(item.url);
      Object.assign(item, result, { failed: false });
      if (item.isPage) addLinks(item, found);
    } catch (error) {
      Object.assign(item, { failed: true, note: error.message });
    }
    item.busy = false;
    update();
  }
};

$('none').onclick = () => { items.forEach(item => { item.selected = false; }); update(); };
$('due').onchange = update;
$('speed').oninput = update;
$('speed').onchange = () => { $('speed').value = speed(); chrome.storage.local.set({ speed: speed() }); update(); };

// Reading speed test
let started = 0;
function resetTest() {
  started = 0;
  $('passage').hidden = true;
  $('intro').textContent = 'Press start, read at your normal pace, then press done.';
  $('timer').textContent = 'Start';
}
$('test').onclick = () => { resetTest(); $('dialog').showModal(); };
$('close').onclick = () => $('dialog').close();
$('timer').onclick = () => {
  if (!started) {
    started = performance.now();
    $('passage').hidden = false;
    $('timer').textContent = 'Done';
    return;
  }
  const result = Math.round(countWords($('passage').textContent) / ((performance.now() - started) / 60000));
  if (result > 1000 || result < 50) {
    resetTest();
    $('intro').textContent = "That didn't look like a normal read. Try again.";
    return;
  }
  $('speed').value = result;
  $('speed').onchange();
  $('dialog').close();
};

$('page').textContent = scan.page;
$('speed').value = saved.speed;
$('list').append(...items.map(row));
if (!items.length) {
  $('empty').hidden = false;
  $('empty').textContent = scan.error || 'No links found here. Open the page that lists your readings, then click the icon again.';
  $('none').hidden = true;
}
update();
