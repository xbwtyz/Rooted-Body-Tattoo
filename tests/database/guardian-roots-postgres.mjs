// Disposable PostgreSQL integration. No real auth, network, credentials or data.
// psql transport is CI-only; parameter values become hex-encoded text, never
// interpolated SQL syntax. Each transaction uses one dedicated psql connection.
import assert from "node:assert/strict";
import {execFileSync,spawn} from "node:child_process";
import {createInterface} from "node:readline";
import {RestrictedPostgresIdentityBackend,bootstrapGuardianIdentity} from "../../apps/web/src/server/postgres-identity.ts";
import {readFileSync} from "node:fs";
import {performance} from "node:perf_hooks";
import {PersistentIdentityAuthority} from "../../apps/web/src/server/persistent-identity.ts";
import {ServerIdentityBoundary} from "../../apps/web/src/server/identity-boundary.ts";
import {guest,now} from "../fixtures/studio.ts";
const db="nursery_guardian_identity";
const args=["exec","-i","nursery-db","psql","-X","-qAt","-v","ON_ERROR_STOP=1","-U","postgres","-h","127.0.0.1","-d",db];
assert.equal(execFileSync("docker",["inspect","-f","{{.HostConfig.NetworkMode}}","nursery-db"],{encoding:"utf8"}).trim(),"none");
assert.equal(execFileSync("docker",["inspect","-f","{{len .HostConfig.PortBindings}}","nursery-db"],{encoding:"utf8"}).trim(),"0");
const q=sql=>execFileSync("docker",args,{input:sql,encoding:"utf8",timeout:20000}).trim();
const literal=v=>v===null?"NULL":"convert_from(decode('"+Buffer.from(String(v)).toString("hex")+"','hex'),'UTF8')";
const rolePool=role=>({async connect(){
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
 await connection.query("SET statement_timeout='20s'");
 await connection.query("SET SESSION AUTHORIZATION "+role);return connection;
}});
const pool=rolePool("root_identity_runtime"),operator=rolePool("root_identity_bootstrap");
const issuer="https://fixture.example.invalid/auth/v1",end="2030-01-05T12:00:00.000Z";
const tokens=new Map();
for(const [i,name] of ["manager","artist","customer","other"].entries()){
 const subject="10000000-0000-4000-8000-00000000000"+(i+1),sessionId="20000000-0000-4000-8000-00000000000"+(i+1),email=name+"@example.invalid";
 tokens.set(name,{issuer,audience:"authenticated",anonymous:false,subject,sessionId,email,emailVerified:true,issuedAt:now,expiresAt:end});
}
q("CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,is_anonymous boolean); CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid REFERENCES auth.users(id),created_at timestamptz,not_after timestamptz);");
for(const t of tokens.values())q("INSERT INTO auth.users VALUES('"+t.subject+"','"+t.email+"','"+now+"',false); INSERT INTO auth.sessions VALUES('"+t.sessionId+"','"+t.subject+"','"+now+"','"+end+"');");
q(readFileSync("supabase/proposals/guardian-roots.sql","utf8"));
const p=tokens.get("manager"),approval={accountId:"manager-a",subject:p.subject,email:p.email,approvalRef:"synthetic-owner-approval"};
assert.equal(await bootstrapGuardianIdentity(pool,approval,p,now),false);
assert.equal(await bootstrapGuardianIdentity(operator,approval,p,now),true);
assert.equal(await bootstrapGuardianIdentity(operator,approval,p,now),false);
assert.equal(q("SELECT approval_ref FROM root_private.guardian_bootstrap_audit"),"synthetic-owner-approval");
const gate=()=>new ServerIdentityBoundary(issuer,{async verify(token){return tokens.get(token)??null;}},new PersistentIdentityAuthority(new RestrictedPostgresIdentityBackend(pool)),()=>now);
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

