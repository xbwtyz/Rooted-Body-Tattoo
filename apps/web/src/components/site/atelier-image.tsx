import {atelierAssets} from "../../content/atelier-assets";
import type {AtelierKey} from "../../content/atelier-assets";
import {approvedAtelier} from "../../content/atelier-status";
export function AtelierImage({asset,className="",eager=false}:{asset:AtelierKey;className?:string;eager?:boolean}){
 const src=approvedAtelier(asset);
 if(!src)return null;
 const a=atelierAssets[asset];
 const mobile=asset==="hero"?approvedAtelier("hero-small"):null;
 return <img src={src} srcSet={mobile?mobile+" 768w, "+src+" 1672w":undefined} sizes={mobile?"(max-width: 767px) calc(100vw - 32px), (max-width: 1280px) 40vw, 510px":undefined} width={a.width} height={a.height} alt="" aria-hidden="true" decoding="async" loading={eager?"eager":"lazy"} fetchPriority={eager?"high":undefined} className={"atelier-image "+className} data-atelier={asset}/>;
}
export function AtelierDivider(){return <div className="atelier-divider" aria-hidden="true"><AtelierImage asset="texture" className="atelier-texture"/><AtelierImage asset="divider" className="atelier-flourish"/></div>;}
