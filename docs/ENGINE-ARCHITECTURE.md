# VOC-Engine Multi-Engine Architecture

**Status: design specification — no generation provider is connected yet.**

VOC-Engine will use specialised engines coordinated by a server-side orchestrator. The browser must never call paid model providers directly or receive provider secrets.

## Product invariant

The final deliverable is an instrumental track. Vocal audio may be accepted as an input when the user hums or sings a melody, but the generation stage must not intentionally create lyrics, singing, rap, backing vocals, or vocal samples. A provider is not production-approved until instrumental output and melody retention have been tested on real samples.

## Pipeline

1. **Input and capture**
   - Accept browser recordings and uploaded audio.
   - Validate size, duration, MIME type, and ownership.
   - Store original audio privately in Supabase Storage.
   - Preserve the untouched original for reprocessing.

2. **Input classification and analysis**
   - Detect whether the source is voice/humming, a solo instrument, a mixed recording, or uncertain.
   - Estimate tempo, key, beat grid, and audio quality where possible.
   - Do not force uncertain recordings into a single input class.

3. **Specialised transcription**
   - Vocal path: melody/pitch extraction and note timing from humming or singing.
   - Instrument path: polyphonic or multi-instrument transcription for piano, guitar, synth, and mixed sources.
   - Optional source-separation path: isolate a target part only when separation confidence is sufficient.
   - Produce a canonical MIDI/score representation plus confidence and provenance metadata.
   - Keep the original audio linked to every transcription.

4. **Musical intelligence**
   - Validate and optionally let the user correct extracted notes.
   - Infer or ask for tempo, key, chords, phrase boundaries, and arrangement density.
   - Combine extracted melody with user-selected genre, mood, and creative direction.
   - Preserve the melody as a first-class conditioning input; do not reduce it to a text prompt.

5. **Instrumental arrangement and generation**
   - Select a compatible provider adapter based on tested capabilities.
   - Pass the melody/score and arrangement specification.
   - Require an instrumental mode where supported.
   - Reject providers that only generate a vocal song and then remove vocals as their primary compliance strategy.
   - Treat provider output as untrusted until checked.

6. **Quality assurance**
   - Check output duration, file integrity, clipping, silence, and audio decode.
   - Compare the output melody with the source score using pitch and timing similarity.
   - Check for vocal leakage; automated checks are advisory and must be supplemented by listening during provider qualification.
   - Mark failures honestly and retain diagnostic metadata without exposing provider secrets.

7. **Mix, master, and export**
   - Balance generated stems where available.
   - Apply conservative loudness and peak checks.
   - Export WAV and MP3 where supported.
   - Save the generated track and its generation metadata to the user's private library.

## Server-side orchestrator

The orchestrator owns job creation, stage transitions, provider selection, retries, timeouts, quota enforcement, and error handling. Suggested stages:

`uploaded -> classified -> transcribed -> score_review -> arranged -> generating -> quality_check -> completed`

Any stage may transition to `failed`. A retry must be idempotent and must not create duplicate billable provider jobs.

The existing database status constraint currently supports `queued`, `processing`, `completed`, and `failed`. Keep those persisted statuses until a reviewed database migration adds finer-grained stage tracking. Store detailed stage events separately rather than silently changing the constraint.

## Provider adapter contract

Every adapter should expose the same server-side interface:

- `capabilities()`: input types, conditioning modes, instrumental controls, output formats, limits, licensing notes.
- `validateRequest(request)`: reject unsupported input or settings before spending credits.
- `submit(request, idempotencyKey)`: create a provider job.
- `getStatus(providerJobId)`: poll or retrieve job state.
- `fetchResult(providerJobId)`: retrieve generated audio and provider metadata.
- `cancel(providerJobId)`: cancel where supported.

Adapters must not claim melody preservation or instrumental-only output unless verified for the selected model/version/configuration.

## Initial candidate roles (not approved integrations)

| Role | Candidates to evaluate | Qualification gate |
|---|---|---|
| Vocal melody transcription | Basic Pitch; RMVPE-based pitch extraction | Test humming and sung melodies, including polyphonic backgrounds |
| Instrument transcription | dettato; YourMT3+ | Test layered instruments and synth-heavy samples |
| Score arrangement | AccoMontage2; custom MIDI arrangement | Verify melody notes remain intact and arrangement is musically usable |
| Audio-conditioned instrumental generation | ACE-Step 1.5; MuseControlLite; YuE2 | Verify source-melody retention, vocal-free output, runtime, licence, and deployment cost |
| Audio processing | FFmpeg; FluidSynth for MIDI rendering | Verify codec support, audio quality, and distribution licences |

Candidates are research leads only. Model availability, model-weight licences, commercial terms, hardware needs, and output quality must be checked for each exact release.

## Routing policy

- Humming/singing input -> vocal transcription path.
- Solo instrument input -> instrument transcription path.
- Mixed recording -> multi-instrument transcription and/or source separation, with confidence reporting.
- Unknown/low-confidence input -> request a cleaner recording or offer manual MIDI correction; do not silently fabricate a melody.
- If no generation adapter passes qualification -> keep generation unavailable and explain why.

## Security and reliability

- Provider keys and privileged Supabase credentials remain server-side.
- Use authenticated ownership checks and private storage paths.
- Enforce per-user quotas and upload limits before provider submission.
- Record provider/model/version, settings, input hashes, and stage outcomes.
- Redact secrets and sensitive provider responses from logs.
- Set bounded retries, timeouts, and job expiration.
- Do not automatically send user audio to a new third-party provider without clear disclosure and appropriate consent.

## First validation milestone

Use the existing 10-second user-approved sample as a private test fixture. Compare:
1. transcription against a manually reviewed melody;
2. generated instrumental against the source melody;
3. vocal leakage by listening;
4. latency, GPU requirements, and cost;
5. commercial and redistribution licences.

No provider should be integrated into production until the above checks are documented.
