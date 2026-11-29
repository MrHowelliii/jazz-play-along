// op1.js - the OP-1 page: what the Jazz Band companion did, inside the play-along. My list becomes the OP-1 songbook
// (in the key, tempo and feel each tune was last played here, with its melody), sent over USB to the Jazz Band plugin;
// plugins and sound packs install the same way; "Room on your OP-1" lists what is installed and frees memory.
// The protocol, the songbook file and the lead-sheet conversion are jazzband-op1r's companion-core.js (window.JazzCompanion).

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const get = (k, d) => { try { const v = localStorage.getItem('playalong.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } };
const KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const FEELS = ['swing', 'ballad', 'bossa nova'];
const KB = n => `${Math.round(n / 1024).toLocaleString()} KB`, MB = n => `${(n / 1048576).toFixed(2)} MB`;
const HAS_MIDI = typeof navigator !== 'undefined' && !!navigator.requestMIDIAccess;

/* the tunes of My list as OP-1 songs: each in the key, tempo and feel it was last played in here */
export function op1Songs(ids, leadsById) {
  const C = window.JazzCompanion, out = [];
  for (const id of ids) {
    const L = leadsById[id];
    if (!L || !L.bars?.length) continue;
    const mine = get('tune.' + id, {});
    try { out.push({ id, ...C.leadToSong(L, { transpose: mine.key || 0, tempo: mine.tempo, feel: mine.feel }) }); }
    catch (e) { console.warn('OP-1 songbook: skipped', L.title, e); }
  }
  return out;
}

export class Op1Page {
  constructor(root, { leadsById, favs, setFavs, onClose, beforeSend, onChip, open }) {
    this.root = root; this.leadsById = leadsById; this.favs = favs; this.onClose = onClose; this.beforeSend = beforeSend || (() => {});
    this.setFavs = setFavs || (() => {}); this.onChip = onChip || (() => {}); this.open = open || (() => {});
    this.access = null; this.client = null; this.busy = false; this.files = []; this.plan = null;
    root.innerHTML = `
      <div class="op1-top"><button type="button" class="op1-back">← Back</button><h2>OP-1</h2><span class="op1-chip" role="status">${HAS_MIDI ? 'Not connected' : 'No USB here'}</span></div>
      <p class="op1-lede">Send your tunes to the Jazz Band plugin on the OP-1, install plugins and sound packs, and make room. Plug the OP-1 in by USB in its normal mode (not disk mode).</p>
      <p class="op1-warn" ${HAS_MIDI ? 'hidden' : ''}>This browser has no USB MIDI (Safari, iPhone and iPad don't). Open the play-along in Chrome or Edge on a Mac or PC to talk to the OP-1. You can still download the songbook file below.</p>
      <section class="op1-card" aria-labelledby="op1-book-h">
        <h3 id="op1-book-h">Songbook</h3>
        <p class="op1-note">These tunes go to the OP-1 in this order, each in the key, tempo and feel you last played it here (it is <b>My list</b> on the Songs screen too). Tunes with <span class="op1-mel">♪</span> bring their melody: on the OP-1, push blue on PLAY for the MELODY view.</p>
        <div class="op1-book"></div>

        <div class="op1-bar"><div></div></div><p class="op1-size op1-note"></p>
        <div class="op1-actions"><button type="button" class="op1-send primary">Send to OP-1</button><button type="button" class="op1-dl">Download jbsongs.op1p</button><button type="button" class="op1-cancel" hidden>Cancel</button></div>
        <p class="op1-msg op1-book-msg" role="status"></p>
        <div class="op1-add">
          <h4>Add tunes</h4>
          <div class="op1-add-row"><input type="search" class="op1-search" placeholder="Search the lead sheets: title or composer" aria-label="Search the lead sheets" autocomplete="off" spellcheck="false">
            <label><input type="checkbox" class="op1-only-mel" checked> With melody</label></div>
          <ul class="op1-found" aria-label="Lead sheets found"></ul>
        </div>
      </section>
      <section class="op1-card" aria-labelledby="op1-pl-h">
        <h3 id="op1-pl-h">Plugins and sound packs</h3>
        <p class="op1-note">Any op1r plugin (.op1p): the Jazz Band plugin, its sound packs (jbpiano, jbbass, jbguitar, jbdrums, jbnylon) or others. All of them install together, with one T1.</p>
        <label class="op1-files"><input type="file" accept=".op1p" multiple> Choose .op1p files</label>
        <ul class="op1-filelist"></ul>
        <div class="op1-actions"><button type="button" class="op1-install primary" disabled>Install on OP-1</button></div>
        <p class="op1-msg op1-pl-msg" role="status"></p>
      </section>
      <section class="op1-card" aria-labelledby="op1-mem-h">
        <h3 id="op1-mem-h">Room on your OP-1</h3>
        <p class="op1-note">op1r loads every plugin into 4 MB at startup; one that doesn't fit is skipped. Check what is installed and remove what you don't use.</p>
        <div class="op1-actions"><button type="button" class="op1-check">Check memory</button><button type="button" class="op1-remove" hidden></button></div>
        <div class="op1-mem"></div>
        <p class="op1-msg op1-mem-msg" role="status"></p>
      </section>
      <p class="op1-note op1-foot">When a transfer finishes, press <b>T1</b> on the OP-1 to install (T2 cancels). It restarts with the new files.</p>`;
    const $ = s => root.querySelector(s);
    this.$ = $;
    $('.op1-back').onclick = () => this.onClose();
    $('.op1-send').onclick = () => this.send();
    $('.op1-dl').onclick = () => this.download();
    $('.op1-cancel').onclick = () => { this.client?.cancel(); this.msg('.op1-book-msg', 'Cancelling; waiting for the current request to finish.'); };
    $('.op1-files input').onchange = async e => {
      const C = window.JazzCompanion, out = [];
      for (const f of e.target.files) {
        try { const bytes = new Uint8Array(await f.arrayBuffer()); out.push({ name: f.name, bytes, info: C.validateAnyPlugin(bytes) }); }
        catch (err) { out.push({ name: f.name, error: err.message }); }
      }
      this.files = out; e.target.value = ''; this.drawFiles();
    };
    $('.op1-install').onclick = () => this.install();
    const find = () => this.find();
    $('.op1-search').oninput = find; $('.op1-only-mel').onchange = find;
    $('.op1-book').onclick = e => {                      /* the list: up, down, out, or play it here */
      const b = e.target.closest('button[data-act]'); if (!b) return;
      const l = this.favs(), i = l.indexOf(b.dataset.id); if (i < 0) return;
      if (b.dataset.act === 'up' && i > 0) [l[i - 1], l[i]] = [l[i], l[i - 1]];
      else if (b.dataset.act === 'down' && i < l.length - 1) [l[i + 1], l[i]] = [l[i], l[i + 1]];
      else if (b.dataset.act === 'out') l.splice(i, 1);
      else if (b.dataset.act === 'play') { this.open(b.dataset.id); return; }
      this.setFavs(l); this.draw(); this.find();
    };
    $('.op1-found').onclick = e => {
      const b = e.target.closest('button[data-add]'); if (!b) return;
      const l = this.favs(), id = b.dataset.add;
      if (!l.includes(id)) { l.push(id); this.setFavs(l); }
      this.draw(); this.find();
    };
    $('.op1-check').onclick = () => this.checkMemory();
    $('.op1-remove').onclick = () => this.remove();
  }
  msg(sel, text) { this.$(sel).textContent = text; }
  chip(state, text) { const c = this.$('.op1-chip'); c.className = 'op1-chip ' + (state || ''); c.textContent = text; this.onChip(state, text); }
  show() { this.draw(); this.find(); }

  /* the lead sheets to add from: a title or composer search (with melody first, as the OP-1 can show and play it) */
  hasMelody(L) { return !L.chordsOnly && (L.bars || []).some(b => b.n && b.n.length); }
  find() {
    const $ = this.$, q = $('.op1-search').value.trim().toLowerCase(), mel = $('.op1-only-mel').checked;
    if (!this.all) this.all = Object.values(this.leadsById).filter(L => L.bars?.length)
      .map(L => ({ L, mel: this.hasMelody(L), key: (L.title + ' ' + (L.composer || '')).toLowerCase() }))
      .sort((a, b) => a.L.title.localeCompare(b.L.title));
    const mine = new Set(this.favs()), words = q.split(/\s+/).filter(Boolean);
    const hits = this.all.filter(x => (!mel || x.mel) && words.every(w => x.key.includes(w)));
    if (!q) { $('.op1-found').innerHTML = `<li class="op1-note">${hits.length.toLocaleString()} lead sheets${mel ? ' with melody' : ''}. Type a title or composer.</li>`; return; }
    $('.op1-found').innerHTML = hits.slice(0, 60).map(({ L, mel }) => `<li><span class="op1-what"><span class="op1-t">${mel ? '<span class="op1-mel">♪</span> ' : ''}${esc(L.title)}</span><small>${esc(L.composer || '')}</small></span>
      <button type="button" data-add="${esc(L.id)}" class="${mine.has(L.id) ? 'added' : ''}" ${mine.has(L.id) ? 'disabled' : ''}>${mine.has(L.id) ? '✓ Added' : '+ Add'}</button></li>`).join('')
      + (hits.length > 60 ? `<li class="op1-note">${hits.length - 60} more: type more of the title.</li>` : hits.length ? '' : '<li class="op1-note">No lead sheet matches.</li>');
  }

  songs() { return op1Songs(this.favs(), this.leadsById); }
  draw() {
    const songs = this.songs(), $ = this.$;
    if (!songs.length) {
      $('.op1-book').innerHTML = '<p class="op1-empty">No tunes yet. Add them below, or star a tune (☆) while you play it.</p>';
      $('.op1-size').textContent = ''; $('.op1-bar div').style.width = '0';
      $('.op1-send').disabled = $('.op1-dl').disabled = true; return;
    }
    const shown = songs.slice(0, 127);
    const n = songs.length;
    $('.op1-book').innerHTML = `<ol>${shown.map((s, i) => `<li><span class="op1-n">${i + 1}</span><span class="op1-what"><span class="op1-t">${s.melody ? '<span class="op1-mel">♪</span> ' : ''}${esc(s.title)}</span><span class="op1-m">${KEYS[s.key]}${s.minor ? 'm' : ''} · ${s.tempo} BPM · ${FEELS[s.style] || 'swing'} · ${s.melody ? 'melody' : 'chords only'}</span></span>
      <button type="button" class="op1-sm" data-act="play" data-id="${esc(s.id)}" aria-label="Play ${esc(s.title)} here" title="Play it here (key and tempo you set there go to the OP-1)">▶</button>
      <button type="button" class="op1-sm" data-act="up" data-id="${esc(s.id)}" aria-label="Move ${esc(s.title)} up" ${i ? '' : 'disabled'}>↑</button>
      <button type="button" class="op1-sm" data-act="down" data-id="${esc(s.id)}" aria-label="Move ${esc(s.title)} down" ${i < n - 1 ? '' : 'disabled'}>↓</button>
      <button type="button" class="op1-sm" data-act="out" data-id="${esc(s.id)}" aria-label="Remove ${esc(s.title)}">✕</button></li>`).join('')}</ol>`
      + (songs.length > 127 ? `<p class="op1-warn">The OP-1 holds 127 tunes: the last ${songs.length - 127} on My list stay here.</p>` : '');
    try {
      const b = window.JazzCompanion.buildUsbSongbook(shown);
      this.book = b;
      $('.op1-bar div').style.width = `${Math.min(100, b.bytes / b.capacity * 100)}%`;
      $('.op1-bar').classList.remove('over');
      const t = window.JazzCompanion.songsTemplate(b.bytes);
      $('.op1-size').textContent = `${b.count} ${b.count === 1 ? 'tune' : 'tunes'} (${b.melodies} with melody) · ${b.bytes.toLocaleString()} of ${b.capacity.toLocaleString()} bytes · takes ${Math.ceil(t.mem / 1024)} KB of the OP-1's plugin memory`;
      $('.op1-send').disabled = !HAS_MIDI || this.busy; $('.op1-dl').disabled = false;
    } catch (e) {
      this.book = null; $('.op1-bar div').style.width = '100%'; $('.op1-bar').classList.add('over');
      $('.op1-size').textContent = e.message; $('.op1-send').disabled = $('.op1-dl').disabled = true;
    }
  }
  drawFiles() {
    const $ = this.$;
    $('.op1-filelist').innerHTML = this.files.map(f => f.error ? `<li class="bad">${esc(f.name)}: ${esc(f.error)}</li>`
      : `<li>${esc(f.info.name)} <span class="op1-note">${esc(f.info.kind || '')} · ${KB(f.info.memory || f.bytes.length)}</span></li>`).join('');
    $('.op1-install').disabled = !HAS_MIDI || this.busy || !this.files.length || this.files.some(f => f.error);
  }
  setBusy(b) {
    this.busy = b; const $ = this.$;
    $('.op1-cancel').hidden = !b;
    for (const s of ['.op1-check', '.op1-remove']) $(s).disabled = b;
    this.draw(); this.drawFiles();
  }

  async ports() {
    if (!HAS_MIDI) throw Error('This browser has no USB MIDI. Use Chrome or Edge on a Mac or PC.');
    if (!this.access) {
      this.access = await navigator.requestMIDIAccess({ sysex: true });
      if (!this.access.sysexEnabled) throw Error('Allow MIDI SysEx access so the play-along can send files to the OP-1.');
    }
    const find = ports => [...ports.values()].find(p => p.state !== 'disconnected' && /op.?1/i.test(p.name || ''));
    const input = find(this.access.inputs), output = find(this.access.outputs);
    if (!input || !output) { this.chip('off', 'Not found'); throw Error('No OP-1 found over USB. Connect it in normal mode (not disk mode), then try again.'); }
    await input.open(); await output.open();
    return { input, output };
  }
  async run(msgSel, label, work) {
    if (this.busy) return;
    let client = null;
    try {
      this.setBusy(true); this.chip('busy', label); this.beforeSend();
      this.msg(msgSel, 'Looking for the OP-1…');
      const { input, output } = await this.ports();
      client = this.client = new window.JazzCompanion.Updater(input, output, m => this.msg(msgSel, m));
      await work(client);
      this.chip('ok', 'OP-1 connected');
    } catch (e) { this.msg(msgSel, e.message); if (this.$('.op1-chip').classList.contains('busy')) this.chip('', 'OP-1'); }
    finally { client?.close(); this.client = null; this.setBusy(false); }
  }
  async send() {
    if (!this.book) return;
    const file = this.book.file, n = this.book.count;
    await this.run('.op1-book-msg', 'Sending…', async c => {
      this.msg('.op1-book-msg', 'Checking the room on the OP-1…');
      await window.JazzCompanion.ensureRoom(c, [file]);      /* op1r would skip a plugin that doesn't fit, silently */
      await c.install(file);
      this.msg('.op1-book-msg', `Songbook installed: ${n} ${n === 1 ? 'tune' : 'tunes'}. The OP-1 restarts; they are in Jazz Band's SONGS screen (tap Shift to reach it).`);
    });
  }
  download() {
    if (!this.book) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([this.book.file], { type: 'application/octet-stream' })); a.download = 'jbsongs.op1p';
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    this.msg('.op1-book-msg', 'Downloaded jbsongs.op1p: install it like a plugin (Plugins and sound packs, here or in the companion).');
  }
  async install() {
    const files = this.files.filter(f => !f.error);
    if (!files.length) return;
    await this.run('.op1-pl-msg', 'Sending…', async c => {
      this.msg('.op1-pl-msg', 'Checking the room on the OP-1…');
      await window.JazzCompanion.ensureRoom(c, files.map(f => f.bytes));
      await c.installMany(files.map(f => f.bytes), { any: true }); this.files = [];
    });
  }
  async checkMemory() {
    this.plan = null; this.$('.op1-mem').innerHTML = '';
    await this.run('.op1-mem-msg', 'Checking…', async c => {
      this.msg('.op1-mem-msg', 'Reading the plugin list from the OP-1…');
      this.plan = window.JazzCompanion.planMemory(await c.listPlugins());
    });
    this.drawMemory(true);
  }
  drawMemory(first) {
    const p = this.plan, $ = this.$;
    if (!p) { $('.op1-remove').hidden = true; return; }
    const keep = ['jazzband', 'jbsongs', ...window.JazzCompanion.SOUND_PACKS];
    const checked = new Set(first ? p.remove : [...this.root.querySelectorAll('.op1-mem input:checked')].map(i => i.value));
    const rows = p.rows.slice().sort((a, b) => b.mem - a.mem);
    const after = p.used - rows.filter(r => checked.has(r.name)).reduce((n, r) => n + r.mem, 0), over = after > p.cap;
    $('.op1-mem').innerHTML = `<div class="op1-bar ${over ? 'over' : ''}"><div style="width:${Math.min(100, after / p.cap * 100)}%"></div></div>` + rows.map(r =>
      `<label class="${keep.includes(r.name) ? 'keep' : ''}"><input type="checkbox" value="${esc(r.name)}" ${checked.has(r.name) ? 'checked' : ''} ${keep.includes(r.name) ? 'disabled' : ''}> ${esc(r.name)} <span class="op1-note">${KB(r.mem)}${r.known ? '' : ' (estimate)'}${r.kind ? ' · ' + esc(r.kind) : ''}</span></label>`).join('');
    this.root.querySelectorAll('.op1-mem input').forEach(i => i.onchange = () => this.drawMemory(false));
    const n = checked.size;
    this.msg('.op1-mem-msg', `${p.rows.length} plugins use ${MB(p.used)} of 4 MB.` + (n ? ` Removing ${n} leaves ${MB(after)}: ${over ? `still ${KB(after - p.cap)} over` : `${KB(p.cap - after)} to spare`}.` : p.used > p.cap ? ` That is ${KB(p.used - p.cap)} over: some are skipped at startup.` : ' Everything fits.'));
    $('.op1-remove').hidden = !n; $('.op1-remove').textContent = `Remove ${n} selected and restart`;
  }
  async remove() {
    const names = [...this.root.querySelectorAll('.op1-mem input:checked')].map(i => i.value);
    if (!names.length || !confirm(`Remove ${names.join(', ')} from the OP-1? Patches that use them fall back to the stock sound.`)) return;
    await this.run('.op1-mem-msg', 'Removing…', async c => { await c.removePlugins(names); this.plan = null; this.$('.op1-mem').innerHTML = ''; });
    this.drawMemory(false);
  }
}
