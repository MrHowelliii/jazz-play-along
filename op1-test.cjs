// The OP-1 page (op1.js), end to end in a browser against the built site (python3 -m http.server 8765 -d site):
//   node op1-test.cjs            (Chromium; PLUGIN=/path/jazzband.op1p also installs a real plugin file)
// A fake OP-1 answers op1r's update protocol over a fake Web MIDI, like jazzband-op1r's tests/companion.test.cjs.
// Covers: My list becomes the songbook (order, each tune's saved key / tempo / feel, melodies), Send to OP-1 (one
// jbsongs.op1p, a melody field in its text), Download, plugin install, Check memory and Remove, Back, no Web MIDI.
const pw = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const URL = process.env.SITE || 'http://127.0.0.1:8765/';

/* runs in the page: a Web MIDI access with one "OP-1" port pair; the device side uses the page's JazzCompanion */
function fakeMidi() {
  const log = window.__op1 = { paths: [], chunks: [], commits: 0, deletes: [], cmds: [] };
  let listener = null, written = 0;
  const files = [['jazzband', 138569], ['jbsongs', 99921], ['jbpiano', 1160229], ['jbdrums', 814265], ['steve', 719748], ['vapora', 477568], ['clouds', 50152]];
  const input = { id: 'in', name: 'OP-1', state: 'connected', open: async () => {}, addEventListener: (_, f) => { listener = f; }, removeEventListener: () => { listener = null; } };
  const output = { id: 'out', name: 'OP-1', state: 'connected', open: async () => {}, send(m) {
    const C = window.JazzCompanion, cmd = m[5], seq = m[6] | m[7] << 7, payload = C.unpack7(m.slice(8, -1));
    log.cmds.push(cmd);
    let status = 0, data = new Uint8Array();
    if (cmd === 1) data = C.u32(3);
    if (cmd === 8) data = new TextEncoder().encode('op1r TEST');
    if (cmd === 2) { written = 0; log.paths.push(new TextDecoder().decode(payload.slice(8)).replace(/\0$/, '')); log.chunks.push([]); }
    if (cmd === 3) {
      const offset = new DataView(payload.buffer, payload.byteOffset).getUint32(0, true);
      if (offset !== written) status = 5; else { log.chunks[log.chunks.length - 1].push(...payload.slice(4)); written += payload.length - 4; }
      data = C.u32(written);
    }
    if (cmd === 9) log.deletes.push(new TextDecoder().decode(payload).replace(/\0$/, ''));
    const list = log.full ? [...files, ['bubbler', 131436], ['delayed', 116016], ['snowglobe', 152744], ['jbguitar', 498937], ['jbbass', 514385], ['jbnylon', 150625]] : files;
    if (cmd === 10) { const i = payload[0] | payload[1] << 8; if (i >= list.length) status = 10; else data = C.join(C.u32(list[i][1]), new TextEncoder().encode(list[i][0] + '.op1p\0')); }
    if (cmd === 5) { status = ++log.commits % 2 ? 9 : 0; }                // "waiting for T1", then installed
    const reply = C.message(cmd | 64, seq, C.join(Uint8Array.of(status), data));
    setTimeout(() => listener?.({ data: reply }), 1);
  } };
  navigator.requestMIDIAccess = async () => ({ sysexEnabled: true, inputs: new Map([['in', input]]), outputs: new Map([['out', output]]), onstatechange: null });
}

