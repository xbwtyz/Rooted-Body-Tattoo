import {gallerySamples} from "../../content/public-artists";
export function GalleryPreview(){
  return <section className="gallery-preview" aria-labelledby="layout-heading">
    <h2 id="layout-heading">Gallery layout studies</h2>
    <p>Illustrative placeholders only. These are not tattoos or examples of any artist&apos;s work.</p>
    <div className="gallery-grid">
      {gallerySamples.map((sample,i)=><figure key={sample.id} className="gallery-figure">
        <div className={"gallery-art "+sample.aspect} aria-hidden="true">
          <svg viewBox="0 0 180 120" focusable="false"><circle cx="90" cy="60" r={24+i*9} fill="none" stroke="currentColor" strokeWidth="1.5"/><path d="M90 100Q60 65 90 20Q120 65 90 100 M90 74Q43 60 32 32Q72 32 90 74 M90 74Q137 60 148 32Q108 32 90 74" stroke="currentColor" fill="none" strokeWidth="1.4"/></svg>
        </div><figcaption>{sample.label} · Layout sample</figcaption>
      </figure>)}
    </div>
  </section>;
}
