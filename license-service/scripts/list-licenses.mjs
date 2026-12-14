import { store, rowToLicense } from "./common.mjs";
const db = store(); try { console.log(JSON.stringify(db.list().map(rowToLicense), null, 2)); } finally { db.close(); }
