import type { MelodyNote } from './transcription'

export type ArrangementNote = { pitch: number; start: number; duration: number; velocity: number }
export type ArrangementTrack = { name: string; role: 'lead' | 'chords' | 'bass' | 'drums'; program: number; channel: number; notes: ArrangementNote[] }
export type ChordEvent = { bar: number; start: number; duration: number; symbol: string; root: number }
export type Arrangement = { engineVersion: string; tempoBpm: number; keySignature: string; durationSeconds: number; chords: ChordEvent[]; tracks: ArrangementTrack[] }

const N = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
const MIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]
const TRIADS_MAJ = [[0, 4, 7], [2, 5, 9], [4, 7, 11], [5, 9, 0], [7, 11, 2], [9, 0, 4], [11, 2, 5]]
const TRIADS_MIN = [[0, 3, 7], [2, 5, 8], [3, 7, 10], [5, 8, 0], [7, 10, 2], [8, 0, 3], [10, 2, 5]]
const TEMPO: Record<string, number> = { Trap: 140, 'Hip-Hop': 92, Afrobeats: 108, 'R&B': 78, Drill: 142, Amapiano: 113, Pop: 120, Rock: 118 }
const PROG: Record<string, number[]> = {
  Trap: [0, 5, 3, 4], 'Hip-Hop': [0, 3, 4, 0], Afrobeats: [0, 4, 5, 3],
  'R&B': [0, 5, 3, 4], Drill: [0, 5, 3, 4], Amapiano: [0, 3, 4, 0],
  Pop: [0, 4, 5, 3], Rock: [0, 3, 4, 0],
}
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const makeNote = (pitch: number, start: number, duration: number, velocity = 80): ArrangementNote => ({
  pitch: clamp(Math.round(pitch), 0, 127),
  start: Math.max(0, start),
  duration: Math.max(0.025, duration),
  velocity: clamp(Math.round(velocity), 1, 127),
})

function detectKey(notes: MelodyNote[]) {
  const histogram = Array(12).fill(0) as number[]
  notes.forEach(note => {
    const pitchClass = ((note.pitchMidi % 12) + 12) % 12
    histogram[pitchClass] += Math.max(0.05, note.durationSeconds) * Math.max(0.1, note.confidence || 0.5)
  })
  const mean = histogram.reduce((sum, value) => sum + value, 0) / 12
  let best = { tonic: 0, minor: false, score: -Infinity }
  for (let tonic = 0; tonic < 12; tonic++) {
    for (const [profile, minor] of [[MAJ, false], [MIN, true]] as [number[], boolean][]) {
      const score = profile.reduce((sum, weight, index) => sum + (histogram[(index + tonic) % 12] - mean) * weight, 0)
      if (score > best.score) best = { tonic, minor, score }
    }
  }
  return best
}

function chordVoicing(root: number, intervals: number[], previous: number[] | null) {
  const pitchClasses = intervals.map(interval => (root + interval) % 12)
  const candidates: number[][] = []
  for (let inversion = 0; inversion < 3; inversion++) {
    const rotated = [...pitchClasses.slice(inversion), ...pitchClasses.slice(0, inversion)]
    for (let octave = 3; octave <= 5; octave++) {
      const base = rotated.map((pitchClass, index) => {
        let pitch = octave * 12 + pitchClass
        if (index > 0) while (pitch <= octave * 12 + rotated[index - 1]) pitch += 12
        return pitch
      })
      for (const shift of [-12, 0, 12]) {
        const candidate = base.map(pitch => pitch + shift)
        if (candidate.every(pitch => pitch >= 45 && pitch <= 79) && candidate[0] < candidate[1] && candidate[1] < candidate[2]) candidates.push(candidate)
      }
    }
  }
  const unique = [...new Map(candidates.map(candidate => [candidate.join(','), candidate])).values()]
  const target = previous ?? [55, 60, 64]
  return (unique.length ? unique : [[root + 48, root + 55, root + 60]])
    .sort((a, b) => {
      const movementA = a.reduce((sum, pitch, index) => sum + Math.abs(pitch - target[index]), 0)
      const movementB = b.reduce((sum, pitch, index) => sum + Math.abs(pitch - target[index]), 0)
      const registerA = Math.abs(a.reduce((sum, pitch) => sum + pitch, 0) / 3 - 61)
      const registerB = Math.abs(b.reduce((sum, pitch) => sum + pitch, 0) / 3 - 61)
      return movementA + registerA * 0.35 - movementB - registerB * 0.35
    })[0]
}

