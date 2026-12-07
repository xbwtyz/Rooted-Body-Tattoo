"use client";
import {useState,useRef,useEffect} from "react";
import {atlas,atlasRoles,atlasPage,atlasTransition} from "../../demo/garden-atlas.ts";
import type {AtlasRole} from "../../demo/garden-atlas.ts";
import {LeafSample} from "./demo-shell";
export function GardenAtlas(){
 const [role,setRole]=useState<AtlasRole>("public");
 const [id,setId]=useState("home");
 const [layout,setLayout]=useState<"responsive"|"compact">("responsive");
 const [history,setHistory]=useState<string[]>([]);
 const heading=useRef<HTMLHeadingElement>(null),focusNext=useRef(false);
 useEffect(()=>{if(focusNext.current){heading.current?.focus();focusNext.current=false;}},[id,role]);
 const page=atlasPage(role,id)??atlas[role][0];
 function navigate(target:string,viaFlow=false){
  if(!(viaFlow?atlasTransition(role,page.id,target):atlasPage(role,target)))return;
  setHistory(old=>[...old,page.id]);if(target===page.id)heading.current?.focus();else focusNext.current=true;setId(target);
 }
 function switchRole(next:AtlasRole){setRole(next);setId(atlas[next][0].id);setHistory([]);}
 function back(){const prev=history.at(-1);if(prev&&atlasPage(role,prev)){if(prev===page.id)heading.current?.focus();else focusNext.current=true;setId(prev);setHistory(old=>old.slice(0,-1));}}
 return <div className="atlas">
  <aside className="atlas-note"><strong>Interactive wireframe · fictional data only</strong><p>Review layout and journeys. Role selection is not a login. No real records or actions. Existing application routes remain unchanged.</p></aside>
  <div className="atlas-controls">
   <label>Review experience<select value={role} onChange={e=>switchRole(e.target.value as AtlasRole)}>{atlasRoles.map(r=><option key={r.id} value={r.id}>{r.label}</option>)}</select></label>
   <label>Layout preview<select value={layout} onChange={e=>setLayout(e.target.value as "responsive"|"compact")}><option value="responsive">Responsive layout</option><option value="compact">Compact mobile layout</option></select></label>
  </div>
  <div className={"atlas-frame "+(layout==="compact"?"atlas-compact":"")} data-testid="atlas-frame">
   <div className="atlas-chrome"><span>Rooted Body Tattoo</span><span>{atlasRoles.find(r=>r.id===role)?.label}</span></div>
   <div className={"atlas-workspace atlas-"+role}>
    <nav className="atlas-nav" aria-label="Wireframe navigation">{atlas[role].map(p=><button key={p.id} type="button" aria-current={p.id===page.id?"page":undefined} onClick={()=>navigate(p.id)}>{p.label}</button>)}</nav>
    <section className="atlas-content" aria-labelledby="atlas-view-heading">
     <div className="atlas-heading"><p className="eyebrow">{page.kicker}</p><h2 id="atlas-view-heading" ref={heading} tabIndex={-1} data-testid="atlas-page-title">{page.title}</h2><p>{page.description}</p></div>
     {role==="public"&&<div className="atlas-art"><LeafSample/><span>Artwork placement · wireframe only</span></div>}
     <div className="atlas-panels">{page.panels.map(p=><article className="atlas-panel" key={p.title}><h3>{p.title}</h3><p>{p.detail}</p><ul>{p.items.map(i=><li key={i}>{i}</li>)}</ul></article>)}</div>
     <div className="atlas-actions"><button type="button" disabled={!history.length} onClick={back}>Back in journey</button>{page.next.map(target=><button type="button" key={target} onClick={()=>navigate(target,true)}>Explore {atlasPage(role,target)?.label}</button>)}</div>
     <p className="atlas-boundary" data-testid="atlas-boundary"><strong>Design boundary:</strong> {page.boundary}</p>
    </section>
   </div>
  </div>
  <p className="atlas-status" aria-live="polite" data-testid="atlas-status">Reviewing {atlasRoles.find(r=>r.id===role)?.label} — {page.label}</p>
 </div>;
}
