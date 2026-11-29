// The component navigation on a component page (layouts/component): a details that folds above the content on narrow
// pages. Where the layout is wide enough for the navigation's column (48em of its own width, the breakpoint its
// stylesheet uses), this opens it and takes its summary out of the tab order: there it is a column, not a control.
// Narrower, the details is closed again and its summary a control. Without this script the navigation is a closed
// details everywhere, and `::details-content` shows it in the wide column where the browser supports that.

const WIDE_EM = 48;

for (const fold of document.querySelectorAll<HTMLDetailsElement>(".component-nav-fold")) {
  const layout = fold.closest<HTMLElement>(".component-layout");
  const summary = fold.querySelector("summary");
  if (!layout || !summary) continue;
  let wide: boolean | null = null;
  const fit = (): void => {
    const em = parseFloat(getComputedStyle(layout).fontSize) || 16;
    const now = layout.clientWidth / em >= WIDE_EM;
    if (now === wide) return;
    wide = now;
    fold.open = now;
    if (now) summary.setAttribute("tabindex", "-1");
    else summary.removeAttribute("tabindex");
  };
  new ResizeObserver(fit).observe(layout);
  fit();
}

export {};
