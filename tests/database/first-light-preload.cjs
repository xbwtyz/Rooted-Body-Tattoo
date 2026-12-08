// CI-only preload. Not imported by application or included in deployment.
const assert=require("node:assert/strict");
const {readFileSync,writeFileSync}=require("node:fs");
const pg=require("pg");
const OriginalPool=pg.Pool;
pg.Pool=class extends OriginalPool {
 constructor(o){
  assert.equal(o.host,"db.dotiwyybrvdvwdkmwylu.supabase.co");
  assert.equal(o.user,"root_identity_runtime_login");
  assert.equal(o.database,"postgres");
  assert.equal(o.port,5432);
  assert.equal(o.ssl.rejectUnauthorized,true);
  assert.equal(o.ssl.servername,o.host);
  // Exact CA bytes must reach the driver; never print their contents.
  assert.ok(o.ssl.ca===readFileSync("/tmp/bridge-ca.crt","utf8"),"FIRST_LIGHT_CA_MISMATCH");
  super({...o,host:"127.0.0.1",database:"bridge_identity",ssl:{...o.ssl,servername:"127.0.0.1"}});
 }
};
let provider;
global.fetch=async(input,init)=>{
 const target=new URL(input instanceof Request?input.url:String(input));
 assert.equal(target.origin,"https://dotiwyybrvdvwdkmwylu.supabase.co");
 provider??=(await import("../fixtures/first-breath.mjs")).providerFixture("20000000-0000-4000-8000-000000000004");
 const result=await provider.fetcher(input,init);
 if(target.pathname==="/auth/v1/otp")writeFileSync("/tmp/first-light-callback",provider.callback(),{mode:0o600});
 return result;
};