// Real normalized appointment cases, including terminal history.
q(`SET search_path=pg_catalog,root_private;
 INSERT INTO calendar_revisions(artist_id,revision,time_zone,start_increment,buffer_before,buffer_after,minimum_notice,booking_horizon) VALUES('identity-artist','cal-fixture','UTC',15,0,0,0,10080);
 UPDATE calendar_revisions SET sealed=true WHERE artist_id='identity-artist' AND revision='cal-fixture';
 INSERT INTO artist_current(artist_id,settings_revision,calendar_revision) VALUES('identity-artist','identity-initial','cal-fixture');
 INSERT INTO offerings VALUES('offering-fixture','identity-artist');
 INSERT INTO offering_slugs VALUES('identity-artist','fixture-session','offering-fixture');
 INSERT INTO offering_versions(artist_id,offering_id,revision,current_slug,name,description,published,enabled,kind,duration_minutes,fixed_price) VALUES('identity-artist','offering-fixture','offer-fixture','fixture-session','Synthetic','Synthetic',false,true,'defined',60,100);
 INSERT INTO intake_versions VALUES('identity-artist','intake-fixture','{}');
 INSERT INTO booking_cases VALUES('case-live','identity-artist','identity-customer','approval','2030-01-01T12:00:00Z'),('case-terminal','identity-artist','identity-customer','approval','2030-01-01T12:00:00Z');
 INSERT INTO appointment_requests(case_id,artist_id,customer_id,revision,status,offering_id,offering_revision,settings_revision,calendar_revision,intake_revision,duration_minutes,created_at,updated_at)
 VALUES('case-live','identity-artist','identity-customer',0,'requested','offering-fixture','offer-fixture','identity-initial','cal-fixture','intake-fixture',60,'2030-01-01T12:00:00Z','2030-01-01T12:00:00Z'),
 ('case-terminal','identity-artist','identity-customer',0,'declined','offering-fixture','offer-fixture','identity-initial','cal-fixture','intake-fixture',60,'2030-01-01T12:00:00Z','2030-01-01T12:00:00Z');`);
const before=q("SELECT jsonb_agg(to_jsonb(r) ORDER BY case_id) FROM root_private.appointment_requests r");
const samples=[];
for(let i=0;i<3;i++){const t=performance.now();assert.equal((await gate().execute("artist",{kind:"session"})).ok,true);samples.push(performance.now()-t);}
const t=performance.now();ok(await gate().execute("manager",{kind:"deactivate",expected:3,artistId:artist.id}));
console.log("GUARDIAN_IDENTITY_TIMING",JSON.stringify({sessionMs:samples,deactivationMs:performance.now()-t}));
assert.equal(q("SELECT case_id FROM root_private.identity_resolution_flags"),"case-live");
assert.equal(q("SELECT jsonb_agg(to_jsonb(r) ORDER BY case_id) FROM root_private.appointment_requests r"),before);

assert.equal((await gate().execute("artist",{kind:"session"})).ok,false);
q("INSERT INTO root_private.identity_session_denials VALUES('"+c.sessionId+"','"+c.subject+"','"+now+"');");
assert.equal((await gate().execute("customer",{kind:"session"})).ok,false);
q("DELETE FROM auth.sessions WHERE id='"+p.sessionId+"';");
assert.equal((await gate().execute("manager",{kind:"session"})).ok,false);
assert.equal(q("SELECT revision FROM root_private.identity_revision"),"4");
assert.equal(q("SELECT count(*) FROM root_private.identity_audit"),"4");
assert.equal(q("SELECT count(*) FROM root_private.identity_claims WHERE consumed_at IS NOT NULL"),"2");
assert.equal(q("SELECT count(*) FROM root_private.booking_cases"),"2");
const denied=(role,sql)=>{
 let err=null;try{q("SET SESSION AUTHORIZATION "+role+"; "+sql);}catch(e){err=e;}
 assert.ok(err,"unexpected permission: "+role+" "+sql);
 assert.match(String(err.stderr),/permission denied|row-level security|not owner|must be owner/i);
};
const attacks=[
 "SELECT * FROM auth.users",
 "UPDATE auth.sessions SET not_after=NULL",
 "SELECT phone FROM root_private.customers",
 "SELECT * FROM root_private.payment_intents",
 "UPDATE root_private.appointment_requests SET status='declined'",
 "UPDATE root_private.artist_profiles SET published=true",
 "DELETE FROM root_private.identity_audit",
 "TRUNCATE root_private.accounts CASCADE",
 "CREATE TABLE root_private.unauthorized(id int)",
 "INSERT INTO root_private.account_roles VALUES('customer-account','management')",
 "SELECT root_private.guardian_bootstrap('bad',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL)",
 "SELECT * FROM root_private.guardian_bootstrap_audit"
];
for(const sql of attacks)denied("root_identity_runtime",sql);
for(const role of ["anon","authenticated","service_role","root_booking_reader"]){
 denied(role,"SELECT root_private.guardian_lock()");
 denied(role,"SELECT root_private.guardian_session(NULL,NULL,NULL,NULL,NULL)");
 denied(role,"SELECT root_private.guardian_bootstrap(NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL)");
}
denied("root_identity_bootstrap","SELECT * FROM root_private.accounts");
assert.equal(q("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='root_private' AND c.relkind='r' AND c.relrowsecurity"),"52");
assert.equal(q("SELECT count(*) FROM pg_roles WHERE rolname IN ('root_identity_runtime','root_identity_bootstrap') AND NOT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole AND NOT rolcreatedb"),"2");
console.log("GUARDIAN_ROOTS_OK",JSON.stringify({directDenials:attacks.length+13,protectedTables:52}));
