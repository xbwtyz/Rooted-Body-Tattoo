// Disposable CI integration only. No URLs, secrets, external DB or shell interpolation.
import {execFileSync} from "node:child_process";
import assert from "node:assert/strict";
import {PersistentBookingRepository} from "../../apps/web/src/domain/root-network.ts";
import {catalog,guestRecord,fixedRequest} from "../fixtures/offerings.ts";
import {intakeConfig} from "../fixtures/requests.ts";
import {clock,deadline,instantInput,acceptedRequest} from "../fixtures/reservations.ts";
import {access,account,policies,resources,command,secondInput,approvalCommand} from "../fixtures/bloom.ts";
import {event,failed,t1,t2,t3,secondSelection,otherActor,usd} from "../fixtures/bloom.ts";
import {artistA,manager} from "../fixtures/studio.ts";
import {availabilityForOffering} from "../../apps/web/src/domain/offerings.ts";
import {query} from "../fixtures/calendar.ts";
const docker=(args,opts={})=>execFileSync("docker",args,{encoding:"utf8",timeout:20000,...opts}).trim();
assert.equal(docker(["inspect","-f","{{.HostConfig.NetworkMode}}","nursery-db"]),"none");
assert.equal(docker(["inspect","-f","{{len .HostConfig.PortBindings}}","nursery-db"]),"0");
function run(sql){return docker(["exec","-i","nursery-db","psql","-X","-qAt","-v","ON_ERROR_STOP=1","-U","postgres","-h","127.0.0.1","-d","nursery_finance"],{input:sql});}
const lit=v=>v===null||v===undefined?"NULL":typeof v==="number"||typeof v==="boolean"?String(v):"'"+String(v).replaceAll("'","''")+"'";
const json=v=>"convert_from(decode('"+Buffer.from(JSON.stringify(v)).toString("hex")+"','hex'),'UTF8')::jsonb";
const range=r=>"tstzrange("+lit(r.start)+","+lit(r.end)+",'[)')";
const insert=(table,values,columns="")=>"INSERT INTO root_private."+table+(columns?"("+columns+")":"")+" VALUES("+values.map(lit).join(",")+");";
const approval=acceptedRequest();
const lateAt="2030-01-07T01:10:00.000Z";
const success=event({id:"success-two",attempt:2,occurredAt:t3,chargeId:"charge-two"});
const late=event({id:"late-second",bookingId:"instant-b",intentId:"instant-b",occurredAt:lateAt,chargeId:"late-charge"});
const seed={verifiedEvents:[failed(),success,{...success,id:"duplicate-two"},late],catalog,intakeConfigs:[intakeConfig,{...intakeConfig,artistId:guestRecord.artist.id}],requests:[approval],occupancy:[],now:clock,access,policies,resources};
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
 async commit(){throw new Error("Legacy writer disabled in finance witness");},
 async commitFinancial(c){return run("SELECT root_private.commit_financial_batch("+[lit(c.expected),lit(c.at),json(c.commands),json(c.add),json(c.expire),json(c.updates),json(c.receipts)].join(",")+");")==="t";}
};
const r=new PersistentBookingRepository(store,versions);
const ok=x=>assert.equal(x.ok,true,JSON.stringify(x));
const count=t=>Number(run("SELECT count(*) FROM root_private."+t+";"));
const transact=async(now,cmd)=>{const before=await r.snapshot();return r.transact(before.revision,now,[cmd]);};
ok(await transact(clock,command()));
assert.equal(count("payment_intents"),1);assert.equal(count("payment_attempts"),1);
ok(await transact(t1,{kind:"verified-event",eventId:"bloom-event"}));
assert.equal(run("SELECT state FROM root_private.payment_intents WHERE case_id='instant-a';"),"failed");
ok(await transact(t1,{kind:"retry",bookingId:"instant-a",actor:account}));
assert.equal(count("payment_attempts"),2);
assert.equal(run("SELECT hold_end=held_at+interval '30 minutes' FROM root_private.payment_intents i JOIN root_private.checkout_attempts h USING(case_id,generation) WHERE i.case_id='instant-a';"),"t");
ok(await transact(t3,{kind:"verified-event",eventId:success.id}));
assert.equal(run("SELECT status||':'||credited_deposit FROM root_private.reservations WHERE case_id='instant-a';"),"confirmed:2700");
assert.equal(run("SELECT status FROM root_private.resource_allocations WHERE case_id='instant-a';"),"confirmed");
assert.equal(run("SELECT state FROM root_private.checkout_attempts WHERE case_id='instant-a';"),"converted");
ok(await transact(t3,{kind:"verified-event",eventId:success.id}));
assert.equal(count("payment_receipts"),2);assert.equal(count("payment_collections"),1);
ok(await transact(t3,{kind:"verified-event",eventId:"duplicate-two"}));
assert.equal(count("payment_receipts"),3);assert.equal(count("payment_collections"),1);
assert.equal(run("SELECT disposition FROM root_private.payment_receipts WHERE event_id='duplicate-two';"),"duplicate-charge");
assert.equal((await transact(t3,{kind:"waive",bookingId:"instant-a",principal:manager,reason:"Fixture"})).ok,false);
ok(await transact(t3,{kind:"propose-price",bookingId:"instant-a",principal:artistA,proposal:{id:"new-price",price:usd(19000)}}));
assert.equal(run("SELECT final_price FROM root_private.reservations WHERE case_id='instant-a';"),"18000");
assert.equal((await transact(t3,{kind:"accept-price",bookingId:"instant-a",actor:otherActor,acceptance:{id:"new-price",price:usd(19000)}})).ok,false);
ok(await transact(t3,{kind:"accept-price",bookingId:"instant-a",actor:account,acceptance:{id:"new-price",price:usd(19000)}}));
assert.equal(run("SELECT final_price FROM root_private.reservations WHERE case_id='instant-a';"),"19000");
assert.equal(count("price_proposals"),1);assert.equal(count("price_acceptances"),1);
// Choose a non-overlapping slot for the other artist using the qualified availability projection.
const available=await r.availableSessions(secondSelection,t3,query.window);
assert.equal(available.ok,true);assert.ok(available.sessions.length>0);
const candidates=availabilityForOffering(catalog,secondSelection,t3,query.window,[]);
assert.equal(candidates.ok,true);
const chosen=candidates.slots.find(c=>c.session.start===available.sessions.at(-1).start);
assert.ok(chosen);
const input={...secondInput(),candidate:chosen,previous:candidates.selection};
ok(await transact(t3,command(input)));
ok(await transact(lateAt,{kind:"verified-event",eventId:late.id}));
assert.equal(run("SELECT status FROM root_private.reservations WHERE case_id='instant-b';"),"expired");
assert.equal(run("SELECT reason FROM root_private.reconciliation_cases WHERE charge_id='late-charge';"),"reconcile-late");
assert.equal(run("SELECT count(*) FROM root_private.resource_allocations WHERE case_id='instant-b';"),"0");
ok(await transact(lateAt,command({...input,id:"waiver-a"})));
ok(await transact(lateAt,{kind:"waive",bookingId:"waiver-a",principal:manager,reason:"Synthetic owner waiver"}));
assert.equal(count("deposit_waivers"),1);
assert.equal(run("SELECT status||':'||credited_deposit FROM root_private.reservations WHERE case_id='waiver-a';"),"confirmed:0");
assert.equal(count("payment_collections"),2);
assert.deepEqual(await new PersistentBookingRepository(store,versions).snapshot(),await r.snapshot());
assert.throws(()=>run("UPDATE root_private.payment_receipts SET amount=1 WHERE event_id='success-two';"),/Immutable historical record/);
assert.throws(()=>run("DELETE FROM root_private.price_acceptances;"),/Immutable historical record/);
// Real restricted SQL roles; no login credentials and no provider session assumptions.
run("CREATE ROLE nursery_client_a NOLOGIN INHERIT NOBYPASSRLS; CREATE ROLE nursery_client_other NOLOGIN INHERIT NOBYPASSRLS; CREATE ROLE nursery_artist_a NOLOGIN INHERIT NOBYPASSRLS; GRANT root_booking_reader TO nursery_client_a,nursery_client_other,nursery_artist_a;"+
 insert("reader_bindings",["nursery_client_a",access.customers[0].accountId,"customer",null,access.customers[0].id])+
 insert("reader_bindings",["nursery_client_other",access.customers[2].accountId,"customer",null,access.customers[2].id])+
 insert("reader_bindings",["nursery_artist_a",catalog[0].artist.accountId,"artist",catalog[0].artist.id,null]));
