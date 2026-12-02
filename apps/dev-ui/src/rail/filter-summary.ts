// The Nav Rail's Filter disclosure: its closed line says whether the filters are as they start (Stefan, 1.0), like the
// Theme and Accessibility lines say their state: "Filter" at the defaults, "Filter · <n> changed" otherwise. A filter
// the rail doesn't offer (Show packages, without pattern packages) is not counted.

import { dom } from "../core/dom.js";

/** Each filter's checkbox and its state at the defaults (store.ts DEFAULT_LOCAL_STATE.navFilters, as boxes). */
function filters(): Array<[HTMLInputElement, boolean, boolean]> {
  return [
    [dom.showInternalsCheck,  false, true],
    [dom.showDeprecatedCheck, true,  true],
    [dom.showRemovedCheck,    false, true],
    [dom.showPackagesCheck,   true,  !dom.showPackagesLabel.hidden],
  ];
}

/** How many offered filters differ from their default. */
export function changedFilterCount(): number {
  return filters().filter(([box, initial, offered]) => offered && box.checked !== initial).length;
}

/** Write the count into the closed line. Called after every change to a filter, by hand or by script. */
export function updateFilterSummary(): void {
  const n = changedFilterCount();
  dom.filterState.textContent = n === 0 ? "" : ` · ${n} changed`;
}
