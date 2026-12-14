import { readFile } from "node:fs/promises";
import path from "node:path";
import { ZipArchive } from "../dist/src/import/zipReader.js";

const input=process.argv[2];
if(!input){console.error("Usage: node scripts/check-package.mjs <package.zip>");process.exit(2);}
try{
  const bytes=await readFile(input);const buffer=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
  const archive=ZipArchive.fromArrayBuffer(buffer);const entries=archive.list();const files=entries.filter(e=>!e.isDirectory);
  const modules=files.filter(e=>/(?:^|\/)modules\/[^/]+\/index\.html?$/i.test(e.name)).sort((a,b)=>a.name.localeCompare(b.name,"ar"));
  const roots=files.filter(e=>/(?:^|\/)index\.html?$/i.test(e.name)&&!/(?:^|\/)modules\//i.test(e.name));
  const unsupported=[...new Set(files.map(e=>e.compressionMethod).filter(m=>m!==0&&m!==8))];
  const encrypted=files.filter(e=>(e.flags&1)!==0);
  const report={
    file:path.basename(input),sizeMB:Number((bytes.byteLength/1024/1024).toFixed(2)),entries:entries.length,files:files.length,
    htmlFiles:files.filter(e=>/\.html?$/i.test(e.name)).length,rootIndex:roots[0]?.name??null,modules:modules.length,
    compressionMethods:[...new Set(files.map(e=>e.compressionMethod))],unsupportedCompression:unsupported,
    encryptedEntries:encrypted.length,utf8UnflaggedNames:files.filter(e=>e.nameEncoding==="utf8-unflagged").length,
    totalUncompressedMB:Number((files.reduce((n,e)=>n+e.uncompressedSize,0)/1024/1024).toFixed(2)),
    moduleNames:modules.map(e=>e.name),
  };
  console.log(JSON.stringify(report,null,2));
  if(encrypted.length||unsupported.length||(!roots.length&&!modules.length))process.exitCode=1;
}catch(error){console.error("PACKAGE CHECK FAILED:",error instanceof Error?error.message:String(error));process.exitCode=1;}
