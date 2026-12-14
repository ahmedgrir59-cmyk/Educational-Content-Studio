import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { generateKeyPairSync, createPublicKey, verify, hkdfSync, createDecipheriv, randomBytes } from "node:crypto";
import { LicenseStore } from "../src/store.mjs";
import { createLicenseApp } from "../src/app.mjs";
import { licenseCodeHash, fromB64url, deriveContentEpochKey } from "../src/crypto.mjs";

const FEATURES=["open","save","import","present","decrypt_asset","authoring","content_builder"];
function fp(char){return char.repeat(64)}
async function withServer(fn){
  const store=new LicenseStore(":memory:");
  const {privateKey}=generateKeyPairSync("ed25519");
  const contentRootKey=randomBytes(32);
  const handler=createLicenseApp({store,privateKey,contentRootKey,sessionSeconds:3600,requireHttps:false});
  const server=http.createServer(handler); await new Promise(r=>server.listen(0,"127.0.0.1",r));
  const {port}=server.address();
  try { await fn({store,privateKey,contentRootKey,base:`http://127.0.0.1:${port}`}); }
  finally { await new Promise(r=>server.close(r)); store.close(); }
}
async function post(base,path,body){ const r=await fetch(base+path,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)}); return {status:r.status,body:await r.json()}; }
function verifyLease(privateKey,token){
  const parts=token.split("."); assert.equal(parts[0],"ECSL2"); assert.equal(parts.length,3);
  const publicKey=createPublicKey(privateKey);
  assert.equal(verify(null,Buffer.from(`${parts[0]}.${parts[1]}`),publicKey,Buffer.from(parts[2],"base64url")),true);
  return JSON.parse(Buffer.from(parts[1],"base64url").toString("utf8"));
}
function decryptEnvelope(envelope,{deviceToken,clientNonce,licenseId,deviceFingerprint,generation}){
  const key=Buffer.from(hkdfSync("sha256",Buffer.from(deviceToken),Buffer.from(clientNonce),Buffer.from("ecs-session-content-key-envelope-v1"),32));
  const decipher=createDecipheriv("aes-256-gcm",key,fromB64url(envelope.nonce));
  decipher.setAAD(Buffer.from(`ECSCE1|${licenseId}|${deviceFingerprint}|${generation}|${clientNonce}`));
  decipher.setAuthTag(fromB64url(envelope.tag));
  const plain=Buffer.concat([decipher.update(fromB64url(envelope.ciphertext)),decipher.final()]); key.fill(0); return plain;
}
function baseBody(deviceFingerprint,nonce){return {protocolVersion:2,appVersion:"1.15.5",bridgeProtocol:5,installId:"install-1234567890abcdef",deviceFingerprint,clientNonce:nonce};}

test("activation issues signed lease and encrypted content capability",async()=>withServer(async({store,privateKey,contentRootKey,base})=>{
  const code="ECS-TEST-1111-2222-3333"; const expires=Math.floor(Date.now()/1000)+86400;
  store.createLicense({id:"LIC-A",codeHash:licenseCodeHash(code),expiresAt:expires,features:FEATURES});
  const nonce="nonce-activate-123456789"; const device=fp("a");
  const r=await post(base,"/v2/activate",{...baseBody(device,nonce),licenseCode:code}); assert.equal(r.status,200);
  assert.ok(r.body.deviceToken); assert.equal(r.body.replacedPreviousDevice,false);
  const claims=verifyLease(privateKey,r.body.lease); assert.equal(claims.licenseId,"LIC-A"); assert.equal(claims.deviceFingerprint,device); assert.equal(claims.nonce,nonce);
  const key=decryptEnvelope(r.body.contentKeyEnvelope,{deviceToken:r.body.deviceToken,clientNonce:nonce,licenseId:"LIC-A",deviceFingerprint:device,generation:claims.generation});
  assert.equal(r.body.contentKeyEnvelope.keyEpoch,1);
  assert.deepEqual(key,deriveContentEpochKey(contentRootKey,1));
}));

test("session rotates token and old token immediately stops creating sessions",async()=>withServer(async({store,base})=>{
  const code="ECS-TEST-AAAA-BBBB-CCCC"; store.createLicense({id:"LIC-B",codeHash:licenseCodeHash(code),expiresAt:Math.floor(Date.now()/1000)+86400,features:FEATURES});
  const device=fp("b");
  const a=await post(base,"/v2/activate",{...baseBody(device,"nonce-one-123456789"),licenseCode:code}); assert.equal(a.status,200); const old=a.body.deviceToken;
  const s=await post(base,"/v2/session/start",{...baseBody(device,"nonce-two-123456789"),deviceToken:old}); assert.equal(s.status,200); assert.notEqual(s.body.deviceToken,old);
  const replay=await post(base,"/v2/session/start",{...baseBody(device,"nonce-three-123456789"),deviceToken:old}); assert.equal(replay.status,401);
}));

