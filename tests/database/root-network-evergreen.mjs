// Disposable CI integration only. No URLs, secrets, external DB or shell interpolation.
import {execFileSync,execFile,spawn} from "node:child_process";
import {promisify} from "node:util";
import {performance} from "node:perf_hooks";
import {setTimeout as delay} from "node:timers/promises";
import assert from "node:assert/strict";
import {PersistentBookingRepository} from "../../apps/web/src/domain/root-network.ts";
import {catalog as baseCatalog,guestRecord,fixedRequest} from "../fixtures/offerings.ts";
import {intakeConfig,intake} from "../fixtures/requests.ts";
import {clock,deadline,instantInput,acceptedRequest} from "../fixtures/reservations.ts";
import {access,account,policies,resources as baseResources,command,secondInput,approvalCommand} from "../fixtures/bloom.ts";
import {event,failed,t1,t2,t3,secondSelection,otherActor,usd} from "../fixtures/bloom.ts";
import {artistA,manager} from "../fixtures/studio.ts";
import {availabilityForOffering,prepareOffering} from "../../apps/web/src/domain/offerings.ts";
import {query} from "../fixtures/calendar.ts";
const docker=(args,opts={})=>execFileSync("docker",args,{encoding:"utf8",timeout:20000,...opts}).trim();
assert.equal(docker(["inspect","-f","{{.HostConfig.NetworkMode}}","nursery-db"]),"none");
assert.equal(docker(["inspect","-f","{{len .HostConfig.PortBindings}}","nursery-db"]),"0");
let db="nursery_evergreen";
const args=()=>["exec","-i","nursery-db","psql","-X","-qAt","-v","ON_ERROR_STOP=1","-U","postgres","-h","127.0.0.1","-d",db];
function run(sql){return docker(args(),{input:sql,maxBuffer:32*1024*1024});}
function conn(sql,name){
 const child=spawn("docker",args(),{stdio:["pipe","pipe","pipe"]});
 let out="",err="";
 child.stdout.on("data",x=>out+=x);child.stderr.on("data",x=>err+=x);
 child.stdin.on("error",()=>{});
 const done=new Promise((resolve,reject)=>{child.on("error",reject);child.on("close",code=>resolve({code,out:out.trim(),err}));});
 child.stdin.write("SET application_name="+lit(name)+"; SET statement_timeout='20s';\n"+sql+"\n");
 return {child,done,get out(){return out;},finish(sql=""){child.stdin.end(sql+"\n");}};
}
async function until(predicate,what){for(let i=0;i<100;i++){if(predicate())return;await delay(50);}throw new Error("Barrier not reached: "+what);}
function financialSQL(c){return "SELECT root_private.commit_financial_batch("+[lit(c.expected),lit(c.at),json(c.commands),json(c.add),json(c.expire),json(c.updates),json(c.receipts)].join(",")+");";}
async function race(first,second,label,expectedLoser="f"){
 const a=conn("BEGIN;"+first+"\\echo FIRST_READY",label+"-a");let b;
 try{
  await until(()=>a.out.includes("FIRST_READY"),label+" first transaction");
  b=conn(second,label+"-b");b.finish();
  await until(()=>run("SELECT count(*) FROM pg_stat_activity WHERE application_name="+lit(label+"-b")+" AND wait_event_type='Lock';")==="1",label+" second lock");
  a.finish("COMMIT;");const [x,y]=await Promise.all([a.done,b.done]);
  assert.equal(x.code,0,x.err);
  if(expectedLoser==="f"){assert.equal(y.code,0,y.err);assert.equal(y.out,"f");}
  else{assert.notEqual(y.code,0);assert.match(y.err,expectedLoser);}
  return {first:x.out,second:y.out};
 }finally{if(!a.child.stdin.destroyed)a.finish("ROLLBACK;");if(b&&!b.child.stdin.destroyed)b.finish();}
}

