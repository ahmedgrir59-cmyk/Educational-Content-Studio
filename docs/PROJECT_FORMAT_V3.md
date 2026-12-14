# ECS Project Format v3

`format: "ecs-project"`, `schemaVersion: 3`.

v3 is backward-compatible through `core/projectFormat.ts` migrations from v1 and v2. Defaults introduced during migration are zero fades, playbackRate 1, generic audio role, and ducking disabled.

New optional Asset fields:
- `durationMs?: number`
- `waveform?: number[]` normalized 0..1

New required media fields after normalization:
- Video: `fadeInMs`, `fadeOutMs`, `playbackRate`
- Audio: `fadeInMs`, `fadeOutMs`, `trackRole`, `duckUnderVoiceOver`
- SlideVoiceOver: `fadeInMs`, `fadeOutMs`
