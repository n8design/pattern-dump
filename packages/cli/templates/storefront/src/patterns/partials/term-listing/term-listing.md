---
title: Term listing
---

A heading, the description, and a list of pages: what `layouts/tag`, `layouts/category` and `layouts/listing` show.
Each layout passes what goes in the body (`content`); `layouts/listing` also passes `listing=true` and the folder's
pages (`pages`), shown under the body. On a paged listing each layout passes `page.pagination` (`pagination`), shown
last through `partials/pagination`.
