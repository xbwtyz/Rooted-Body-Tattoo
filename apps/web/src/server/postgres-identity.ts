// HI: PostgreSQL transaction path; no credentials, pool construction or route.
// query returns the single "value" column from each result row. A real pool
// adapter must use bound parameters, one pinned connection and discard on error.
import {isInstant,isId} from "../domain/contracts.ts";
import {TrustedIdentityDirectory} from "../domain/trusted-identity.ts";
import type {IdentitySnapshot} from "../domain/trusted-identity.ts";
import type {IdentityTransactionBackend,LockedIdentityState,PersistentClaim,ClaimConsumption} from "./persistent-identity.ts";
import type {VerifiedIdentitySession} from "./identity-boundary.ts";
if(typeof window!=="undefined")throw Error("SERVER_IDENTITY_ONLY");
export interface IdentitySqlConnection{
 query(sql:string,parameters?:readonly unknown[]):Promise<readonly unknown[]>;
 release(discard:boolean):Promise<void>;
}
export interface IdentitySqlPool{connect():Promise<IdentitySqlConnection>}
const iso=(x:string)=>"to_char("+x+" AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"')";
const locks="LOCK TABLE root_private.identity_revision,root_private.accounts,root_private.account_roles,root_private.artist_profiles,root_private.artist_slugs,root_private.artist_settings,root_private.artist_current,root_private.customers,root_private.booking_cases,root_private.appointment_requests,root_private.reservations,root_private.identity_invitations,root_private.identity_claims,root_private.identity_session_denials,root_private.identity_audit,root_private.identity_resolution_flags IN SHARE ROW EXCLUSIVE MODE";
const snapshotSQL=`SELECT jsonb_build_object(
 'revision',v.revision,'now',${iso("v.clock")},
 'accounts',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'subject',a.auth_subject,'status',a.status,'binding',
 CASE (SELECT role FROM root_private.account_roles WHERE account_id=a.id)
 WHEN 'management' THEN jsonb_build_object('kind','management')
 WHEN 'artist' THEN jsonb_build_object('kind','artist','artistId',(SELECT id FROM root_private.artist_profiles WHERE account_id=a.id))
 WHEN 'customer' THEN jsonb_build_object('kind','customer','customerId',(SELECT id FROM root_private.customers WHERE account_id=a.id))
 ELSE NULL END) ORDER BY a.id),'[]'::jsonb) FROM root_private.accounts a),
 'artists',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.id,'accountId',p.account_id,'status',a.status,'engagement',p.engagement,'displayName',p.display_name,'biography',p.biography,'published',p.published,'bookingMode',s.booking_mode,'publicPricing',s.public_pricing,
 'startingPrice',CASE WHEN s.starting_price IS NULL THEN NULL ELSE jsonb_build_object('currency','USD','minor',s.starting_price) END,
 'deposit',CASE s.deposit_kind WHEN 'amount' THEN jsonb_build_object('kind','amount','amount',jsonb_build_object('currency','USD','minor',s.deposit_amount)) WHEN 'percentage' THEN jsonb_build_object('kind','percentage','basisPoints',s.deposit_basis_points) ELSE NULL END) ORDER BY p.id),'[]'::jsonb)
 FROM root_private.artist_profiles p JOIN root_private.accounts a ON a.id=p.account_id
 LEFT JOIN root_private.artist_current c ON c.artist_id=p.id
 LEFT JOIN root_private.artist_settings s ON s.artist_id=p.id AND s.revision=coalesce(c.settings_revision,CASE WHEN NOT p.published AND (SELECT count(*) FROM root_private.artist_settings z WHERE z.artist_id=p.id)=1 THEN 'identity-initial' END)),
 'customers',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'accountId',account_id,'email',email) ORDER BY id),'[]'::jsonb) FROM root_private.customers),
 'bookings',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',b.id,'artistId',b.artist_id,'customerId',b.customer_id,'mode',b.mode,'status',coalesce(r.status,q.status),'slot',CASE WHEN r.session IS NULL THEN NULL ELSE jsonb_build_object('start',${iso("lower(r.session)")},'end',${iso("upper(r.session)")}) END) ORDER BY b.id),'[]'::jsonb) FROM root_private.booking_cases b LEFT JOIN root_private.reservations r ON r.case_id=b.id LEFT JOIN root_private.appointment_requests q ON q.case_id=b.id),
 'invitations',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'accountId',account_id,'artistId',artist_id,'email',email,'issuedBy',issued_by,'issuedAt',${iso("issued_at")},'expiresAt',${iso("expires_at")},'usedAt',${iso("used_at")},'revokedAt',${iso("revoked_at")}) ORDER BY id),'[]'::jsonb) FROM root_private.identity_invitations),
 'audit',(SELECT coalesce(jsonb_agg(jsonb_build_object('revision',revision,'at',${iso("at")},'actorAccountId',actor_account_id,'targetAccountId',target_account_id,'action',action,'targetId',target_id) ORDER BY revision),'[]'::jsonb) FROM root_private.identity_audit),
 'resolutionFlags',(SELECT coalesce(jsonb_agg(case_id ORDER BY case_id),'[]'::jsonb) FROM root_private.identity_resolution_flags)
 ) AS value FROM root_private.identity_revision v WHERE v.singleton`;
