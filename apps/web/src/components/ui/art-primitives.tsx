import type {ButtonHTMLAttributes,ReactNode} from "react";
export type ArtTone="neutral"|"info"|"success"|"warning"|"danger";
export function ArtPanel({children,tone="surface"}:{children:ReactNode;tone?:"surface"|"raised"}){return <section className="art-panel" data-tone={tone}>{children}</section>;}
export function ArtButton({variant="primary",type="button",...props}:ButtonHTMLAttributes<HTMLButtonElement>&{variant?:"primary"|"secondary"|"outline"|"quiet"}){return <button {...props} type={type} className="art-button" data-variant={variant}/>;}
const signs:Record<ArtTone,string>={neutral:"—",info:"i",success:"✓",warning:"!",danger:"×"};
export function ArtStatus({tone,children}:{tone:ArtTone;children:ReactNode}){return <span className="art-status" data-tone={tone}><span aria-hidden="true">{signs[tone]}</span>{children}</span>;}
export function ArtField({id,label,hint,error,children}:{id:string;label:string;hint?:string;error?:string;children:ReactNode}){return <div className="art-field"><label htmlFor={id}>{label}</label>{children}{hint&&<p className="art-hint" id={id+"-hint"}>{hint}</p>}{error&&<p className="art-error" id={id+"-error"}>{error}</p>}</div>;}
