import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

function now() { return Math.floor(Date.now() / 1000); }

export class LicenseStore {
  constructor(dbPath) {
    this.dbPath = dbPath;
    if (dbPath !== ":memory:") fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA synchronous=FULL;");
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS licenses (
        id TEXT PRIMARY KEY,
        code_hash TEXT NOT NULL UNIQUE,
        status TEXT NOT NULL DEFAULT 'active',
        generation INTEGER NOT NULL DEFAULT 1,
        expires_at INTEGER NOT NULL,
        features_json TEXT NOT NULL,
        active_device_fingerprint TEXT,
        active_install_id TEXT,
        device_token_hash TEXT UNIQUE,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        last_seen_at INTEGER
      );
      CREATE TABLE IF NOT EXISTS license_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        license_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        generation INTEGER NOT NULL,
        device_fingerprint TEXT,
        created_at INTEGER NOT NULL,
        detail_json TEXT,
        FOREIGN KEY(license_id) REFERENCES licenses(id)
      );
      CREATE INDEX IF NOT EXISTS idx_license_events_license ON license_events(license_id, created_at DESC);
    `);
  }

  close() { this.db.close(); }

  createLicense({ id, codeHash, expiresAt, features }) {
    const t = now();
    this.db.prepare(`INSERT INTO licenses (id, code_hash, status, generation, expires_at, features_json, created_at, updated_at)
      VALUES (?, ?, 'active', 1, ?, ?, ?, ?)`)
      .run(id, codeHash, expiresAt, JSON.stringify(features), t, t);
    this.event(id, "created", 1, null, { expiresAt, features });
    return this.getById(id);
  }

  getById(id) { return this.db.prepare("SELECT * FROM licenses WHERE id = ?").get(id) ?? null; }
  getByCodeHash(hash) { return this.db.prepare("SELECT * FROM licenses WHERE code_hash = ?").get(hash) ?? null; }
  getByDeviceTokenHash(hash) { return this.db.prepare("SELECT * FROM licenses WHERE device_token_hash = ?").get(hash) ?? null; }
  list() { return this.db.prepare("SELECT * FROM licenses ORDER BY created_at DESC").all(); }

  activateDevice({ licenseId, deviceFingerprint, installId, tokenHash, replaceDevice }) {
    const row = this.getById(licenseId);
    if (!row) throw new Error("License not found");
    const generation = replaceDevice ? Number(row.generation) + 1 : Number(row.generation);
    const t = now();
    this.db.prepare(`UPDATE licenses SET generation=?, active_device_fingerprint=?, active_install_id=?, device_token_hash=?, updated_at=?, last_seen_at=? WHERE id=?`)
      .run(generation, deviceFingerprint, installId, tokenHash, t, t, licenseId);
    this.event(licenseId, replaceDevice ? "device_replaced" : "activated", generation, deviceFingerprint, { installId });
    return this.getById(licenseId);
  }

  rotateDeviceToken({ licenseId, tokenHash, deviceFingerprint }) {
    const row = this.getById(licenseId);
    if (!row) throw new Error("License not found");
    const t = now();
    this.db.prepare("UPDATE licenses SET device_token_hash=?, updated_at=?, last_seen_at=? WHERE id=?")
      .run(tokenHash, t, t, licenseId);
    this.event(licenseId, "session_started", Number(row.generation), deviceFingerprint, null);
    return this.getById(licenseId);
  }

  renew(licenseId, expiresAt) {
    const row = this.getById(licenseId); if (!row) throw new Error("License not found");
    const t = now();
    this.db.prepare("UPDATE licenses SET expires_at=?, status='active', updated_at=? WHERE id=?").run(expiresAt, t, licenseId);
    this.event(licenseId, "renewed", Number(row.generation), row.active_device_fingerprint, { expiresAt });
    return this.getById(licenseId);
  }

  revoke(licenseId) {
    const row = this.getById(licenseId); if (!row) throw new Error("License not found");
    const generation = Number(row.generation) + 1; const t = now();
    this.db.prepare("UPDATE licenses SET status='revoked', generation=?, device_token_hash=NULL, updated_at=? WHERE id=?").run(generation, t, licenseId);
    this.event(licenseId, "revoked", generation, row.active_device_fingerprint, null);
    return this.getById(licenseId);
  }

  rotateCode(licenseId, codeHash) {
    const row = this.getById(licenseId); if (!row) throw new Error("License not found");
    const generation = Number(row.generation) + 1; const t = now();
    this.db.prepare("UPDATE licenses SET code_hash=?, generation=?, device_token_hash=NULL, active_device_fingerprint=NULL, active_install_id=NULL, updated_at=? WHERE id=?")
      .run(codeHash, generation, t, licenseId);
    this.event(licenseId, "code_rotated", generation, null, null);
    return this.getById(licenseId);
  }

  event(licenseId, eventType, generation, deviceFingerprint, detail) {
    this.db.prepare("INSERT INTO license_events (license_id,event_type,generation,device_fingerprint,created_at,detail_json) VALUES (?,?,?,?,?,?)")
      .run(licenseId, eventType, generation, deviceFingerprint, now(), detail ? JSON.stringify(detail) : null);
  }
}

export function rowToLicense(row) {
  return {
    id: row.id,
    status: row.status,
    generation: Number(row.generation),
    expiresAt: Number(row.expires_at),
    features: JSON.parse(row.features_json),
    activeDeviceFingerprint: row.active_device_fingerprint,
    activeInstallId: row.active_install_id,
    lastSeenAt: row.last_seen_at == null ? null : Number(row.last_seen_at),
  };
}