type DrumPattern = { kick: number[]; snare: number[]; hats: number[] }
function drumPattern(genre: string): DrumPattern {
  const patterns: Record<string, DrumPattern> = {
    Trap: { kick: [0, 1.5, 2.75], snare: [2], hats: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5] },
    Drill: { kick: [0, 1.25, 2.5, 3.25], snare: [2], hats: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5] },
    'Hip-Hop': { kick: [0, 2.5], snare: [1, 3], hats: [0, 1, 2, 3] },
    Afrobeats: { kick: [0, 1.5, 2.5], snare: [1, 3], hats: [0.5, 1, 1.5, 2.5, 3, 3.5] },
    Amapiano: { kick: [0, 2.5], snare: [1, 3], hats: [0.5, 1.5, 2.5, 3.5] },
    'R&B': { kick: [0, 2.5], snare: [1, 3], hats: [0.5, 1.5, 2.5, 3.5] },
    Pop: { kick: [0, 2], snare: [1, 3], hats: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5] },
    Rock: { kick: [0, 2], snare: [1, 3], hats: [0, 1, 2, 3] },
  }
  return patterns[genre] || patterns['Hip-Hop']
}

function bassPattern(genre: string): number[] {
  const patterns: Record<string, number[]> = {
    Trap: [0, 1.5, 2.75], Drill: [0, 1.25, 2.5, 3.25],
    'Hip-Hop': [0, 2, 3], Afrobeats: [0, 1.5, 2.5, 3.5],
    Amapiano: [0, 1.5, 2.5, 3.5], 'R&B': [0, 2.5],
    Pop: [0, 2], Rock: [0, 1, 2, 3],
  }
  return patterns[genre] || [0, 2]
}

function chooseMelodyAwareDegree(
  notes: MelodyNote[],
  barStart: number,
  barDuration: number,
  tonic: number,
  scale: number[][],
  preferredDegree: number,
  previousDegree: number | null,
  barIndex: number,
  totalBars: number,
) {
  const active = notes.filter(note =>
    note.startTimeSeconds < barStart + barDuration &&
    note.startTimeSeconds + note.durationSeconds > barStart
  )
  if (!active.length) return preferredDegree

  const ranked = scale.map((intervals, degree) => {
    const chordTones = new Set(intervals.map(interval => (tonic + interval) % 12))
    let support = 0
    let tension = 0
    for (const note of active) {
      const pitchClass = ((note.pitchMidi % 12) + 12) % 12
      const overlap = Math.max(0, Math.min(note.startTimeSeconds + note.durationSeconds, barStart + barDuration) - Math.max(note.startTimeSeconds, barStart))
      const weight = Math.max(0.05, overlap) * Math.max(0.15, note.confidence || 0.5)
      const beatPosition = ((note.startTimeSeconds - barStart) / (barDuration / 4)) % 1
      const accent = beatPosition < 0.12 ? 1.2 : 1
      if (chordTones.has(pitchClass)) support += weight * accent * 2.2
      else {
        const scaleTone = scale.some(candidate => candidate.some(interval => (tonic + interval) % 12 === pitchClass))
        tension += weight * (scaleTone ? 0.28 : 1.15) * accent
      }
    }
    const progressionBias = degree === preferredDegree ? 1.15 : 0
    const repeatPenalty = previousDegree === degree ? 0.65 : 0
    const cadenceBias = barIndex === totalBars - 1 && (degree === 0 || degree === 5) ? 0.9 : 0
    return { degree, score: support - tension + progressionBias - repeatPenalty + cadenceBias }
  })
  ranked.sort((a, b) => b.score - a.score)
  return ranked[0]?.degree ?? preferredDegree
}

