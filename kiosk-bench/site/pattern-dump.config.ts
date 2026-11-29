// The kiosk bench: a few components with component pages (site.kiosk), built with the starter's skin, which
// prepare.mjs copies in from the CLI's templates. Plain object, so it loads without the package installed.
export default {
  sourceDir: "./src",
  patternsDir: "./src/patterns",
  outDir: "./.out/workbench",
  styles: { strategy: "parallel", dir: "./src/styles" },
  documentBase: ["base"],
  // Two themes: the component pages offer a control for the examples' theme.
  themes: { dir: "./themes", default: "light", switch: "attribute" },
  assets: { strategy: "central", dir: "./assets" },
  scriptsDir: "./src/scripts",
  site: {
    pagesDir: "./pages",
    outDir: "./.out/site",
    workbenchUrl: "https://workbench.example.test/",
    globals: { title: "Kiosk bench", footer: "Built with Pattern Dump from the kiosk bench." },
    kiosk: { path: "/components/", components: ["templates/frame"] },
  },
};
