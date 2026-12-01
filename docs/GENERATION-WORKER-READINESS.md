# Generation Worker Readiness Decision

**Updated:** 2026-12-01  
**Decision:** Build a provider-neutral GPU worker, but do not enable public generation until a model passes the melody-fidelity and instrumental-only acceptance suite.

## Current product constraint

VOC-Engine's central promise is to preserve the user's reviewed melody and generate an instrumental arrangement around it. A model that merely accepts a text prompt or source-audio reference is not automatically suitable. It must demonstrate that the reviewed note sequence remains audible and recognizable in the output, with no generated vocals or lyrics.

## Candidate review

### YuE2 — strongest score-oriented research candidate, licensing needs clarification

The current upstream repository describes symbolic planning, covers and music editing. The upstream license information separates code/documentation from model weights. Current published terms describe code under Apache 2.0 and weights under CC BY-NC 4.0, with commercial use by companies requiring a separate commercial license discussion. A personal musician's ability to monetize generated output should not be interpreted as an automatic license for a third-party SaaS product to host and serve the weights.

**Decision:** Do not deploy the weights in a public VOC-Engine worker until the rights holder confirms in writing that the intended hosted product use is permitted.

Source: https://github.com/babysor/YuE2

### ACE-Step 1.5 — promising instrumental engine, not yet a melody-preservation solution

The upstream repository currently identifies the project as MIT-licensed and supports instrumental generation. Its inference interface exposes source/reference-audio tasks such as cover, repaint, extract and complete. Those tasks do not, by themselves, prove conditioning on VOC-Engine's reviewed symbolic note events or exact preservation of that score.

**Decision:** Keep as a secondary experimental candidate. Do not wire it to the production Generate button as though source-audio conditioning guarantees reviewed-MIDI fidelity. Verify model-weight and third-party asset terms separately from the repository code license.

Sources:
- https://github.com/ACE-Music/ACE-Step-1.5
- https://github.com/ACE-Music/ACE-Step-1.5/blob/main/acestep/inference.py

## GPU hosting evaluation

Modal publishes per-second GPU pricing and a Starter plan with $30 monthly compute credit. Published example rates include A10 at $0.000306/second and L40S at $0.000542/second. These are infrastructure rates, not per-track costs: actual generation cost depends on model loading, inference duration, memory, storage, network and retries.

**Decision:** Modal is a reasonable candidate for a short-lived prototype worker because it supports on-demand GPU execution. Do not deploy a paid worker or enable automatic spending without an explicit budget and account-owner approval.

Source: https://modal.com/pricing

## Required worker acceptance suite

A provider may be enabled only after all checks pass on a fixed, versioned test set:

1. **Score conditioning:** the worker accepts the reviewed note events or a lossless score representation, not only a text prompt.
2. **Melody retention:** pitch contour, note onsets and durations are compared against the reviewed score; failures are reported rather than silently accepted.
3. **Instrumental-only output:** output is checked for vocal leakage and rejected when vocals or lyrics are detected.
4. **Audio integrity:** valid WAV, expected sample rate/channels, non-silent output, finite samples and bounded duration.
5. **Reproducibility:** model/version/settings and random seed are stored with the job.
6. **Privacy:** user audio and scores are sent only to the configured worker under disclosed retention and deletion terms.
7. **Operational safety:** idempotent job acceptance, bounded concurrency, timeouts, retries and per-user limits.

## Current implementation status

- Supabase `voc-generate` endpoint is deployed and requires a valid user JWT.
- It checks that the project and reviewed transcription belong to the caller.
- It dispatches only when `VOC_GENERATION_WORKER_URL` and `VOC_GENERATION_WORKER_TOKEN` are configured.
- It returns `503 GENERATION_WORKER_NOT_CONFIGURED` until then; it does not fabricate queued jobs.
- The browser has a Generate AI Instrumental action, but this is a dispatch control, not evidence of generated audio.
- The worker completion callback, private WAV upload, generated-track row and audio QA are not implemented yet.

## Next implementation sequence

1. Obtain explicit model-weight hosting permission for YuE2, or qualify another model with genuine score conditioning.
2. Deploy a provider-neutral worker to a GPU host only after a budget is approved.
3. Run the fixed score-retention and instrumental-only tests.
4. Add authenticated worker completion handling, storage upload and generated-track playback.
5. Enable generation for users only after the acceptance suite passes.

**No production provider is approved yet.** This is intentional: the core feature must preserve the melody, not just produce a vaguely similar instrumental.
