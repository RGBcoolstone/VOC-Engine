# Generation Provider Qualification

**Decision: YuE2 is the strongest research candidate for a melody-conditioned instrumental prototype. It is not approved for production or connected to VOC-Engine.**

## Why YuE2 is the leading candidate

The official YuE2 workflow exposes an editable symbolic score and accepts an ABC score as generation input. Its instrumental workflow moves the melody from the Vocal voice to the Ins voice before rendering, so the output is composed as an instrumental rather than generated as a vocal track and stripped afterward.

Official references:
- Repository and generation guide: https://github.com/hzwangming/YuE2
- Instrumental workflow: https://github.com/hzwangming/YuE2/tree/main/skills/yue2-music/instrumental
- Model card: https://huggingface.co/m-a-p/YuE2-3B
- Audio-to-score model: https://huggingface.co/m-a-p/SheetSage2

## Proposed VOC-Engine flow

1. Keep the uploaded source audio private and immutable.
2. Use the existing Basic Pitch transcription as the initial melody extraction path.
3. Let the user review and correct the note events.
4. Convert the reviewed notes into a validated, chord-free ABC melody score with explicit voice identity and timing.
5. Pass that score and the user's style brief to a server-side YuE2 worker using the supported melody-conditioned workflow.
6. Move the source melody into the instrumental voice before synthesis; do not ask the generator to create lyrics or vocals.
7. Save the original score, converted score, conversion manifest, generation request, model revisions, and output audio.
8. Run score-level checks and audio QA. Listen for vocal leakage and compare the generated lead melody with the reviewed source before marking the track complete.

SheetSage2 may later be evaluated as a dedicated audio-to-score engine for richer polyphonic inputs. It is not required to re-transcribe the already-reviewed Basic Pitch note events for the first prototype.

## Important limitations and blockers

- **Hardware:** the published YuE2 setup targets Linux, Python 3.10+, and a BF16-capable NVIDIA GPU with approximately 24 GB VRAM. Vercel serverless functions are not the place to run this model. The model must run on a separate GPU worker.
- **Licensing:** the YuE2 instrumental workflow documentation states that the model weights are CC BY-NC 4.0. Treat this as non-commercial use only unless the rights holder grants a suitable separate licence. The helper scripts' licence does not override the model-weight licence.
- **No hosted production API assumed:** a public demo is not a production API contract. Do not send private user audio to a third party until a documented provider, privacy terms, data retention policy, and user disclosure are approved.
- **No guaranteed fidelity:** score preservation in the input file is not proof that the rendered audio audibly follows every note. The result must be evaluated by note alignment and listening.
- **No guaranteed zero vocals:** the instrumental conversion is the intended workflow, but vocal leakage must still be checked on every qualified model/version/configuration.
- **Duration:** requested score duration and rendered audio duration may differ. Store actual duration and report it honestly.

## Why not select ACE-Step 1.5 as the primary melody engine yet?

ACE-Step 1.5 exposes instrumental generation and source-audio tasks such as cover, repaint, extract, and complete. Its reference-audio controls are useful for style/timbre guidance, but the reviewed API does not establish exact user-score conditioning or guaranteed preservation of the input melody. It may be evaluated later as an additional generation or editing engine, but it must not be described as melody-preserving until tested.

## Prototype acceptance tests

Use a user-approved, private short melody fixture and a manually checked reference score. Keep all test outputs private.

| Test | Pass condition |
|---|---|
| Score transfer | Every reviewed source melody note is present in the instrumental score transfer with matching pitch, onset, and duration, except explicitly documented notation limitations |
| Generation conditioning | The submitted request demonstrably uses the converted score; no fresh unrelated melody plan replaces it |
| Melody fidelity | Rendered lead melody is recognisably aligned to the reviewed score; report measured pitch/onset similarity and listen to the result |
| Instrumental output | No intentional lyrics or vocals; listen for vocal leakage and record the result |
| Audio integrity | File decodes, is non-silent, has expected channels/sample rate, and passes clipping checks |
| Reproducibility | Record model, code, VAE, configuration, seed, input hashes, and generation artifacts |
| Runtime | Record wall time, peak VRAM, GPU type, and failure mode |
| Rights | Confirm model-weight and dependency terms permit the intended deployment and use |

A single successful sample is not enough for production approval. Test multiple melody shapes, registers, tempos, and user input types.

## Production decision

Do not connect YuE2 to the public Generate button while the model-weight licence is non-commercial and no approved GPU provider is configured. Keep the current sample-based accompaniment clearly labelled as a draft renderer. The next implementation step is a separate worker interface and a private prototype deployment using a licence-compatible model or a separately licensed YuE2 arrangement.
