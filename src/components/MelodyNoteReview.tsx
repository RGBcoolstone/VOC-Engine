import { useMemo, useState } from 'react'
import { Check, RotateCcw, Save, Trash2 } from 'lucide-react'
import type { MelodyNote } from '../lib/transcription'

type Props = {
  notes: MelodyNote[]
  onSave: (notes: MelodyNote[]) => Promise<void>
  saving?: boolean
  reviewed?: boolean
}

const noteNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const noteName = (pitch: number) => noteNames[((pitch % 12) + 12) % 12] + (Math.floor(pitch / 12) - 1)

export default function MelodyNoteReview({ notes: initialNotes, onSave, saving = false, reviewed = false }: Props) {
  const [notes, setNotes] = useState(initialNotes)
  const [dirty, setDirty] = useState(false)
  const [error, setError] = useState('')
  const sorted = useMemo(() => notes.map((note, index) => ({ ...note, _index: index })).sort((a, b) => a.startTimeSeconds - b.startTimeSeconds), [notes])

  function patch(index: number, patch: Partial<MelodyNote>) {
    setNotes(current => current.map((note, i) => i === index ? { ...note, ...patch } : note))
    setDirty(true)
    setError('')
  }

  async function save() {
    const invalid = notes.some(note => !Number.isFinite(note.pitchMidi) || note.pitchMidi < 0 || note.pitchMidi > 127 || !Number.isFinite(note.startTimeSeconds) || note.startTimeSeconds < 0 || !Number.isFinite(note.durationSeconds) || note.durationSeconds <= 0 || note.durationSeconds > 30)
    if (invalid) {
      setError('Check the note values. Pitches must be MIDI 0–127, start times non-negative, and durations greater than zero.')
      return
    }
    try {
      await onSave(notes)
      setDirty(false)
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your corrections.')
    }
  }

  return <section className="panel transcription-panel">
    <div className="panel-heading">
      <div className="step">04</div>
      <div><h2>Review your melody</h2><p>{notes.length} note events · edit pitches and timing before arrangement</p></div>
      <span className="required">{reviewed && !dirty ? 'REVIEWED' : 'NEEDS REVIEW'}</span>
    </div>
    <div className="transcription-summary">
      <span>Detected notes: {notes.length}</span>
      <span>Sorted by start time</span>
      <span>Manual corrections stay in your private project</span>
    </div>
    {notes.length ? <div className="note-table-wrap">
      <table className="note-table review-table">
        <thead><tr><th>NOTE</th><th>PITCH</th><th>START (S)</th><th>LENGTH (S)</th><th></th></tr></thead>
        <tbody>{sorted.map(note => <tr key={note._index}>
          <td><select aria-label="Note name" value={note.pitchMidi} onChange={e => patch(note._index, { pitchMidi: Number(e.target.value), noteName: noteName(Number(e.target.value)) })}>{Array.from({ length: 128 }, (_, pitch) => <option key={pitch} value={pitch}>{noteName(pitch)}</option>)}</select></td>
          <td>{note.pitchMidi}</td>
          <td><input aria-label="Start time in seconds" type="number" min="0" max="60" step="0.01" value={note.startTimeSeconds} onChange={e => patch(note._index, { startTimeSeconds: Number(e.target.value) })}/></td>
          <td><input aria-label="Duration in seconds" type="number" min="0.01" max="30" step="0.01" value={note.durationSeconds} onChange={e => patch(note._index, { durationSeconds: Number(e.target.value) })}/></td>
          <td><button type="button" className="note-delete" aria-label="Delete note" onClick={() => { setNotes(current => current.filter((_, i) => i !== note._index)); setDirty(true) }}><Trash2 size={14}/></button></td>
        </tr>)}</tbody>
      </table>
    </div> : <p className="pipeline-note">No notes were detected. Try a clearer, more isolated melody sample.</p>}
    {error && <p className="review-error" role="alert">{error}</p>}
    <div className="bottom-actions review-actions">
      <button type="button" className="generate-btn" onClick={() => { setNotes(initialNotes); setDirty(false); setError('') }} disabled={!dirty || saving}><RotateCcw size={15}/> Reset changes</button>
      <button type="button" className="generate-btn" onClick={save} disabled={!dirty || saving}><Save size={15}/>{saving ? 'Saving…' : 'Save reviewed melody'} <Check size={15}/></button>
    </div>
    <p className="pipeline-note">Automatic transcription can be inaccurate. Correct any wrong pitches or timings. The reviewed score is saved separately from the original audio; it is not yet connected to beat generation.</p>
  </section>
}
