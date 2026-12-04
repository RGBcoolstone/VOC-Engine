# Melody-first generation worker contract

VOC-Engine uses a melody-first contract: the uploaded source recording is the protected lead, and the generation provider creates accompaniment as a separate layer. The worker must not replace, pitch-shift, time-stretch, or otherwise rewrite the source lead.

## Request

The Supabase Edge Function `voc-generate` sends a POST request to `VOC_GENERATION_WORKER_URL` with a bearer token and an idempotency key. The payload uses `contract_version: "voc-generation-worker-v1"`.

Important fields:

- `generation_id`: stable idempotency identifier for this generation.
- `melody.note_events`: reviewed MIDI-like note events and timing.
- `melody.source_audio.url`: short-lived signed URL to the user's private original recording.
- `melody.source_audio.download_before_url_expiry`: always true. The worker must fetch and retain the source audio immediately; the URL expires after 15 minutes.
- `brief`: requested genre, mood, and optional tempo.
- `output.preserve_reviewed_lead_melody` and `output.source_lead_must_remain_untouched`: mandatory constraints.
- `output.generate_accompaniment`: requested accompaniment layers only.

The signed source URL is private user data. Do not log it, expose it to clients, or store it in public job metadata.

## Acceptance response

Return HTTP 202 (or another successful 2xx response) with JSON:

```json
{
  "job_id": "provider-or-worker-job-id"
}
```

The worker must reject unsupported requests with a non-2xx response and a safe error message. It must treat `Idempotency-Key` as the generation identity so retries do not create duplicate jobs.

## Required worker behaviour

1. Download the source recording immediately, before the signed URL expires.
2. Keep the source recording as a separate, untouched lead track.
3. Generate instrumental accompaniment separately. Never add vocals, lyrics, spoken samples, or a replacement lead.
4. Align the accompaniment to the reviewed note timing and source duration. Use the note events as musical conditioning, not merely as descriptive prompt text.
5. Check harmony against the reviewed notes and flag uncertain or conflicting sections instead of claiming a successful fit.
6. Mix accompaniment under the original lead, preserve headroom, and check for clipping and silence/corrupt output.
7. Store the final WAV privately and persist job status, output storage reference, errors, and quality-check results against `generation_id`.
8. Never report a job as completed until the final audio has passed validation.

## ACE-Step 1.5 adapter strategy

The first adapter candidate should use ACE-Step's **Lego** task, not its generic text-to-music or cover task:

- The official inference guide describes `lego` as generating a specific instrument track in the context of existing audio.
- Lego is documented as **Base Model Only**. The worker must check that the configured ACE-Step instance has a compatible base model loaded; a turbo-only instance is not sufficient.
- The source melody is uploaded to ACE-Step as `src_audio` with `task_type=lego`.
- Generate separate layers in sequential jobs, for example drums, bass, keyboard, and guitar/synth. Each instruction must explicitly name the requested track.
- The reviewed note events are used by VOC-Engine to derive tempo, key, chord hints, and a constrained arrangement brief. ACE-Step's documented request schema does not accept VOC's `note_events` as a native MIDI-conditioning field, so do not claim exact note-by-note conditioning.
- Keep the original lead audio untouched and mix it separately with the generated layers after the model output has passed validation.

ACE-Step's documented task API is asynchronous: submit with `POST /release_task`, poll `POST /query_result`, and fetch output from `/v1/audio`. The worker adapter must handle that lifecycle and must not expose the model server directly to the public browser.

**Important test gate:** Lego is a candidate for producing accompaniment stems, not proof that the output will be clean or harmonically correct. Before enabling it for users, run the supplied test melody through each requested layer, verify that the result is actually the intended isolated instrument track, check tempo/key/harmony, listen for vocal leakage, and compare the final mix against the untouched source. If a layer contains a replacement lead, vocals, or incompatible harmony, reject the job instead of exporting it.

References:
- ACE-Step inference task types: https://ace-step.github.io/ACE-Step-1.5/en/INFERENCE
- ACE-Step async REST API: https://github.com/ACE-Music/ACE-Step-1.5/blob/main/docs/en/API.md

## Provider adapter notes

ACE-Step 1.5 is a candidate model, not a configured production endpoint. Its public demo is not a stable worker API. A deployment must supply an actual reachable inference worker and implement this contract; do not point the production function directly at a demo URL.

The ACE-Step Lego task is specifically intended to generate an instrument track in the context of existing audio, but its real output must still be tested for stem isolation and musical fit. The original lead must always be mixed from the untouched source recording.

## Configuration

Set these Supabase Edge Function secrets only after a worker has been deployed and tested:

- `VOC_GENERATION_WORKER_URL`: HTTPS endpoint implementing this contract.
- `VOC_GENERATION_WORKER_TOKEN`: strong private bearer token shared with the worker.

Do not place either value in frontend environment variables or commit them to Git. Without both secrets, VOC-Engine intentionally returns `GENERATION_WORKER_NOT_CONFIGURED` and does not pretend that audio was generated.

## Current implementation boundary

This repository change passes the protected source audio to the worker contract. It does not deploy a model, create GPU capacity, configure secrets, or make generation available by itself. Job-result polling and final-output persistence must be connected to the worker's completion callback/status implementation before public launch.
