# VOC-Engine Arrangement Engine v0.2

**Status: deterministic, browser-side MIDI accompaniment prototype. It is not an AI music-generation model.**

## Inputs and melody preservation
- A saved project and private source audio input.
- A transcription record with a saved user review.
- Genre, mood, and reviewed note events.

The lead track copies the reviewed note pitch, onset and duration values (clipped only at the requested arrangement end). Accompaniment is generated separately; it must not rewrite the lead melody.

## Arrangement intelligence
The arranger currently creates four tracks:
1. **Lead:** reviewed melody notes.
2. **Chords:** heuristic major/minor key estimate, genre-aware progression, and close-position triad voicings selected to reduce movement between adjacent bars.
3. **Bass:** genre-specific beat placements, including syncopated patterns for selected styles.
4. **Drums:** genre-specific kick, snare and hi-hat placements, with short phrase-end fills.

Tempo remains a genre/mood-based suggestion, not a measured estimate from the uploaded audio. Key detection is a pitch-class heuristic and should be treated as a suggestion. Chord voicings and patterns need listening validation against varied real melodies.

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
- Key, chord quality, voicings and genre templates are heuristic.
- The arranger does not infer full song structure or dynamically follow melodic harmonic changes.
- No server-side render queue or persistent rendered-track storage yet.
- Lead preservation is a data-level guarantee in the generated arrangement; sample rendering still requires browser QA.

## Next validation
1. Test with multiple reviewed melodies across different genres and keys.
2. Compare lead MIDI events against the saved reviewed score.
3. Open MIDI exports in a DAW and verify tempo, timing and all four tracks.
4. Listen for chord clashes, bass/melody masking, drum feel and fill placement.
5. Adjust genre rules from listening feedback before connecting an AI provider.