const sessionSQL=`SELECT jsonb_build_object('issuer',$2::text,'sessionId',s.id,'subject',s.user_id,'active',true,'issuedAt',${iso("date_trunc('second',s.created_at)")},'expiresAt',${iso("least(coalesce(s.not_after,$5::timestamptz),$5::timestamptz)")},'revokedAt',NULL) AS value
 FROM auth.sessions s JOIN auth.users u ON u.id=s.user_id
 WHERE s.id=$1::uuid AND s.user_id=$3::uuid AND u.email=$4::text AND u.email_confirmed_at IS NOT NULL AND u.is_anonymous=false
 AND NOT EXISTS(SELECT 1 FROM root_private.identity_session_denials d WHERE d.session_id=s.id)
 FOR SHARE OF s,u`;
const claimSQL=`SELECT jsonb_build_object('id',id,'purpose',purpose,'targetId',coalesce(invitation_id,customer_id),'subject',subject,'sessionId',session_id,'email',email,'issuedAt',${iso("issued_at")},'expiresAt',${iso("expires_at")},'consumedAt',${iso("consumed_at")},'revokedAt',${iso("revoked_at")}) AS value FROM root_private.identity_claims WHERE session_id=$1::uuid ORDER BY id`;
const uuid=(x:unknown):x is string=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const obj=(x:unknown):x is Record<string,unknown>=>typeof x==="object"&&x!==null&&!Array.isArray(x);
function validProof(p:VerifiedIdentitySession|undefined):p is VerifiedIdentitySession{
 return !!p&&uuid(p.sessionId)&&uuid(p.subject)&&p.anonymous===false&&p.emailVerified===true&&p.audience==="authenticated"&&typeof p.email==="string"&&isInstant(p.issuedAt)&&isInstant(p.expiresAt)&&p.issuedAt<p.expiresAt;
}
async function one(c:IdentitySqlConnection,sql:string,parameters:readonly unknown[]=[]):Promise<unknown>{
 const rows=await c.query(sql,parameters);if(rows.length!==1)throw Error("IDENTITY_SQL_CARDINALITY");return rows[0];
}
async function changed(c:IdentitySqlConnection,sql:string,parameters:readonly unknown[]):Promise<void>{
 const count=await one(c,"WITH changed AS ("+sql+" RETURNING 1) SELECT count(*)::int AS value FROM changed",parameters);
 if(count!==1)throw Error("IDENTITY_SQL_CONFLICT");
}
async function inTransaction<T>(pool:IdentitySqlPool,work:(c:IdentitySqlConnection)=>Promise<T>,restricted=false):Promise<T>{
 const c=await pool.connect();let committed=false;
 try{
  await c.query("BEGIN");await c.query("SET LOCAL search_path=pg_catalog");
  if(restricted){if(await one(c,"SELECT to_jsonb(root_private.guardian_lock()) AS value")!==true)throw Error("IDENTITY_LOCK_DENIED");}
  else await c.query(locks);
  const result=await work(c);await c.query("COMMIT");committed=true;return result;
 }catch(e){try{await c.query("ROLLBACK");}catch{/* discard */}throw e;}
 finally{await c.release(!committed);}
}
function target(action:string,id:string,s:IdentitySnapshot):unknown{
 if(id==="studio"&&action.startsWith("studio."))return {kind:"studio"};
 const artist=s.artists.find(a=>a.id===id);
 if(artist&&action.startsWith("artist."))return {kind:"artist",artist};
 const customer=s.customers.find(a=>a.id===id);
 if(customer&&action.startsWith("customer."))return {kind:"customer",customer};
 const booking=s.bookings.find(a=>a.id===id);
 if(booking&&action.startsWith("booking."))return {kind:"booking",booking,artist:s.artists.find(a=>a.id===booking.artistId),customer:s.customers.find(a=>a.id===booking.customerId)};
 return null;
}
async function readSession(c:IdentitySqlConnection,p:VerifiedIdentitySession,restricted=false):Promise<unknown>{
 const sql=restricted?"SELECT root_private.guardian_session($1::uuid,$2::text,$3::uuid,$4::text,$5::timestamptz) AS value":sessionSQL;
 const rows=await c.query(sql,[p.sessionId,p.issuer,p.subject,p.email,p.expiresAt]);return rows.length===1?rows[0]:null;
}
async function persist(c:IdentitySqlConnection,b:IdentitySnapshot,a:IdentitySnapshot,consume:ClaimConsumption|null,p:VerifiedIdentitySession):Promise<boolean>{
 if(a.revision!==b.revision+1||a.now<b.now||a.audit.length!==b.audit.length+1)return false;
 const event=a.audit[a.audit.length-1];
 if(event.revision!==a.revision||event.at!==a.now)return false;
 // The existing domain engine decides transitions; only changed identity fields
 // are written. No calendar, reservation, customer contact or payment mutation.
 for(const account of a.accounts){
  const old=b.accounts.find(x=>x.id===account.id);
  if(!old){
   await changed(c,"INSERT INTO root_private.accounts(id,auth_subject,status) VALUES($1,$2::uuid,$3)",[account.id,account.subject,account.status]);
   await changed(c,"INSERT INTO root_private.account_roles(account_id,role) VALUES($1,$2)",[account.id,account.binding.kind]);
  }else if(old.subject!==account.subject||old.status!==account.status){
   await changed(c,"UPDATE root_private.accounts SET auth_subject=$2::uuid,status=$3 WHERE id=$1 AND auth_subject IS NOT DISTINCT FROM $4::uuid AND status=$5",[account.id,account.subject,account.status,old.subject,old.status]);
  }
 }
 for(const artist of a.artists){
  const old=b.artists.find(x=>x.id===artist.id);
  if(!old){
   if(artist.status!=="invited"||artist.published)throw Error("IDENTITY_ARTIST_PROVISION");
   // Technical private staging slug, not a public booking URL. Preserve the
   // supplied artist settings; no default schedule or current pointer created.
   const slug=await one(c,"SELECT to_jsonb('identity-'||substr(encode(sha256(convert_to($1::text,'UTF8')),'hex'),1,32)) AS value",[artist.id]);
   await changed(c,"INSERT INTO root_private.artist_profiles(id,account_id,engagement,display_name,biography,published) VALUES($1,$2,$3,$4,$5,false)",[artist.id,artist.accountId,artist.engagement,artist.displayName,artist.biography]);
   await changed(c,"INSERT INTO root_private.artist_slugs(slug,artist_id) VALUES($1,$2)",[slug,artist.id]);
   await changed(c,"INSERT INTO root_private.artist_settings(artist_id,revision,booking_mode,public_pricing,starting_price,deposit_kind,deposit_amount,deposit_basis_points,current_slug) VALUES($1,'identity-initial',$2,$3::boolean,$4::bigint,$5,$6::bigint,$7::integer,$8)",[artist.id,artist.bookingMode,artist.publicPricing,artist.startingPrice?.minor??null,artist.deposit?.kind??null,artist.deposit?.kind==="amount"?artist.deposit.amount.minor:null,artist.deposit?.kind==="percentage"?artist.deposit.basisPoints:null,slug]);
  }
 }
 for(const customer of a.customers){
  const old=b.customers.find(x=>x.id===customer.id);
  if(!old)throw Error("IDENTITY_CUSTOMER_MISSING");
  if(old.accountId!==customer.accountId)await changed(c,"UPDATE root_private.customers SET account_id=$2 WHERE id=$1 AND account_id IS NULL",[customer.id,customer.accountId]);
 }
 for(const i of a.invitations){
  const old=b.invitations.find(x=>x.id===i.id);
  if(!old)await changed(c,"INSERT INTO root_private.identity_invitations(id,account_id,artist_id,email,issued_by,issued_at,expires_at,used_at,revoked_at) VALUES($1,$2,$3,$4,$5,$6::timestamptz,$7::timestamptz,$8::timestamptz,$9::timestamptz)",[i.id,i.accountId,i.artistId,i.email,i.issuedBy,i.issuedAt,i.expiresAt,i.usedAt,i.revokedAt]);
  else if(old.usedAt!==i.usedAt||old.revokedAt!==i.revokedAt)await changed(c,"UPDATE root_private.identity_invitations SET used_at=$2::timestamptz,revoked_at=$3::timestamptz WHERE id=$1 AND used_at IS NULL AND revoked_at IS NULL",[i.id,i.usedAt,i.revokedAt]);
 }
 if(consume)await changed(c,"UPDATE root_private.identity_claims SET consumed_at=$2::timestamptz WHERE id=$1 AND session_id=$3::uuid AND subject=$4::uuid AND email=$5 AND consumed_at IS NULL AND revoked_at IS NULL AND issued_at<=$2::timestamptz AND expires_at>$2::timestamptz",[consume.id,consume.at,p.sessionId,p.subject,p.email]);
 for(const flag of a.resolutionFlags)if(!b.resolutionFlags.includes(flag))await changed(c,"INSERT INTO root_private.identity_resolution_flags(case_id,flagged_at) VALUES($1,$2::timestamptz)",[flag,a.now]);
 await changed(c,"INSERT INTO root_private.identity_audit(revision,at,actor_account_id,target_account_id,action,target_id) VALUES($1::bigint,$2::timestamptz,$3,$4,$5,$6)",[event.revision,event.at,event.actorAccountId,event.targetAccountId,event.action,event.targetId]);
 await changed(c,"UPDATE root_private.identity_revision SET revision=$2::bigint,clock=$3::timestamptz WHERE singleton AND revision=$1::bigint AND clock=$4::timestamptz",[b.revision,a.revision,a.now,b.now]);
 const loaded=TrustedIdentityDirectory.restore(await one(c,snapshotSQL),{verify:()=>null}).snapshot();
 if(loaded.revision!==a.revision)throw Error("IDENTITY_POSTCONDITION");
 return true;
}
export class PostgresIdentityBackend implements IdentityTransactionBackend{
 private readonly pool:IdentitySqlPool;
 private readonly restricted:boolean;
 constructor(pool:IdentitySqlPool,restricted=false){this.pool=pool;this.restricted=restricted;}
 async locked<T>(work:(state:LockedIdentityState)=>Promise<T>,p?:VerifiedIdentitySession):Promise<T>{
  if(!validProof(p))throw Error("IDENTITY_SESSION_REQUIRED");
  return inTransaction(this.pool,async c=>{
   const live=await readSession(c,p,this.restricted);
   const rows=await c.query(claimSQL,[p.sessionId]);
   const claims=rows as readonly PersistentClaim[];
   const snapshot=await one(c,snapshotSQL);
   return work({snapshot:async()=>structuredClone(snapshot),currentSession:id=>id===p.sessionId?live:null,
    claims:(purpose,id,session)=>claims.filter(x=>x.purpose===purpose&&x.targetId===id&&x.sessionId===session),
    target,commit:(before,after,consume,session)=>session===p.sessionId&&live!==null?persist(c,before,after,consume,p):Promise.resolve(false)});
  },this.restricted);
 }
}
// Operator-only candidate. Must be invoked with independently verified proof
// and a separately approved exact account/subject/email; never a public route.
// Existing audit schema cannot represent bootstrap; external operator evidence
// is required before any actual activation. No auto-bootstrap on sign-up.
export async function bootstrapIdentity(pool:IdentitySqlPool,approved:Readonly<{accountId:string;subject:string;email:string}>,p:VerifiedIdentitySession,now:string):Promise<boolean>{
 if(!validProof(p)||!isId(approved.accountId)||approved.subject!==p.subject||approved.email!==p.email||!isInstant(now)||now<p.issuedAt||now>=p.expiresAt)return false;
 try{return await inTransaction(pool,async c=>{
  const live=await readSession(c,p);
  if(!obj(live)||!isInstant(live.expiresAt)||now>=live.expiresAt||!isInstant(live.issuedAt)||live.issuedAt>p.issuedAt)return false;
  if(await one(c,"SELECT count(*)::int AS value FROM root_private.accounts")!==0||await one(c,"SELECT count(*)::int AS value FROM root_private.identity_revision")!==0)return false;
  await changed(c,"INSERT INTO root_private.accounts(id,auth_subject,status) VALUES($1,$2::uuid,'active')",[approved.accountId,p.subject]);
  await changed(c,"INSERT INTO root_private.account_roles(account_id,role) VALUES($1,'management')",[approved.accountId]);
  await changed(c,"INSERT INTO root_private.identity_revision(singleton,revision,clock) VALUES(true,0,$1::timestamptz)",[now]);
  TrustedIdentityDirectory.restore(await one(c,snapshotSQL),{verify:()=>null});
  return true;
 });}catch{return false;}
}

