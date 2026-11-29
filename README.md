# jazz-play-along
Standalone jazz combo and melody player for lead sheets: a band (drums, bass, piano, guitar) plays the changes and a
lead voice plays the tune, for the 462 standards parsed in [jazzbook](https://github.com/MrHowelliii/jazzbook), on the
Jazz Band engine from [jazzband-op1r](https://github.com/MrHowelliii/jazzband-op1r).

## Practising with it

| | |
|---|---|
| **Starts at once** | The engine and the instruments download as the page opens, not when Play is pressed |
| **Remembers** | Tempo, key and feel per tune; your instrument, band, mixer and "You play" choice for all tunes |
| **You play** | Above the chart: just listen, or take the melody, piano, guitar, bass or drums (that part drops out). Tempo − / + next to it |
| **Cues** | The count-in is shown large; "Solos next" / "Melody next" appears a bar before the melody leaves or returns |
| **Stage** | A large chart for a music stand: only the chart and the transport, the line being played at the top, fullscreen where the browser allows it. The screen stays awake while the band plays |
| **Keys and pedals** | Space, → or Page Down: play / pause · ← or Page Up: stop · ↑ ↓: tempo (Shift: by 1) · L: loop · S: stage · R: record. Bluetooth page-turner pedals send these keys |
| **Loops** | Tap a bar, Loop, tap the last bar. Setup › Loop speed-up makes each pass 2, 4 or 8 BPM faster; Stop brings the tempo back |
| **Record** | ● Rec records the band and your microphone together (the band is delayed by the output latency so they line up); takes are in Setup, with Save file |
| **My list** | ☆ adds the tune to your list on the Songs screen: reorder it, and optionally play it in order (after a tune's ending the next one starts) |
| **Chart** | The melody is drawn on a staff (clef, key signature, accidentals, beams, ties, triplets), transposed with the key and with "Chords for" B♭ / E♭ / F instruments. Setup › Melody shown as: staff or outline |
| **Chords view** | Chart · Chords · Original page. Chords shows only the changes, four bars to a line, the root large and the quality small and raised; a bar without a new chord shows % |
| **Mute and solo** | Mixer: M and S on drums, bass, piano, guitar and melody (until the page closes) |
| **Chord functions** | The ii–V button (or Setup) shows chords as roman numerals: relative to the major key of the signature, or its relative minor when the tune lives there; secondary dominants as V7/x, their ii chords as ii/x, half-step resolutions as subV7 |
| **Sound** | 16-bit sample packs (about 27 MB, kept on the device after the first visit), a recorded alto sax for the melody (Mixer › Melody; the synth horn, piano, guitar and vibes remain), and Setup › Band feel: how human the placement and dynamics are (Exact, Tight, Natural, Loose) |
| **Room** | Mixer › Room: a small-room reverb around the band (0 turns it off) |
| **Speaker delay** | Setup: for Bluetooth speakers, delays the moving bar (and aligns recordings) by the milliseconds you set |
| **Interruptions** | A call or a route change pauses the band at the beat; Resume carries on from there |
| **Offline, installable** | A web app manifest and a service worker (`sw.js`): add it to the home screen; the app, the library and the instruments are kept on the device. The "Original page" view (the book PDFs) still needs a connection |

## The look

The whole app wears the Jazz Band companion's design (`theme.css`, loaded last): an app bar with **Play · Songs · OP-1**,
light by default and dark with the system or the theme button, cards, and the band's green. While the band plays, the
chord sounding **now** and the **next** one show big beside the title. On a wide screen (1100 px and up) the band mixer
stays beside the tune, as in the companion.

## The OP-1 (what the Jazz Band companion did)

**OP-1** in the app bar (Play · Songs · OP-1, with the light / dark button beside it) opens the OP-1 page. It
talks to an OP-1 running op1r and the Jazz Band plugin over USB (Chrome or Edge on a Mac or PC; Safari, iPhone and
iPad have no USB MIDI, so there only the songbook download works):

| | |
|---|---|
| **Songbook** | Search the lead sheets and **+ Add** tunes (♪: with melody), put them in order (↑ ↓), take them out (✕) or play one here (▶). The list is My list, in order; it becomes the OP-1's songbook (127 tunes at most): each tune in the key, tempo and feel you last played it in here, with its chords and, for lead sheets, its melody. **Send to OP-1**, then T1 on the OP-1. On the OP-1, PLAY › push blue › MELODY shows the melody on a scrolling staff and the band plays the head. **Download jbsongs.op1p** for installing it another way |
| **Plugins and sound packs** | Any op1r `.op1p` (the Jazz Band plugin, jbpiano / jbbass / jbguitar / jbdrums / jbnylon, others), several at once with one T1 |
| **Room on your OP-1** | Lists the installed plugins against op1r's 4 MB, suggests what to remove, removes it |

The protocol, the songbook file and the lead-sheet conversion are jazzband-op1r's `companion-core.js` (pinned in
`deploy.yml` as the `companion` checkout); the page is `op1.js`. The songbook needs the Jazz Band plugin with melody
support (jazzband-op1r 1.6, on main) to show and play melodies; older plugins read the chords and ignore the melody.

## Build and tests

`build.sh` (run by the Pages workflow) assembles `site/` from this repository, the pinned jazzbook commit (library,
form code, PDF viewer) and the pinned jazzband-op1r commit (engine), then runs `mobile-test.cjs` in WebKit.

`op1-test.cjs` covers the OP-1 page against a served `site/` with a fake OP-1 on a fake Web MIDI: `node op1-test.cjs`
(`PLUGIN=path/to/jazzband.op1p` also installs a real plugin file).

`feature-test.cjs` covers the practice features above against a served `site/`:
`BROWSER=chromium node feature-test.cjs` (Chromium, because it uses a fake microphone for the recording check).
It is not part of `build.sh`.

When `engine/` files or icons change without changing name, bump `VERSION` in `sw.js` so devices fetch them again.
