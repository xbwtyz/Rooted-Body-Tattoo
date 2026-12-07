// Disposable CI integration only. No URLs, secrets, external DB or shell interpolation.
import {execFileSync} from "node:child_process";
import assert from "node:assert/strict";
import {PersistentBookingRepository} from "../../apps/web/src/domain/root-network.ts";
import {catalog,guestRecord,fixedRequest} from "../fixtures/offerings.ts";
import {intakeConfig} from "../fixtures/requests.ts";
import {clock,deadline,instantInput,acceptedRequest} from "../fixtures/reservations.ts";
import {access,account,policies,resources,command,secondInput,approvalCommand} from "../fixtures/bloom.ts";
const docker=(args,opts={})=>execFileSync("docker",args,{encoding:"utf8",timeout:20000,...opts}).trim();
assert.equal(docker(["inspect","-f","{{.HostConfig.NetworkMode}}","nursery-db"]),"none");
assert.equal(docker(["inspect","-f","{{len .HostConfig.PortBindings}}","nursery-db"]),"0");
function run(sql){return docker(["exec","-i","nursery-db","psql","-X","-qAt","-v","ON_ERROR_STOP=1","-U","postgres","-h","127.0.0.1","-d","postgres"],{input:sql});}
const lit=v=>v===null||v===undefined?"NULL":typeof v==="number"||typeof v==="boolean"?String(v):"'"+String(v).replaceAll("'","''")+"'";
const json=v=>"convert_from(decode('"+Buffer.from(JSON.stringify(v)).toString("hex")+"','hex'),'UTF8')::jsonb";
const range=r=>"tstzrange("+lit(r.start)+","+lit(r.end)+",'[)')";
const insert=(table,values,columns="")=>"INSERT INTO root_private."+table+(columns?"("+columns+")":"")+" VALUES("+values.map(lit).join(",")+");";
const approval=acceptedRequest();
const seed={catalog,intakeConfigs:[intakeConfig,{...intakeConfig,artistId:guestRecord.artist.id}],requests:[approval],occupancy:[],now:clock,access,policies,resources};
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
for(const c of access.customers){
 if(c.accountId)statements.push(insert("accounts",[c.accountId,null,"active"]),insert("account_roles",[c.accountId,"customer"]));
 statements.push(insert("customers",[c.id,c.accountId,"Synthetic customer",c.email],"id,account_id,name,email"));
}
for(const r of resources.resources)statements.push(insert("resources",[r.id,r.capacity],"id,capacity"));
for(const r of resources.rules)for(const n of r.needs)statements.push(insert("offering_resource_needs",[r.offeringId,n.resourceId,n.units]));
const q=approval,o=q.offer,s=o.selection;
statements.push(insert("booking_cases",[q.id,q.artistId,q.customerId,"approval",q.createdAt]),
 insert("appointment_requests",[q.id,q.artistId,q.customerId,q.revision,q.status,q.selection.offeringId,q.selection.offeringRevision,q.selection.artistRevision,q.selection.calendarRevision,q.intake.revision,q.selection.duration.minutes,q.createdAt,q.updatedAt],"case_id,artist_id,customer_id,revision,status,offering_id,offering_revision,settings_revision,calendar_revision,intake_revision,duration_minutes,created_at,updated_at"));
statements.push("INSERT INTO root_private.request_offers(case_id,offer_id,artist_id,customer_id,request_revision,offering_id,offering_revision,settings_revision,calendar_revision,session,occupied,duration_minutes,price_minor,issued_at,expires_at) VALUES ("+
 [q.id,o.id,q.artistId,q.customerId,q.revision,s.offeringId,s.offeringRevision,s.artistRevision,s.calendarRevision].map(lit).join(",")+","+range(o.candidate.session)+","+range(o.candidate.occupied)+","+[s.duration.minutes,o.price.minor,o.issuedAt,o.expiresAt].map(lit).join(",")+");",
 insert("offer_acceptances",[q.id,o.id,q.artistId,q.customerId,o.issuedAt,o.expiresAt,o.acceptedAt]));