export function createArrangement(notes: MelodyNote[], genre: string, mood: string, durationSeconds: number): Arrangement {
  if (notes.length < 3) throw new Error('At least three reviewed melody notes are needed.')
  const ordered = [...notes].sort((a, b) => a.startTimeSeconds - b.startTimeSeconds)
  const key = detectKey(ordered)
  const tempo = clamp((TEMPO[genre] || 110) + (mood === 'Chill' || mood === 'Dreamy' ? -6 : mood === 'Energetic' || mood === 'Confident' ? 4 : 0), 60, 170)
  const beat = 60 / tempo
  const barDuration = beat * 4
  const duration = clamp(durationSeconds, 5, 120)
  const bars = Math.ceil(duration / barDuration)
  const scale = key.minor ? TRIADS_MIN : TRIADS_MAJ
  const progression = PROG[genre] || [0, 5, 3, 4]
  const chords: ChordEvent[] = []
  const chordNotes: ArrangementNote[] = []
  const bass: ArrangementNote[] = []
  const drums: ArrangementNote[] = []
  const lead: ArrangementNote[] = ordered
    .filter(note => note.startTimeSeconds >= 0 && note.startTimeSeconds < duration)
    .map(note => ({
      pitch: note.pitchMidi,
      start: note.startTimeSeconds,
      duration: Math.max(0.025, Math.min(note.durationSeconds, duration - note.startTimeSeconds)),
      velocity: clamp(Math.round(58 + note.confidence * 42), 45, 110),
    }))

  const pattern = drumPattern(genre)
  const bassBeats = bassPattern(genre)
  let previousVoicing: number[] | null = null
  let previousDegree: number | null = null
  for (let barIndex = 0; barIndex < bars; barIndex++) {
    const preferredDegree = progression[barIndex % progression.length]
    const degree = chooseMelodyAwareDegree(ordered, barIndex * barDuration, barDuration, key.tonic, scale, preferredDegree, previousDegree, barIndex, bars)
    previousDegree = degree
    const triad = scale[degree]
    const root = (key.tonic + triad[0]) % 12
    const start = barIndex * barDuration
    const remaining = Math.min(barDuration, duration - start)
    const isLastBar = barIndex === bars - 1
    const symbol = N[root] + (key.minor
      ? ([0, 3, 4].includes(degree) ? 'm' : degree === 1 ? '°' : '')
      : ([1, 2, 5].includes(degree) ? 'm' : degree === 6 ? '°' : ''))
    chords.push({ bar: barIndex + 1, start, duration: remaining, symbol, root })

    const voicing = chordVoicing(key.tonic, triad, previousVoicing)
    previousVoicing = voicing
    voicing.forEach((pitch, index) => {
      const noteStart = start + (index === 2 && genre === 'Trap' ? beat * 0.5 : 0)
      if (noteStart < duration) chordNotes.push(makeNote(pitch, noteStart, Math.min(remaining - (noteStart - start), barDuration * 0.88), mood === 'Dreamy' ? 48 : 56))
    })

    const bassPitch = 36 + root
    bassBeats.forEach((beatOffset, index) => {
      const at = start + beatOffset * beat
      if (at < duration) bass.push(makeNote(bassPitch + (genre === 'Afrobeats' && index === 2 ? 12 : 0), at, Math.min(beat * (genre === 'Rock' ? 0.82 : 0.68), duration - at), index === 0 ? 100 : 82))
    })

    pattern.hats.forEach((beatOffset, index) => {
      const at = start + beatOffset * beat
      if (at < duration) {
        const isAccent = index % 4 === 0
        drums.push(makeNote(42, at, 0.04, isAccent ? 48 : 30))
      }
    })
    pattern.kick.forEach((beatOffset, index) => {
      const at = start + beatOffset * beat
      if (at < duration) drums.push(makeNote(36, at, 0.08, index === 0 ? 108 : 88))
    })
    pattern.snare.forEach(beatOffset => {
      const at = start + beatOffset * beat
      if (at < duration) drums.push(makeNote(38, at, 0.08, 92))
    })
    if (genre === 'Amapiano' && start + beat * 1.5 < duration) {
      drums.push(makeNote(46, start + beat * 1.5, 0.06, 48))
    }
    // A short fill at the end of every fourth bar creates a phrase marker.
    if ((barIndex + 1) % 4 === 0 || isLastBar && bars > 1) {
      for (const subdivision of [3, 3.5]) {
        const at = start + subdivision * beat
        if (at < duration) drums.push(makeNote(38, at, 0.055, subdivision === 3 ? 78 : 96))
      }
    }
  }

  return {
    engineVersion: 'voc-arranger-0.3.0',
    tempoBpm: tempo,
    keySignature: N[key.tonic] + (key.minor ? ' minor' : ' major'),
    durationSeconds: duration,
    chords,
    tracks: [
      { name: 'Lead melody (preserved)', role: 'lead', program: 10, channel: 0, notes: lead },
      { name: 'Chord voicings', role: 'chords', program: 4, channel: 1, notes: chordNotes },
      { name: 'Genre bassline', role: 'bass', program: 38, channel: 2, notes: bass },
      { name: 'Drums & fills', role: 'drums', program: 0, channel: 9, notes: drums },
    ],
  }
}

