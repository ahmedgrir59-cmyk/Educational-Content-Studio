# Phase 16 — License Service + Encrypted ECS Containers

## Delivered
- License Service v2: SQLite state, hashed license codes/device tokens, activation, session rotation, device replacement, renewal/revoke/code rotation CLI, Ed25519 Lease signing, HTTPS enforcement in production.
- Session content capability envelope: HKDF-SHA256 + AES-256-GCM, held by Rust in Zeroizing memory.
- ECS Binary Container v1: custom magic, random per-file key, AES-256-GCM, tamper detection, wrong-key rejection.
- Desktop encrypted `.ecsproj` open/save commands behind native capability checks.
- First save after HTML/ZIP import becomes encrypted ECS project in Desktop; the original import file stays untouched.
- Atomic save with temporary file and last-known-good rollback path.

## Explicitly not claimed yet
- `.ecsshow` Teacher Runtime / Publish flow is not wired to UI yet; codec kind is reserved.
- Rust executable compilation was not run in this Linux environment because Rust/Cargo toolchain is unavailable here.
- Production deployment/domain/TLS is not provisioned by this package.
