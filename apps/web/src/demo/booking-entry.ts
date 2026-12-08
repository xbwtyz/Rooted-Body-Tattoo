// Fictional choices only; not actual artist preferences, availability or booking state.
export type DemoMode="instant"|"approval";
export type DemoSession="defined"|"estimated";
export type DemoChoice=Readonly<{artistSlug:string|null;mode:DemoMode|null;session:DemoSession|null}>;
export const emptyChoice:DemoChoice={artistSlug:null,mode:null,session:null};
export type DemoAction={type:"artist";slug:string}|{type:"mode";mode:DemoMode}|{type:"session";session:DemoSession}|{type:"reset"};
export function updateChoice(choice:DemoChoice,action:DemoAction,allowed:readonly string[]):DemoChoice{
 switch(action.type){
 case "reset":return {...emptyChoice};
 case "artist":return allowed.includes(action.slug)?{artistSlug:action.slug,mode:null,session:null}:choice;
 case "mode":return choice.artistSlug&&allowed.includes(choice.artistSlug)&&(action.mode==="instant"||action.mode==="approval")?{...choice,mode:action.mode,session:null}:choice;
 case "session":return choice.artistSlug&&allowed.includes(choice.artistSlug)&&choice.mode&&(action.session==="defined"||action.session==="estimated")?{...choice,session:action.session}:choice;
 default:return choice;
 }
}
// URL selection is an advisory fixture choice, never proof of artist availability.
export function choiceFromQuery(query:string,allowed:readonly string[]):DemoChoice{
 const values=new URLSearchParams(query).getAll("artist");
 return values.length===1?updateChoice(emptyChoice,{type:"artist",slug:values[0]},allowed):emptyChoice;
}
export function describeChoice(choice:DemoChoice):readonly string[]{
 if(!choice.artistSlug||!choice.mode||!choice.session)return [];
 const session=choice.session==="defined"?"Artist-defined duration and price":"Client-selected duration and estimated price";
 return choice.mode==="approval"?[session,"Artist reviews the request","Deposit after artist approval, if required","30-minute payment hold during checkout; exact timing rules pending","Confirmation only after authoritative conditions are met"]:
 [session,"Check artist-enabled offering and availability","30-minute payment hold during checkout, if required","Confirmation only after authoritative conditions are met"];
}