function vlq(value: number) {
  let buffer = value & 127
  const out: number[] = []
  while (value >>= 7) { buffer <<= 8; buffer |= (value & 127) | 128 }
  while (true) { out.push(buffer & 255); if (buffer & 128) buffer >>= 8; else break }
  return out
}
const bytes = (value: string) => Array.from(new TextEncoder().encode(value))
const u32 = (value: number) => [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255]
const chunk = (id: string, data: number[]) => [...bytes(id), ...u32(data.length), ...data]
function midiTrack(track: ArrangementTrack, tempoBpm: number) {
  const events: { tick: number; order: number; data: number[] }[] = []
  events.push({ tick: 0, order: -2, data: [255, 3, ...vlq(bytes(track.name).length), ...bytes(track.name)] })
  if (track.role !== 'drums') events.push({ tick: 0, order: -1, data: [192 + track.channel, track.program] })
  for (const note of track.notes) {
    const startTick = Math.max(0, Math.round(note.start * tempoBpm / 60 * 480))
    const endTick = Math.max(startTick + 1, Math.round((note.start + note.duration) * tempoBpm / 60 * 480))
    events.push(
      { tick: startTick, order: 1, data: [144 + track.channel, note.pitch, note.velocity] },
      { tick: endTick, order: 0, data: [128 + track.channel, note.pitch, 0] },
    )
  }
  events.sort((a, b) => a.tick - b.tick || a.order - b.order)
  const output: number[] = []
  let previousTick = 0
  for (const event of events) { output.push(...vlq(event.tick - previousTick), ...event.data); previousTick = event.tick }
  output.push(0, 255, 47, 0)
  return output
}
export function arrangementToMidi(arrangement: Arrangement) {
  const microsPerBeat = Math.round(60000000 / arrangement.tempoBpm)
  const conductor = [0, 255, 81, 3, (microsPerBeat >>> 16) & 255, (microsPerBeat >>> 8) & 255, microsPerBeat & 255, 0, 255, 88, 4, 4, 2, 24, 8, 0, 255, 47, 0]
  const tracks = [chunk('MTrk', conductor), ...arrangement.tracks.map(track => chunk('MTrk', midiTrack(track, arrangement.tempoBpm)))]
  const header = chunk('MThd', [0, 1, 0, tracks.length, 1, 224])
  return new Blob([new Uint8Array([...header, ...tracks.flat()])], { type: 'audio/midi' })
}
export function arrangementToJson(arrangement: Arrangement) {
  return new Blob([JSON.stringify(arrangement, null, 2)], { type: 'application/json' })
}