test("activating same license on a new device increments generation and replaces old device",async()=>withServer(async({store,base})=>{
  const code="ECS-TEST-DDDD-EEEE-FFFF"; store.createLicense({id:"LIC-C",codeHash:licenseCodeHash(code),expiresAt:Math.floor(Date.now()/1000)+86400,features:FEATURES});
  const a=await post(base,"/v2/activate",{...baseBody(fp("c"),"nonce-a-1234567890"),licenseCode:code}); assert.equal(a.status,200); const first=store.getById("LIC-C");
  const b=await post(base,"/v2/activate",{...baseBody(fp("d"),"nonce-b-1234567890"),licenseCode:code}); assert.equal(b.status,200); assert.equal(b.body.replacedPreviousDevice,true);
  const second=store.getById("LIC-C"); assert.equal(Number(second.generation),Number(first.generation)+1); assert.equal(second.active_device_fingerprint,fp("d"));
  const old=await post(base,"/v2/session/start",{...baseBody(fp("c"),"nonce-c-1234567890"),deviceToken:a.body.deviceToken}); assert.equal(old.status,401);
}));

test("expired and revoked licenses cannot activate",async()=>withServer(async({store,base})=>{
  store.createLicense({id:"LIC-D",codeHash:licenseCodeHash("ECS-EXPIRED-1111-2222"),expiresAt:Math.floor(Date.now()/1000)-1,features:FEATURES});
  let r=await post(base,"/v2/activate",{...baseBody(fp("e"),"nonce-e-1234567890"),licenseCode:"ECS-EXPIRED-1111-2222"}); assert.equal(r.status,403); assert.equal(r.body.error,"LICENSE_EXPIRED");
  store.createLicense({id:"LIC-E",codeHash:licenseCodeHash("ECS-REVOKED-1111-2222"),expiresAt:Math.floor(Date.now()/1000)+86400,features:FEATURES}); store.revoke("LIC-E");
  r=await post(base,"/v2/activate",{...baseBody(fp("f"),"nonce-f-1234567890"),licenseCode:"ECS-REVOKED-1111-2222"}); assert.equal(r.status,403); assert.equal(r.body.error,"LICENSE_REVOKED");
}));


test("service rejects unsupported bridge and app versions before issuing a lease",async()=>withServer(async({store,base})=>{
  const code="ECS-COMPAT-1111-2222"; store.createLicense({id:"LIC-COMPAT",codeHash:licenseCodeHash(code),expiresAt:Math.floor(Date.now()/1000)+86400,features:FEATURES});
  const common={...baseBody(fp("9"),"nonce-compat-123456789"),licenseCode:code};
  let r=await post(base,"/v2/activate",{...common,bridgeProtocol:4}); assert.equal(r.status,400); assert.equal(r.body.error,"INVALID_REQUEST");
  r=await post(base,"/v2/activate",{...common,appVersion:"1.15.4"}); assert.equal(r.status,400); assert.equal(r.body.error,"INVALID_REQUEST");
}));


test("content capability keyring keeps prior epochs readable after rotation",async()=>{
  const store=new LicenseStore(":memory:"); const {privateKey}=generateKeyPairSync("ed25519"); const contentRootKey=randomBytes(32);
  const server=http.createServer(createLicenseApp({store,privateKey,contentRootKey,contentKeyMinEpoch:1,contentKeyEpoch:2,sessionSeconds:3600,requireHttps:false}));
  await new Promise(r=>server.listen(0,"127.0.0.1",r)); const {port}=server.address(); const base=`http://127.0.0.1:${port}`;
  try{
    const code="ECS-EPOCH-1111-2222"; store.createLicense({id:"LIC-EPOCH",codeHash:licenseCodeHash(code),expiresAt:Math.floor(Date.now()/1000)+86400,features:FEATURES});
    const nonce="nonce-epoch-123456789"; const device=fp("8");
    const r=await post(base,"/v2/activate",{...baseBody(device,nonce),licenseCode:code}); assert.equal(r.status,200);
    assert.equal(r.body.contentKeyEnvelope.keyEpoch,2); assert.equal(r.body.contentKeyEnvelopes.length,2);
    const claims=verifyLease(privateKey,r.body.lease);
    for(const envelope of r.body.contentKeyEnvelopes){
      const key=decryptEnvelope(envelope,{deviceToken:r.body.deviceToken,clientNonce:nonce,licenseId:"LIC-EPOCH",deviceFingerprint:device,generation:claims.generation});
      assert.deepEqual(key,deriveContentEpochKey(contentRootKey,envelope.keyEpoch));
    }
  }finally{await new Promise(r=>server.close(r));store.close();}
});

test("production handler rejects cleartext HTTP",async()=>{
  const store=new LicenseStore(":memory:"); const {privateKey}=generateKeyPairSync("ed25519");
  const server=http.createServer(createLicenseApp({store,privateKey,contentRootKey:randomBytes(32),requireHttps:true,trustProxy:false})); await new Promise(r=>server.listen(0,"127.0.0.1",r)); const {port}=server.address();
  try { const r=await fetch(`http://127.0.0.1:${port}/health`); assert.equal(r.status,426); }
  finally { await new Promise(r=>server.close(r)); store.close(); }
});