// Explicit candidate; never silently fall back to owner privileges.
export class RestrictedPostgresIdentityBackend extends PostgresIdentityBackend{
 constructor(pool:IdentitySqlPool){super(pool,true);}
}
// Separate operator pool, never the ordinary runtime role. A reference binds
// the one-time bootstrap to separately recorded owner approval.
export async function bootstrapGuardianIdentity(pool:IdentitySqlPool,approved:Readonly<{accountId:string;subject:string;email:string;approvalRef:string}>,p:VerifiedIdentitySession,now:string):Promise<boolean>{
 if(!validProof(p)||!isId(approved.accountId)||!isId(approved.approvalRef)||approved.subject!==p.subject||approved.email!==p.email||!isInstant(now)||now<p.issuedAt||now>=p.expiresAt)return false;
 try{return await inTransaction(pool,async c=>await one(c,"SELECT to_jsonb(root_private.guardian_bootstrap($1::text,$2::uuid,$3::text,$4::text,$5::uuid,$6::text,$7::timestamptz,$8::timestamptz,$9::timestamptz)) AS value",[approved.accountId,p.subject,p.email,approved.approvalRef,p.sessionId,p.issuer,p.issuedAt,p.expiresAt,now])===true,true);}catch{return false;}
}

// D-086: restrict static server-owned SQL to the isolated identity gateway.
// No client SQL, dynamic identifiers or parameter interpolation.
function gatewayPool(pool:IdentitySqlPool):IdentitySqlPool{
 return {async connect(){
  const c=await pool.connect();
  return {query:(sql,parameters)=>c.query(sql.replaceAll("root_private.","root_identity_gateway."),parameters),release:discard=>c.release(discard)};
 }};
}
export class GatewayPostgresIdentityBackend extends RestrictedPostgresIdentityBackend{
 constructor(pool:IdentitySqlPool){super(gatewayPool(pool));}
}
export function bootstrapGatewayIdentity(pool:IdentitySqlPool,approved:Readonly<{accountId:string;subject:string;email:string;approvalRef:string}>,p:VerifiedIdentitySession,now:string):Promise<boolean>{
 return bootstrapGuardianIdentity(gatewayPool(pool),approved,p,now);
}
