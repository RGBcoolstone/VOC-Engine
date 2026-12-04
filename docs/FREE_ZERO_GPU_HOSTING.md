# Free inference hosting path

## Candidate: Hugging Face ZeroGPU

Hugging Face currently allows eligible free personal accounts to host up to two ZeroGPU Spaces. ZeroGPU Spaces are Gradio-only and use dynamically allocated NVIDIA GPUs. The documented free-account allowance is 5 minutes of GPU time per day, with shared queue priority. Free accounts must be in good standing, have a verified email, and be at least 30 days old.

This can support a small proof-of-concept and a few controlled test generations. It is **not** enough to promise unlimited generation or dependable production capacity for all VOC-Engine users.

Official documentation:
- https://huggingface.co/docs/hub/en/spaces-zerogpu
- https://huggingface.co/docs/hub/en/spaces-overview

## ACE-Step compatibility

VOC-Engine's first candidate accompaniment method is ACE-Step 1.5's `lego` task. The official inference documentation marks Lego as **Base Model Only** and describes it as generating a selected instrument track in the context of existing audio. The ZeroGPU app therefore needs to initialize a compatible ACE-Step base model, not only a turbo checkpoint.

Official task documentation:
- https://ace-step.github.io/ACE-Step-1.5/en/INFERENCE

## Proposed rollout

1. Build a private test Space using the Gradio SDK and ZeroGPU.
2. Expose only an authenticated, narrow generation operation; never expose arbitrary model-server access.
3. Test with a short user-owned melody and request one layer at a time (drums, bass, keyboard).
4. Verify the output is a usable instrument layer, not a replacement lead or full mix.
5. Mix each accepted layer under the untouched original recording and run audio/harmony checks.
6. Measure actual GPU seconds per task and daily quota consumption.
7. Keep VOC-Engine's public AI generation disabled unless the test passes and the available free quota can support the promised usage.

## No-billing rule

Do not select paid Space hardware, enable paid credits, or configure a paid inference provider. If the free quota is exhausted, return a clear retry-later message. Do not silently fall back to paid compute.

## Current boundary

This repository contains the integration contract and hosting plan only. It does not create a Hugging Face account or Space, deploy the model, or connect a live worker. Creating the Space requires an authenticated Hugging Face account action by the account owner.
