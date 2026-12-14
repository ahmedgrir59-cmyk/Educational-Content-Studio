import { arg, store, rowToLicense } from "./common.mjs";
const id=arg("id"); if(!id) throw new Error("Use --id=LIC-..."); const db=store(); try { console.log(JSON.stringify(rowToLicense(db.revoke(id)),null,2)); } finally { db.close(); }
