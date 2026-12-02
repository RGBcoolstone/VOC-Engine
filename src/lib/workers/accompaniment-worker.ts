import { createArrangement, type Arrangement } from '../arrangement'
import type { MelodyConditioning } from './melody-worker'

export type AccompanimentWorkerResult = {
  worker: 'accompaniment-generation'
  status: 'ready'
  arrangement: Arrangement
}

/**
 * Worker 2: creates drums, bass and harmony around the analysed melody.
 * The lead part is checked against the conditioning notes before it can pass.
 */
export function runAccompanimentWorker(
  conditioning: MelodyConditioning,
  genre: string,
  mood: string,
): AccompanimentWorkerResult {
  const arrangement = createArrangement(
    conditioning.notes,
    genre,
    mood,
    conditioning.durationSeconds,
  )
  const lead = arrangement.tracks.find(track => track.role === 'lead')
  if (!lead || lead.notes.length !== conditioning.notes.length) {
    throw new Error('Melody-preservation check failed: the lead track note count changed.')
  }

  const unchanged = lead.notes.every((note, index) => {
    const source = conditioning.notes[index]
    return note.pitch === source.pitchMidi &&
      note.start === source.startTimeSeconds &&
      note.duration === source.durationSeconds
  })
  if (!unchanged) {
    throw new Error('Melody-preservation check failed: pitch or timing changed.')
  }

  if (arrangement.tracks.some(track => /vocal|voice|lyrics|sing/i.test(track.name))) {
    throw new Error('Instrumental-only check failed: a vocal track was detected.')
  }

  return { worker: 'accompaniment-generation', status: 'ready', arrangement }
}
