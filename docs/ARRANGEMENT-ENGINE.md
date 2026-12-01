# VOC-Engine Arrangement Engine v0.3

**Status: deterministic, browser-side MIDI accompaniment prototype. It is not an AI music-generation model.**

## Inputs and melody preservation
- A saved project and private source audio input.
- A transcription record with a saved user review.
- Genre, mood, and reviewed note events.

The lead track copies the reviewed note pitch, onset and duration values (clipped only at the requested arrangement end). Accompaniment is generated separately; it must not rewrite the lead melody.

## Melody-aware harmony
For each bar, the engine evaluates the melody notes that overlap that bar and scores the seven diatonic triads in the estimated key. Chord-tone overlap receives positive weight; non-chord scale tones receive a smaller tension penalty, and chromatic notes receive a larger penalty. It also considers the genre's preferred progression, repeated-chord avoidance, and a simple phrase-ending cadence preference.

The selected chord then drives its voicing and bass root. This means chord changes and bass roots can respond to the actual notes in each bar instead of blindly following a fixed four-chord loop. If a bar contains no melody notes, the genre progression supplies the fallback chord.

This is a transparent heuristic, not full harmonic analysis. It does not yet infer melody phrases, modulations, borrowed chords, extensions, or expressive harmonic intent. Dense or chromatic melodies can still produce questionable choices.

## Arrangement tracks
1. **Lead:** reviewed melody notes, preserved independently.
2. **Chords:** melody-scored diatonic triads with close-position voicings selected to reduce movement between adjacent bars.
3. **Bass:** genre-specific rhythmic placements following the selected chord roots.
4. **Drums:** genre-specific kick, snare and hi-hat placements, with short phrase-end fills.

Tempo remains a genre/mood-based suggestion, not a measured estimate from the uploaded audio. Key detection is a pitch-class heuristic and should be treated as a suggestion.

## Exports and preview
- Standard MIDI File, format 1, with separate tracks and tempo metadata.
- JSON arrangement data for inspection/debugging.
- Browser sampled preview and WAV export are handled by the sampled renderer documented separately.

MIDI timing is expressed in seconds in the arrangement and converted to tempo-scaled MIDI ticks during export.

## Persistence and access
Arrangements are saved to public.instrumental_arrangements. RLS restricts reads and updates to the owner. Inserts require that the project belongs to the user and the referenced melody transcription has a saved review. The table stores the engine version, tempo, key estimate, chord progression, track events and mixer settings.

## Known limitations
- No learned AI audio-generation model is connected.
- Tempo is not detected from the input audio.
- Key and harmony selection are heuristic; the selected triad may not match the intended harmony.
- No full song-section inference or phrase-level melodic contour model yet.
- No server-side render queue or persistent rendered-track storage yet.
- Lead preservation is a data-level guarantee in the generated arrangement; sample rendering still requires browser QA.

## Next validation
1. Test the same melody with several genres and compare chord changes.
2. Test melodies with long sustained notes, rests, repeated notes and chromatic passing tones.
3. Compare lead MIDI events against the saved reviewed score.
4. Open MIDI exports in a DAW and verify tempo, timing and all four tracks.
5. Listen for chord clashes, bass/melody masking, drum feel and fill placement.
