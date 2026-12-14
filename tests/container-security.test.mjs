import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { encodeContainer,decodeContainer,KIND_PROJECT,KIND_SHOW,MAGIC } from "../scripts/container-reference.mjs";

test("ECS container is binary, encrypted and round-trips",()=>{const key=randomBytes(32);const text=JSON.stringify({title:"سر المشروع",slides:[{id:"x"}]});const file=encodeContainer(text,key,KIND_PROJECT);assert.equal(file.subarray(0,8).equals(MAGIC),true);assert.equal(file.subarray(0,4).toString("ascii")==="PK\u0003\u0004",false);assert.equal(file.includes(Buffer.from("سر المشروع")),false);assert.equal(decodeContainer(file,key).plaintext.toString(),text);});
test("changing extension is irrelevant because format is magic-based",()=>{const key=randomBytes(32);const file=encodeContainer("hello",key);assert.equal(decodeContainer(Buffer.from(file),key).plaintext.toString(),"hello");});
test("wrong content key cannot open ECS container",()=>{const file=encodeContainer("secret",randomBytes(32));assert.throws(()=>decodeContainer(file,randomBytes(32)));});
test("single-byte tampering is detected by authenticated encryption",()=>{const key=randomBytes(32);const file=encodeContainer("secret",key);const changed=Buffer.from(file);changed[changed.length-2]^=0x40;assert.throws(()=>decodeContainer(changed,key));});

test("show containers use a distinct authenticated kind",()=>{const key=randomBytes(32);const file=encodeContainer(JSON.stringify({format:"ecs-show"}),key,KIND_SHOW);const opened=decodeContainer(file,key);assert.equal(opened.kind,KIND_SHOW);assert.equal(JSON.parse(opened.plaintext.toString()).format,"ecs-show");});
