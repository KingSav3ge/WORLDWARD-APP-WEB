'use strict';
// Rise on the living duchy (rise-world-1) in the local app: start a game through the real page, use every panel,
// free text, travel and a council, then play 30 days with the wait buttons. Checks that every command is kept in
// the save store, that a reload resumes the same game, and that a retried request is never played twice.
// Optional: LIVING_RISE_SHOTS=<folder> saves screenshots.
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert/strict');
const {spawn} = require('child_process'), {chromium} = require('playwright');
const hostCode = String.raw`
import json,sys
from pathlib import Path
sys.path.insert(0,str(Path(sys.argv[1])/'WorldWard'))
from server import make_server
folder=Path(sys.argv[2])
host=make_server(0,folder/'saves',reference_config=folder/'no-personal-config.json',reference_cache=folder/'cache',solo_configuration=None)
(folder/'host.json').write_text(json.dumps({'port':host.server_port}))
try:host.serve_forever()
except KeyboardInterrupt:pass
finally:host.server_close()
`;
const DAYS = Number(process.env.LIVING_RISE_DAYS || 30);
const clock = g => `day ${g.day + 1} ${String(g.hour).padStart(2, '0')}:00`;
(async () => {
  const root = path.resolve(__dirname, '..'), folder = fs.mkdtempSync(path.join(os.tmpdir(), 'irgs-living-rise-'));
  const shots = process.env.LIVING_RISE_SHOTS;
  const child = spawn('python3', ['-B', '-c', hostCode, root, folder], {stdio: ['ignore', 'ignore', 'pipe']});
  let hostError = '', browser;
  child.stderr.on('data', chunk => hostError += chunk);
  const started = Date.now(), log = message => console.log(`[${((Date.now() - started) / 1000).toFixed(0)} s] ${message}`);
  try {
    const metadata = path.join(folder, 'host.json'), deadline = Date.now() + 30000;
    while (!fs.existsSync(metadata)) { if (child.exitCode !== null || Date.now() > deadline) throw Error('Host unavailable: ' + hostError); await new Promise(r => setTimeout(r, 50)); }
    const origin = 'http://127.0.0.1:' + JSON.parse(fs.readFileSync(metadata)).port;
    browser = await chromium.launch(process.env.IRGS_CHROMIUM ? {executablePath: process.env.IRGS_CHROMIUM, args: ['--no-sandbox']} : {});
    const page = await browser.newPage({viewport: {width: 1366, height: 900}, deviceScaleFactor: process.env.LIVING_RISE_SHOTS ? 2 : 1}), errors = [], external = [], commands = [];
    page.setDefaultTimeout(180000);
    const mainApp = [];  // the main app's own pages are checked by their own qualifiers
    const note = text => (new URL(page.url()).pathname === '/living-rise' ? errors : mainApp).push(text);
    page.on('pageerror', e => note(e.message));
    page.on('console', m => { if (m.type() === 'error') note(m.text()); });
    await page.route('**/*', route => { const url = route.request().url(); if (!url.startsWith(origin + '/')) { external.push(url); return route.abort(); } return route.continue(); });
    page.on('requestfinished', async request => { if (request.url().endsWith('/api/living-rise/command')) { const response = await request.response(); commands.push({body: request.postDataJSON(), result: await response.json()}); } });
    const shot = async name => { if (shots) { fs.mkdirSync(shots, {recursive: true}); await page.screenshot({path: path.join(shots, name + '.png'), fullPage: false}); } };
    const view = () => page.evaluate(() => game);
    const idle = () => page.waitForFunction(() => !busy && game);

    // 1. New game
    await page.goto(origin + '/living-rise');
    await page.locator('#lr-new').waitFor();
    await shot('01-new-game');
    await page.fill('input[name=name]', 'Qualifier founding');
    await page.fill('input[name=founder_name]', 'Aldith');
    await page.fill('input[name=household_name]', 'the Aldith household');
    await page.fill('input[name=settlement_name]', 'Ashford');
    await page.check('input[name=company][value=family]');
    await page.click('#lr-new-submit');
    await page.locator('.lr-game').waitFor();
    await idle();
    let g = await view();
    log(`new game ${g.id} (${g.profile}): day ${g.day + 1}, ${g.household.members.length} in the household, at ${g.at_name}`);
    assert.equal(g.kind, 'living-rise'); assert.equal(g.household.members.length, 3); assert.equal(g.revision, 0);
    assert.equal(g.household.members.find(m => m.player).name, 'Aldith');
    const record = () => JSON.parse(fs.readFileSync(path.join(folder, 'saves', g.id + '.json'), 'utf8'));
    assert.equal(record().kind, 'living-rise');
    assert(fs.existsSync(path.join(folder, 'saves', 'living-rise', g.id + '.json.gz')), 'the game file is in the save store');
    const listed = await (await page.request.get(origin + '/api/campaigns')).json();
    assert(listed.campaigns.some(c => c.id === g.id && c.kind === 'living-rise'), 'the game is listed with the saved campaigns');
    assert(await page.locator('#lr-known li').count() >= 2, 'the founder knows about the grant');
    await shot('02-household');

    // 2. Every panel
    for (const [tab, text] of [['people', 'At '], ['map', 'km across'], ['market', 'carrier'], ['council', 'Treasury'], ['household', 'What you hold']]) {
      await page.click(`[data-tab=${tab}]`);
      await page.locator('.lr-panel').filter({hasText: text}).waitFor();
      if (tab === 'map') await shot('03-map');
      if (tab === 'market') await shot('04-market');
    }
    log('household, people, map, market and council panels all show');

    // 3. Free text
    await page.fill('#lr-text', 'I gather firewood at the edge of the woods');
    await page.click('#lr-act-send'); await idle();
    const gatherReply = await page.locator('.lr-reply').first().innerText();
    log('free text "I gather firewood…": ' + gatherReply.replace(/\s+/g, ' ').slice(0, 160));
    await page.fill('#lr-text', 'I punch the steward in the mouth');
    await page.click('#lr-act-send'); await idle();
    const strikeReply = await page.locator('.lr-reply').first().innerText();
    assert.match(strikeReply, /\?|can't|Before you try/, 'a clarifying question, a refusal or a warning');
    log('free text "I punch the steward…": ' + strikeReply.replace(/\s+/g, ' ').slice(0, 160));
    await page.fill('#lr-text', 'I say "We will build before the frost" to Hale');
    await page.click('#lr-act-send'); await idle();
    log('free text speech: ' + (await page.locator('.lr-reply').first().innerText()).replace(/\s+/g, ' ').slice(0, 160));
    await shot('05-free-text');
    if ((await view()).freetext_verbs.includes('gather')) {  // the everyday verbs (rise-world-2)
      while ((await view()).hour < 8) { await page.click('[data-wait=\'{"hours":1}\']'); await idle(); }  // work waits for daylight
      for (const words of ['I gather timber for 3 hours', 'I work on the hovel for 4 hours', 'I cook supper']) {
        const t = Date.now(), before = await view();
        await page.fill('#lr-text', words); await page.click('#lr-act-send'); await idle();
        const after = await view(), reply = (await page.locator('.lr-reply').first().innerText()).replace(/\s+/g, ' ');
        log(`everyday "${words}" (${((Date.now() - t) / 1000).toFixed(1)} s, ${clock(before)} -> ${clock(after)}): ${reply.slice(0, 220)}`);
      }
      await shot('05b-everyday');
    }

    // 4. Travel, a council, and home again
    await page.click('[data-tab=map]');
    g = await view();
    const nearest = g.map.settlements.filter(s => s.road_hours_from_you != null && s.id !== g.map.home).sort((a, b) => a.road_hours_from_you - b.road_hours_from_you)[0];
    await page.click(`.lr-map-list button[data-to="${nearest.id}"]`); await idle();
    g = await view();
    assert.equal(g.at, nearest.id, 'the founder walked to ' + nearest.name);
    log(`walked to ${nearest.name} (${nearest.road_hours_from_you} h): now ${g.at_name}, day ${g.day + 1} ${g.hour}:00`);
    await page.click('[data-tab=council]');
    await page.click('[data-cmd=ask_help]'); await idle();
    g = await view();
    log('asked the council: ' + g.known.at(-1).text);
    await shot('06-council');
    await page.click('[data-cmd=go][data-to=home]'); await idle();
    g = await view();
    assert.equal(g.at, g.map.home, 'home again');
    log(`walked home: day ${g.day + 1} ${g.hour}:00`);

    // 5. Thirty days with the wait buttons
    await page.check('#lr-routine'); await idle();
    assert.equal((await view()).household.routine, true);
    const start = (await view()).day;
    while ((await view()).day - start < DAYS) {
      const left = DAYS - ((await view()).day - start);
      const button = left >= 7 ? '[data-wait=\'{"days":7}\']' : '[data-wait=\'{"days":1}\']';
      const before = await view();
      const t = Date.now();
      await page.click(button); await idle();
      g = await view();
      assert.equal(g.revision, before.revision + 1, 'each wait is one saved command');
      assert.equal(record().revision, g.revision, 'the save store has it');
      log(`waited to day ${g.day + 1} in ${((Date.now() - t) / 1000).toFixed(1)} s: food ${g.household.food_days} days, ${g.known_total} things known`);
    }
    await page.click('[data-wait=\'{"until":"event","max_days":30}\']'); await idle();
    g = await view();
    log(`waited until something happened: day ${g.day + 1}: ${g.known.at(-1)?.text}`);
    await shot('07-after-30-days');
    log('household after: ' + JSON.stringify({food_days: g.household.food_days, home: g.household.home, projects: g.household.projects, fields: g.household.fields, health: g.household.members.map(m => m.name + ' ' + m.health)}));

    // 6. Reload resumes the same game from the save store
    const before = await view();
    await page.reload(); await page.locator('.lr-game').waitFor(); await idle();
    g = await view();
    assert.equal(g.revision, before.revision); assert.equal(g.day, before.day); assert.equal(g.hour, before.hour);
    assert.equal(record()['living-rise'].log.length, g.log_length);
    // and a retried request is never played twice
    const last = commands.at(-1);
    const session = await (await page.request.get(origin + '/api/campaigns')).json();
    const again = await (await page.request.post(origin + '/api/living-rise/command', {headers: {'X-IRGS-Token': session.token}, data: last.body})).json();
    assert.deepEqual(again.receipt, last.result.receipt); assert.equal(again.replayed, true);
    assert.equal(record().revision, g.revision, 'the retry changed nothing');
    log(`reload resumed day ${g.day + 1}; a retried request returned the same receipt and changed nothing`);

    // 7. The main app lists it and sends it here
    await page.goto(origin + '/');
    await page.waitForFunction(() => { try { return typeof token === 'string' && campaignSummaries.length > 0 && view === 'home'; } catch (e) { return false; } });
    assert.match(page.url(), /\/$/, 'opening WorldWard does not jump into a living Rise game by itself');
    await Promise.all([page.waitForURL(/living-rise#/, {waitUntil: 'commit'}), page.evaluate(id => { openCampaign(id); }, g.id).catch(() => {})]);
    await page.locator('.lr-game').waitFor(); await idle();
    assert.equal((await view()).id, g.id);
    log('the main app opens the saved game in this screen');

    // 8. Phone width
    await page.setViewportSize({width: 390, height: 844});
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scrolling on a phone');
    await shot('08-phone');
    if (mainApp.length) log(`note: the main app's home page logged ${mainApp.length} console errors of its own (not this screen): ${mainApp[0].slice(0, 90)}`);
    assert.deepEqual(errors, []); assert.deepEqual(external, []);
    log(`PASS: ${DAYS} days played; ${g.revision} saved commands; no page errors; nothing loaded from outside`);
  } finally {
    if (browser) await browser.close();
    child.kill('SIGINT');
    fs.rmSync(folder, {recursive: true, force: true});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
