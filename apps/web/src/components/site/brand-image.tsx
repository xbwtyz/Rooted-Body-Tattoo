import {approvedAsset} from "../../content/asset-status";
import {brandAssets} from "../../content/brand-assets";
export function BrandLogo({decorative=false}:{decorative?:boolean}={}){
  const src=approvedAsset("logo");
  return src?<span className="logo-plate" data-testid="original-logo"><img src={src} alt={decorative?"":"Rooted Body Tattoo"} decoding="async" width={brandAssets.logo.width} height={brandAssets.logo.height}/></span>:<span className="logo-fallback" data-testid="logo-fallback">Rooted Body <span>Tattoo</span></span>;
}
export function ArtistPortrait(){
  const src=approvedAsset("portrait");
  return src?<div className="artist-photo"><img src={src} alt="Studio owner and lead artist portrait" loading="lazy" decoding="async" width={brandAssets.portrait.width} height={brandAssets.portrait.height}/></div>:<div className="artist-photo asset-fallback" data-testid="portrait-fallback"><span>Portrait awaiting asset transfer</span></div>;
}
