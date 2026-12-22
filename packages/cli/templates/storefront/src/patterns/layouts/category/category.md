---
title: Category
description: The page of one category, with every published page that has it.
---

Pattern Dump makes this page for every category a published page has, at `/categories/<key>/`. It lists every published
page with the category, newest first, as `page.listing` in the list view; `perPage` in `site.categoryPages` splits that into
pages, linked by `partials/pagination`. Without this layout the site has no category pages; `categoryPages: false` in the
config turns them off.
