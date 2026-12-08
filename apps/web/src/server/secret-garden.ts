// D-089 inactive server-side encrypted session vault; no credentials or network on import.
import {createCipheriv,createDecipheriv,createHash,randomBytes} from "node:crypto";
import type {SessionVault,Session,Flow} from "./living-session.ts";
import type {IdentitySqlConnection,IdentitySqlPool} from "./postgres-identity.ts";
if(typeof window!=="undefined")throw Error("SERVER_IDENTITY_ONLY");
const handle=(x:unknown):x is string=>typeof x==="string"&&/^[A-Za-z0-9_-]{43}$/.test(x);
const uuid=(x:unknown):x is string=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const token=(x:unknown):x is string=>typeof x==="string"&&x.length>0&&x.length<=8192&&!/[\s\x00-\x1f]/.test(x);
const obj=(x:unknown):x is Record<string,unknown>=>typeof x==="object"&&x!==null&&!Array.isArray(x);
const ms=(x:unknown):x is number=>typeof x==="number"&&Number.isSafeInteger(x)&&x>=0&&x<=8640000000000000;
const date=(x:number)=>{if(!ms(x))throw Error("VAULT_TIME");return new Date(x).toISOString();};
export function hashVaultHandle(id:string):string{if(!handle(id))throw Error("VAULT_HANDLE");return createHash("sha256").update(id).digest("hex");}
function flow(v:unknown):v is Flow{return obj(v)&&handle(v.verifier)&&ms(v.expiresAt);}
function session(v:unknown):v is Session{return obj(v)&&uuid(v.subject)&&uuid(v.sessionId)&&ms(v.expiresAt)&&obj(v.tokens)&&token(v.tokens.access)&&token(v.tokens.refresh);}
const keyId=(v:string)=>/^[A-Za-z0-9_-]{1,32}$/.test(v);
export class VaultCipher{
 private readonly active:string;
 private readonly keys:Map<string,Buffer>;
 constructor(active:string,keys:ReadonlyMap<string,Uint8Array>){
  if(!keyId(active)||!keys.has(active)||keys.size<1)throw Error("VAULT_KEY_CONFIG");
  this.active=active;this.keys=new Map();
  for(const [id,key] of keys){if(!keyId(id)||key.byteLength!==32)throw Error("VAULT_KEY_CONFIG");this.keys.set(id,Buffer.from(key));}
 }
 seal(value:unknown,aad:string):string{
  const nonce=randomBytes(12),c=createCipheriv("aes-256-gcm",this.keys.get(this.active)!,nonce);
  c.setAAD(Buffer.from(aad+"|"+this.active));
  const encrypted=Buffer.concat([c.update(JSON.stringify(value),"utf8"),c.final()]);
  return [this.active,nonce.toString("base64url"),c.getAuthTag().toString("base64url"),encrypted.toString("base64url")].join(".");
 }
 open(envelope:unknown,aad:string):unknown{
  try{
   if(typeof envelope!=="string"||envelope.length>40000)throw Error();
   const [id,n,t,data,...rest]=envelope.split(".");
   if(rest.length||!id||!n||!t||!data||!this.keys.has(id)||!/^[-_A-Za-z0-9]+$/.test(n+t+data))throw Error();
   const nonce=Buffer.from(n,"base64url"),tag=Buffer.from(t,"base64url");
   if(nonce.length!==12||tag.length!==16)throw Error();
   const d=createDecipheriv("aes-256-gcm",this.keys.get(id)!,nonce);d.setAAD(Buffer.from(aad+"|"+id));d.setAuthTag(tag);
   return JSON.parse(Buffer.concat([d.update(Buffer.from(data,"base64url")),d.final()]).toString("utf8"));
  }catch{throw Error("VAULT_ENVELOPE_INVALID");}
 }
}
const flowAAD=(hash:string,expires:number)=>"rooted-dev|flow|"+hash+"|"+expires;
const sessionAAD=(hash:string,subject:string,id:string,retire:number)=>"rooted-dev|session|"+hash+"|"+subject+"|"+id+"|"+retire;
const epoch=(field:string)=>"floor(extract(epoch from "+field+")*1000)::bigint";
async function transaction<T>(pool:IdentitySqlPool,work:(c:IdentitySqlConnection)=>Promise<T>):Promise<T>{
 const c=await pool.connect();let committed=false;
 try{await c.query("BEGIN");await c.query("SET LOCAL search_path=pg_catalog");const result=await work(c);await c.query("COMMIT");committed=true;return result;}
 catch{try{await c.query("ROLLBACK");}catch{/* discard */}throw Error("VAULT_TRANSACTION_FAILED");}
 finally{await c.release(!committed);}
}
async function one(c:IdentitySqlConnection,sql:string,p:readonly unknown[]=[]):Promise<unknown>{const r=await c.query(sql,p);if(r.length!==1)throw Error("VAULT_CARDINALITY");return r[0];}
async function change(c:IdentitySqlConnection,sql:string,p:readonly unknown[]):Promise<void>{if(await one(c,"WITH changed AS ("+sql+" RETURNING 1) SELECT count(*)::int AS value FROM changed",p)!==1)throw Error("VAULT_CONFLICT");}
export class PostgresSessionVault implements SessionVault{
 private readonly pool:IdentitySqlPool;
 private readonly cipher:VaultCipher;
 private readonly now:()=>number;
 private readonly retention:number;
 // Absolute retention is explicit configuration; not an approved live policy.
 constructor(pool:IdentitySqlPool,cipher:VaultCipher,now:()=>number,retentionMs:number){
  if(!Number.isSafeInteger(retentionMs)||retentionMs<=0)throw Error("VAULT_RETENTION");
  this.pool=pool;this.cipher=cipher;this.now=now;this.retention=retentionMs;
 }
 async putFlow(id:string,value:Flow):Promise<void>{
  const hash=hashVaultHandle(id),now=this.now();if(!flow(value)||value.expiresAt<=now||value.expiresAt-now>600000)throw Error("VAULT_FLOW");
  await transaction(this.pool,c=>change(c,"INSERT INTO root_session_vault.flows(handle_hash,envelope,expires_at) VALUES($1,$2,$3::timestamptz)",[hash,this.cipher.seal(value,flowAAD(hash,value.expiresAt)),date(value.expiresAt)]));
 }
 async takeFlow(id:string):Promise<Flow|null>{
  const hash=hashVaultHandle(id);
  return transaction(this.pool,async c=>{
   const r=await c.query("WITH consumed AS (DELETE FROM root_session_vault.flows WHERE handle_hash=$1 RETURNING envelope,expires_at) SELECT jsonb_build_object('envelope',envelope,'expires',"+epoch("expires_at")+") AS value FROM consumed",[hash]);
   if(r.length!==1||!obj(r[0])||!ms(r[0].expires)||this.now()>=r[0].expires)return null;
   try{const f=this.cipher.open(r[0].envelope,flowAAD(hash,r[0].expires));return flow(f)&&f.expiresAt===r[0].expires?f:null;}catch{return null;}
  });
 }
 async putSession(id:string,value:Session):Promise<void>{
  const hash=hashVaultHandle(id),now=this.now(),retire=now+this.retention;
  if(!session(value)||value.expiresAt<=now||!ms(retire))throw Error("VAULT_SESSION");
  await transaction(this.pool,c=>change(c,"INSERT INTO root_session_vault.sessions(handle_hash,subject,session_id,envelope,retire_at) VALUES($1,$2::uuid,$3::uuid,$4,$5::timestamptz)",[hash,value.subject,value.sessionId,this.cipher.seal(value,sessionAAD(hash,value.subject,value.sessionId,retire)),date(retire)]));
 }
 async useSession<T>(id:string,work:(s:Session|null)=>Promise<Readonly<{next:Session|null;result:T}>>):Promise<T>{
  const hash=hashVaultHandle(id);
  return transaction(this.pool,async c=>{
   const rows=await c.query("SELECT jsonb_build_object('subject',subject,'id',session_id,'envelope',envelope,'retire',"+epoch("retire_at")+") AS value FROM root_session_vault.sessions WHERE handle_hash=$1 FOR UPDATE",[hash]);
   if(rows.length>1)throw Error("VAULT_CARDINALITY");
   const row=rows[0];let prior:Session|null=null;
   if(obj(row)&&uuid(row.subject)&&uuid(row.id)&&ms(row.retire)&&this.now()<row.retire){
    try{const v=this.cipher.open(row.envelope,sessionAAD(hash,row.subject,row.id,row.retire));if(session(v)&&v.subject===row.subject&&v.sessionId===row.id)prior=v;}catch{/* corrupt ciphertext fails closed */}
   }
   const result=await work(prior);
   if(result.next){
    if(!prior||!obj(row)||!ms(row.retire)||this.now()>=row.retire||!session(result.next)||result.next.subject!==prior.subject||result.next.sessionId!==prior.sessionId)throw Error("VAULT_SESSION_REBIND");
    await change(c,"UPDATE root_session_vault.sessions SET envelope=$2 WHERE handle_hash=$1",[hash,this.cipher.seal(result.next,sessionAAD(hash,prior.subject,prior.sessionId,row.retire))]);
   }else if(rows.length===1){
    // Preserve durable session denial even when ciphertext, refresh or proof fails.
    if(await one(c,"SELECT to_jsonb(root_session_vault.revoke_handle($1::text,$2::timestamptz)) AS value",[hash,date(this.now())])!==true)throw Error("VAULT_REVOKE");
   }
   return result.result;
  });
 }
 async revokeSession(id:string):Promise<void>{
  const hash=hashVaultHandle(id);
  await transaction(this.pool,async c=>{const v=await one(c,"SELECT to_jsonb(root_session_vault.revoke_handle($1::text,$2::timestamptz)) AS value",[hash,date(this.now())]);if(typeof v!=="boolean")throw Error("VAULT_REVOKE");});
 }
 // Bound cleanup, no scheduler. Flow DELETE may wait for a concurrent take;
 // session cleanup skips locked rows to avoid interrupting refresh.
 async cleanup(batch:number):Promise<number>{
  if(!Number.isInteger(batch)||batch<1||batch>1000)throw Error("VAULT_CLEANUP_BATCH");
  return transaction(this.pool,async c=>{
   let total=0;
   const flows=await one(c,"WITH due AS (SELECT handle_hash FROM root_session_vault.flows WHERE expires_at<=$1::timestamptz ORDER BY expires_at,handle_hash LIMIT $2::integer), removed AS (DELETE FROM root_session_vault.flows t USING due WHERE t.handle_hash=due.handle_hash RETURNING 1) SELECT count(*)::int AS value FROM removed",[date(this.now()),batch]);
   if(typeof flows!=="number"||!Number.isInteger(flows)||flows<0||flows>batch)throw Error("VAULT_CLEANUP");
   total+=flows;
   const due=await c.query("SELECT to_jsonb(handle_hash) AS value FROM root_session_vault.sessions WHERE retire_at<=$1::timestamptz ORDER BY retire_at,handle_hash LIMIT $2::integer FOR UPDATE SKIP LOCKED",[date(this.now()),batch]);
   if(due.length>batch)throw Error("VAULT_CLEANUP");
   for(const hash of due){
    if(typeof hash!=="string"||! /^[a-f0-9]{64}$/.test(hash)||await one(c,"SELECT to_jsonb(root_session_vault.revoke_handle($1::text,$2::timestamptz)) AS value",[hash,date(this.now())])!==true)throw Error("VAULT_REVOKE");
    total++;
   }
   return total;
  });
 }
}
