---
layout: doc
title: Setup
redirectFrom: [/setup/, /start/]
description: How the bench is put together.
updated: 2026-11-15
categories: [guides, design-systems]
related:
  collections: [articles]
  sort: title
  order: desc
  limit: 1
lede: Three folders make a site — the pages, the layouts that dress them, and the components they show.
---

<pd-toc>
- [Pages](#pages)
- [Layouts](#layouts)
- [Main](#main-1)
- [About the bench](/about/)
</pd-toc>

## Pages

Each markdown file in `pages/` is a page. A folder's `index.md` is the folder's own page.

![Colourful cable cars hanging from their cables against a clear sky](/assets/images/cable-cars.jpg)

![A filled box points to an outlined box](#flow)

![Two layers, the lower one fading out](#layers "Two layers, drawn from the bench's tokens")

## Layouts

A page picks its layout in its frontmatter; the [callout](pattern:components/callout) shows how a live
example looks.

```pattern components/callout~warning
```

## Main

Every layout fills the main region of the base partial, which has the id `main`. This heading would
have the same anchor, so it gets `main-1`.

To start the bench's own server:

```bash
npm run dev --workspace storefront-bench
```

The bench's button, as a page writes it:

```html title="Save button"
<button class="button" type="submit">Save</button>
```
