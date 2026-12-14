import { arg, store, rowToLicense } from "./common.mjs";
const id = arg("id"); if(!id) throw new Error("Use --id=LIC-..."); const days=Math.max(1,Number(arg("days","30"))||30);
const db=store(); try { const row=db.getById(id); if(!row) throw new Error("License not found"); const base=Math.max(Math.floor(Date.now()/1000),Number(row.expires_at)); const updated=db.renew(id,base+days*86400); console.log(JSON.stringify(rowToLicense(updated),null,2)); } finally { db.close(); }
