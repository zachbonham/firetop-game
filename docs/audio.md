# Audio

All of the game's sound is **generated in code at run time** with the Web Audio API
(oscillators, filtered noise and gain envelopes) in `packages/client/src/audio.ts`. There are
no audio files and no third-party assets: nothing to license, nothing downloaded, nothing to
preload. The sound design is original and doesn't imitate any existing game.

Sound is **off by default**. Players turn it on in Settings (Sound) or with the 🔊/🔇 button in
the top bar. Nothing a sound tells you is sound-only: every cue has a visual equivalent (the
log, the cards, the banners, "Your turn" in the top bar, and the screen-reader announcements).

## How it fits together

- `soundCues.ts` (pure, unit-tested): given the viewer's view before and after a change, the
  list of cue names. Built from the same log events as the cards and the announcer.
  - Your own moves get full cues, at most 4 per change.
  - Other players' moves make at most one soft `otherMove` per catch-up, and none if anything
    else plays. Opening a page makes no sound at all.
  - Things done to you on others' turns still sound: falling (`fall`), being removed (`loss`).
  - `yourTurn` when play comes back to you; `win`, `gameOver` (someone else won) or `loss`
    (nobody won, or the game was abandoned) when it ends.
- `audio.ts`: one AudioContext, created on the first tap or key press after sound is turned
  on (browsers block audio before a user gesture). Effects bus and music bus → master gain →
  compressor → speakers. `play(cue)`, `setMusic(track | null)` with ~1 s crossfades. Music fades
  out while the tab is hidden. If Web Audio is missing every call does nothing.
  `window.__firetopAudio` records what was played (used by the e2e test).
- `useSound.tsx`: React glue (`useMusic`, `useViewCues`, the top-bar `SoundButton`).
- Settings: `sound` (default off), `musicVolume` (default 40) and `effectsVolume` (default 70)
  in `prefs.ts`, saved per device. Slider values map to gain with a square curve.

## Effects

| Cue | When | How it's made |
|-----|------|---------------|
| `dice` | You roll | 4 short clicks of bandpassed noise at random pitches and gaps, and a soft low tick |
| `step` | You move or leave the lair | Two thumps of lowpassed noise (~250 Hz) |
| `door` | You enter a room for the first time | Triangle wave falling 95→55 Hz with a lowpassed noise knock |
| `growl` | A fight with a monster or the Warlock; a monster card opened by tapping its room | Two detuned sawtooths (~68 Hz) through a 380 Hz lowpass, with an 11 Hz wobble on the level |
| `hit` | You win a fight | Bandpassed noise burst plus a metallic ping (triangle 1760 Hz and sine 2637 Hz) |
| `hurt` | You lose or flee a fight | Lowpassed noise blow and a triangle dropping 170→85 Hz |
| `trap` | A trap springs on you | A very short highpassed noise snap and a lowpassed square falling 320→90 Hz |
| `disarm` | You disarm a trap | A tiny click, then two rising sine notes (660, 880 Hz) |
| `pickup` | You find treasure or pick up keys | Rising triangle arpeggio (A major, 880–1760 Hz) |
| `potion` | You drink a potion | Five "bubbles": quick upward sine sweeps at random pitches |
| `eat` | You eat provisions | Two soft bandpassed noise crunches |
| `scroll` | You read a scroll | Bandpassed noise sweeping up 700→2600 Hz (paper) |
| `tile` | You flip, turn or re-turn a maze tile | Bandpassed noise scraping down 520→240 Hz and a low knock (stone) |
| `luck` | You spend Luck (fight or trap) | Two high sine notes with slight opposite detune (shimmer) |
| `rest` | You rest | Two quiet low sines with slow attack |
| `camp` | You reach the camp | Two soft bells a fifth apart (C5, G5) |
| `lock` | A wrong chest guess | A click and a lowpassed square clunk (120 Hz) |
| `fall` | You fall (defeated), on any turn | Triangle falling 440→98 Hz over ~0.9 s, with a quieter lower partner |
| `otherMove` | Other players moved (one per catch-up) | One very quiet lowpassed noise step |
| `yourTurn` | Play comes back to you | Two soft bell tones (G5 then D6): sine plus a quiet inharmonic partial |
| `win` | You win | Triangle arpeggio C5–E5–G5–C6, then the chord held ~1.2 s |
| `gameOver` | Someone else wins | Two quieter falling bells (E5, C5) |
| `loss` | You are removed, the game ends with no winner, or it's abandoned | A minor chord (A2, C3, E3) in sawtooths through a lowpass closing 900→300 Hz |
| `card` | A non-monster card opened by tapping a room | Highpassed noise whoosh |
| `uiClick` | Sound turned on (confirmation) | 1200 Hz sine blip |
| `uiCreate` | You create an online game | Two rising triangle notes |
| `uiSeat` | A seat is taken in the waiting room | One soft bell (C6) |
| `uiStart` | The online game starts | Three rising soft bells (C5, E5, G5) |

Every envelope starts and ends near silence (exponential ramps), so nothing clicks, and the
master compressor keeps several cues at once from getting loud. Cues played together are
spaced 160 ms apart.

## Music

Endless drones built from oscillators, so they loop without a seam.

| Track | Where | How it's made |
|-------|-------|---------------|
| `lobby` | Lobby, join and waiting-room pages | Sawtooth 55 Hz, triangle 82.5 Hz and sine 110 Hz through a resonant lowpass (~380 Hz) whose cutoff drifts with a 0.05 Hz LFO; every 3–9 s a "drip" (a sine falling from ~1 kHz) with a short feedback echo |
| `game` | Online play page and local board | Calmer: triangle 65 Hz, sines 98 and 131 Hz, lowpass ~320 Hz with a very slow drift |
| `tense` | Same, while you are in the maze or the lair | Higher filter (~650 Hz) moving faster, a sawtooth in the mix, and a slow 49 Hz pulse (~1.1 per second) like a far-off heartbeat |

Changing track crossfades over about a second.
