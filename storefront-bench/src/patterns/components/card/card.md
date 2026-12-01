---
title: Card
description: One entry of a listing (layouts/listing, page.children): a title linking to the page, its date, its lede, its teaser and its image.
---

The card is included by a layout, inside `{{#each page.children}}`, so it gets an entry as its context. The listing
names it with `x-pd-card`, so each page of the listing is checked against this schema, and sample data of its own
could set only what it declares. It has none; its `article` variant shows it filled.

`lede` is not an entry's field: the card declares it, so each listed page gives it from its own front matter, as a key
its own layout declares (article and doc both do). A page whose layout didn't declare it would fail the listing.

The teaser is never shortened in the data: the card limits it to three lines in CSS (`line-clamp`).
