# Engine Adapter Contract

**Design-only TypeScript contract.** This file documents the intended server-side boundary. It is not wired into the browser app and does not imply that any provider is operational.

## Canonical input

A generation request should reference stored input and a reviewed score rather than passing arbitrary browser file bytes through the orchestrator.

```ts
export type InputKind = 'vocal' | 'instrument' | 'mixed' | 'unknown'

export type EngineJobStatus =
  | 'queued'
  | 'processing'
  | 'completed'
  | 'failed'

export interface MelodyNote {
  pitch: number // MIDI note number, 0–127
  startSeconds: number
  durationSeconds: number
  velocity?: number // 1–127
  confidence?: number // 0–1
}

export interface MelodyScore {
  notes: MelodyNote[]
  tempoBpm?: number
  key?: string
  timeSignature?: [number, number]
  sourceAudioInputId: string
  transcriptionEngine: string
  transcriptionModelVersion: string
  reviewedByUser: boolean
}

export interface InstrumentalBrief {
  genre: string
  mood: string
  direction?: string
  durationSeconds: number
  instrumental: true
  vocals: false
  lyrics: false
}

export interface OrchestrationRequest {
  userId: string
  projectId: string
  audioInputId: string
  inputKind: InputKind
  score: MelodyScore
  brief: InstrumentalBrief
}

export interface EngineCapabilities {
  acceptedInputs: Array<'audio' | 'midi' | 'score'>
  melodyConditioning: boolean
  instrumentalControl: 'native' | 'score-based' | 'best-effort' | 'none'
  returnsStems: boolean
  outputFormats: string[]
  maxDurationSeconds?: number
  requiresGpu?: boolean
  minimumVramGb?: number
  commercialUseReviewed: boolean
}

export interface ProviderJob {
  providerJobId: string
  status: EngineJobStatus
}

export interface ProviderResult {
  audioUrl: string
  mimeType: string
  durationSeconds?: number
  modelVersion: string
  metadata: Record<string, unknown>
}

export interface EngineAdapter {
  readonly id: string
  capabilities(): Promise<EngineCapabilities>
  validateRequest(request: OrchestrationRequest): Promise<void>
  submit(
    request: OrchestrationRequest,
    idempotencyKey: string,
  ): Promise<ProviderJob>
  getStatus(providerJobId: string): Promise<EngineJobStatus>
  fetchResult(providerJobId: string): Promise<ProviderResult>
  cancel(providerJobId: string): Promise<void>
}
```

## Non-negotiable adapter checks

- The adapter must receive an explicit `instrumental: true`, `vocals: false`, and `lyrics: false` brief.
- A provider that cannot enforce or reliably produce instrumental output is marked best-effort or none, not native.
- Melody conditioning must use the score/audio reference as a real model input, not only a prose description.
- Every result is checked for valid audio, duration, melody similarity, and vocal leakage before becoming a completed track.
- Provider secrets are read only by trusted server runtime code.
- Adapter errors are normalised and redacted before persistence.