const as=(role,statement)=>run("SET SESSION AUTHORIZATION "+role+";"+statement);
assert.equal(as("nursery_client_a","SELECT count(case_id) FROM root_private.reservations;"),"3");
assert.equal(as("nursery_client_other","SELECT count(case_id) FROM root_private.reservations;"),"0");
assert.equal(as("nursery_artist_a","SELECT count(case_id) FROM root_private.reservations;"),"1");
assert.throws(()=>as("nursery_client_a","SELECT * FROM root_private.payment_receipts;"),/permission denied/);
assert.throws(()=>as("nursery_client_a","SELECT * FROM root_private.repository_state;"),/permission denied/);
assert.throws(()=>as("nursery_client_a","SELECT * FROM root_private.intake_answers;"),/permission denied/);
assert.throws(()=>as("nursery_artist_a","UPDATE root_private.reservations SET status='confirmed';"),/permission denied/);
assert.throws(()=>as("nursery_client_a","SELECT root_private.commit_financial_batch(0,now(),'[]','[]','[]','[]','[]');"),/permission denied/);
assert.throws(()=>as("nursery_client_other","SET ROLE nursery_client_a;"),/permission denied/); 
run("UPDATE root_private.accounts SET status='deactivated' WHERE id="+lit(access.customers[0].accountId)+";");
assert.equal(as("nursery_client_a","SELECT count(case_id) FROM root_private.reservations;"),"0");
assert.equal(count("reservations"),3);
console.log("ROOT_NETWORK_FINANCE_SECURITY_OK");