const lit=v=>v===null||v===undefined?"NULL":typeof v==="number"||typeof v==="boolean"?String(v):"'"+String(v).replaceAll("'","''")+"'";
const json=v=>"convert_from(decode('"+Buffer.from(JSON.stringify(v)).toString("hex")+"','hex'),'UTF8')::jsonb";
const range=r=>"tstzrange("+lit(r.start)+","+lit(r.end)+",'[)')";
const insert=(table,values,columns="")=>"INSERT INTO root_private."+table+(columns?"("+columns+")":"")+" VALUES("+values.map(lit).join(",")+");";
function bootstrap(catalog,resources,verifiedEvents,requests){
 const seed={verifiedEvents,catalog,intakeConfigs:[intakeConfig,{...intakeConfig,artistId:guestRecord.artist.id}],requests,occupancy:[],now:clock,access,policies,resources};
 const versions=Object.fromEntries(catalog.map(r=>[r.artist.id,{studioRevision:"studio-one",artistRevision:"policy-one"}]));
 const statements=["BEGIN;",insert("studio_policy_versions",["studio-one",2880,2880,"{}",clock])];
for(const r of catalog){
 const a=r.artist,c=r.calendar,d=a.deposit;
 statements.push(insert("accounts",[a.accountId,null,a.status]),insert("account_roles",[a.accountId,"artist"]),
 insert("artist_profiles",[a.id,a.accountId,a.engagement,a.displayName,a.biography,a.published],"id,account_id,engagement,display_name,biography,published"));
 for(const slug of [r.slug,...r.formerSlugs])statements.push(insert("artist_slugs",[slug,a.id]));
 statements.push(insert("artist_settings",[a.id,r.revision,a.bookingMode,a.publicPricing,a.startingPrice?.minor??null,d?.kind??null,d?.kind==="amount"?d.amount.minor:null,d?.kind==="percentage"?d.basisPoints:null,r.slug]),
 insert("calendar_revisions",[a.id,c.revision,c.timeZone,c.customDuration?.minimum,c.customDuration?.maximum,c.customDuration?.increment,c.startIncrement,c.bufferBefore,c.bufferAfter,c.minimumNotice,c.bookingHorizon,false]));
 for(const w of c.weekly)statements.push(insert("weekly_windows",[a.id,c.revision,w.weekday,w.startMinute,w.endMinute]));
 statements.push("UPDATE root_private.calendar_revisions SET sealed=true WHERE artist_id="+lit(a.id)+";",insert("artist_current",[a.id,r.revision,c.revision],"artist_id,settings_revision,calendar_revision"));
 for(const o of r.offerings)statements.push(insert("offerings",[o.id,a.id]),insert("offering_slugs",[a.id,o.slug,o.id]),
 insert("offering_versions",[a.id,o.id,o.revision,o.slug,o.name,o.description,o.published,o.enabled,o.bookingMode,o.kind,o.kind==="defined"?o.durationMinutes:null,o.kind==="defined"?o.price.minor:null,o.kind==="custom"?o.hourlyRate.minor:null]),
 insert("offering_current",[a.id,o.id,o.revision]));
 statements.push(insert("artist_policy_versions",[a.id,"policy-one","studio-one","review","disabled","{}"]),
 insert("intake_versions",[a.id,intakeConfig.revision,"{}"]));
}
statements.push(insert("accounts",[manager.accountId,null,"active"]),insert("account_roles",[manager.accountId,"management"]));
for(const c of access.customers){
 if(c.accountId)statements.push(insert("accounts",[c.accountId,null,"active"]),insert("account_roles",[c.accountId,"customer"]));
 statements.push(insert("customers",[c.id,c.accountId,"Synthetic customer",c.email],"id,account_id,name,email"));
}
for(const r of resources.resources)statements.push(insert("resources",[r.id,r.capacity],"id,capacity"));
for(const r of resources.rules)for(const n of r.needs)statements.push(insert("offering_resource_needs",[r.offeringId,n.resourceId,n.units]));
for(const q of requests){const o=q.offer,s=o.selection;
statements.push(insert("booking_cases",[q.id,q.artistId,q.customerId,"approval",q.createdAt]),
 insert("appointment_requests",[q.id,q.artistId,q.customerId,q.revision,q.status,q.selection.offeringId,q.selection.offeringRevision,q.selection.artistRevision,q.selection.calendarRevision,q.intake.revision,q.selection.duration.minutes,q.createdAt,q.updatedAt],"case_id,artist_id,customer_id,revision,status,offering_id,offering_revision,settings_revision,calendar_revision,intake_revision,duration_minutes,created_at,updated_at"));
statements.push("INSERT INTO root_private.request_offers(case_id,offer_id,artist_id,customer_id,request_revision,offering_id,offering_revision,settings_revision,calendar_revision,session,occupied,duration_minutes,price_minor,issued_at,expires_at) VALUES ("+
 [q.id,o.id,q.artistId,q.customerId,q.revision,s.offeringId,s.offeringRevision,s.artistRevision,s.calendarRevision].map(lit).join(",")+","+range(o.candidate.session)+","+range(o.candidate.occupied)+","+[s.duration.minutes,o.price.minor,o.issuedAt,o.expiresAt].map(lit).join(",")+");",
 insert("offer_acceptances",[q.id,o.id,q.artistId,q.customerId,o.issuedAt,o.expiresAt,o.acceptedAt]));}
statements.push("INSERT INTO root_private.repository_state(clock,seed) VALUES("+lit(clock)+","+json(seed)+");","COMMIT;");
run(statements.join("\n"));return versions;}
const referenceStore={
 async load(){return JSON.parse(run("SELECT jsonb_build_object('seed',seed,'revision',revision,'batches',coalesce((SELECT jsonb_agg(jsonb_build_object('at',to_char(at AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"'),'commands',commands) ORDER BY revision) FROM root_private.repository_batches),'[]'::jsonb)) FROM root_private.repository_state;"));},
 async commit(){throw new Error("Legacy writer disabled in finance witness");},
 async commitFinancial(c){return run(financialSQL(c))==="t";}
};


const store={...referenceStore,
 async loadCheckpoint(){const raw=run("SELECT root_private.load_verified_checkpoint();");return raw?JSON.parse(raw):null;},
 async commitCheckpoint(c,s){return run("SELECT root_private.commit_checkpoint_batch("+[lit(c.expected),lit(c.at),json(c.commands),json(c.add),json(c.expire),json(c.updates),json(c.receipts),json(s)].join(",")+");")==="t";}
};

// Default retains original complete witness. CI selects the independent workload explicitly.
const flag=process.argv[2]??"--all";
assert.ok(["--all","--integrity","--benchmark"].includes(flag));
const target=flag==="--benchmark"&&process.argv[3]!==undefined?Number(process.argv[3]):null;
assert.ok(target===null||[10,50,100,250,500].includes(target));
const sample=process.argv[4]??"all";
assert.ok(["all","1","2","3"].includes(sample));
assert.ok(sample==="all"||(flag==="--benchmark"&&target!==null));
const sampleCount=sample==="all"?3:1;
if(flag!=="--benchmark"){
const ok=x=>assert.equal(x.ok,true,JSON.stringify(x));
const count=t=>Number(run("SELECT count(*) FROM root_private."+t+";"));
const verified=event({id:"evergreen-payment",occurredAt:t1,chargeId:"evergreen-charge"});
const versions=bootstrap(baseCatalog,baseResources,[verified],[]);
const evergreen=new PersistentBookingRepository(store,versions);
const fullReplay=new PersistentBookingRepository(referenceStore,versions);
const eq=async()=>assert.deepEqual(await evergreen.snapshot(),await fullReplay.snapshot());
assert.equal(await store.loadCheckpoint(),null);
ok(await evergreen.transact(0,clock,[command()]));
await eq();
assert.equal((await store.loadCheckpoint()).revision,1);
const stableRow=run("SELECT xmin::text FROM root_private.checkpoint_reservations WHERE case_id='instant-a';");
ok(await evergreen.transact(1,clock,[{kind:"expire"}]));
assert.equal(run("SELECT xmin::text FROM root_private.checkpoint_reservations WHERE case_id='instant-a';"),stableRow);
await eq();
ok(await evergreen.transact(2,t1,[{kind:"verified-event",eventId:verified.id}]));
await eq();
assert.equal(count("checkpoint_receipts"),1);
assert.equal(count("payment_collections"),1);
ok(await evergreen.transact(3,t1,[{kind:"verified-event",eventId:verified.id}]));
await eq();
assert.equal(count("checkpoint_receipts"),1);
// Corrupt payload, stale header and missing row each force the journal path.
run("UPDATE root_private.checkpoint_reservations SET payload=jsonb_set(payload,'{finalPrice,minor}','1') WHERE case_id='instant-a';");
assert.equal(await store.loadCheckpoint(),null);await eq();
ok(await evergreen.transact(4,t2,[{kind:"expire"}]));await eq();assert.ok(await store.loadCheckpoint());
run("UPDATE root_private.checkpoint_header SET revision=revision-1;");
assert.equal(await store.loadCheckpoint(),null);await eq();
ok(await evergreen.transact(5,t2,[{kind:"expire"}]));assert.ok(await store.loadCheckpoint());await eq();
run("DELETE FROM root_private.checkpoint_receipts;");
assert.equal(await store.loadCheckpoint(),null);await eq();
ok(await evergreen.transact(6,t2,[{kind:"expire"}]));assert.ok(await store.loadCheckpoint());await eq();
assert.equal(count("repository_batches"),7);
const capture=async()=>{
 let change,snap;
 const proxy={...store,async commitCheckpoint(c,s){change=c;snap=s;return true;}};
 const r=new PersistentBookingRepository(proxy,versions);
 ok(await r.transact(7,t3,[{kind:"expire"}]));
 return {change,snap};
};
const d=await capture();
const queryCheckpoint=(c,s)=>"SELECT root_private.commit_checkpoint_batch("+[lit(c.expected),lit(c.at),json(c.commands),json(c.add),json(c.expire),json(c.updates),json(c.receipts),json(s)].join(",")+");";
// Invalid projection must abort journal/CAS; a later normal commit still succeeds.
const bad=structuredClone(d.snap);bad.ledger.reservations[0].finalPrice.minor=1;
assert.throws(()=>run(queryCheckpoint(d.change,bad)),/Checkpoint verification failed/);
assert.equal(count("repository_batches"),7);await eq();
assert.throws(()=>run("BEGIN;"+queryCheckpoint(d.change,d.snap)+"SELECT 1/0;COMMIT;"),/division by zero/);
assert.equal(count("repository_batches"),7);assert.equal((await store.loadCheckpoint()).revision,7);
await race(queryCheckpoint(d.change,d.snap),queryCheckpoint(d.change,d.snap),"evergreen-cas");
assert.equal(count("repository_batches"),8);await eq();
run("CREATE ROLE evergreen_unbound NOLOGIN INHERIT NOBYPASSRLS; GRANT root_booking_reader TO evergreen_unbound;");
for(const statement of ["SELECT * FROM root_private.checkpoint_header;","SELECT * FROM root_private.checkpoint_reservations;","SELECT * FROM root_private.checkpoint_receipts;","SELECT root_private.load_verified_checkpoint();"])
 assert.throws(()=>run("SET SESSION AUTHORIZATION evergreen_unbound;"+statement),/permission denied/);
// D-080 provider-shaped role fixtures are installed only in the routine
// six-migration witness. The benchmark path does not create API roles.
const providerRoles=run("SELECT count(*) FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role');");
assert.ok(providerRoles==="0"||providerRoles==="3");
if(process.argv.includes("--require-provider-boundary"))assert.equal(providerRoles,"3","required provider role fixture missing");
if(providerRoles==="3"){
 assert.equal(run("SELECT count(*) FROM pg_roles WHERE rolname='service_role' AND rolbypassrls AND NOT rolcanlogin;"),"1");
 const inventory=JSON.parse(run("SELECT json_build_object('tables',(SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='root_private' AND c.relkind='r'),'rls',(SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='root_private' AND c.relkind='r' AND c.relrowsecurity),'routines',(SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='root_private'));"));
 assert.equal(inventory.tables,45);assert.equal(inventory.rls,45);assert.ok(inventory.routines>0);
 for(const role of ["anon","authenticated","service_role"]){
  assert.equal(run("SELECT has_schema_privilege("+lit(role)+",'root_private','USAGE,CREATE');"),"f");
  assert.equal(run("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='root_private' AND c.relkind='r' AND (has_table_privilege("+lit(role)+",c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege("+lit(role)+",c.oid,'SELECT,INSERT,UPDATE,REFERENCES'));"),"0");
  // Every application routine must still have zero API-role EXECUTE.
  const exactProviderMember="EXISTS(SELECT 1 FROM pg_depend d JOIN pg_extension e ON e.oid=d.refobjid WHERE d.classid='pg_proc'::regclass AND d.objid=p.oid AND d.objsubid=0 AND d.refclassid='pg_extension'::regclass AND d.deptype='e' AND e.extname='btree_gist' AND e.extnamespace=n.oid AND e.extowner=p.proowner AND pg_get_userbyid(e.extowner)='supabase_admin' AND NOT p.prosecdef)";
  assert.equal(run("SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='root_private' AND has_function_privilege("+lit(role)+",p.oid,'EXECUTE') AND NOT "+exactProviderMember+";"),"0");
  const extensionGrants=Number(run("SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='root_private' AND has_function_privilege("+lit(role)+",p.oid,'EXECUTE') AND "+exactProviderMember+";"));
  assert.ok(extensionGrants>0,"provider discrepancy was not exercised");
  assert.equal(run("SELECT pg_has_role("+lit(role)+",'supabase_admin','MEMBER');"),"f");
  const callable=run("SELECT p.oid::regprocedure::text FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='root_private' AND p.proname='gbt_int4_compress' AND "+exactProviderMember+" LIMIT 1;");
  assert.ok(callable,"expected real btree_gist function");
  // Schema lookup must fail even though the provider extension's object ACL remains.
  assert.throws(()=>run("SET SESSION AUTHORIZATION "+role+"; SELECT root_private.gbt_int4_compress(NULL);"),/permission denied/);
  console.log("PROVIDER_EXTENSION_BOUNDARY "+JSON.stringify({role,extensionGrants,schemaAccess:false,applicationRoutineGrants:0}));
  for(const statement of ["SELECT * FROM root_private.customers;","SELECT * FROM root_private.repository_batches;","SELECT * FROM root_private.reader_bindings;","SELECT * FROM root_private.checkpoint_header;","SELECT root_private.load_verified_checkpoint();","SELECT root_private.commit_financial_batch(0,now(),'[]','[]','[]','[]','[]');","UPDATE root_private.reservations SET status='confirmed';","SET ROLE root_booking_reader;"])
   assert.throws(()=>run("SET SESSION AUTHORIZATION "+role+";"+statement),/permission denied/);
 }
 assert.equal(count("repository_batches"),8);await eq();
 console.log("PROVIDER_BOUNDARY_OK "+JSON.stringify({...inventory,roles:3,deniedStatements:27}));
}
console.log("EVERGREEN_INTEGRITY_OK");

console.log("EVERGREEN_INTEGRITY_COMPLETE");
}
if(flag!=="--integrity"){
const ok=x=>assert.equal(x.ok,true,JSON.stringify(x));
const count=t=>Number(run("SELECT count(*) FROM root_private."+t+";"));
// ST-08/09: actual durable engine-created bookings, cumulative 10–500. Separate empty migrated DB.
db="nursery_evergreen_benchmark";
const benchCatalog=baseCatalog.map(x=>({...x,artist:{...x.artist,deposit:{kind:"amount",amount:usd(0)}},
 calendar:{...x.calendar,timeZone:"UTC",weekly:Array.from({length:7},(_,weekday)=>({weekday,startMinute:0,endMinute:1440})),bookingHorizon:1440*90}}));
const benchResources={resources:[],rules:[],occupied:[]};
const benchVersions=bootstrap(benchCatalog,benchResources,[],[]);
const bench=new PersistentBookingRepository(store,benchVersions);
const p=prepareOffering(benchCatalog,fixedRequest);assert.equal(p.ok,true);
const starts=Date.parse("2030-01-08T01:00:00.000Z");
function benchmarkCommand(i){
 const start=starts+Math.floor(i/7)*86400000+(i%7)*3*3600000;
 const iso=n=>new Date(n).toISOString();
 return command({id:"bench-"+i,selection:fixedRequest,previous:p.selection,acceptedPrice:p.selection.price.amount,intake,
 candidate:{artistId:p.selection.artistId,revision:p.selection.calendarRevision,session:{start:iso(start),end:iso(start+120*60000)},occupied:{start:iso(start-15*60000),end:iso(start+150*60000)}}});
}
const measure=async f=>{const t=performance.now();const value=await f();return {value,ms:performance.now()-t};};
const stats=arr=>{const s=[...arr].sort((a,b)=>a-b);return {minMs:s[0],medianMs:s[Math.floor(s.length/2)],maxMs:s.at(-1)};};
let prior=0,revision=0;
for(const size of [10,50,100,250,500].filter(n=>target===null||n<=target)){
 const commands=Array.from({length:size-prior-1},(_,i)=>benchmarkCommand(prior+i));
 const batch=await measure(()=>bench.transact(revision,clock,commands));ok(batch.value);revision++;
 const single=await measure(()=>bench.transact(revision,clock,[benchmarkCommand(size-1)]));ok(single.value);revision++;
 const loads=[],restores=[];
 for(let i=0;i<(target===null||size===target?sampleCount:0);i++){
  loads.push((await measure(()=>store.loadCheckpoint())).ms);
  const restored=await measure(()=>bench.snapshot());assert.equal(restored.value.ledger.reservations.length,size);restores.push(restored.ms);
 }
 assert.equal(count("reservations"),size);assert.equal(count("checkpoint_reservations"),size);assert.equal((await store.loadCheckpoint()).revision,revision);assert.equal(count("repository_batches"),revision);
 const bytes=Number(run("SELECT pg_database_size(current_database());"));
 const journalBytes=Number(run("SELECT coalesce(sum(pg_column_size(commands)),0) FROM root_private.repository_batches;"));
 if(target===null||size===target)console.log("EVERGREEN_PERFORMANCE "+JSON.stringify({bookings:size,sample,sampleCount,batchSize:commands.length,batchMs:batch.ms,singleCheckoutMs:single.ms,load:stats(loads),restore:stats(restores),databaseBytes:bytes,journalBytes,checkpointBytes:Number(run("SELECT coalesce(sum(pg_column_size(payload)),0) FROM root_private.checkpoint_reservations;")),revision}));
 prior=size;
}
console.log("EVERGREEN_BENCHMARK_OK");

}
