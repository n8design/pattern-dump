---
title: Component
description: A component's page, beside the navigation of every component page.
requireScript: component-nav
---

The page `pd build` writes for each curated component, in Kiosk (component pages), `site.kiosk`. Pattern Dump writes the page itself: its examples, its documentation, its anatomy, its data and what it is built from. This layout puts the component navigation (`page.components`) before it. Each link carries the component's status as `data-status`, and a deprecated or removed one says so in words. The navigation folds into a `details` on narrow pages; the `component-nav` script opens it where the page is wide enough for two columns.
