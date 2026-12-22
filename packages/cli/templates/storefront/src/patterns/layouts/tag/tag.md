---
title: Tag
description: The page of one tag, with every published page that has it.
---

Pattern Dump makes this page for every tag a published page has, at `/tags/<key>/`. It lists every published
page with the tag, newest first, as `page.listing` in the list view; `perPage` in `site.tagPages` splits that into
pages, linked by `partials/pagination`. Without this layout the site has no tag pages; `tagPages: false` in the
config turns them off.
