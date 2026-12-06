import type {Metadata} from "next";
export const metadata:Metadata={title:"Design foundation",description:"Rooted Body botanical design tokens and interface review."};
import {approvedAsset} from "../../content/asset-status";
import { Surface } from "../../components/ui/surface";
import { Palette } from "../../components/ui/palette";

export default function DesignPreview() {
  return (
    <div className="foundation design-foundation">
      <div className="preview-label">Development preview · 0.1.0-dev</div>
      <header className="intro">
        <p className="eyebrow">Rooted Body Tattoo</p>
        <h1>Root System Foundation</h1>
        <p className="intro-copy">A botanical design foundation for the studio website and artist experience. This is an internal preview, not the live website.</p>
      </header>
      <div className="foundation-grid">
        <Surface>
          <h2>Green palette</h2>
          <p>Deep forest surfaces, fern accents, vivid teal and lavender. Proposed colors for studio review.</p>
          <Palette />
        </Surface>
        <Surface>
          <h2>Typography &amp; surfaces</h2>
          <p className="type-sample">Organic forms. Clear intent.</p>
          <p>Editorial headings, readable body text and spacious, responsive layouts.</p>
          <div className="brand-samples"><a className="primary-link" href="#preview-note">Primary action</a><a className="brand-secondary-sample" href="#preview-note">Secondary action</a></div>
          <a className="sample-link" href="#preview-note">Preview information</a>
          <p className="brand-logo-note">{approvedAsset("logo")?"Original approved logo displayed without alteration.":"Original logo supplied; asset transfer pending. Temporary text wordmark only."}</p>
        </Surface>
      </div>
      <p id="preview-note" className="preview-note">No appointments, payments, accounts or external services are available in this preview. Existing studio website remains unchanged.</p>
    </div>
  );
}
