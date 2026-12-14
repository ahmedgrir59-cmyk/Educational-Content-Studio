# Commercial Product Decisions — Locked Reference

This file records product/security decisions that future phases must preserve unless the product owner explicitly changes them.

## 1. Commercial external export

The commercial Teacher Studio has **no independent HTML, ZIP, PDF or MP4 export path**. HTML/ZIP are import formats. Editable work is saved as encrypted `.ecsproj`; runtime presentation is published/opened as encrypted `.ecsshow` and presented inside the licensed application.

## 2. ECS portability versus device licensing

Device licensing and ECS file security are separate concerns. An ECS file is **not bound to the device that created it**. Any device that has a valid licensed session and the required content capability may open a portable ECS file.

## 3. Startup online verification / offline working session

A commercial application start requires successful online license/session verification before useful licensed functionality is opened. The current service default lease is 8 hours; the client must reject a lease longer than 12 hours. After a successful session starts, local work may continue offline until the lease expires or the application closes, subject to the native security rules.

## 4. Device replacement

The base license is active on one device at a time. Activating a replacement device advances the server-side generation/active-device state. The old device cannot obtain a new session. An already-open old session can only survive until its existing valid lease ends.

## 5. Native capability vocabulary

Sensitive product operations use explicit capabilities rather than one global `isLicensed` switch. The approved capability vocabulary includes:

- `open`
- `save`
- `import`
- `present`
- `decrypt_asset`
- `authoring`
- `content_builder`
- `ai`

UI visibility is never authority; the native operation must validate its capability.

## 6. Client/server separation

A commercial client package must not contain the License Service source, license database, Ed25519 private key, content-root key, license generator/admin secrets, or generated production secrets. The client may contain the public verification key and the configured License Service URL.

Development/handoff source bundles may contain service source for development, but they are **not** the commercial client package.

## 7. Content privacy boundary

The License Service must not receive projects, imported HTML/ZIP, scientific text, slide content, images, video or audio. It receives only the protocol/application/device/license/session data required for licensing.

## 8. No plaintext temporary extraction

Avoid emitting complete decrypted HTML/assets/project content into ordinary plaintext temp storage during commercial runtime whenever technically possible. `No Plaintext Temp` is a release acceptance gate, not an optional polish item.

## 9. Unknown legacy imports

Unknown HTML/ZIP DNA must not be rejected merely because it does not match a known profile. Import analysis follows the progressive path:

`Fast DNA → Extended Heuristics → Deep / Exact Analysis`

Known DNA is an acceleration/mapping aid, not a requirement for opening a file.

## 10. Performance acceptance is measured

Commercial acceptance must use measured results rather than subjective “feels fast” claims. The planned metrics include at least:

- drag FPS / interaction smoothness
- peak RAM
- save latency
- active-slide open/switch latency
- ZIP import throughput
- stress behavior on 100–200 slide projects and large media

## 11. Legacy runtime representation

`.ecsshow` may temporarily retain required Raw Legacy HTML/CSS inside the encrypted container when exact fidelity needs it. A later runtime-graph compilation step may reduce this dependency where fidelity can be preserved.

## 12. Release boundary

Source/development bundles are not commercial releases. A commercial release still requires a real Windows Tauri build, native end-to-end validation, production licensing deployment, release hardening, and installer/update packaging.
