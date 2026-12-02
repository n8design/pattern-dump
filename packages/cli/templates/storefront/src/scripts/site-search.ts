// The search component's behaviour (components/search). pd build writes the site's index with Pagefind to
// _pd/search/ under the site's path, which <meta name="pd-base-path"> names; this loads it from there and searches in
// the browser. Without the index (npm run dev, or a project without Pagefind) the status line says so.
//
// Results come a slice at a time (the component's perPage, 20 unless set): "Show more" appends the next slice, the
// status line says which are shown ("1–20 of 45 results"), and focus moves to the first new result. How many slices
// are shown is kept in the address (`?q=grid&page=2`) beside the words, so Back returns to the same list.

interface PagefindData {
  url: string;
  excerpt: string;
  meta: Record<string, string | undefined>;
  filters: Record<string, string[] | undefined>;
}
interface PagefindResult { data(): Promise<PagefindData> }
interface Pagefind {
  init(): Promise<void>;
  search(term: string, options?: { filters?: Record<string, string> }): Promise<{ results: PagefindResult[] } | null>;
  filters(): Promise<Record<string, Record<string, number>>>;
}

const base = document.querySelector<HTMLMetaElement>(`meta[name="pd-base-path"]`)?.content ?? "/";
let pagefind: Promise<Pagefind | null> | undefined;
const load = (): Promise<Pagefind | null> => pagefind ??= import(`${base}_pd/search/pagefind.js`)
  .then(async (m: Pagefind) => { await m.init(); return m; }, () => null);

for (const root of document.querySelectorAll<HTMLElement>("[data-search]")) {
  const form = root.querySelector("form");
  const field = root.querySelector<HTMLInputElement>(`input[type="search"]`);
  const status = root.querySelector<HTMLElement>("[data-search-status]");
  const list = root.querySelector<HTMLElement>("[data-search-results]");
  const more = root.querySelector<HTMLButtonElement>("[data-search-more]");
  // The button is optional: a component from before it shows the first slice and says how many there are.
  if (!form || !field || !status || !list) continue;
  // A whole number from 1, else 20, as the component writes it for a perPage of 0 or none.
  const sliceSize = Number.parseInt(root.dataset["searchPerPage"] ?? "", 10);
  const perPage = sliceSize >= 1 ? sliceSize : 20;
  let section: HTMLSelectElement | null = null;
  let run = 0;
  /** How many slices the address asks for (`page`), 1 unless it names a whole number above it. */
  const slicesAsked = (): number => Math.max(1, Number.parseInt(new URL(location.href).searchParams.get("page") ?? "", 10) || 1);
  /** A slice is being added: a second click adds nothing until it is there. A new search starts afresh. */
  let adding = false;
  /** The current search: its words and every result, of which the list shows the first ones. */
  let found: { words: string; results: PagefindResult[] } = { words: "", results: [] };

  const result = (d: PagefindData): HTMLLIElement => {
    const li = document.createElement("li");
    li.className = "search-result";
    const link = document.createElement("a");
    link.href = d.url;
    link.textContent = d.meta["title"] ?? d.url;
    const heading = document.createElement("h2");
    heading.className = "search-result-title";
    heading.append(link);
    li.append(heading);
    const where = d.filters["section"]?.[0];
    if (where) {
      const p = document.createElement("p");
      p.className = "search-result-section";
      p.textContent = where;
      li.append(p);
    }
    const teaser = document.createElement("p");
    teaser.className = "search-result-teaser";
    // Pagefind's excerpt is the page's text, escaped, with the words found in <mark>.
    teaser.innerHTML = d.excerpt;
    li.append(teaser);
    return li;
  };

  /** How many slices the list shows. */
  const pages = (): number => Math.ceil(list.children.length / perPage);

  // The words, the section and how many slices are shown, in the address: a search can be linked, and Back returns to
  // the same list.
  const remember = (shown = pages()): void => {
    const url = new URL(location.href);
    if (field.value.trim()) url.searchParams.set("q", field.value.trim()); else url.searchParams.delete("q");
    // The section list comes once the index is loaded: until then the address keeps the section it asks for.
    if (section) { if (section.value) url.searchParams.set("section", section.value); else url.searchParams.delete("section"); }
    if (shown > 1) url.searchParams.set("page", String(shown)); else url.searchParams.delete("page");
    history.replaceState(null, "", url);
  };

  /** The list up to `count` results: the ones it lacks appended. `focus`: move focus to the first one appended. */
  const showUpTo = async (count: number, mine: number, focus = false): Promise<void> => {
    const from = list.children.length;
    const data = await Promise.all(found.results.slice(from, count).map(r => r.data()));
    if (mine !== run) return;
    const items = data.map(result);
    list.append(...items);
    const n = found.results.length, shown = list.children.length;
    if (more) more.hidden = shown >= n;
    status.textContent = n === 0 ? `No results for "${found.words}".`
      : shown >= n ? `${n} result${n === 1 ? "" : "s"} for "${found.words}".`
      : `1–${shown} of ${n} results for "${found.words}".`;
    remember();
    if (focus) items[0]?.querySelector("a")?.focus();
  };

  /** A new search: the list from the start, `slices` of it shown (more than one when the address asks for it). */
  const show = async (term: string, slices = 1): Promise<void> => {
    const mine = ++run;
    const words = term.trim();
    found = { words, results: [] };
    adding = false;
    if (more) more.hidden = true;
    // The words in the address at once, whatever the index answers (none in npm run dev): the slices once it has.
    remember(slices);
    if (!words) { list.replaceChildren(); status.textContent = ""; return; }
    const pf = await load();
    if (mine !== run) return;
    if (!pf) { status.textContent = "Search works on the built site: this one has no search index."; return; }
    const filters = section?.value ? { section: section.value } : undefined;
    const got = await pf.search(words, filters ? { filters } : {});
    if (mine !== run || !got) return;
    found = { words, results: got.results };
    list.replaceChildren();
    await showUpTo(slices * perPage, mine);
  };

  more?.addEventListener("click", () => {
    if (adding) return;
    adding = true;
    void showUpTo(list.children.length + perPage, run, true).finally(() => { adding = false; });
  });

  // A section list, once the index is loaded and has sections.
  void load().then(async pf => {
    if (!pf) return;
    const sections = Object.keys((await pf.filters())["section"] ?? {}).sort();
    if (!sections.length) return;
    const label = document.createElement("label");
    label.className = "search-label";
    label.htmlFor = "search-section";
    label.textContent = "Section";
    section = document.createElement("select");
    section.id = "search-section";
    section.name = "section";
    section.className = "search-section";
    section.append(new Option("All sections", ""), ...sections.map(s => new Option(s, s)));
    section.value = new URL(location.href).searchParams.get("section") ?? "";
    section.addEventListener("change", () => { void show(field.value); });
    form.append(label, section);
    if (section.value && field.value) void show(field.value, slicesAsked());
  });

  let timer: ReturnType<typeof setTimeout> | undefined;
  field.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => { void show(field.value); }, 250);
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    clearTimeout(timer);
    void show(field.value);
  });

  const asked = new URL(location.href).searchParams.get("q");
  if (asked) { field.value = asked; void show(asked, slicesAsked()); }
}
