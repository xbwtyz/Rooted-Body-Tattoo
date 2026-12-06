const swatches = [
  { name: "Forest", token: "--color-bg" },
  { name: "Canopy surface", token: "--color-surface" },
  { name: "Fern", token: "--color-fern" },
  { name: "Teal", token: "--color-accent" },
  { name: "Lavender", token: "--color-lavender" },
  { name: "Wisteria", token: "--color-secondary" },
] as const;

export function Palette() {
  return (
    <ul className="palette" aria-label="Proposed brand colors">
      {swatches.map(({ name, token }) => (
        <li key={token}>
          <span className="swatch" style={{ backgroundColor: "var(" + token + ")" }} aria-hidden="true" />
          <span className="swatch-caption">{name}<code>{token}</code></span>
        </li>
      ))}
    </ul>
  );
}
