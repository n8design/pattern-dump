// The kiosk bench, in htwoo.io's shape: the design system is the project (its components, its own base layer, two
// themes switched by stylesheet), the site's skin a pattern package of its own (../skin, pd-kiosk-skin), with the
// starter's layouts that prepare.ts copies in and a base layer and theme of its own. Plain object, so it loads without
// the package installed.
export default {
  sourceDir: "./src",
  patternsDir: "./src/patterns",
  outDir: "./.out/workbench",
  styles: { strategy: "parallel", dir: "./src/styles" },
  documentBase: ["base"],
  packages: ["pd-kiosk-skin"],
  // Two themes, bare `:root` sets as hTWOo's: the component pages offer a control for the examples' theme, and pd build
  // writes both stylesheets.
  themes: { dir: "./themes", default: "light", switch: "stylesheet", swatch: { slots: ["--ds-surface", "--ds-text"] } },
  assets: { strategy: "central", dir: "./assets" },
  site: {
    pagesDir: "./pages",
    outDir: "./.out/site",
    workbenchUrl: "https://workbench.example.test/",
    globals: { title: "Kiosk bench", footer: "Built with Pattern Dump from the kiosk bench." },
    kiosk: { path: "/components/", components: ["templates/frame"] },
  },
};
