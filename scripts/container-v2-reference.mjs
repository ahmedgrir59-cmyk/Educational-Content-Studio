import {randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
export const MAGIC_V2=Buffer.from([0x45,0x43,0x53,0x42,0x4e,0x44,0x32,0x00]);
export const FORMAT_VERSION_V2=2, KIND_PROJECT=1, KIND_SHOW=2, CHUNK_SIZE=4*1024*1024;
const b64u=b=>Buffer.from(b).toString('base64url'); const from=s=>Buffer.from(s,'base64url');
function aad(kind,epoch,fileId,suffix){return Buffer.concat([MAGIC_V2,Buffer.from([2,0,kind,epoch]),fileId,Buffer.from('|'+suffix)]);}
function seal(key,nonce,plain,a){const c=createCipheriv('aes-256-gcm',key,nonce);c.setAAD(a);return Buffer.concat([c.update(plain),c.final(),c.getAuthTag()]);}
function open(key,nonce,sealed,a){const d=createDecipheriv('aes-256-gcm',key,nonce);d.setAAD(a);d.setAuthTag(sealed.subarray(-16));return Buffer.concat([d.update(sealed.subarray(0,-16)),d.final()]);}
export function encodeBundle(payload,assets,contentKey,{kind=KIND_PROJECT,epoch=1}={}){
  if(contentKey.length!==32||epoch<1||epoch>255)throw new Error('bad key/epoch');
  const fileId=randomBytes(16),fileKey=randomBytes(32),wrapNonce=randomBytes(12),manifestNonce=randomBytes(12);
  const meta=assets.map(a=>{const bytes=Buffer.from(a.bytes);const chunks=[];for(let o=0;o<bytes.length;o+=CHUNK_SIZE){const n=randomBytes(12);chunks.push({nonce:b64u(n),plainLen:Math.min(CHUNK_SIZE,bytes.length-o)});}return {assetId:a.id,fileName:a.fileName??'asset.bin',mimeType:a.mimeType??'application/octet-stream',sizeBytes:bytes.length,chunks};});
  const manifest=Buffer.from(JSON.stringify({payload,assets:meta}));const wrapped=seal(contentKey,wrapNonce,fileKey,aad(kind,epoch,fileId,'file-key'));const em=seal(fileKey,manifestNonce,manifest,aad(kind,epoch,fileId,'manifest'));
  const header=Buffer.alloc(62);let o=0;MAGIC_V2.copy(header,o);o+=8;header.writeUInt16LE(2,o);o+=2;header[o++]=kind;header[o++]=epoch;fileId.copy(header,o);o+=16;wrapNonce.copy(header,o);o+=12;header.writeUInt16LE(wrapped.length,o);o+=2;manifestNonce.copy(header,o);o+=12;header.writeBigUInt64LE(BigInt(em.length),o);
  const parts=[header,wrapped,em];for(let i=0;i<assets.length;i++){const bytes=Buffer.from(assets[i].bytes);let off=0;for(let ci=0;ci<meta[i].chunks.length;ci++){const m=meta[i].chunks[ci],plain=bytes.subarray(off,off+m.plainLen),enc=seal(fileKey,from(m.nonce),plain,aad(kind,epoch,fileId,`asset|${meta[i].assetId}|${ci}`)),len=Buffer.alloc(4);len.writeUInt32LE(enc.length);parts.push(len,enc);off+=m.plainLen;}}
  fileKey.fill(0);return Buffer.concat(parts);
}
export function decodeBundle(input,contentKey,{expectedKind=KIND_PROJECT,expectedEpoch}={}){
  const b=Buffer.from(input);if(b.length<62||!b.subarray(0,8).equals(MAGIC_V2))throw new Error('bad magic');const v=b.readUInt16LE(8),kind=b[10],epoch=b[11];if(v!==2||kind!==expectedKind||(expectedEpoch&&epoch!==expectedEpoch))throw new Error('header mismatch');const fileId=b.subarray(12,28),wn=b.subarray(28,40),wl=b.readUInt16LE(40),mn=b.subarray(42,54),ml=Number(b.readBigUInt64LE(54));if(wl!==48||ml<16)throw new Error('bad lengths');let o=62;const fk=open(contentKey,wn,b.subarray(o,o+wl),aad(kind,epoch,fileId,'file-key'));o+=wl;const manifest=JSON.parse(open(fk,mn,b.subarray(o,o+ml),aad(kind,epoch,fileId,'manifest')).toString());o+=ml;const assets=[];for(const a of manifest.assets){const chunks=[];for(let i=0;i<a.chunks.length;i++){const sl=b.readUInt32LE(o);o+=4;const enc=b.subarray(o,o+sl);o+=sl;const p=open(fk,from(a.chunks[i].nonce),enc,aad(kind,epoch,fileId,`asset|${a.assetId}|${i}`));if(p.length!==a.chunks[i].plainLen)throw new Error('chunk size');chunks.push(p);}const bytes=Buffer.concat(chunks);if(bytes.length!==a.sizeBytes)throw new Error('asset size');assets.push({...a,bytes});}fk.fill(0);if(o!==b.length)throw new Error('trailing');return {kind,epoch,payload:manifest.payload,assets};
}
