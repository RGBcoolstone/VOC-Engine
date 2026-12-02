import type { MelodyNote } from '../transcription'

export type MelodyConditioning = {
  notes: MelodyNote[]
  durationSeconds: number
  noteCount: number
  pitchRange: { low: number; high: number }
  averageNoteDuration: number
  onsetDensityPerSecond: number
  pitchClassWeights: number[]
}

export type MelodyWorkerResult = {
  worker: 'melody-analysis'
  status: 'ready'
  conditioning: MelodyConditioning
}

/**
 * Worker 1: prepares a reviewed melody as immutable conditioning data.
 * It does not quantise, transpose, re-time, or rewrite the user's notes.
 */
export function runMelodyWorker(input: MelodyNote[], durationSeconds: number): MelodyWorkerResult {
  if (!Array.isArray(input) || input.length < 3) {
    throw new Error('The melody worker needs at least three reviewed notes.')
  }
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    throw new Error('The melody duration is invalid.')
  }

  const notes = input
    .filter(note =>
      Number.isFinite(note.pitchMidi) &&
      Number.isFinite(note.startTimeSeconds) &&
      Number.isFinite(note.durationSeconds) &&
      Number.isFinite(note.confidence) &&
      note.pitchMidi >= 0 && note.pitchMidi <= 127 &&
      note.startTimeSeconds >= 0 &&
      note.startTimeSeconds <= durationSeconds - 0.025 &&
      note.durationSeconds > 0
    )
    .map(note => ({
      ...note,
      // Preserve reviewed timing and pitch exactly; only cap notes at the audio boundary.
      durationSeconds: Math.min(note.durationSeconds, durationSeconds - note.startTimeSeconds),
    }))
    .sort((a, b) => a.startTimeSeconds - b.startTimeSeconds)

  if (notes.length < 3) throw new Error('The melody worker could not validate enough usable notes.')

  const pitchClassWeights = Array(12).fill(0) as number[]
  let durationTotal = 0
  let low = 127
  let high = 0
  for (const note of notes) {
    pitchClassWeights[((note.pitchMidi % 12) + 12) % 12] += note.durationSeconds * Math.max(0.1, note.confidence)
    durationTotal += note.durationSeconds
    low = Math.min(low, note.pitchMidi)
    high = Math.max(high, note.pitchMidi)
  }

  return {
    worker: 'melody-analysis',
    status: 'ready',
    conditioning: {
      notes,
      durationSeconds,
      noteCount: notes.length,
      pitchRange: { low, high },
      averageNoteDuration: durationTotal / notes.length,
      onsetDensityPerSecond: notes.length / durationSeconds,
      pitchClassWeights,
    },
  }
}
