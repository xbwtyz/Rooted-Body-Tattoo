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
          <p>Deep greens, teals and lavender. Proposed colors for review.</p>
          <Palette />
        </Surface>
        <Surface>
          <h2>Typography &amp; surfaces</h2>
          <p className="type-sample">Organic forms. Clear intent.</p>
          <p>Editorial headings, readable body text and spacious, responsive layouts.</p>
          <a className="sample-link" href="#preview-note">Preview information</a>
        </Surface>
      </div>
      <footer id="preview-note" className="preview-note">No appointments, payments, accounts or external services are available in this preview. Existing studio website remains unchanged.</footer>
    </div>
  );
}
