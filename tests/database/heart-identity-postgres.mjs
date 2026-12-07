// Disposable PostgreSQL integration. No real auth, network, credentials or data.
// psql transport is CI-only; parameter values become hex-encoded text, never
// interpolated SQL syntax. Each transaction uses one dedicated psql connection.
import assert from "node:assert/strict";
import {execFileSync,spawn} from "node:child_process";
import {createInterface} from "node:readline";
import {PostgresIdentityBackend,bootstrapIdentity} from "../../apps/web/src/server/postgres-identity.ts";
import {PersistentIdentityAuthority} from "../../apps/web/src/server/persistent-identity.ts";
import {ServerIdentityBoundary} from "../../apps/web/src/server/identity-boundary.ts";
import {guest,now} from "../fixtures/studio.ts";
const db="nursery_identity_driver";
const args=["exec","-i","nursery-db","psql","-X","-qAt","-v","ON_ERROR_STOP=1","-U","postgres","-h","127.0.0.1","-d",db];
assert.equal(execFileSync("docker",["inspect","-f","{{.HostConfig.NetworkMode}}","nursery-db"],{encoding:"utf8"}).trim(),"none");
assert.equal(execFileSync("docker",["inspect","-f","{{len .HostConfig.PortBindings}}","nursery-db"],{encoding:"utf8"}).trim(),"0");
const q=sql=>execFileSync("docker",args,{input:sql,encoding:"utf8",timeout:20000}).trim();
const literal=v=>v===null?"NULL":"convert_from(decode('"+Buffer.from(String(v)).toString("hex")+"','hex'),'UTF8')";
const pool={async connect(){
 const proc=spawn("docker",args,{stdio:["pipe","pipe","pipe"]});let pending=null,seq=0,closed=false,errors="";
 const lines=createInterface({input:proc.stdout});
 const done=new Promise(resolve=>{proc.on("close",code=>{closed=true;if(pending){clearTimeout(pending.timer);pending.reject(Error("IDENTITY_PSQL_"+code));pending=null;}resolve(code);});});
 proc.on("error",()=>{if(pending){clearTimeout(pending.timer);pending.reject(Error("IDENTITY_PSQL_SPAWN"));pending=null;}});
 proc.stdin.on("error",()=>{});proc.stderr.on("data",x=>errors+=x);
 lines.on("line",line=>{if(!pending)return;if(line===pending.marker){const p=pending;pending=null;clearTimeout(p.timer);try{p.resolve(p.lines.map(x=>JSON.parse(x)));}catch(e){p.reject(e);}}else if(line)pending.lines.push(line);});
 const connection={query(sql,parameters=[]){
  if(pending||closed)return Promise.reject(Error("IDENTITY_PSQL_STATE"));
  const bound=sql.replace(/\$(\d+)/g,(_,n)=>{const i=Number(n)-1;if(i<0||i>=parameters.length)throw Error("IDENTITY_PSQL_PARAMETER");return literal(parameters[i]);});
  return new Promise((resolve,reject)=>{const marker="IDENTITY_END_"+(++seq);const timer=setTimeout(()=>{proc.kill();reject(Error("IDENTITY_PSQL_TIMEOUT"));},25000);pending={marker,timer,resolve,reject,lines:[]};proc.stdin.write(bound+";\n\\echo "+marker+"\n");});
 },async release(discard){if(!closed){proc.stdin.end();}const code=await done;if(!discard&&code!==0)throw Error("IDENTITY_PSQL_COMMIT_"+code);if(discard&&errors)console.log("IDENTITY_SQL_ABORT",errors.trim());}};
 await connection.query("SET statement_timeout='20s'");return connection;
}};
const issuer="https://fixture.example.invalid/auth/v1",end="2030-01-05T12:00:00.000Z";
const tokens=new Map();
for(const [i,name] of ["manager","artist","customer","other"].entries()){
 const subject="10000000-0000-4000-8000-00000000000"+(i+1),sessionId="20000000-0000-4000-8000-00000000000"+(i+1),email=name+"@example.invalid";
 tokens.set(name,{issuer,audience:"authenticated",anonymous:false,subject,sessionId,email,emailVerified:true,issuedAt:now,expiresAt:end});
}
q("CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,is_anonymous boolean); CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid REFERENCES auth.users(id),created_at timestamptz,not_after timestamptz);");
for(const t of tokens.values())q("INSERT INTO auth.users VALUES('"+t.subject+"','"+t.email+"','"+now+"',false); INSERT INTO auth.sessions VALUES('"+t.sessionId+"','"+t.subject+"','"+now+"','"+end+"');");
const p=tokens.get("manager"),approval={accountId:"manager-a",subject:p.subject,email:p.email};
assert.equal(await bootstrapIdentity(pool,approval,p,now),true);
assert.equal(await bootstrapIdentity(pool,approval,p,now),false);
const gate=()=>new ServerIdentityBoundary(issuer,{async verify(token){return tokens.get(token)??null;}},new PersistentIdentityAuthority(new PostgresIdentityBackend(pool)),()=>now);
const ok=r=>assert.equal(r.ok,true,JSON.stringify(r));
assert.equal((await gate().execute("manager",{kind:"session"})).principal.kind,"management");
const artist={...guest,id:"identity-artist",accountId:"identity-artist-account",published:false,status:"invited"};
const invite={kind:"invite",expected:0,invitation:{id:"identity-invite",email:tokens.get("artist").email,artist}};
const race=await Promise.all([gate().execute("manager",invite),gate().execute("manager",invite)]);
assert.equal(race.filter(r=>r.ok).length,1);
assert.equal(q("SELECT revision FROM root_private.identity_revision"),"1");
assert.equal(q("SELECT count(*) FROM root_private.artist_current"),"0");
const a=tokens.get("artist"),c=tokens.get("customer");
q("INSERT INTO root_private.customers(id,name,email) VALUES('identity-customer','Synthetic','customer@example.invalid'); INSERT INTO root_private.identity_claims(id,purpose,invitation_id,subject,session_id,email,issued_at,expires_at) VALUES('artist-claim','artist-invitation','identity-invite','"+a.subject+"','"+a.sessionId+"','"+a.email+"','"+now+"','"+end+"'); INSERT INTO root_private.identity_claims(id,purpose,customer_id,subject,session_id,email,issued_at,expires_at) VALUES('customer-claim','customer-claim','identity-customer','"+c.subject+"','"+c.sessionId+"','"+c.email+"','"+now+"','"+end+"');");
ok(await gate().execute("artist",{kind:"accept",expected:1,invitationId:"identity-invite"}));
assert.equal((await gate().execute("artist",{kind:"session"})).principal.artistId,artist.id);
assert.equal((await gate().execute("artist",{kind:"accept",expected:2,invitationId:"identity-invite"})).ok,false);
assert.equal(q("SELECT published FROM root_private.artist_profiles WHERE id='identity-artist'"),"f");
assert.equal((await gate().execute("other",{kind:"link",expected:2,customerId:"identity-customer",accountId:"customer-account"})).ok,false);
// Force a late SQL failure AFTER the domain transition, to prove atomic rollback.
q("CREATE FUNCTION root_private.fixture_reject_link() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic late conflict'; END $$; CREATE TRIGGER fixture_reject_link BEFORE INSERT ON root_private.identity_audit FOR EACH ROW EXECUTE FUNCTION root_private.fixture_reject_link();");
const link={kind:"link",expected:2,customerId:"identity-customer",accountId:"customer-account"};
assert.equal((await gate().execute("customer",link)).ok,false);
assert.equal(q("SELECT count(*) FROM root_private.accounts WHERE id='customer-account'"),"0");
assert.equal(q("SELECT consumed_at IS NULL FROM root_private.identity_claims WHERE id='customer-claim'"),"t");
assert.equal(q("SELECT revision FROM root_private.identity_revision"),"2");
q("DROP TRIGGER fixture_reject_link ON root_private.identity_audit; DROP FUNCTION root_private.fixture_reject_link();");
ok(await gate().execute("customer",link));
assert.equal((await gate().execute("customer",{kind:"session"})).principal.customerId,"identity-customer");
ok(await gate().execute("manager",{kind:"deactivate",expected:3,artistId:artist.id}));
assert.equal((await gate().execute("artist",{kind:"session"})).ok,false);
q("INSERT INTO root_private.identity_session_denials VALUES('"+c.sessionId+"','"+c.subject+"','"+now+"');");
assert.equal((await gate().execute("customer",{kind:"session"})).ok,false);
q("DELETE FROM auth.sessions WHERE id='"+p.sessionId+"';");
assert.equal((await gate().execute("manager",{kind:"session"})).ok,false);
assert.equal(q("SELECT revision FROM root_private.identity_revision"),"4");
assert.equal(q("SELECT count(*) FROM root_private.identity_audit"),"4");
assert.equal(q("SELECT count(*) FROM root_private.identity_claims WHERE consumed_at IS NOT NULL"),"2");
assert.equal(q("SELECT count(*) FROM root_private.booking_cases"),"0");
console.log("HEART_IDENTITY_POSTGRES_OK");
