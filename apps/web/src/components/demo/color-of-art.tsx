"use client";
import {useState} from "react";
import type {ReactNode} from "react";
import {ArtPanel,ArtButton,ArtStatus,ArtField} from "../ui/art-primitives";
const swatches=[{label:"Obsidian",token:"--art-bg",hex:"#101814"},{label:"Forest",token:"--art-surface",hex:"#1C342B"},{label:"Sage",token:"--art-sage",hex:"#91B6A0"},{label:"Teal",token:"--art-teal",hex:"#8ACCC1"},{label:"Lavender",token:"--art-lavender",hex:"#B4A0D3"},{label:"Moonlight",token:"--art-text",hex:"#E5EAE6"}];
export function ColorOfArt({logo}:{logo:ReactNode}){
 const [choice,setChoice]=useState(""),[checked,setChecked]=useState(false),[attempted,setAttempted]=useState(false),[feedback,setFeedback]=useState("Review the sample controls.");
 const invalid=attempted&&!choice;
 function review(){setAttempted(true);setFeedback(choice?"Sample choice reviewed locally. Nothing submitted.":"Choose a sample option to continue.");}
 function reset(){setChoice("");setChecked(false);setAttempted(false);setFeedback("Review the sample controls.");}
 return <div className="art-system" data-testid="art-system">
  <ArtPanel><p className="art-kicker">Proposed visual direction · internal review</p><h2 className="art-display">Art with roots.</h2><p>Dark botanical surfaces, luminous accents and restrained editorial typography. A visual system for artwork, booking and daily studio tasks.</p><div className="art-actions"><ArtButton onClick={()=>setFeedback("Primary action sample selected.")}>Primary sample</ArtButton><ArtButton variant="secondary" onClick={()=>setFeedback("Secondary action sample selected.")}>Secondary sample</ArtButton><ArtButton variant="outline" onClick={()=>setFeedback("Outline action sample selected.")}>Outline sample</ArtButton><ArtButton variant="quiet" onClick={()=>setFeedback("Quiet action sample selected.")}>Quiet sample</ArtButton><ArtButton disabled>Disabled sample</ArtButton></div></ArtPanel>
  <div className="art-grid">
   <ArtPanel><p className="art-kicker">01 / Palette</p><h2>Color with intention</h2><ul className="art-palette" aria-label="Candidate botanical colors">{swatches.map(s=><li key={s.token}><span className="art-swatch" style={{background:s.hex}} aria-hidden="true"/><strong>{s.label}</strong><code>{s.hex}</code></li>)}</ul><p>Semantic text, control borders and status colors are tested separately from decorative shades.</p></ArtPanel>
   <ArtPanel tone="raised"><p className="art-kicker">02 / Type & rhythm</p><h2>Make room for art.</h2><h3>Considered details.</h3><p>Local serif headings and system sans-serif body text. Comfortable reading width, responsive spacing, no font downloads.</p><div className="art-botanical" aria-hidden="true"><svg viewBox="0 0 160 100" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M80 90Q61 44 87 9M77 66Q44 24 18 36Q41 75 77 66M81 45Q116 7 142 24Q118 62 81 45"/></svg></div></ArtPanel>
   <ArtPanel><p className="art-kicker">03 / Forms</p><h2>Clear choices</h2><p>Fixed fictional options only. Do not enter personal information.</p>
    <ArtField id="art-choice" label="Sample session option" hint="Choose a fictional option for local validation." error={invalid?"A sample option is required.":undefined}><select id="art-choice" value={choice} onChange={e=>{setChoice(e.target.value);setAttempted(false);}} aria-describedby={invalid?"art-choice-hint art-choice-error":"art-choice-hint"} aria-invalid={invalid}><option value="">Choose an option</option><option value="fixed">Sample fixed session</option><option value="custom">Sample custom duration</option></select></ArtField>
    <ArtField id="art-disabled" label="Unavailable sample" hint="Disabled until the relevant policy is approved."><input id="art-disabled" value="Unavailable" disabled readOnly aria-describedby="art-disabled-hint"/></ArtField>
    <label className="art-actions"><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/>Sample preference (not consent)</label>
    <div className="art-actions"><ArtButton onClick={review}>Review sample choice</ArtButton><ArtButton variant="outline" onClick={reset}>Reset sample controls</ArtButton></div>
   </ArtPanel>
   <ArtPanel tone="raised"><p className="art-kicker">04 / Feedback</p><h2>Quiet signals</h2><div className="art-actions"><ArtStatus tone="success">Confirmed sample</ArtStatus><ArtStatus tone="warning">Review required</ArtStatus><ArtStatus tone="danger">Action rejected</ArtStatus><ArtStatus tone="info">Information</ArtStatus><ArtStatus tone="neutral">Not configured</ArtStatus></div><p>Each state has explicit wording and a symbol. No status relies on color alone; these are samples, not booking states.</p><p role="status" aria-live="polite" data-testid="art-feedback" className="art-feedback">{feedback}</p></ArtPanel>
   <ArtPanel><p className="art-kicker">05 / Identity</p><h2>Original signature</h2><div className="art-logo">{logo}<p>Original supplied logo on a localized lavender plate. No redraw, recolor or asset replacement.</p></div></ArtPanel>
   <ArtPanel><p className="art-kicker">06 / Boundaries</p><h2>Beauty serves clarity.</h2><p>Artwork first. Clear tasks and visible focus. No actual booking, payment, login, messages or external font service. Final palette and layout require owner review.</p></ArtPanel>
  </div>
 </div>;
}
