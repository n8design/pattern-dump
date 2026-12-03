// A label from a slug, for a reader: the one rule for every name Pattern Dump makes up from a file or folder name, in
// the workbench's tree and on the site (a page's title, and with it the nav, the breadcrumbs, the JSON-LD and a
// component page's title). A title written in front matter always wins; this is only what is shown without one.
//
//   "organisms" → "Organisms", "quick-links" → "Quick links", "design-tokens" → "Design tokens", "form_fields" → "Form fields"
//
// Hyphens, underscores and runs of spaces become one space, the first letter is capitalised, and the rest is kept as
// written ("SPFx-react" → "SPFx react"). An ordering prefix is NOT stripped here: "2-col" is a name, "04-templates" is
// a prefix, and nothing in the string tells them apart; tree-order.spec pins "2-col" → "2 col". A numbered folder
// that wants a clean label sets `title:`.

/** The label of one slug, such as a folder's or a file's name. */
export function slugLabel(segment: string): string {
  const words = segment.split(/[-_\s]+/).filter(Boolean);
  if (words.length === 0) return segment;
  const text = words.join(" ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The label of a site page's route without a title of its own: its last segment's, "Home" for the root. */
export function routeLabel(route: string): string {
  const last = route.split("/").filter(Boolean).pop();
  return last === undefined ? "Home" : slugLabel(last);
}
