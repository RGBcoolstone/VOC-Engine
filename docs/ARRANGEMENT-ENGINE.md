# VOC-Engine Arrangement Engine v0.4

**Status: deterministic, browser-side MIDI accompaniment prototype. It is not an AI music-generation model.**

## Inputs and melody preservation
- A saved project and private source audio input.
- A transcription record with a saved user review.
- Genre, mood, and reviewed note events.

The lead track copies the reviewed note pitch, onset and duration values (clipped only at the requested arrangement end). Accompaniment is generated separately; it must not rewrite the lead melody.

## Melody-aware harmony
For each bar, the engine evaluates the melody notes that overlap that bar and scores the seven diatonic triads in the estimated key. Chord-tone overlap receives positive weight; non-chord scale tones receive a smaller tension penalty, and chromatic notes receive a larger penalty. It also considers the genre's preferred progression, repeated-chord avoidance, and a simple phrase-ending cadence preference.

The selected chord then drives its voicing and bass root. This is a transparent heuristic, not full harmonic analysis. Dense or chromatic melodies can still produce questionable choices.

## Musical structure and energy
The engine divides the requested duration into a simple section plan using the number of available bars. Depending on duration, the plan can include Intro, Verse, Chorus, Bridge and Outro. It exposes section names, bar ranges, start times, durations and relative energy values in the arrangement JSON and the Arrangement Studio timeline.

Section energy shapes accompaniment velocity. Intros and bridges use reduced drum activity; choruses use the strongest accompaniment level; outros reduce energy. Drum fills are also added at phrase boundaries and section transitions. The lead melody's pitch, onset and duration are not altered by section shaping.

This is a duration-based template, not an AI song-form detector. It does not yet discover verse/chorus boundaries from musical phrases or create new melodic motifs, and short clips cannot contain a full commercial song structure.

## Arrangement tracks
1. **Lead:** reviewed melody notes, preserved independently.
2. **Chords:** melody-scored diatonic triads with close-position voicings selected to reduce movement between adjacent bars.
3. **Bass:** genre-specific rhythmic placements following the selected chord roots.
4. **Drums:** genre-specific kick, snare and hi-hat placements, with short phrase-end fills and section transitions.

Tempo remains a genre/mood-based suggestion, not a measured estimate from the uploaded audio. Key detection is a pitch-class heuristic and should be treated as a suggestion.

## Exports and preview
- Standard MIDI File, format 1, with separate tracks and tempo metadata.
- JSON arrangement data including section metadata.
- Browser sampled preview and WAV export are handled by the sampled renderer documented separately.

MIDI timing is expressed in seconds in the arrangement and converted to tempo-scaled MIDI ticks during export.

## Persistence and access
Arrangements are saved to public.instrumental_arrangements. RLS restricts reads and updates to the owner. Inserts require that the project belongs to the user and the referenced melody transcription has a saved review. The table stores the engine version, tempo, key estimate, chord progression, track events and mixer settings. Section metadata is included in the saved arrangement tracks JSON payload.

## Known limitations
- No learned AI audio-generation model is connected.
- Tempo is not detected from the input audio.
- Key and harmony selection are heuristic; the selected triad may not match the intended harmony.
- Song sections are assigned from duration and bar count, not inferred from audio structure.
- No server-side render queue or persistent rendered-track storage yet.
- Lead preservation is a data-level guarantee in the generated arrangement; sample rendering still requires browser QA.

## Next validation
1. Test clips of different lengths and confirm section ranges cover the full duration without gaps or overlap.
2. Test short clips to ensure they receive sensible compact structures.
3. Compare the same melody across genres and inspect chord changes and section energy.
4. Compare lead MIDI events against the saved reviewed score.
5. Open MIDI exports in a DAW and verify tempo, timing and all four tracks.
6. Listen for chord clashes, bass/melody masking, drum feel and transitions.
