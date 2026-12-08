// D-094 shared gated UI and role routing. No fictional preview authority.
if(typeof window!=="undefined")throw Error("SERVER_IDENTITY_ONLY");
type Handler=(request:Request)=>Promise<Response>;
const roles=["management","artist","customer"] as const;
type Role=typeof roles[number];
const headers={"Cache-Control":"private, no-store","Pragma":"no-cache","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex, nofollow","Content-Security-Policy":"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"};
export function inactiveGate(){return new Response("Not found",{status:404,headers});}
type Env=Readonly<Record<string,string|undefined>>;
type Denial="PLATFORM"|"ENVIRONMENT"|"TARGET"|"AUTH_MODE"|"ACTIVATION"|"PROBE_MODE"|"PROJECT"|"GIT_PROVIDER"|"GIT_OWNER"|"GIT_REPO"|"GIT_BRANCH"|"APPROVED_SHA"|"COMMIT_SHA"|"DEPLOYMENT_ID"|"DEPLOYMENT_URL"|"MIXED_ORIGINS"|"EXPLICIT_ORIGINS"|"ORIGIN_MODE";
type OriginDecision=Readonly<{ok:true;origin:string}|{ok:false;reason:Denial}>;
const denied=(reason:Denial):OriginDecision=>({ok:false,reason});
// Fixed diagnostic identifiers only. No raw environment values leave this guard.
export function gateOriginDecision(env:Env):OriginDecision{
 if(env.VERCEL!=="1")return denied("PLATFORM");
 if(env.VERCEL_ENV!=="preview")return denied("ENVIRONMENT");
 if(env.VERCEL_TARGET_ENV!=="preview")return denied("TARGET");
 if(env.ROOTED_AUTH_MODE!=="dev-approved")return denied("AUTH_MODE");
 if(env.ROOTED_AUTH_ACTIVATION!=="approved-dev-preview")return denied("ACTIVATION");
 if(env.ROOTED_PREFLIGHT_MODE!==undefined)return denied("PROBE_MODE");
 if(env.VERCEL_PROJECT_ID!=="prj_1toQGGfAOG1BC2k3Vof1MPAABRuM")return denied("PROJECT");
 if(env.VERCEL_GIT_PROVIDER!=="github")return denied("GIT_PROVIDER");
 if(env.VERCEL_GIT_REPO_OWNER?.toLowerCase()!=="xbwtyz")return denied("GIT_OWNER");
 if(env.VERCEL_GIT_REPO_SLUG?.toLowerCase()!=="rooted-body-tattoo")return denied("GIT_REPO");
 if(env.VERCEL_GIT_COMMIT_REF!=="feature/studio-foundation")return denied("GIT_BRANCH");
 const sha=env.ROOTED_AUTH_APPROVED_SHA,id=env.VERCEL_DEPLOYMENT_ID,host=env.VERCEL_URL;
 if(!sha||! /^[0-9a-f]{40}$/.test(sha))return denied("APPROVED_SHA");
 if(sha!==env.VERCEL_GIT_COMMIT_SHA)return denied("COMMIT_SHA");
 if(!id||! /^dpl_[A-Za-z0-9]+$/.test(id))return denied("DEPLOYMENT_ID");
 if(!host||! /^rooted-body-tattoo-[a-z0-9]{9}-xbwtyzs-projects\.vercel\.app$/.test(host))return denied("DEPLOYMENT_URL");
 const origin="https://"+host;
 if(env.ROOTED_AUTH_ORIGIN_MODE==="deployment-bound"){
  if(env.ROOTED_SITE_ORIGIN!==undefined||env.ROOTED_AUTH_APPROVED_ORIGIN!==undefined)return denied("MIXED_ORIGINS");
 }else if(env.ROOTED_AUTH_ORIGIN_MODE===undefined){
  if(env.ROOTED_SITE_ORIGIN!==origin||env.ROOTED_AUTH_APPROVED_ORIGIN!==origin)return denied("EXPLICIT_ORIGINS");
 }else return denied("ORIGIN_MODE");
 return {ok:true,origin};
}
export function approvedGateOrigin(env:Env):string|null{
 const result=gateOriginDecision(env);return result.ok?result.origin:null;
}
export function gateRequestDenial(req:Request,origin:string):"REQUEST_URL"|"HOST"|"FORWARDED_HOST"|"FORWARDED_PROTO"|"FORWARDED_PORT"|null{
 try{
  const u=new URL(req.url),site=new URL(origin);
  if(u.origin!==origin)return "REQUEST_URL";
  if(req.headers.get("host")!==site.host)return "HOST";
  const forwarded=req.headers.get("x-forwarded-host"),proto=req.headers.get("x-forwarded-proto"),port=req.headers.get("x-forwarded-port");
  if(forwarded!==null&&forwarded!==site.host)return "FORWARDED_HOST";
  if(proto!==null&&proto!=="https")return "FORWARDED_PROTO";
  if(port!==null&&port!=="443")return "FORWARDED_PORT";
  return null;
 }catch{return "REQUEST_URL";}
}
export function approvedGateRequest(req:Request,origin:string):boolean{
 return gateRequestDenial(req,origin)===null;
}
const css=":root{color-scheme:dark;font-family:system-ui,sans-serif;background:#142820;color:#f1f4ed}body{margin:0;padding:clamp(16px,5vw,64px)}main{max-width:34rem;margin:auto;background:#1d392f;padding:clamp(20px,5vw,44px);border:1px solid #739b88;border-radius:18px}h1{font-family:Georgia,serif;font-size:2.2rem}label,input,button{display:block;width:100%;box-sizing:border-box}label{margin:1rem 0 .4rem}input,button{font:inherit;padding:12px;min-height:48px;border-radius:8px}input{background:#10261e;color:#fff;border:1px solid #accbb8}button{margin-top:16px;background:#c6dfad;color:#10261e;border:0;font-weight:650;cursor:pointer}button:disabled{opacity:.6}a{color:#d3c9fc}a:focus-visible,input:focus-visible,button:focus-visible{outline:3px solid #d3c9fc;outline-offset:4px}p{line-height:1.6}";
const js="const form=document.querySelector('#login-form');const status=document.querySelector('#auth-status');if(form)form.addEventListener('submit',async e=>{e.preventDefault();const button=form.querySelector('button');button.disabled=true;status.textContent='Requesting sign-in link…';try{const response=await fetch('/auth/begin',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:form.elements.email.value}),cache:'no-store'});status.textContent=response.status===429?'Please wait before trying again.':response.ok?'If your account is eligible, check your email.':'Unable to request sign-in. Try again.';}catch{status.textContent='Unable to request sign-in. Try again.';}finally{button.disabled=false;}});const logout=document.querySelector('#logout');if(logout)logout.addEventListener('click',async()=>{logout.disabled=true;try{const response=await fetch('/auth/logout',{method:'POST',cache:'no-store'});if(response.ok){location.replace('/auth/login');return;}status.textContent='Unable to sign out. Try again.';}catch{status.textContent='Unable to sign out. Try again.';}finally{logout.disabled=false;}});";
const shell=(title:string,content:string,status=200)=>new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>'+title+' | Rooted Body Tattoo</title><link rel="stylesheet" href="/auth/style.css"><script src="/auth/client.js" defer></script></head><body><main><p>Rooted Body Tattoo · Development access</p>'+content+'</main></body></html>',{status,headers:{...headers,"Content-Type":"text/html; charset=utf-8"}});
const deny=(status:number)=>shell("Access unavailable",'<h1>Access unavailable</h1><p>This account cannot open the requested page.</p><a href="/auth/login">Return to sign in</a>',status);
const redirect=(path:string)=>new Response(null,{status:303,headers:{...headers,Location:path}});
const roleTitle:Record<Role,string>={management:"Management",artist:"Artist",customer:"Customer"};
export function createOpenGate(origin:string,auth:Handler):Handler{
 return async req=>{
  const url=new URL(req.url);if(url.origin!==origin)return inactiveGate();
  const path=url.pathname;
  if(["/auth/begin","/auth/callback","/auth/session","/auth/logout"].includes(path))return auth(req);
  if(req.method!=="GET"||url.search)return inactiveGate();
  if(path==="/auth/style.css")return new Response(css,{headers:{...headers,"Content-Type":"text/css; charset=utf-8"}});
  if(path==="/auth/client.js")return new Response(js,{headers:{...headers,"Content-Type":"text/javascript; charset=utf-8"}});
  if(path==="/auth/login")return shell("Sign in",'<h1>Sign in</h1><p>Use the email address associated with your studio account. Booking as a guest remains available separately.</p><form id="login-form" method="post" action="/auth/begin"><label for="email">Email address</label><input id="email" name="email" type="email" autocomplete="email" maxlength="254" required><button type="submit">Send sign-in link</button></form><p id="auth-status" role="status" aria-live="polite"></p><noscript>JavaScript is required to request a sign-in link.</noscript>');
  const requested=roles.find(r=>path==="/auth/portal/"+r);
  if(path!=="/auth/landing"&&!requested)return inactiveGate();
  const session=await auth(new Request(origin+"/auth/session",{headers:req.headers}));
  if(!session.ok)return deny(session.status===401?401:403);
  const body:unknown=await session.json();
  const role=typeof body==="object"&&body!==null&&"role" in body?roles.find(r=>r===body.role):undefined;
  if(!role)return deny(403);
  if(path==="/auth/landing")return redirect("/auth/portal/"+role);
  if(requested!==role)return deny(403);
  return shell(roleTitle[role]+" portal",'<h1>'+roleTitle[role]+' portal</h1><p>Your account has been verified. Studio operations are not activated in this preview.</p><button type="button" id="logout">Sign out</button><p id="auth-status" role="status" aria-live="polite"></p>');
 };
}
