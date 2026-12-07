import test from "node:test";
import assert from "node:assert/strict";
import {VaultCipher,hashVaultHandle,PostgresSessionVault} from "../apps/web/src/server/secret-garden.ts";
const a=Buffer.alloc(32,1),b=Buffer.alloc(32,2),old=new VaultCipher("old",new Map([["old",a]])),rotated=new VaultCipher("next",new Map([["old",a],["next",b]]));
test("AES-GCM fresh nonces, round-trip and ciphertext tamper rejection",()=>{
 const secret={access:"synthetic-opaque-token",refresh:"synthetic-refresh"},x=old.seal(secret,"binding"),y=old.seal(secret,"binding");
 assert.notEqual(x,y);assert.ok(!x.includes(secret.access));assert.deepEqual(old.open(x,"binding"),secret);
 const p=x.split(".");p[3]=(p[3][0]==="A"?"B":"A")+p[3].slice(1);assert.throws(()=>old.open(p.join("."),"binding"),/VAULT_ENVELOPE_INVALID/);
});
test("key rotation reads old, writes new, rejects unknown key or binding",()=>{
 const x=old.seal({x:1},"row-a");assert.deepEqual(rotated.open(x,"row-a"),{x:1});assert.throws(()=>rotated.open(x,"row-b"));assert.match(rotated.seal({x:1},"row-a"),/^next\./);
 assert.throws(()=>new VaultCipher("next",new Map([["next",b]])).open(x,"row-a"));
});
test("key validation and defensive copy, opaque handle hashing",()=>{
 assert.throws(()=>new VaultCipher("bad",new Map([["bad",Buffer.alloc(31)]])));assert.throws(()=>new VaultCipher("missing",new Map([["old",a]])));
 const key=Buffer.alloc(32,7),c=new VaultCipher("copy",new Map([["copy",key]])),x=c.seal("fixture","bound");key.fill(0);assert.equal(c.open(x,"bound"),"fixture");
 const id="a".repeat(43);assert.match(hashVaultHandle(id),/^[a-f0-9]{64}$/);assert.notEqual(hashVaultHandle(id),id);assert.throws(()=>hashVaultHandle("bad"));
});
test("vault rejects invalid retention or cleanup limit before connecting",async()=>{
 let connected=0;const p={async connect(){connected++;throw Error("fixture");}};assert.throws(()=>new PostgresSessionVault(p,old,()=>0,0));const v=new PostgresSessionVault(p,old,()=>0,60000);
 await assert.rejects(v.cleanup(1001));await assert.rejects(v.putFlow("x",{verifier:"a".repeat(43),expiresAt:1}));assert.equal(connected,0);
});
