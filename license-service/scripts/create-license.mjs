import { newLicenseCode, newLicenseId, featuresFromArg, arg, store, licenseCodeHash, rowToLicense } from "./common.mjs";
const days = Math.max(1, Number(arg("days", "30")) || 30);
const features = featuresFromArg(arg("features", "all"));
const code = newLicenseCode(); const id = newLicenseId(); const expiresAt = Math.floor(Date.now()/1000) + days*86400;
const db = store();
try { const row = db.createLicense({ id, codeHash: licenseCodeHash(code), expiresAt, features }); console.log(JSON.stringify({...rowToLicense(row), licenseCode: code}, null, 2)); console.log("IMPORTANT: This is the only time the plaintext license code is printed."); }
finally { db.close(); }