(async () => {
  const browser = await pw.chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME, args: ['--no-sandbox'] } : {});
  const errors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 900, height: 900 }, acceptDownloads: true });
    await context.addInitScript(() => {
      localStorage.setItem('playalong.favs', JSON.stringify(['462jazz-74', '462jazz-60', '462jazz-35', 'not-a-tune']));
      localStorage.setItem('playalong.tune.462jazz-60', JSON.stringify({ tempo: 132, key: 2, feel: 1 }));
    });
    await context.addInitScript(fakeMidi);
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.on('dialog', d => d.accept());
    const $ = s => page.locator(s);
    await page.goto(URL + '#play=462jazz-59');
    await $('#player .bar').first().waitFor();

    // 1. My list links to the OP-1 page
    await page.evaluate(() => { document.body.classList.add('browsing'); });
    await $('#my-list .ml-op1').click();
    await $('#op1-page .op1-book li').first().waitFor();
    assert.ok(await page.evaluate(() => document.body.classList.contains('op1-view') && !document.getElementById('op1-page').hidden), 'the OP-1 page shows');
    const rows = await $('#op1-page .op1-book li').allTextContents();
    assert.equal(rows.length, 3, 'three tunes (an unknown id is left out)');
    assert.match(rows[0], /Blue Bossa/); assert.match(rows[1], /Autumn Leaves/); assert.match(rows[2], /A Child Is Born/);
    assert.match(rows[1], /Am · 132 BPM · ballad · melody/, 'Autumn Leaves in its saved key (G minor + 2 = A minor), tempo and feel: ' + rows[1]);
    assert.match(await $('#op1-page .op1-size').textContent(), /3 tunes \(3 with melody\).*takes 9 KB/);
    await page.screenshot({ path: 'op1-page.png', fullPage: true });

    // 2. Send to OP-1: one jbsongs.op1p, its text in My list order with the melody field
    await $('#op1-page .op1-send').click();
    await page.waitForFunction(() => /Songbook installed/.test(document.querySelector('#op1-page .op1-book-msg').textContent), null, { timeout: 30000 });
    const sent = await page.evaluate(() => {
      const L = window.__op1, bytes = Uint8Array.from(L.chunks[0]), C = window.JazzCompanion;
      const info = C.validatePlugin(bytes), all = new TextDecoder().decode(bytes), at = all.indexOf('BLUE BOSSA;'), text = all.slice(at, all.indexOf('\0', at));
      return { paths: L.paths, info, lines: text.split('\n').filter(Boolean) };
    });
    assert.deepEqual(sent.paths, ['plugins/jbsongs.op1p']);
    assert.equal(sent.info.name, 'jbsongs');
    assert.equal(sent.lines.length, 3);
    const al = sent.lines[1].split(';');
    assert.equal(al[0], 'AUTUMN LEAVES'); assert.equal(al[1], '9'); assert.equal(al[2], '1'); assert.equal(al[3], '1'); assert.equal(al[5], '132');
    assert.ok(al[7] && /^[A-Za-z0-9_-]+$/.test(al[7]), 'field 7: the melody');
    assert.match(await $('#op1-page .op1-chip').textContent(), /connected/);

    // 2b. a full OP-1: the send stops before anything is written, with how much is over
    await page.evaluate(() => { window.__op1.full = true; window.__op1.paths.length = 0; });
    await $('#op1-page .op1-send').click();
    await page.waitForFunction(() => /Not enough room on the OP-1/.test(document.querySelector('#op1-page .op1-book-msg').textContent), null, { timeout: 30000 });
    assert.deepEqual(await page.evaluate(() => window.__op1.paths), [], 'nothing sent to a full OP-1');
    await page.evaluate(() => { window.__op1.full = false; });

    // 3. Download jbsongs.op1p
    const [dl] = await Promise.all([page.waitForEvent('download'), $('#op1-page .op1-dl').click()]);
    assert.equal(dl.suggestedFilename(), 'jbsongs.op1p');

    // 4. Check memory: the list, the suggested removals, Remove
    await $('#op1-page .op1-check').click();
    await page.waitForFunction(() => document.querySelectorAll('#op1-page .op1-mem label').length === 7, null, { timeout: 15000 });
    assert.ok(await $('#op1-page .op1-mem input[value=jazzband]').isDisabled(), 'Jazz Band itself cannot be removed');
    await $('#op1-page .op1-mem input[value=clouds]').check();
    await $('#op1-page .op1-remove').click();
    await page.waitForFunction(() => window.__op1.deletes.length > 0, null, { timeout: 15000 });
    assert.ok((await page.evaluate(() => window.__op1.deletes)).some(d => /clouds/.test(d)), 'clouds removed');

    // 5. plugins: a real .op1p when given, else a rejected file
    if (process.env.PLUGIN) {
      await $('#op1-page .op1-files input').setInputFiles(process.env.PLUGIN);
      await page.waitForFunction(() => !document.querySelector('#op1-page .op1-install').disabled);
      await $('#op1-page .op1-install').click();
      await page.waitForFunction(() => window.__op1.paths.includes('plugins/jazzband.op1p'), null, { timeout: 60000 });
    }
    await $('#op1-page .op1-files input').setInputFiles({ name: 'notes.op1p', mimeType: 'application/octet-stream', buffer: Buffer.from('not a plugin') });
    await page.waitForFunction(() => /notes\.op1p:/.test(document.querySelector('#op1-page .op1-filelist').textContent));   /* read asynchronously */
    assert.ok(await $('#op1-page .op1-install').isDisabled(), 'a bad file is not sent');

    // 6. Back: the tune, as it was
    await page.locator('#appbar nav').getByRole('button', { name: 'Play', exact: true }).click();
    await page.waitForFunction(() => !document.body.classList.contains('op1-view'));
    assert.ok(await $('#op1-page').isHidden());

    // 7. no Web MIDI (Safari, iOS): a notice; Send disabled; Download still works
    const p2 = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    await p2.addInitScript(() => { localStorage.setItem('playalong.favs', JSON.stringify(['462jazz-74'])); delete Navigator.prototype.requestMIDIAccess; });
    p2.on('pageerror', e => errors.push(e.message));
    await p2.goto(URL + '#op1');
    await p2.locator('#op1-page .op1-book li').first().waitFor();
    assert.ok(await p2.locator('#op1-page .op1-warn').first().isVisible(), 'the no-USB notice');
    assert.ok(await p2.locator('#op1-page .op1-send').isDisabled() && !(await p2.locator('#op1-page .op1-dl').isDisabled()));
    await p2.screenshot({ path: 'op1-page-phone.png', fullPage: true });

    assert.deepEqual(errors, [], 'no page errors');
    console.log('op1-test: all passed');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
