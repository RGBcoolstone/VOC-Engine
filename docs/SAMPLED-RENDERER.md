# Sampled Instrument Renderer v0.1

**Status: implemented as a browser-side sample renderer with WAV export. This is not the final AI generation model.**

## Runtime
The renderer uses smplr 1.2.1 and the Web Audio API. Default instruments are:
- Lead: General MIDI music box soundfont.
- Chords: General MIDI warm pad soundfont.
- Bass: General MIDI synth bass soundfont.
- Drums: TR-808 sample kit.

The VOC Mixer allows the user to select among the available lead, chord and bass presets, adjust each track's volume, mute or solo tracks, and save mixer settings to the arrangement. The drum kit currently remains TR-808.

The reviewed lead note events are scheduled directly into the lead instrument track. Chords, bass and percussion are scheduled from the deterministic arrangement.

## User actions
- Play sampled preview.
- Stop preview.
- Render and download a 16-bit stereo WAV at 44.1 kHz using offline Web Audio rendering.
- Export the original multitrack MIDI.
- Export arrangement JSON.
- Save mixer settings for the current arrangement.

## Network and licensing notes
Sample assets are loaded from external sample hosts. A working internet connection is required for first load and offline rendering. The npm package is pinned to 1.2.1. The package license does not automatically establish the licensing status of every underlying sample collection; verify each soundfont/drum sample asset's redistribution and commercial-use terms before enabling commercial production or bundling samples locally.

## Limitations
- This renderer plays the algorithmic arrangement; it does not create new audio from a learned generative model.
- Instrument presets are limited to the options exposed in the mixer; drums are currently fixed to TR-808.
- Sample-host availability, CORS and browser audio memory can affect rendering.
- The actual sound quality and melody alignment still require listening validation in supported browsers.
- No server-side render queue or persistent rendered-track storage yet.

## QA checklist
1. Build on Vercel and confirm TypeScript checks.
2. In a real browser, create and review a melody with at least three notes.
3. Build the accompaniment and listen to all four parts.
4. Render WAV and verify duration, sample rate, channels, non-silence, and absence of clipping.
5. Compare the rendered lead line to the saved reviewed note score.
6. Verify WAV and MIDI on at least one desktop browser and one mobile browser.
