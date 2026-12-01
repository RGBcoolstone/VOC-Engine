# VOC-Engine Arrangement Engine v0.1

**Status: implemented as a deterministic MIDI accompaniment prototype. It does not render a finished audio beat and is not an AI music-generation model.**

## Inputs
- A saved project and private source audio input.
- A transcription record whose user has saved a manual review (reviewed_at is not null).
- Genre, mood, and the reviewed note events.

## Output
The browser-side arranger creates a MIDI-ready arrangement with four tracks:
1. Lead melody: copies reviewed pitch, onset, and duration events into a dedicated track.
2. Chords: estimates a major/minor key from pitch-class duration/confidence weights and applies a genre-specific diatonic chord progression.
3. Bass: creates root-note accompaniment from the progression and genre pattern.
4. Drums: creates a basic General MIDI percussion pattern.

Tempo is currently a genre/mood-based suggested value, not a measured tempo estimate. Key detection is heuristic and should be treated as a suggestion. Users should listen and edit the exported MIDI in a music workstation.

## Exports and preview
- Standard MIDI File, format 1, with separate tracks and tempo metadata.
- JSON arrangement data for inspection/debugging.
- Browser preview using simple Web Audio oscillators. This preview is a guide, not a soundfont-backed production render.

## Persistence and access
Arrangements are saved to public.instrumental_arrangements. RLS restricts reads and updates to the owner. Inserts require that the project belongs to the user and the referenced melody transcription has a saved review. The table stores the engine version, tempo, key estimate, chord progression, and track events.

## Known limitations
- No rendered WAV/MP3 output.
- No AI audio generation provider is connected.
- No stem rendering or mixing/mastering.
- Chord/key/tempo suggestions need musical QA against real user melodies.
- Drum and bass patterns are first-pass genre templates, not human-level arrangement decisions.
- The MIDI lead track preserves the reviewed note events; accompaniment is algorithmic and may need manual editing.

## Next validation
1. Run the browser flow with a real reviewed melody.
2. Confirm the database insert succeeds under a normal authenticated user.
3. Open the exported MIDI in a DAW and verify all tracks, tempo, timing, and note pitches.
4. Compare lead MIDI events against the saved reviewed score.
5. Improve arrangement rules from listening feedback before attempting audio rendering.
