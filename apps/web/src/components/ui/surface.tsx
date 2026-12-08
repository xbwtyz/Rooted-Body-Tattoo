import type { ReactNode } from "react";

export function Surface({ children }: Readonly<{ children: ReactNode }>) {
  return <section className="surface">{children}</section>;
}
