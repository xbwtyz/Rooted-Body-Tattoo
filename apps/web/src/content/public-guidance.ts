// Public-only content projection. No private records or unapproved advice.
export const topics=["preparation","aftercare","faq","studio"] as const;
export type Topic=typeof topics[number];
export type Section=Readonly<{heading:string;body:string}>;
export type GuidanceSource=Readonly<{slug:Topic;title:string;intro:string;sections:readonly Section[];status:"approved"|"draft";approvedRevision:string|null}>;
export type PublicGuidance=Readonly<{slug:Topic;title:string;intro:string;sections:readonly Section[];status:"placeholder"|"approved"}>;
const placeholders:Record<Topic,{title:string;intro:string;headings:readonly string[]}>={
 preparation:{title:"Tattoo preparation",intro:"A future home for preparation instructions.",headings:["Before your appointment","What to bring","Questions for your artist"]},
 aftercare:{title:"Tattoo aftercare",intro:"Aftercare instructions will appear after studio review.",headings:["Artist-specific instructions","Dressing and healing guidance","When to seek assistance"]},
 faq:{title:"Frequently asked questions",intro:"Common questions and studio policies will appear after approval.",headings:["How do appointments work?","How are deposits and prices determined?","How can I change an appointment?"]},
 studio:{title:"Studio information",intro:"Contact and accessibility information will be confirmed before publication.",headings:["Location and contact","Accessibility and accommodations","Visiting the studio"]},
};
const pending="Awaiting approved studio content. This is a layout placeholder, not instructions or policy.";
const source:readonly GuidanceSource[]=topics.map(slug=>({slug,title:placeholders[slug].title,intro:placeholders[slug].intro,sections:[],status:"draft",approvedRevision:null}));
export function projectGuidance(record:GuidanceSource):PublicGuidance|null{
 if(!topics.includes(record.slug))return null;
 const p=placeholders[record.slug];
 if(record.status!=="approved"||typeof record.approvedRevision!=="string"||!record.approvedRevision.trim()||
 !record.title.trim()||!record.intro.trim()||!record.sections.length||record.sections.some(s=>!s.heading.trim()||!s.body.trim()))
 return {slug:record.slug,title:p.title,intro:p.intro,status:"placeholder",sections:p.headings.map(heading=>({heading,body:pending}))};
 return {slug:record.slug,title:record.title,intro:record.intro,status:"approved",sections:record.sections.map(s=>({heading:s.heading,body:s.body}))};
}
export function listGuidance():PublicGuidance[]{return source.flatMap(r=>{const p=projectGuidance(r);return p?[p]:[];});}
export function findGuidance(slug:string):PublicGuidance|null{return listGuidance().find(p=>p.slug===slug)??null;}
