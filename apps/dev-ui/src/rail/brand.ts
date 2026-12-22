// The Nav Rail's brand slot.
//
// Renders whatever the project declared under `shell.brand` in its config — a logo, a wordmark, or
// nothing at all. Pure rail chrome: it reads `dom` and the config value it is handed, and touches no
// other region.

import type { ShellBrandConfig, ShellClientConfig } from "@pattern-dump/contracts";
import { dom } from "../core/dom.js";
import { brandDarkMedia } from "./scheme.js";


export function renderBrand(brand?: ShellBrandConfig | null): void {
  dom.railBrandEl.innerHTML = "";

  let inner: HTMLElement;
  if (typeof brand?.logo === "string") {
    const img = document.createElement("img");
    img.src = brand.logo;
    img.alt = brand.logoAlt ?? "";
    img.className = "rail-brand-logo";
    inner = img;
  } else if (brand?.logo && typeof brand.logo === "object") {
    const picture = document.createElement("picture");
    const source = document.createElement("source");
    source.media = brandDarkMedia(); // the Colours choice already applied (rail/scheme.ts), not only the system
    source.srcset = brand.logo.dark;
    const img = document.createElement("img");
    img.src = brand.logo.light;
    img.alt = brand.logoAlt ?? "";
    picture.appendChild(source);
    picture.appendChild(img);
    inner = picture;
  } else {
    const span = document.createElement("span");
    span.className = "rail-brand-title";
    span.textContent = brand?.title ?? "Pattern Dump";
    inner = span;
  }

  if (brand?.href) {
    const a = document.createElement("a");
    a.href = brand.href;
    a.className = "rail-brand-link";
    a.appendChild(inner);
    dom.railBrandEl.appendChild(a);
  } else {
    dom.railBrandEl.appendChild(inner);
  }
}

/** The credit at the foot of the rail (shell.credit): Pattern Dump and its version, a link to its website. Hidden when
 *  the project turned it off. */
export function renderCredit(credit: ShellClientConfig["credit"] | undefined): void {
  const link = dom.railCredit.querySelector("a") as HTMLAnchorElement;
  dom.railCredit.hidden = !credit;
  if (!credit) return;
  link.href = credit.href;
  link.textContent = credit.text;
}
