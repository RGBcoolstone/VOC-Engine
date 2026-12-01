# Score Export Bridge

**Status: implemented conversion utility; no generation provider is connected.**

```ts
import { melodyToAbc } from './abc-score'

const abc = melodyToAbc(reviewedNotes, {
  tempoBpm: 108,
  keySignature: 'C major',
})
```

## What it does

- Converts reviewed Basic Pitch MIDI note numbers into ABC pitch notation.
- Writes explicit tempo, meter, key, and an instrumental lead voice.
- Represents gaps as rests.
- Keeps the output score chord-free so a downstream arrangement/generation worker can build accompaniment around the user's lead.

## Fidelity and constraints

- ABC note lengths are quantised to sixteenth-note units at the selected tempo. The original reviewed note-event JSON remains the lossless source of truth and must be stored alongside the ABC.
- The first adapter supports monophonic lead lines. It rejects overlapping note events instead of silently dropping notes or pretending to preserve polyphony.
- Key names are normalised to a basic ABC major/minor key token. Unrecognised key labels fall back to C major; callers should surface the source key separately in metadata.
- This utility is a score-format bridge, not a music generator. It does not create audio, accompaniment, or MIDI-to-audio renders.

## Worker contract next

A GPU worker should accept a private object reference to the reviewed note JSON plus the ABC score, validated style brief, explicit instrumental intent, and an idempotency key. It should return a provider job ID, then a completed audio object and model/version metadata. Do not send private audio or scores to an external host without user disclosure and consent.

## Current provider decision

YuE2's score-oriented instrumental workflow is the best fit for an exact melody-conditioned experiment, but the model-weight licensing and hardware requirements are not cleared for public production use. ACE-Step 1.5 can provide a separate source-audio cover experiment, but reference-audio conditioning is not a guarantee that the exact reviewed note sequence is retained. Keep both behind a provider adapter and qualify them independently.
