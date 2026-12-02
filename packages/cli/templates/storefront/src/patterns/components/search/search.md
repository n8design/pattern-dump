---
title: Search
requireScript: site-search
---

The site's search, on the search page (`pages/search.md`):

```md
<pd-components-search></pd-components-search>
```

`pd build` indexes every page's own content with [Pagefind](https://pagefind.app/) when the project has it
(`npm install --save-dev pagefind`), and writes the index into the site at `_pd/search/`. The script
(`src/scripts/site-search.ts`) loads it from there and searches in the browser:

- It searches as you type and when the form is sent, and keeps the words in the address (`?q=`), so a search can be
  linked and the Back button returns to it.
- Each result is a link with its title, its section and the passage that matched.
- It shows 20 results at a time (`perPage`, such as `<pd-components-search per-page="10">`). "Show more" adds the
  next ones and moves focus to the first of them; the address keeps how many are shown (`&page=2`), so Back from a
  result returns to the same list.
- The status line says how many results there are and which are shown (`1–20 of 45 results for "grid".`), and screen
  readers announce it.
- A section list narrows the results, once the index is loaded.

Without JavaScript the form still works as a form and the page says that search needs JavaScript. In `npm run dev`
there is no index, so the status line says that search works on the built site.
