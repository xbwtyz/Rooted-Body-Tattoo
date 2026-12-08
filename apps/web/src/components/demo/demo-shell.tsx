import type { ReactNode } from "react";
export function DemoNotice({children}: {children:ReactNode}) {
  return <aside className="notice demo-notice" aria-label="Prototype boundaries"><strong>Synthetic-data prototype · No live access</strong><p>{children}</p><p>Changes are local to this page and reset on reload. Do not enter real client or artist information.</p></aside>;
}
export function Metric({label,value}: {label:string;value:ReactNode}) {
  return <div className="demo-metric"><span>{label}</span><strong>{value}</strong></div>;
}
export function DemoStatus({children}: {children:ReactNode}) {
  return <p className="demo-status" tabIndex={-1} role="status" aria-live="polite">{children}</p>;
}
export function LeafSample() {
  return <svg viewBox="0 0 180 104" className="demo-leaf" aria-hidden="true" focusable="false"><path d="M90 92Q82 50 101 12 M94 61Q49 33 28 39 Q46 74 94 61 M96 45Q132 17 151 23 Q143 58 96 45" fill="none" stroke="currentColor" strokeWidth="2"/><path d="M94 61Q49 33 28 39 Q46 74 94 61 M96 45Q132 17 151 23 Q143 58 96 45" fill="currentColor" opacity=".22"/></svg>;
}
