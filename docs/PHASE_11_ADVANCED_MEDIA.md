# Phase 11 — Advanced Media & Timeline

## Data model
Schema v3 adds media metadata (`Asset.durationMs`, `Asset.waveform`) and non-destructive playback settings:
- Video: fadeInMs, fadeOutMs, playbackRate.
- Audio: fadeInMs, fadeOutMs, trackRole, duckUnderVoiceOver.
- Voice-over: fadeInMs, fadeOutMs.

## Timeline behavior
- Drag bar body: move playback start on slide.
- Drag left trim handle: advances Clip In and moves timeline start by the consumed amount, keeping media content aligned.
- Drag right trim handle: changes Clip Out.
- Voice-over gets the same trim behavior.
- Audio tracks render stored waveform peaks when available.

## Preview mix
A normalized fade envelope controls playback volume. Video also receives a visual opacity fade. Audio tracks with ducking enabled lower their volume while the slide Voice-over is playing.

## Non-destructive guarantee
No command rewrites source media bytes. Project operations store instructions only.
