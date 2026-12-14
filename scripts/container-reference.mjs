import { randomBytes, createCipheriv, createDecipheriv } from "node:crypto";
export const MAGIC=Buffer.from([0x45,0x43,0x53,0x42,0x49,0x4e,0x31,0x00]); // ECSBIN1\0
export const FORMAT_VERSION=1;
export const KIND_PROJECT=1;
export const KIND_SHOW=2;
function aad(kind,fileId,suffix="key") { return Buffer.concat([MAGIC,Buffer.from([FORMAT_VERSION&255,FORMAT_VERSION>>8,kind]),fileId,Buffer.from(`|${suffix}`)]); }
function seal(key,nonce,plain,aadBytes){const c=createCipheriv("aes-256-gcm",key,nonce);c.setAAD(aadBytes);return Buffer.concat([c.update(plain),c.final(),c.getAuthTag()]);}
function open(key,nonce,ct,aadBytes){const body=ct.subarray(0,-16),tag=ct.subarray(-16);const d=createDecipheriv("aes-256-gcm",key,nonce);d.setAAD(aadBytes);d.setAuthTag(tag);return Buffer.concat([d.update(body),d.final()]);}
export function encodeContainer(plain,contentKey,kind=KIND_PROJECT){
  if(Buffer.byteLength(contentKey)!==32)throw new Error("content key must be 32 bytes"); const payload=Buffer.from(plain); const fileId=randomBytes(16),fileKey=randomBytes(32),wrapNonce=randomBytes(12),payloadNonce=randomBytes(12);
  const wrapped=seal(contentKey,wrapNonce,fileKey,aad(kind,fileId,"file-key")); const encrypted=seal(fileKey,payloadNonce,payload,aad(kind,fileId,"payload")); fileKey.fill(0);
  const header=Buffer.alloc(62);let o=0;MAGIC.copy(header,o);o+=8;header.writeUInt16LE(FORMAT_VERSION,o);o+=2;header[o++]=kind;header[o++]=0;fileId.copy(header,o);o+=16;wrapNonce.copy(header,o);o+=12;header.writeUInt16LE(wrapped.length,o);o+=2;payloadNonce.copy(header,o);o+=12;header.writeBigUInt64LE(BigInt(encrypted.length),o);
  return Buffer.concat([header,wrapped,encrypted]);
}
export function decodeContainer(data,contentKey){
  const b=Buffer.from(data);if(b.length<62||!b.subarray(0,8).equals(MAGIC))throw new Error("not ECS container");const version=b.readUInt16LE(8);if(version!==FORMAT_VERSION)throw new Error("unsupported version");const kind=b[10],fileId=b.subarray(12,28),wrapNonce=b.subarray(28,40),wrapLen=b.readUInt16LE(40),payloadNonce=b.subarray(42,54),payloadLen=Number(b.readBigUInt64LE(54));const wrapped=b.subarray(62,62+wrapLen),enc=b.subarray(62+wrapLen,62+wrapLen+payloadLen);if(enc.length!==payloadLen)throw new Error("truncated container");const fileKey=open(contentKey,wrapNonce,wrapped,aad(kind,fileId,"file-key"));try{return {kind,plaintext:open(fileKey,payloadNonce,enc,aad(kind,fileId,"payload"))};}finally{fileKey.fill(0);}
}
