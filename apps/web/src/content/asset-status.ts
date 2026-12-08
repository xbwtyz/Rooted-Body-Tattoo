import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {createHash} from "node:crypto";
import {brandAssets} from "./brand-assets.ts";
export function approvedAsset(key:keyof typeof brandAssets):string|null {
  const asset=brandAssets[key];
  for(const root of [resolve(process.cwd(),"public","brand"),resolve(process.cwd(),"apps","web","public","brand")]) {
    try {
      const bytes=readFileSync(resolve(root,asset.filename));
      if(bytes.length===asset.bytes&&createHash("sha256").update(bytes).digest("hex")===asset.sha256)return "/brand/"+asset.filename;
    } catch { /* Missing asset: safe preview fallback. */ }
  }
  return null;
}