statements.push("INSERT INTO root_private.repository_state(clock,seed) VALUES("+lit(clock)+","+json(seed)+");","COMMIT;");
run(statements.join("\n"));
const store={
 async load(){return JSON.parse(run("SELECT jsonb_build_object('seed',seed,'revision',revision,'batches',coalesce((SELECT jsonb_agg(jsonb_build_object('at',to_char(at AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"'),'commands',commands) ORDER BY revision) FROM root_private.repository_batches),'[]'::jsonb)) FROM root_private.repository_state;"));},
 async commit(c){return run("SELECT root_private.commit_booking_batch("+[lit(c.expected),lit(c.at),json(c.commands),json(c.add),json(c.expire)].join(",")+");")==="t";}
};
const r=new PersistentBookingRepository(store,versions);
const ok=x=>assert.equal(x.ok,true,JSON.stringify(x));
const count=(table)=>Number(run("SELECT count(*) FROM root_private."+table+";"));
ok(await r.transact(0,clock,[command()]));
assert.equal(count("reservations"),1);assert.equal(count("resource_allocations"),1);assert.equal(count("checkout_attempts"),1);
const reopened=new PersistentBookingRepository(store,versions);
assert.deepEqual(await reopened.snapshot(),await r.snapshot());
assert.equal((await reopened.transact(0,clock,[command(secondInput())])).reason,"STALE_REPOSITORY");
assert.equal((await reopened.transact(1,clock,[command(secondInput())])).reason,"RESOURCE_UNAVAILABLE");
assert.equal((await reopened.transact(1,clock,[{kind:"verified-event"}])).reason,"PERSISTENCE_SCOPE_PENDING");
assert.equal(count("repository_batches"),1);
// A second connection's stale compare-and-swap is rejected at the database, not just in the engine.
assert.equal(await store.commit({expected:0,at:clock,commands:[{kind:"expire"}],add:[],expire:[]}),false);
// Database-level exclusivity: duplicate active occupied interval with another case, bypassing engine.
const reservationCopy="INSERT INTO root_private.booking_cases SELECT 'conflict',artist_id,customer_id,'instant',created_at FROM root_private.booking_cases WHERE id='instant-a';"+
 "INSERT INTO root_private.accepted_terms(case_id,revision,artist_id,customer_id,offering_id,offering_revision,settings_revision,calendar_revision,studio_policy_revision,artist_policy_revision,intake_revision,duration_minutes,price_minor,accepted_at) SELECT 'conflict',revision,artist_id,customer_id,offering_id,offering_revision,settings_revision,calendar_revision,studio_policy_revision,artist_policy_revision,intake_revision,duration_minutes,price_minor,accepted_at FROM root_private.accepted_terms WHERE case_id='instant-a';"+
 "INSERT INTO root_private.reservations SELECT 'conflict',artist_id,customer_id,mode,revision,terms_revision,offer_id,request_revision,status,session,occupied,deposit_due,credited_deposit,final_price,created_at,updated_at FROM root_private.reservations WHERE case_id='instant-a';";
assert.throws(()=>run("BEGIN;"+reservationCopy+"COMMIT;"),/exclusive_artist_occupation/);
assert.equal(count("reservations"),1);
// Force a real database error after CAS and prove the state/journal roll back.
await assert.rejects(()=>store.commit({expected:1,at:clock,commands:[{kind:"expire"}],add:[],expire:["instant-a"]}),/Invalid expiry/);
assert.equal((await reopened.snapshot()).revision,1);assert.equal(count("repository_batches"),1);
ok(await reopened.transact(1,deadline,[command(secondInput())]));
assert.equal(run("SELECT status FROM root_private.reservations WHERE case_id='instant-a';"),"expired");
assert.equal(count("reservations"),2);assert.equal(count("resource_allocations"),1);
assert.equal(run("SELECT state FROM root_private.checkout_attempts WHERE case_id='instant-a';"),"expired");
const later="2030-01-07T01:01:00.000Z";
ok(await reopened.transact(2,later,[{kind:"expire"}]));
assert.equal(count("resource_allocations"),0);
ok(await reopened.transact(3,later,[approvalCommand(approval)]));
assert.equal(run("SELECT mode FROM root_private.reservations WHERE case_id="+lit(approval.id)+";"),"approval");
assert.equal(count("repository_batches"),4);
assert.equal((await new PersistentBookingRepository(store,versions).snapshot()).ledger.reservations.length,3);
// D-080: mutate the caller-owned batch while the store load is suspended.
 // The original admitted command must be the one persisted and replayed.
let release;
const gate=new Promise(resolve=>{release=resolve;});
const delayedStore={...store,async load(){await gate;return store.load();}};
const delayed=new PersistentBookingRepository(delayedStore,versions);
const mutable=[{kind:"expire"}];
const pending=delayed.transact(4,later,mutable);
mutable[0].kind="verified-event";
release();
ok(await pending);
assert.equal(count("repository_batches"),5);
assert.equal(run("SELECT commands->0->>'kind' FROM root_private.repository_batches WHERE revision=5;"),"expire");
const restored=new PersistentBookingRepository(store,versions);
assert.equal((await restored.snapshot()).revision,5);
assert.equal((await restored.snapshot()).ledger.reservations.length,3);
console.log("DURABLE_COMMAND_ADMISSION_OK");
console.log("ROOT_NETWORK_TRANSACTIONS_OK"); 
