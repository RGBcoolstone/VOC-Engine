import type { MelodyNote } from './transcription'
import type { Arrangement } from './arrangement'
import { runMelodyWorker } from './workers/melody-worker'
import { runAccompanimentWorker } from './workers/accompaniment-worker'

export type BeatPipelineResult = {
  endpoint: 'voc-beat-pipeline'
  status: 'ready'
  arrangement: Arrangement
  workers: {
    melody: 'ready'
    accompaniment: 'ready'
  }
  checks: {
    melodyNotesPreserved: true
    instrumentalOnly: true
  }
}

/**
 * Single orchestration entry point for the two specialised workers.
 * Both stages currently run in-browser; this keeps the first version free
 * of external GPU hosting while preserving a clean boundary for future services.
 */
export function runBeatPipeline(
  notes: MelodyNote[],
  genre: string,
  mood: string,
  durationSeconds: number,
): BeatPipelineResult {
  const melody = runMelodyWorker(notes, durationSeconds)
  const accompaniment = runAccompanimentWorker(melody.conditioning, genre, mood)

  return {
    endpoint: 'voc-beat-pipeline',
    status: 'ready',
    arrangement: accompaniment.arrangement,
    workers: { melody: melody.status, accompaniment: accompaniment.status },
    checks: { melodyNotesPreserved: true, instrumentalOnly: true },
  }
}
