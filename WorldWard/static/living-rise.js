'use strict';
// Rise on the living duchy (engine profile rise-world-1). This page sends the player's choices and commands to
// the local host and shows what the engine returns. It never decides an outcome or changes the game itself.
const $ = selector => document.querySelector(selector);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
let token = null, game = null, tab = 'household', selected = null, pending = null, actReply = null, seenKnown = null, busy = false;
const LABELS = {money: 'money', barley: 'barley', oats: 'oats', pulses: 'pulses', onions: 'onions'};
const nice = id => LABELS[id] || String(id).replace(/_/g, ' ');

async function api(path, body) {
  const options = {headers: {'X-IRGS-Token': token || ''}};
  if (body !== undefined) Object.assign(options, {method: 'POST', body: JSON.stringify(body), headers: {...options.headers, 'Content-Type': 'application/json'}});
  const response = await fetch('/api/' + path, options);
  const data = await response.json().catch(() => ({error: 'The host sent an unreadable answer'}));
  if (!response.ok) throw new Error(data.error || 'The host refused this request');
  return data;
}
const requestId = () => 'lr-' + (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
function setSaved(text) { $('#lr-saved').textContent = text; }
function setBusy(on, text) {
  busy = on; $('#lr-busy').hidden = !on; if (text) $('#lr-busy-text').textContent = text;
  document.querySelectorAll('[data-cmd],[data-wait],#lr-act-send,#lr-routine').forEach(el => el.disabled = on);
}
function clock(day, hour) { return `Day ${day + 1}, ${String(hour).padStart(2, '0')}:00`; }
function placeName(id) { return game?.map?.settlements?.find(s => s.id === id)?.name || id; }

// ------------------------------------------------------------------ start screen
async function renderStart(error) {
  $('#lr-clock').textContent = '';
  let saves = [];
  try { const data = await api('campaigns'); token = data.token; saves = data.campaigns.filter(c => c.kind === 'living-rise'); setSaved('Ready'); }
  catch (e) { setSaved('Host unavailable'); error = error || e.message; }
  $('#lr-main').innerHTML = `<div class="lr-start">
  <section class="lr-card lr-hero"><span class="eyebrow">A NEW GAME</span><h2>Found a household on a grant of land.</h2>
    <p>You hold a lawful grant within a day's walk of Greywater Reach, in a duchy that lives day by day: its villages, a city, carriers and councils. What you attempt, the world answers.</p>
    <form id="lr-new" novalidate>
      <div class="lr-fields">
        <label class="wide">Name this game<input name="name" maxlength="100" required placeholder="My founding"></label>
        <label>Founder's name<input name="founder_name" maxlength="80" placeholder="You"></label>
        <label>Founder's age<input name="founder_age" type="number" min="16" max="60" placeholder="from the data file"></label>
        <label>Founder<select name="founder_sex"><option value="">as the data file sets</option><option value="female">a woman</option><option value="male">a man</option></select></label>
        <label>Household name<input name="household_name" maxlength="80" placeholder="your household"></label>
        <label class="wide">Name for your place<input name="settlement_name" maxlength="80" placeholder="the clearing"></label>
      </div>
      <span class="eyebrow">WHO COMES WITH YOU</span>
      <div class="lr-company" role="radiogroup" aria-label="Company">
        <label><input type="radio" name="company" value="solo" checked><span>Alone<small>The founder only.</small></span></label>
        <label><input type="radio" name="company" value="sibling"><span>With a sibling<small>An adult brother or sister.</small></span></label>
        <label><input type="radio" name="company" value="family"><span>With family<small>A spouse and a child.</small></span></label>
      </div>
      <p class="lr-error" id="lr-new-error" role="status">${esc(error || '')}</p>
      <button class="primary" id="lr-new-submit">Begin (about 10 seconds)</button>
    </form></section>
  <section class="lr-card"><span class="eyebrow">YOUR SAVED GAMES</span><h3>Continue</h3>
    ${saves.length ? `<ul class="lr-saves">${saves.map(s => `<li><span><strong>${esc(s.name)}</strong><br><small class="note">${esc(s.revision)} command${s.revision === 1 ? '' : 's'} played</small></span><button data-open="${esc(s.id)}">Continue →</button></li>`).join('')}</ul>` : '<p class="note">No living Rise games yet.</p>'}
    <p class="note">Games are kept in WorldWard's save folder after every command. Moving one to Trash in the main app keeps it recoverable.</p>
    <p><a href="/#/content-library" class="note">← Back to the WorldWard library</a></p></section></div>`;
  document.querySelectorAll('[data-open]').forEach(b => b.onclick = () => { location.hash = b.dataset.open; });
  $('#lr-new').onsubmit = async event => {
    event.preventDefault();
    const form = new FormData(event.target), body = {request_id: requestId()};
    for (const [k, v] of form.entries()) if (String(v).trim()) body[k] = k === 'founder_age' ? Number(v) : String(v).trim();
    if (!body.name) { $('#lr-new-error').textContent = 'Name this game first.'; return; }
    setBusy(true, 'Building the duchy…');
    try { const made = await api('living-rise/create', body); location.hash = made.id; }
    catch (e) { $('#lr-new-error').textContent = e.message; }
    finally { setBusy(false); }
  };
}

// ------------------------------------------------------------------ game screen
async function loadGame(id) {
  if (!token) { const data = await api('campaigns'); token = data.token; }
  game = await api('living-rise/game/' + encodeURIComponent(id));
  if (seenKnown === null) seenKnown = game.known_total;
  setSaved('Saved · ' + game.revision + ' command' + (game.revision === 1 ? '' : 's'));
  renderGame();
}

function journal() {
  const items = game.known, first = game.known_total - items.length;
  let day = null; const out = [];
  items.forEach((k, i) => {
    if (k.day !== day) { day = k.day; out.push(`<li class="day">Day ${k.day + 1}</li>`); }
    const fresh = first + i >= seenKnown;
    out.push(`<li class="${fresh ? 'new' : ''}"><span class="meta">${String(k.hour ?? 0).padStart(2, '0')}:00 · ${k.how === 'saw' ? 'you saw' : k.how === 'told' ? 'you were told' : esc(k.how)}${k.where ? ' · ' + esc(placeName(k.where)) : ''}</span>${esc(k.text)}</li>`);
  });
  return out.join('') || '<li>Nothing yet.</li>';
}

function replyMarkup() {
  if (!actReply) return '';
  const {receipt} = actReply, r = receipt.result || {};
  const who = id => (game.people.here.find(p => p.id === id) || game.household.members.find(p => p.id === id) || {}).name || id;
  if (!receipt.committed && r.status === 'clarify') return `<div class="lr-reply ask"><strong>${esc(r.question)}</strong>${(r.questions || []).filter(q => q !== r.question).map(q => '<br>' + esc(q)).join('')}<br><span class="note">Nothing happened yet. Change your words and send again.</span></div>`;
  if (!receipt.committed && r.status === 'confirm') return `<div class="lr-reply ask"><strong>Before you try this:</strong><ul>${(r.warnings || []).map(w => `<li>${esc(w)}</li>`).join('')}</ul><button id="lr-confirm" class="primary">Go ahead</button> <button id="lr-cancel" class="link">Think again</button></div>`;
  if (!receipt.committed) return `<div class="lr-reply no"><strong>${receipt.verb === 'act' || !receipt.verb ? 'That can\'t be attempted.' : 'Not done.'}</strong><ul>${(r.actions || []).filter(a => a.reason).map(a => `<li>${esc(a.verb)}: ${esc(a.reason)}</li>`).join('') || `<li>${esc(r.reason || receipt.reason || 'The engine refused it.')}</li>`}</ul></div>`;
  const tries = r.attempts || [], said = r.said || [];
  const told = game.known.slice(Math.max(0, game.known.length - (game.known_total - (actReply.knownBefore ?? game.known_total)))).filter(k => k.kind === 'attempt');
  if (!tries.length && !said.length) return `<div class="lr-reply no"><strong>Nothing in those words is something the engine can play yet, so nothing happened.</strong><br><span class="note">It plays now: ${esc(game.freetext_verbs.join(', '))}. Waiting, walking and asking a council for help have their own buttons.</span></div>`;
  if (told.length && tries.some(a => a.facts?.length)) return `<div class="lr-reply done"><strong>What happened</strong><ul>${said.map(s => `<li>You said “${esc(s.words)}”${s.heard_by?.length ? ' (heard by ' + esc(s.heard_by.map(who).join(', ')) + ')' : ' (nobody heard)'}.</li>`).join('')}${told.map(k => `<li>${esc(k.text)}</li>`).join('')}</ul></div>`;
  return `<div class="lr-reply done"><strong>What happened</strong><ul>${said.map(s => `<li>You said “${esc(s.words)}”${s.heard_by?.length ? ' (heard by ' + esc(s.heard_by.map(who).join(', ')) + ')' : ' (nobody heard)'}.</li>`).join('')}${tries.map(a => `<li>You tried to ${esc(a.verb)}${a.target ? ' ' + esc(who(a.target)) : ''}: <strong>${esc(String(a.status).replace(/_/g, ' '))}</strong>${a.reason ? ' — ' + esc(a.reason) : ''}${a.status === 'not_simulated' ? ' (recorded; the engine does not play this yet)' : ''}</li>`).join('')}</ul>${(r.hopes || []).length ? `<span class="note">Your hopes (${esc(r.hopes.map(h => h.text).join('; '))}) are kept as intentions, not facts.</span>` : ''}</div>`;
}

function householdPanel() {
  const h = game.household;
  return `<div class="lr-stat"><div><b>${esc(h.food_days)}</b><span>days of food</span></div><div><b>${esc(h.members.length)}</b><span>in the household</span></div><div><b>${esc(h.home ? 'yes' : 'not yet')}</b><span>a home built</span></div></div>
  <h3>${esc(h.name)}</h3>
  <table class="lr-table"><tr><th>Who</th><th>Age</th><th>Work</th><th>Health</th></tr>${h.members.map(m => `<tr><td>${esc(m.name)} ${m.player ? '<span class="tag you">you</span>' : ''}${m.away ? ' <span class="tag">away</span>' : ''}</td><td class="num">${esc(m.age)}</td><td>${esc(m.job)}</td><td>${m.health === 'well' ? 'well' : `<span class="tag bad">${esc(m.health)}</span>`}</td></tr>`).join('')}</table>
  <h3 class="gap">What you hold</h3>
  <table class="lr-table">${h.stock.map(s => `<tr><td>${esc(nice(s.material))}</td><td class="num">${esc(s.display)}</td></tr>`).join('') || '<tr><td>Nothing</td></tr>'}</table>
  ${h.seed.length ? `<p class="note">Kept for seed: ${h.seed.map(s => esc(nice(s.material)) + ' ' + esc(s.display)).join(', ')}</p>` : ''}
  <h3 class="gap">Fields and work</h3>
  <table class="lr-table">${h.fields.map(f => `<tr><td>${esc(nice(f.crop))} field</td><td class="num">${esc((f.area_m2 / 10000).toFixed(2))} ha</td><td>${esc(f.state)}</td></tr>`).join('')}${h.projects.map(p => `<tr><td>${esc(nice(p.type))}</td><td class="num">${esc(p.labour_left_hours)} h of work left</td><td>${esc(p.status)}</td></tr>`).join('')}</table>`;
}

function peoplePanel() {
  const here = game.people.here;
  return `<h3>At ${esc(placeName(game.people.at))}</h3><p class="note">Only the people you can see where you are now.</p>
  ${here.length ? `<table class="lr-table"><tr><th>Name</th><th>Age</th><th>Work</th></tr>${here.map(p => `<tr><td>${esc(p.name)}</td><td class="num">${esc(p.age)}</td><td>${esc(p.job)}</td></tr>`).join('')}</table>` : '<p>Nobody else is here.</p>'}`;
}

function mapPanel() {
  const m = game.map, side = m.side_cells || 120, pos = Object.fromEntries(m.settlements.map(s => [s.id, s]));
  const roads = m.roads.filter(r => pos[r.from] && pos[r.to]).map(r => `<line class="road" x1="${pos[r.from].x}" y1="${pos[r.from].y}" x2="${pos[r.to].x}" y2="${pos[r.to].y}"/>`).join('');
  const size = s => ({city: 2.6, town: 2, 'large village': 1.6, village: 1.3}[s.level] || 1);
  const dots = m.settlements.map(s => `<g><circle class="place${s.id === m.home ? ' home' : ''}${s.id === m.you_are_at ? ' here' : ''}${s.id === selected ? ' sel' : ''}" data-place="${esc(s.id)}" cx="${s.x}" cy="${s.y}" r="${size(s) + (s.id === m.you_are_at ? .6 : 0)}" tabindex="0" role="button" aria-label="${esc(s.name)}"><title>${esc(s.name)} · ${esc(s.level)}</title></circle><text x="${s.x + size(s) + .8}" y="${s.y + 1}">${esc(s.name)}</text></g>`).join('');
  const pick = pos[selected];
  const list = [...m.settlements].sort((a, b) => (a.road_hours_from_you ?? -1) - (b.road_hours_from_you ?? -1));
  return `<div class="lr-map"><svg viewBox="-4 -4 ${side + 8} ${side + 8}" role="img" aria-label="Map of the duchy">${roads}${dots}</svg>
  <p class="note">Gold is where you are; green is your own place when you are away. The duchy is ${esc(m.side_km)} km across.</p>
  ${pick ? `<div class="lr-reply"><strong>${esc(pick.name)}</strong> · ${esc(pick.level)}<br>${pick.id === m.you_are_at ? 'You are here.' : pick.road_hours_from_you == null ? 'No road leads there.' : `${esc(pick.road_hours_from_you)} hours' walk by road. ` + `<button data-cmd="go" data-to="${esc(pick.id)}" class="primary">Walk there</button>`}</div>` : '<p class="note">Choose a place on the map or in the list.</p>'}
  <div class="lr-map-list"><table class="lr-table"><tr><th>Place</th><th>Size</th><th>Walk</th><th></th></tr>${list.map(s => `<tr><td>${esc(s.name)}${s.id === m.home ? ' <span class="tag you">yours</span>' : ''}${s.id === m.you_are_at ? ' <span class="tag">here</span>' : ''}</td><td>${esc(s.level)}</td><td class="num">${s.road_hours_from_you == null ? (s.id === m.you_are_at ? '—' : 'no road') : esc(s.road_hours_from_you) + ' h'}</td><td>${s.id !== m.you_are_at && s.road_hours_from_you != null ? `<button data-cmd="go" data-to="${esc(s.id)}">Walk</button>` : ''}</td></tr>`).join('')}</table></div></div>`;
}

function marketPanel() {
  const k = game.market;
  if (!k.carrier_of) return '<h3>No carrier calls here</h3><p class="note">No carrier\'s round includes this place.</p>';
  return `<h3>The carrier from ${esc(k.carrier_name)}</h3>${k.calls ? `<p class="lr-reply ${k.calls.here ? 'done' : ''}">${esc(k.calls.when)}</p>` : ''}<p class="note">What the carrier who calls here is carrying now, at the published prices (per kilogram, or per item).</p>
  <table class="lr-table"><tr><th>Goods</th><th>Carried</th><th>Price</th></tr>${k.goods.map(g => `<tr><td>${esc(nice(g.material))}</td><td class="num">${esc(g.display)}</td><td class="num">${esc(g.price_display)}</td></tr>`).join('')}</table>
  <p class="note">${game.verbs.includes('buy') || game.freetext_verbs.includes('buy') ? 'To buy or sell, write it in the box, for example “I buy 5 kg of oats from the carrier”.' : 'Buying and selling are not played by this game\'s rules; they come with the everyday verbs (rise-world-2).'}</p>`;
}

function councilPanel() {
  const c = game.council, away = game.at !== game.map.home;
  return `<h3>${esc(game.at_name || 'Here')}</h3>
  <table class="lr-table"><tr><td>Leader</td><td>${esc(c.leader || 'none chosen yet')}</td></tr><tr><td>Council</td><td>${esc(c.council.join(', ') || 'no council yet')}</td></tr><tr><td>Treasury</td><td class="num">${esc(c.treasury_display)}</td></tr></table>
  ${away ? `<p class="gap"><button data-cmd="ask_help" class="primary">Ask this council to help your place</button></p><p class="note">The council votes; the engine decides. You can ask once every 30 days.</p>` : '<p class="note">To ask a council for help, walk to its settlement first.</p>'}`;
}

const PANELS = {household: ['Household', householdPanel], people: ['People here', peoplePanel], map: ['Map & travel', mapPanel], market: ['Carrier\'s market', marketPanel], council: ['Council', councilPanel]};

function renderGame() {
  const g = game, home = g.at === g.map.home;
  $('#lr-clock').innerHTML = `<b>${esc(clock(g.day, g.hour))}</b>${esc(g.name)}`;
  const draft = $('#lr-text')?.value || '';
  $('#lr-main').innerHTML = `<div class="lr-game">
  <div class="lr-timebar"><div class="where">${home ? 'At home' : 'Visiting ' + esc(g.at_name)}<small>${esc(g.home_name)} · ${esc(g.household.name)} · rules ${esc(g.profile)}</small></div>
    ${home ? '' : '<button data-cmd="go" data-to="' + esc(g.map.home) + '">Walk home</button>'}
    <button data-wait='{"hours":1}'>Wait 1 hour</button><button data-wait='{"hours":6}'>6 hours</button><button data-wait='{"days":1}'>1 day</button><button data-wait='{"days":7}'>7 days</button><button data-wait='{"until":"event","max_days":30}' class="primary">Until something happens</button>
    <label class="lr-toggle"><input type="checkbox" id="lr-routine" ${g.household.routine ? 'checked' : ''}> Follow the household routine while waiting</label></div>
  <section class="lr-journal"><div class="lr-known" id="lr-known" tabindex="0" aria-label="What you have learned"><span class="eyebrow">WHAT YOU HAVE LEARNED</span><ol>${journal()}</ol></div>
    <form class="lr-act" id="lr-act"><label for="lr-text">WHAT DO YOU ATTEMPT?</label><textarea id="lr-text" rows="3" maxlength="2000" placeholder="Say or do something, for example: I ask Hale how the barley looks.">${esc(draft)}</textarea>
      <div class="row"><small class="note">Your words are an attempt. The engine decides what happens.</small><button class="primary" id="lr-act-send">Attempt →</button></div>${replyMarkup()}
      <div id="lr-retry"></div></form></section>
  <section class="lr-panels"><div class="lr-tabs" role="tablist">${Object.entries(PANELS).map(([k, [t]]) => `<button role="tab" data-tab="${k}" aria-selected="${tab === k}">${esc(t)}</button>`).join('')}</div><div class="lr-panel" role="tabpanel">${PANELS[tab][1]()}</div></section></div>`;
  const known = $('#lr-known'); known.scrollTop = known.scrollHeight;
  bind();
  if (pending) showRetry();
}

function bind() {
  document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; renderGame(); });
  document.querySelectorAll('[data-place]').forEach(c => { c.onclick = () => { selected = c.dataset.place; renderGame(); }; c.onkeydown = e => { if (e.key === 'Enter') c.onclick(); }; });
  document.querySelectorAll('[data-wait]').forEach(b => b.onclick = () => {
    const args = JSON.parse(b.dataset.wait);
    send('wait', args, args.until ? 'Waiting until something happens (up to 30 days)…' : `Waiting ${args.days ? args.days + ' day' + (args.days > 1 ? 's' : '') : args.hours + ' hour' + (args.hours > 1 ? 's' : '')}…`);
  });
  document.querySelectorAll('[data-cmd]').forEach(b => b.onclick = () => {
    if (b.dataset.cmd === 'go') send('go', {to: b.dataset.to}, 'Walking to ' + placeName(b.dataset.to) + '…');
    if (b.dataset.cmd === 'ask_help') send('ask_help', {}, 'The council meets and votes…');
  });
  $('#lr-routine').onchange = e => send('routine', {follow: e.target.checked}, 'Changing the routine…');
  $('#lr-act').onsubmit = e => { e.preventDefault(); const text = $('#lr-text').value.trim(); if (text) send('act', {text}, 'Your attempt plays out… (everyday work takes hours, and the duchy lives through them)'); };
  $('#lr-text').onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) $('#lr-act').requestSubmit(); };
  if ($('#lr-confirm')) {
    $('#lr-confirm').onclick = e => { e.preventDefault(); send('act', {text: actReply.receipt.args.text, confirmed: true}, 'Your attempt plays out…'); };
    $('#lr-cancel').onclick = e => { e.preventDefault(); actReply = null; renderGame(); };
  }
}

