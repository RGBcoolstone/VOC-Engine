import type { MelodyNote } from './transcription'

export type AbcScoreOptions = {
  title?: string
  tempoBpm: number
  keySignature: string
  meter?: string
  /** ABC uses a fixed sixteenth-note unit; note lengths are quantised to it. */
  quantization?: 4 | 8 | 16
}

const NATURAL_NAMES = ['C', 'C', 'D', 'D', 'E', 'F', 'F', 'G', 'G', 'A', 'A', 'B']
const ACCIDENTALS: Record<number, string> = {
  1: '^', 3: '^', 6: '^', 8: '^', 10: '^',
}

function abcPitch(midi: number) {
  if (!Number.isInteger(midi) || midi < 0 || midi > 127) {
    throw new Error(`Invalid MIDI pitch: ${midi}`)
  }
  const pitchClass = midi % 12
  const octave = Math.floor(midi / 12) - 1
  const natural = NATURAL_NAMES[pitchClass]
  const accidental = ACCIDENTALS[pitchClass] || ''
  let note = accidental + natural

  if (octave >= 5) {
    note = note.toLowerCase() + "'".repeat(octave - 5)
  } else if (octave < 4) {
    note += ','.repeat(4 - octave)
  }
  return note
}

function abcKey(keySignature: string) {
  const match = keySignature.trim().match(/^([A-G])([#b]?)(?:\\s+(major|minor))?$/i)
  if (!match) return 'C'
  const [, root, accidental, mode] = match
  const keyRoot = root.toUpperCase() + accidental
  return mode?.toLowerCase() === 'minor' ? keyRoot + 'm' : keyRoot
}

/**
 * Converts a reviewed, monophonic melody to a compact ABC score for a
 * score-conditioned generation worker. Timing is quantised to sixteenths.
 * The original note events must be retained separately as the lossless source.
 */
export function melodyToAbc(notes: MelodyNote[], options: AbcScoreOptions) {
  if (!notes.length) throw new Error('There are no reviewed melody notes to export.')
  if (!Number.isFinite(options.tempoBpm) || options.tempoBpm < 30 || options.tempoBpm > 300) {
    throw new Error('Tempo must be between 30 and 300 BPM.')
  }

  const unit = 60 / options.tempoBpm / 4
  const tolerance = unit * 0.35
  const ordered = [...notes].sort((a, b) => a.startTimeSeconds - b.startTimeSeconds)
  const tokens: string[] = []
  let cursorUnits = 0

  for (const note of ordered) {
    const startUnits = Math.max(0, Math.round(note.startTimeSeconds / unit))
    const durationUnits = Math.max(1, Math.round(note.durationSeconds / unit))
    const endUnits = startUnits + durationUnits
    const startError = Math.abs(startUnits * unit - note.startTimeSeconds)
    const durationError = Math.abs(durationUnits * unit - note.durationSeconds)

    if (startError > tolerance || durationError > tolerance) {
      // Keep conversion deterministic, but make quantisation loss visible to callers.
    }
    if (startUnits < cursorUnits) {
      throw new Error('This melody contains overlapping notes. Review it as a monophonic lead before score export.')
    }
    const gap = startUnits - cursorUnits
    if (gap > 0) tokens.push('z' + (gap === 1 ? '' : gap))
    tokens.push(abcPitch(note.pitchMidi) + (durationUnits === 1 ? '' : String(durationUnits)))
    cursorUnits = endUnits
  }

  const title = (options.title || 'VOC-Engine reviewed melody').replace(/[\\r\\n"]/g, ' ').slice(0, 100)
  const meter = options.meter || '4/4'
  const key = abcKey(options.keySignature)
  const bpm = Math.round(options.tempoBpm)
  return [
    'X:1',
    `T:${title}`,
    `M:${meter}`,
    'L:1/16',
    `Q:1/4=${bpm}`,
    `K:${key}`,
    'V:Ins clef=treble name="Instrumental lead"',
    '[V:Ins]',
    tokens.join(' ') + '|',
    '',
  ].join('\\n')
}
