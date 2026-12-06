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
let db="nursery_storm";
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
const store={
 async load(){return JSON.parse(run("SELECT jsonb_build_object('seed',seed,'revision',revision,'batches',coalesce((SELECT jsonb_agg(jsonb_build_object('at',to_char(at AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"'),'commands',commands) ORDER BY revision) FROM root_private.repository_batches),'[]'::jsonb)) FROM root_private.repository_state;"));},
 async commit(){throw new Error("Legacy writer disabled in finance witness");},
 async commitFinancial(c){return run(financialSQL(c))==="t";}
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
// ST-01–07: independent SQL sessions with observed lock contention, no sleep-based winner assumption.
const ok=x=>assert.equal(x.ok,true,JSON.stringify(x));
const count=t=>Number(run("SELECT count(*) FROM root_private."+t+";"));
const afterDeadline="2030-01-07T01:01:00.000Z";
const timely=event({id:"timely-a",occurredAt:t1,chargeId:"storm-charge-a"});
const secondEvent=event({id:"timely-b",bookingId:"instant-b",intentId:"instant-b",occurredAt:"2030-01-07T00:36:00.000Z",chargeId:"storm-charge-b"});
const collateralEvent=event({id:"collateral-event",bookingId:"collateral-c",intentId:"collateral-c",occurredAt:"2030-01-07T01:16:00.000Z",chargeId:"storm-charge-c"});
const versions=bootstrap(baseCatalog,baseResources,[timely,secondEvent,collateralEvent],[]);
const r=new PersistentBookingRepository(store,versions);
async function capture(at,commands){
 let delta;
 const proxy={...store,async commitFinancial(c){delta=c;return true;}};
 const trial=new PersistentBookingRepository(proxy,versions);
 ok(await trial.transact((await trial.snapshot()).revision,at,commands));assert.ok(delta);return delta;
}
const transact=async(at,cmd)=>r.transact((await r.snapshot()).revision,at,[cmd]);
const first=await capture(clock,[command()]);
const rival=await capture(clock,[command({...instantInput(),id:"rival-a"},otherActor,access.customers[2].id)]);
await race(financialSQL(first),financialSQL(rival),"storm-artist-cas");
assert.equal(count("reservations"),1);assert.equal(count("repository_batches"),1);
assert.equal((await transact(clock,command({...instantInput(),id:"rival-a"}))).ok,false);
assert.equal((await transact(clock,command(secondInput()))).reason,"RESOURCE_UNAVAILABLE");
console.log("ST-01 artist CAS and stale revalidation passed");
const expire=await capture(deadline,[{kind:"expire"}]);
const delayed=await capture(deadline,[{kind:"verified-event",eventId:timely.id}]);
await race(financialSQL(expire),financialSQL(delayed),"storm-expiry");
assert.equal(run("SELECT status FROM root_private.reservations WHERE case_id='instant-a';"),"expired");
const eventA=await capture(deadline,[{kind:"verified-event",eventId:timely.id}]);
const eventB=await capture(deadline,[{kind:"verified-event",eventId:timely.id}]);
await race(financialSQL(eventA),financialSQL(eventB),"storm-event-replay");
ok(await transact(deadline,{kind:"verified-event",eventId:timely.id}));
assert.equal(count("payment_receipts"),1);assert.equal(count("payment_collections"),1);
assert.equal(run("SELECT reason FROM root_private.reconciliation_cases WHERE charge_id='storm-charge-a';"),"reconcile-delayed");
assert.equal(count("resource_allocations"),0);
ok(await transact(deadline,command(secondInput())));
const confirmAt=secondEvent.occurredAt;
const confirm=await capture(confirmAt,[{kind:"verified-event",eventId:secondEvent.id}]);
const competingExpiry=await capture(afterDeadline,[{kind:"expire"}]);
await race(financialSQL(confirm),financialSQL(competingExpiry),"storm-confirm");
ok(await transact(afterDeadline,{kind:"expire"}));
assert.equal(run("SELECT status FROM root_private.reservations WHERE case_id='instant-b';"),"confirmed");
assert.equal(count("resource_allocations"),1);
console.log("ST-03/ST-04 expiry-first, confirmation-first, duplicate replay passed");
const before=await r.snapshot(),beforeCount=count("repository_batches");
const noop=await capture(afterDeadline,[{kind:"expire"}]);
assert.throws(()=>run("BEGIN;"+financialSQL(noop)+"SELECT 1/0;COMMIT;"),/division by zero/);
assert.deepEqual(await r.snapshot(),before);assert.equal(count("repository_batches"),beforeCount);
console.log("ST-05 rollback after successful CAS passed");
// Multiple unrelated overdue holds, plus a late financial event. All expire in one transaction.
const slots=availabilityForOffering(baseCatalog,fixedRequest,afterDeadline,query.window,[]);
assert.equal(slots.ok,true);
const free=await r.availableSessions(fixedRequest,afterDeadline,query.window);
assert.equal(free.ok,true);
const far=slots.slots.filter(c=>free.sessions.some(s=>s.start===c.session.start));
assert.ok(far.length>0);
const one={...instantInput(),id:"collateral-a",candidate:far[0],previous:slots.selection};
// Extend fixture time across distinct weeks; keep actual candidate generated by engine.
function futureInput(id,days,at){
 const offset=days*86400000;
 const window={start:new Date(Date.parse(query.window.start)+offset).toISOString(),end:new Date(Date.parse(query.window.end)+offset).toISOString()};
 const x=availabilityForOffering(baseCatalog,fixedRequest,at,window,[]);
 assert.equal(x.ok,true);assert.ok(x.slots.length);
 return {...instantInput(),id,candidate:x.slots[0],previous:x.selection};
}
ok(await transact(afterDeadline,command(one)));
ok(await transact(afterDeadline,command(futureInput("collateral-b",7,afterDeadline))));
// Target was acquired before others expire; delivery after all three holds' deadlines.
ok(await transact(afterDeadline,command(futureInput("collateral-c",14,afterDeadline))));
const sweepAt="2030-01-07T01:31:00.000Z";
ok(await transact(sweepAt,{kind:"verified-event",eventId:collateralEvent.id}));
assert.equal(run("SELECT count(*) FROM root_private.reservations WHERE case_id LIKE 'collateral-%' AND status='expired';"),"3");
assert.equal(run("SELECT count(*) FROM root_private.resource_allocations WHERE case_id LIKE 'collateral-%';"),"0");
assert.equal(run("SELECT count(*) FROM root_private.payment_intents WHERE case_id LIKE 'collateral-%' AND state='expired';"),"3");
assert.equal(run("SELECT reason FROM root_private.reconciliation_cases WHERE charge_id='storm-charge-c';"),"reconcile-delayed");
const recovered=await new PersistentBookingRepository(store,versions).snapshot();
assert.equal(recovered.revision,count("repository_batches"));
assert.equal(recovered.ledger.reservations.length,count("reservations"));
for(const b of recovered.ledger.reservations){
 assert.equal(run("SELECT status||':'||credited_deposit||':'||final_price FROM root_private.reservations WHERE case_id="+lit(b.id)+";"),b.status+":"+b.creditedDeposit.minor+":"+b.finalPrice.minor);
}
assert.equal(recovered.ledger.receipts.length,count("payment_receipts"));
console.log("ST-07 relational/replay consistency and collateral expiry passed");
run("CREATE ROLE storm_customer NOLOGIN INHERIT NOBYPASSRLS; CREATE ROLE storm_unbound NOLOGIN INHERIT NOBYPASSRLS; GRANT root_booking_reader TO storm_customer,storm_unbound;"+
 insert("reader_bindings",["storm_customer",access.customers[0].accountId,"customer",null,access.customers[0].id]));
const as=(role,q)=>run("SET SESSION AUTHORIZATION "+role+";"+q);
assert.equal(as("storm_unbound","SELECT count(case_id) FROM root_private.reservations;"),"0");
assert.equal(as("storm_customer","SET request.jwt.claims TO '{\"role\":\"management\"}'; SELECT count(case_id) FROM root_private.reservations;"),String(recovered.ledger.reservations.length));
for(const q of ["SELECT * FROM root_private.payment_intents;","SELECT * FROM root_private.repository_batches;","SELECT occupied FROM root_private.reservations;","UPDATE root_private.reader_bindings SET role='artist';","SELECT root_private.sync_intent('{}');","SET ROLE storm_unbound;"])assert.throws(()=>as("storm_customer",q),/permission denied/);
assert.equal(run("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='root_private' AND c.relkind='r' AND NOT c.relrowsecurity;"),"0");
console.log("ST-06 restricted role and spoofed claims passed");
// Direct database contention, independent of coarse repository CAS. Synthetic direct rows
// are deliberately added after replay consistency checks, not treated as application bookings.
function copyCase(id,source){
 run("BEGIN; INSERT INTO root_private.booking_cases SELECT "+lit(id)+",artist_id,customer_id,'instant',created_at FROM root_private.booking_cases WHERE id="+lit(source)+";"+
 "INSERT INTO root_private.accepted_terms(case_id,revision,artist_id,customer_id,offering_id,offering_revision,settings_revision,calendar_revision,studio_policy_revision,artist_policy_revision,intake_revision,duration_minutes,price_minor,accepted_at) SELECT "+lit(id)+",revision,artist_id,customer_id,offering_id,offering_revision,settings_revision,calendar_revision,studio_policy_revision,artist_policy_revision,intake_revision,duration_minutes,price_minor,accepted_at FROM root_private.accepted_terms WHERE case_id="+lit(source)+"; COMMIT;");
}
function copyReservation(id,source,start,end){
 const slot=range({start,end});
 return "INSERT INTO root_private.reservations SELECT "+lit(id)+",artist_id,customer_id,'instant',1,terms_revision,NULL,NULL,'confirmed',"+slot+","+slot+",deposit_due,0,final_price,created_at,updated_at FROM root_private.reservations WHERE case_id="+lit(source)+";";
}
for(const [id,source] of [["sql-artist-a","instant-a"],["sql-artist-b","instant-a"],["sql-resource-a","instant-a"],["sql-resource-b","instant-b"]])copyCase(id,source);
const d1="2030-01-09T10:00:00.000Z",d2="2030-01-09T12:00:00.000Z",d3="2030-01-10T10:00:00.000Z",d4="2030-01-10T12:00:00.000Z";
await race(copyReservation("sql-artist-a","instant-a",d1,d2),copyReservation("sql-artist-b","instant-a",d1,d2),"storm-gist",/exclusive_artist_occupation/);
assert.equal(run("SELECT count(*) FROM root_private.reservations WHERE case_id LIKE 'sql-artist-%';"),"1");
run(copyReservation("sql-resource-a","instant-a",d3,d4)+copyReservation("sql-resource-b","instant-b",d3,d4));
const alloc=id=>"INSERT INTO root_private.resource_allocations SELECT case_id,'chair',1,occupied,status FROM root_private.reservations WHERE case_id="+lit(id)+";";
await race(alloc("sql-resource-a"),alloc("sql-resource-b"),"storm-capacity",/RESOURCE_UNAVAILABLE/);
assert.equal(run("SELECT count(*) FROM root_private.resource_allocations WHERE case_id LIKE 'sql-resource-%';"),"1");
console.log("ST-01/ST-02 direct GiST and capacity races passed");

console.log("STORM_INTEGRITY_COMPLETE");
}
if(flag!=="--integrity"){
const ok=x=>assert.equal(x.ok,true,JSON.stringify(x));
const count=t=>Number(run("SELECT count(*) FROM root_private."+t+";"));
// ST-08/09: actual durable engine-created bookings, cumulative 10–500. Separate empty migrated DB.
db="nursery_benchmark";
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
  loads.push((await measure(()=>store.load())).ms);
  const restored=await measure(()=>bench.snapshot());assert.equal(restored.value.ledger.reservations.length,size);restores.push(restored.ms);
 }
 assert.equal(count("reservations"),size);assert.equal(count("repository_batches"),revision);
 const bytes=Number(run("SELECT pg_database_size(current_database());"));
 const journalBytes=Number(run("SELECT coalesce(sum(pg_column_size(commands)),0) FROM root_private.repository_batches;"));
 if(target===null||size===target)console.log("ROOT_NETWORK_PERFORMANCE "+JSON.stringify({bookings:size,sample,sampleCount,batchSize:commands.length,batchMs:batch.ms,singleCheckoutMs:single.ms,load:stats(loads),restore:stats(restores),databaseBytes:bytes,journalBytes,revision}));
 prior=size;
}
console.log("ROOT_NETWORK_STORM_OK");

}