function showRetry() {
  const box = $('#lr-retry'); if (!box) return;
  box.innerHTML = `<div class="lr-reply no"><strong>The last command did not reach a saved answer:</strong> ${esc(pending.error)}<br><button id="lr-retry-btn">Check / retry the same command</button> <button id="lr-drop" class="link">Forget it</button><br><span class="note">Retrying sends the same request, so it is never played twice.</span></div>`;
  $('#lr-retry-btn').onclick = e => { e.preventDefault(); const p = pending; send(p.verb, p.args, 'Checking…', p.request_id); };
  $('#lr-drop').onclick = e => { e.preventDefault(); pending = null; renderGame(); };
}

async function send(verb, args, text, reuse) {
  if (busy || !game) return;
  const id = reuse || requestId();
  pending = {request_id: id, verb, args, error: ''};
  seenKnown = game.known_total;
  setBusy(true, text); setSaved('Saving…');
  try {
    const out = await api('living-rise/command', {id: game.id, revision: game.revision, request_id: id, verb, args});
    pending = null;
    const r = out.receipt;
    if (verb === 'act') { actReply = {...out, knownBefore: seenKnown}; if (r.committed && (r.result?.attempts?.length || r.result?.said?.length) && $('#lr-text')) $('#lr-text').value = ''; }
    else actReply = null;
    if (!r.committed && verb !== 'act') alertLine(r.reason || r.result?.reason || 'The engine refused this command.');
    else if (verb === 'go' && r.result && r.result.moved === false) alertLine('You could not go: ' + r.result.reason);
    else if (verb === 'ask_help' && r.result && r.result.asked === false) alertLine(r.result.reason);
    await loadGame(game.id);
  } catch (e) {
    pending.error = e.message; setSaved('Not saved');
    renderGame();
  } finally { setBusy(false); }
}
function alertLine(message) { actReply = {receipt: {verb: 'other', committed: false, result: {status: 'rejected', reason: message}}}; }

async function route() {
  const id = location.hash.replace(/^#\/?/, '');
  game = null; actReply = null; pending = null; seenKnown = null; selected = null;
  if (!id) return renderStart();
  try { setBusy(true, 'Opening your game…'); await loadGame(id); }
  catch (e) { renderStart(e.message); }
  finally { setBusy(false); }
}
window.addEventListener('hashchange', route);
setInterval(() => { fetch('/api/session/ping').catch(() => {}); }, 30000);
route();
