# v1.15.2 — Editor UX Closure

This hotfix/release closes the user-facing gap discovered during real Legacy Exact editing. The previous phases had interaction models and commands, but several agreed controls were not consistently surfaced in the editor and selection could cause a full UI render that made the Legacy frame appear to restart.

## Stable scene selection

- Selecting an Exact Legacy node updates the selection outline, contextual toolbar and inspector without rebuilding the scene iframe.
- Pointer-up with no actual move does not dispatch a command or re-render the scene.
- Native canvas selection with no movement also refreshes selection UI locally instead of a full render.
- Zoom and workspace pan update the viewport in place.
- Exact patch edits are applied live to the current DOM and committed to the command model without remounting the scene.
- The render path preserves the Exact iframe when slide/state/mode identity has not changed.

## Separate Save Slide

`حفظ الشريحة` is distinct from `حفظ المشروع`.

- Each slide has its own dirty/checkpoint fingerprint.
- A dirty dot appears on the slide thumbnail and the toolbar shows `تعديلات غير محفوظة`.
- Save Slide creates an editor/recovery checkpoint for the current slide without invoking the full project-file save dialog.
- Save Project remains the durable encrypted `.ecsproj` save in Desktop and marks all slide checkpoints clean.
- Recovery/autosave remains a separate protection mechanism and is labelled as such in the UI.

## Legacy Exact visual editing surfaced in the UI

The selected Legacy node now exposes user-facing controls rather than raw developer fields:

- text editing, font family, font size stepper, bold/italic/underline, right/center/left alignment;
- text/background/border/fill/stroke color pickers;
- drag and resize handles;
- opacity and rotation;
- image replacement, contain/cover/fill and visual crop position;
- slide/background image replacement;
- border thickness, corner radius and simple shadow;
- bring forward/send backward, hide in current state, non-destructive remove from presentation;
- visibility start point: from Base, Click N, or append a new click step;
- state scope: current state / current onward / all states;
- original audio/video inventory with play, replace, and promotion into the native montage timeline.

Advanced numeric width/height remains behind `المزيد`; normal editing is drag/resize first.

## Hybrid media editing

Promoted Legacy media can coexist above the preserved Exact scene as native overlay tracks. The timeline keeps the click lane, playhead and non-destructive split/trim workflow.

## Known limits

- Generic arbitrary Legacy DOM grouping/ungrouping is not a guaranteed semantic operation; icon/card/visual wrappers are selected as visual groups when recognizable.
- Item-level styling inside a monolithic old BulletList depends on how the original DOM exposes each item.
- Split-at-click is not guessed when the old file has no real time marker for the click.
- Windows Tauri EXE validation still requires a Windows machine with Rust/Cargo and the Microsoft build toolchain.
- This environment's Chromium is blocked by organization policy from local/file URLs, so full editor browser smoke is documented separately rather than claimed as executed here.
