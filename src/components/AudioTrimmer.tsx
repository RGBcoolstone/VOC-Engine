import { useEffect, useState } from 'react'
import { AudioWaveform, Scissors, Download } from 'lucide-react'

type Props = { file: File; onTrim: (file: File) => void }

function encodeWav(buffer: AudioBuffer, start: number, end: number): Blob {
  const sampleRate = buffer.sampleRate
  const channels = buffer.numberOfChannels
  const first = Math.max(0, Math.floor(start * sampleRate))
  const last = Math.min(buffer.length, Math.floor(end * sampleRate))
  const frames = last - first
  const bytesPerSample = 2
  const dataSize = frames * channels * bytesPerSample
  const output = new ArrayBuffer(44 + dataSize)
  const view = new DataView(output)
  const write = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i))
  }
  write(0, 'RIFF'); view.setUint32(4, 36 + dataSize, true); write(8, 'WAVE')
  write(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true)
  view.setUint16(22, channels, true); view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * channels * bytesPerSample, true)
  view.setUint16(32, channels * bytesPerSample, true); view.setUint16(34, 16, true)
  write(36, 'data'); view.setUint32(40, dataSize, true)
  let offset = 44
  const channelData = Array.from({ length: channels }, (_, channel) => buffer.getChannelData(channel))
  for (let frame = first; frame < last; frame++) {
    for (let channel = 0; channel < channels; channel++) {
      const sample = Math.max(-1, Math.min(1, channelData[channel][frame]))
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true)
      offset += 2
    }
  }
  return new Blob([output], { type: 'audio/wav' })
}

export default function AudioTrimmer({ file, onTrim }: Props) {
  const [duration, setDuration] = useState(0)
  const [start, setStart] = useState(0)
  const [end, setEnd] = useState(0)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')

  useEffect(() => {
    let active = true
    const context = new AudioContext()
    file.arrayBuffer().then(data => context.decodeAudioData(data)).then(buffer => {
      if (!active) return
      setDuration(buffer.duration)
      setStart(0)
      setEnd(buffer.duration)
      setStatus('Adjust the start and end points, then apply your trim.')
    }).catch(() => {
      if (active) setStatus('This audio format could not be decoded by your browser.')
    }).finally(() => { void context.close() })
    return () => { active = false; void context.close() }
  }, [file])

  async function applyTrim() {
    if (!duration || end <= start || end - start < 0.05) {
      setStatus('Choose a valid range of at least 0.05 seconds.')
      return
    }
    setBusy(true)
    setStatus('Preparing your trimmed WAV…')
    try {
      const context = new AudioContext()
      const decoded = await context.decodeAudioData(await file.arrayBuffer())
      const wav = encodeWav(decoded, start, end)
      await context.close()
      const safeName = file.name.replace(/\.[^.]+$/, '') || 'voc-audio'
      const trimmed = new File([wav], safeName + '-trimmed.wav', { type: 'audio/wav' })
      onTrim(trimmed)
      setStatus('Trim applied. Your new WAV is ready to preview and save.')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not trim this audio file.')
    } finally {
      setBusy(false)
    }
  }

  function downloadSelection() {
    if (!duration || end <= start) return
    void (async () => {
      setBusy(true)
      try {
        const context = new AudioContext()
        const decoded = await context.decodeAudioData(await file.arrayBuffer())
        const blob = encodeWav(decoded, start, end)
        await context.close()
        const url = URL.createObjectURL(blob)
        const anchor = document.createElement('a')
        anchor.href = url
        anchor.download = (file.name.replace(/\.[^.]+$/, '') || 'voc-audio') + '-trimmed.wav'
        anchor.click()
        window.setTimeout(() => URL.revokeObjectURL(url), 1500)
        setStatus('Trimmed WAV downloaded.')
      } catch {
        setStatus('Could not export this audio selection.')
      } finally {
        setBusy(false)
      }
    })()
  }

  const formatTime = (seconds: number) => {
    const safe = Math.max(0, seconds)
    return Math.floor(safe / 60) + ':' + (safe % 60).toFixed(2).padStart(5, '0')
  }

  return <section className="audio-trimmer">
    <div className="audio-trimmer-heading"><div><AudioWaveform size={16}/><b>Audio trimmer</b></div><span>NON-DESTRUCTIVE UNTIL APPLIED</span></div>
    <p>Set the in and out points to keep only the section you need.</p>
    <div className="trim-range"><label>START <b>{formatTime(start)}</b><input aria-label="Trim start" type="range" min="0" max={Math.max(duration, 0.01)} step="0.01" value={start} onChange={event => setStart(Math.min(Number(event.target.value), end - 0.05))}/></label>
      <label>END <b>{formatTime(end)}</b><input aria-label="Trim end" type="range" min="0" max={Math.max(duration, 0.01)} step="0.01" value={end} onChange={event => setEnd(Math.max(Number(event.target.value), start + 0.05))}/></label></div>
    <div className="trim-summary"><span>Original {formatTime(duration)}</span><span>Selected {formatTime(Math.max(0, end - start))}</span></div>
    <div className="trim-actions"><button type="button" onClick={applyTrim} disabled={busy || !duration || end <= start}><Scissors size={14}/>{busy ? 'Working…' : 'Apply trim'}</button><button type="button" onClick={downloadSelection} disabled={busy || !duration || end <= start}><Download size={14}/>Download selection</button></div>
    {status && <small className="trim-status" role="status">{status}</small>}
  </section>
}
