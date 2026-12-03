import { BasicPitch, addPitchBendsToNoteEvents, noteFramesToTime, outputToNotesPoly } from '@spotify/basic-pitch'
import * as tf from '@tensorflow/tfjs'

export type MelodyNote = {
  pitchMidi: number
  noteName: string
  startTimeSeconds: number
  durationSeconds: number
  confidence: number
  pitchBends?: number[]
}

export type TranscriptionResult = {
  notes: MelodyNote[]
  durationSeconds: number
  sampleRate: number
  model: string
}

// The npm package ships the matching TensorFlow.js model and weight shard.
// Keep both files on the same CDN path so TensorFlow.js can resolve the shard.
const MODEL_URL = 'https://cdn.jsdelivr.net/npm/@spotify/basic-pitch@1.0.1/model/model.json'
const SAMPLE_RATE = 22050
const MAX_SECONDS = 60
let modelPromise: Promise<BasicPitch> | null = null

function noteName(pitch: number) {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
  return names[((pitch % 12) + 12) % 12] + (Math.floor(pitch / 12) - 1)
}

async function getModel(onProgress: (value: number) => void) {
  if (!modelPromise) {
    modelPromise = (async () => {
      try {
        // Basic Pitch's TensorFlow.js WebGL kernels can fail to compile
        // fragment shaders on some Android/mobile GPUs and browser drivers.
        // Use the CPU backend for reliable cross-device transcription.
        await tf.setBackend('cpu')
        await tf.ready()
        const model = new BasicPitch(MODEL_URL)
        // Force the network request here so a failed download is reported
        // clearly and a later attempt can retry instead of reusing a rejected promise.
        await model.model
        return model
      } catch (error) {
        modelPromise = null
        const detail = error instanceof Error ? error.message : String(error)
        throw new Error(`Could not load the Basic Pitch transcription model. Check your connection and try again. Details: ${detail}`)
      }
    })()
  }
  onProgress(0.05)
  const model = await modelPromise
  onProgress(0.2)
  return model
}

async function decodeAndResample(file: File) {
  const context = new AudioContext()
  try {
    const decoded = await context.decodeAudioData(await file.arrayBuffer())
    const duration = Math.min(decoded.duration, MAX_SECONDS)
    const frames = Math.max(1, Math.floor(duration * SAMPLE_RATE))
    const offline = new OfflineAudioContext(1, frames, SAMPLE_RATE)
    const source = offline.createBufferSource()
    source.buffer = decoded
    source.connect(offline.destination)
    source.start(0, 0, duration)
    const rendered = await offline.startRendering()
    return { samples: new Float32Array(rendered.getChannelData(0)), duration }
  } finally {
    await context.close()
  }
}

export async function transcribeMelody(
  file: File,
  onProgress: (value: number) => void,
): Promise<TranscriptionResult> {
  if (!file.type.startsWith('audio/')) throw new Error('Choose a supported audio file.')
  const { samples, duration } = await decodeAndResample(file)
  onProgress(0.12)
  const model = await getModel(onProgress)
  const frames: number[][] = []
  const onsets: number[][] = []
  const contours: number[][] = []
  await model.evaluateModel(
    samples,
    (frameRows, onsetRows, contourRows) => {
      frames.push(...frameRows)
      onsets.push(...onsetRows)
      contours.push(...contourRows)
    },
    (percent) => onProgress(0.2 + percent * 0.72),
  )
  const noteFrames = outputToNotesPoly(frames, onsets, 0.25, 0.25, 5)
  const withBends = addPitchBendsToNoteEvents(contours, noteFrames)
  const timed = noteFramesToTime(withBends)
  const notes = timed
    .filter(note => Number.isFinite(note.startTimeSeconds) && note.durationSeconds >= 0.06)
    .slice(0, 2000)
    .map(note => ({
      pitchMidi: note.pitchMidi,
      noteName: noteName(note.pitchMidi),
      startTimeSeconds: Number(note.startTimeSeconds.toFixed(3)),
      durationSeconds: Number(note.durationSeconds.toFixed(3)),
      confidence: Number(note.amplitude.toFixed(4)),
      pitchBends: note.pitchBends,
    }))
  onProgress(1)
  return { notes, durationSeconds: duration, sampleRate: SAMPLE_RATE, model: 'Spotify Basic Pitch 1.0.1' }
}
