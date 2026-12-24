// The Stage's gallery views — every variant of one component, a folder's overview, and the style guide's.
//
// Split out of navigation.ts, where it had pushed the module past its size ceiling while being a
// separate concern: navigation decides WHAT to show, galleries RENDER a grid of live previews. The
// dependency runs one way — navigateVariants and navigateOverview call in here, and nothing here
// navigates. Gallery links are real <a href>s intercepted by app/wiring, never handled locally.
//
// In app/ rather than stage/ because each tile applies the active theme through rail/theme; a stage
// module importing a rail module is a cross-region edge.
//
// Each tile's iframe gets its own load listener to re-apply theme and height, because a gallery tile
// is a separate document and the main preview's listener does not reach it.

import type { FolderOverview, FolderOverviewFolder, GeneralDiagnostic } from "@pattern-dump/contracts";
import { previewHeight, previewUrl } from "@pattern-dump/contracts";
import { dom } from "../core/dom.js";
import { session } from "../core/session.js";
import { resourceUrl, routeHref } from "../core/runtime.js";
import { store } from "../core/store.js";
import { applyThemeToIframe } from "../rail/theme.js";
import { diagSep, diagSevLabel } from "../dock/diag-format.js";
import { severityGlyph } from "../dock/severity.js";
import { currentVpParam } from "../stage/viewport.js";
import { resetContentHeight } from "../stage/content-height.js";
import { measureContentWidth } from "../stage/content-width.js";

export async function buildVariantsGallery(): Promise<void> {
  if (!session.current) return;
  dom.variantsGalleryEl.innerHTML = "";

  const gallery = document.createElement("div");
  gallery.className = "gallery";

  const currentTheme = store.local.theme;
  const allVariants: Array<{ name: string; variantParam: string | undefined }> = [
    { name: "default", variantParam: undefined },
    ...session.current.variants.map(v => ({ name: v.name, variantParam: v.name })),
  ];

  // Fetch all variant documents in parallel before building DOM — variant galleries are small
  // (default + 2-5 named variants) so upfront fetch doesn't regress load time.
  // Theme is passed so data-theme is baked pre-paint.
  const docs = await Promise.all(
    allVariants.map(v => fetch(previewUrl(session.current!.id, v.variantParam, currentTheme || undefined)).then(r => r.text()))
  );

  for (let i = 0; i < allVariants.length; i++) {
    const v = allVariants[i];
    const fig = document.createElement("figure");
    fig.className = "preview gallery-item";

    const isDefault = v.variantParam === undefined;
    const labelText = isDefault ? session.current.title : `${session.current.title} · ${v.name}`;
    const labelHref = isDefault
      ? `/${session.current.id}${currentVpParam()}`
      : `/${session.current.id}${currentVpParam()}#${encodeURIComponent(v.name)}`;

    const h2 = document.createElement("h2");
    h2.className = "gallery-label";
    const lnk = document.createElement("a");
    lnk.className = "gallery-label-link";
    lnk.href = labelHref;
    lnk.textContent = labelText;

    h2.appendChild(lnk);

    const f = document.createElement("iframe");
    f.title = labelText;
    f.srcdoc = docs[i];
    // data-pd-variant is the identity hook for per-tile srcdoc reload on JS changes.
    // "" = default variant (no ?v= param); named variants use their name.
    f.dataset.pdVariant = v.variantParam ?? "";
    f.addEventListener("load", () => {
      if (store.local.theme) applyThemeToIframe(f, store.local.theme);
      const h = f.contentDocument?.documentElement ? previewHeight(f.contentDocument) : undefined;
      resetContentHeight(f);
      if (typeof h === "number" && h > 0) f.style.setProperty("--vp-h", `${h}px`);
      measureContentWidth(f);
    });

    fig.appendChild(h2);
    fig.appendChild(f);
    gallery.appendChild(fig);
  }

  dom.variantsGalleryEl.appendChild(gallery);
}

