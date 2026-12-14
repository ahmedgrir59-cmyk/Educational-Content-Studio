# Phase 2 — Media Layer

Adds media as first-class project data while preserving the command-driven core.

## Added
- Video elements: free move/resize, fit, autoplay, muted, loop, controls, start/end, volume, radius.
- Audio elements: free move/resize, autoplay, loop, controls, start/end, volume.
- Slide Voice-over track with autoplay/loop/start/volume.
- Background image and background video.
- Preview-time media behavior.
- Media assets are embedded in `.ecs.json` for the browser prototype.
- Copy/Paste/Merge remaps media, background and voice-over asset IDs safely.

## Intentional prototype limitations
- Embedded media can make `.ecs.json` files large.
- No waveform/timeline editor yet.
- No media trimming/transcoding; Start/End are non-destructive playback ranges.
- No desktop filesystem/media cache yet.
