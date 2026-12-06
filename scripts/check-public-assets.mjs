import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {brandAssets} from "../apps/web/src/content/brand-assets.ts";
let failed=false;
for(const asset of Object.values(brandAssets)){
  try{
    const b=readFileSync(new URL("../apps/web/public/brand/"+asset.filename,import.meta.url));
    if(b.length!==asset.bytes||createHash("sha256").update(b).digest("hex")!==asset.sha256)throw Error("original byte digest mismatch");
    console.log("Verified approved original: "+asset.filename);
  }catch(e){failed=true;console.error("Required approved asset "+asset.filename+": "+e.message);}
}
if(failed)process.exitCode=1;