export function renderOverview(overview: FolderOverview): void {
  dom.categoryOverview.innerHTML = "";
  if (overview.diagnostics?.length) renderFolderProblems(overview.diagnostics);
  if (overview.doc) {
    const docDiv = document.createElement("div");
    docDiv.className = "overview-doc";
    docDiv.innerHTML = overview.doc;
    dom.categoryOverview.appendChild(docDiv);
  }
  if (overview.folders) {
    renderFolders(overview.folders);
    return;
  }
  if (overview.components.length === 0) {
    const p = document.createElement("p");
    p.textContent = "No components found.";
    dom.categoryOverview.appendChild(p);
    return;
  }
  const gallery = document.createElement("div");
  gallery.className = "gallery";
  for (const item of overview.components) {
    const fig = document.createElement("figure");
    fig.className = "preview gallery-item";
    if (item.source) fig.dataset.package = item.source;

    const h2 = document.createElement("h2");
    h2.className = "gallery-label";
    const lnk = document.createElement("a");
    lnk.className = "gallery-label-link";
    lnk.href = routeHref(`/${item.id}`);
    lnk.textContent = item.title;
    h2.appendChild(lnk);

    const f = document.createElement("iframe");
    f.title = item.title;
    f.addEventListener("load", () => {
      if (store.local.theme) applyThemeToIframe(f, store.local.theme);
      const h = f.contentDocument?.documentElement ? previewHeight(f.contentDocument) : undefined;
      resetContentHeight(f);
      if (typeof h === "number" && h > 0) f.style.setProperty("--vp-h", `${h}px`);
      measureContentWidth(f);
    });
    f.src = resourceUrl(previewUrl(item.id, undefined, store.local.theme || undefined));

    fig.appendChild(h2);
    fig.appendChild(f);
    gallery.appendChild(fig);
  }
  dom.categoryOverview.appendChild(gallery);
}

/** A folder's index.md problems (pd dev), above its text: each stops pd build, and a folder has no Diagnostics tab.
 *  Each as the Diagnostics tab words one (severity, message), with the file and line after it. */
function renderFolderProblems(diagnostics: GeneralDiagnostic[]): void {
  const box = document.createElement("section");
  box.className = "overview-problems";
  const heading = document.createElement("h2");
  heading.id = "overview-problems-heading";
  heading.textContent = "This folder’s index.md stops pd build";
  box.setAttribute("aria-labelledby", heading.id);
  const list = document.createElement("ul");
  for (const d of diagnostics) {
    const li = document.createElement("li");
    li.dataset.severity = d.severity;
    li.insertAdjacentHTML("beforeend", severityGlyph(d.severity));
    li.append(diagSevLabel(d.severity), diagSep(), document.createTextNode(d.message));
    if (d.location?.file) {
      const at = document.createElement("span");
      at.className = "overview-problems-at";
      at.textContent = `${d.location.file}${d.location.line ? `:${d.location.line}` : ""}`;
      li.append(diagSep(), at);
    }
    list.appendChild(li);
  }
  box.append(heading, list);
  dom.categoryOverview.appendChild(box);
}

/** The style guide's overview (the root without shell.start): each top folder with its index.md text, its title
 *  linking to the folder's overview. The folder gallery's markup and classes, with text in place of a preview. */
function renderFolders(folders: FolderOverviewFolder[]): void {
  const list = document.createElement("div");
  list.className = "gallery";
  for (const folder of folders) {
    const section = document.createElement("section");
    section.className = "gallery-item";
    const h2 = document.createElement("h2");
    h2.className = "gallery-label";
    if (folder.hasOverview) {
      const lnk = document.createElement("a");
      lnk.className = "gallery-label-link";
      lnk.href = routeHref(`/${folder.path}`);
      lnk.textContent = folder.title;
      h2.appendChild(lnk);
    } else {
      h2.textContent = folder.title;
    }
    section.appendChild(h2);
    if (folder.doc) {
      const docDiv = document.createElement("div");
      docDiv.className = "overview-doc";
      docDiv.innerHTML = folder.doc;
      section.appendChild(docDiv);
    }
    list.appendChild(section);
  }
  dom.categoryOverview.appendChild(list);
}
