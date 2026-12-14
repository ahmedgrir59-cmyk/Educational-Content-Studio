import path from "node:path";
import { fileURLToPath } from "node:url";
import { LicenseStore, rowToLicense } from "../src/store.mjs";
import { randomBytes, randomUUID } from "node:crypto";
import { licenseCodeHash } from "../src/crypto.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
export const root = path.resolve(here, "..");
export const dbPath = process.env.ECS_LICENSE_DB ?? path.join(root, "data", "licenses.sqlite");
export function store() { return new LicenseStore(dbPath); }
export function arg(name, fallback = null) {
  const prefix = `--${name}=`;
  const hit = process.argv.slice(2).find(v => v.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : fallback;
}
export function newLicenseId() { return `LIC-${randomUUID()}`; }
export function newLicenseCode() {
  const raw = randomBytes(18).toString("base64url").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 24).padEnd(24, "X");
  return `ECS-${raw.match(/.{1,4}/g).join("-")}`;
}
export function featuresFromArg(value) {
  if (!value || value === "all") return ["open","save","import","present","decrypt_asset","authoring","content_builder","ai"];
  return value.split(",").map(v => v.trim()).filter(Boolean);
}
export { rowToLicense, licenseCodeHash };
