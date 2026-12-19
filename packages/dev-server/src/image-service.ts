// The images in a project's assets, for the renderer's {{pd-image}} (RendererOptions.images): an index built before
// every render (build's image index), and the lookup that turns an entry into what the helper writes.
//
//  - A raster image whose variants can be encoded: its variant URLs (contracts' imageUrl), keyed with the project's
//    image settings, or the site's when the render asks for them (RenderInput.images, on the storefront's host).
//  - A raster image when sharp can't be loaded: pd dev and pd audit show the original at its size, and say so once;
//    pd build can't, since every image it writes is encoded, so the page fails with the named error.
//  - An SVG: one file at its size; without one (no absolute width and height, no viewBox), it can't be placed.
//
// The index is rebuilt when the generation changes (pd dev: every handled change; a file whose stat stamp holds keeps
// its entry). pd build has one generation and reads every file fresh.
import { filesWithin, linkBounds } from "@pattern-dump/contracts/links";
import { relative, sep } from "@pattern-dump/contracts/path";
import {
  createImageIndexer, imageVariantKeyFromSourceHash, loadSharp,
  type ImageEncoding, type ImageIndex,
} from "@pattern-dump/build";
import { imageUrl, PD_ROUTE_PREFIX, type ImageLookup, type ImageSource } from "@pattern-dump/contracts";
import { pageImageFiles } from "./storefront/page-images.js";

export interface ImageServiceOptions {
  assetRoots: readonly string[];
  assetRootNames: readonly string[];
  /** The project's image settings, and the site's (its override over them), when there is a storefront. */
  images: ImageEncoding;
  siteImages?: ImageEncoding;
  /** The site's pages folder: the images beside its pages are indexed too, at their URLs (/guide/shot.png). */
  pagesDir?: string;
  /** pd build: every image must be encoded, and every file is read fresh. pd dev and pd audit: not. */
  build: boolean;
  /** Said once, when an original is shown because sharp can't be loaded. */
  warn: (message: string) => void;
}

export interface ImageService {
  /** Brings the index up to `generation`; a render awaits it first. */
  ready(generation: string): Promise<void>;
  lookup: ImageLookup;
}

/** Every file under the asset roots, at each URL the asset route serves it at (asset-file.ts): /assets/<root's folder
 *  name>/… for every root, one root or several, and the first root's files at /assets/… too, unless that path starts
 *  with a root's folder name (the route then serves that root's file there). */
export async function assetFiles(roots: readonly string[], names: readonly string[]): Promise<Array<{ url: string; path: string }>> {
  const files: Array<{ url: string; path: string }> = [];
  for (const [i, root] of roots.entries()) {
    // As the asset route serves them (containedFile): a link only inside its root.
    for (const path of await filesWithin(root, linkBounds(root))) {
      const rel = relative(root, path).split(sep).join("/");
      files.push({ url: `${PD_ROUTE_PREFIX.assets}${names[i]}/${rel}`, path });
      if (i === 0 && !names.includes(rel.split("/")[0]!)) files.push({ url: `${PD_ROUTE_PREFIX.assets}${rel}`, path });
    }
  }
  return files;
}

export function createImageService(options: ImageServiceOptions, load: () => Promise<unknown> = loadSharp): ImageService {
  const indexer = createImageIndexer({ loadSharp: load });
  let current: { generation: string; index: ImageIndex } | undefined;
  let pending: { generation: string; promise: Promise<void> } | undefined;
  let warned = false;

  const ready = (generation: string): Promise<void> => {
    if (current?.generation === generation) return Promise.resolve();
    if (pending?.generation === generation) return pending.promise;
    const promise = (async () => {
      const files = [
        ...await assetFiles(options.assetRoots, options.assetRootNames),
        ...options.pagesDir !== undefined ? await pageImageFiles(options.pagesDir) : [],
      ];
      const index = await indexer.index(files, { fresh: options.build });
      current = { generation, index };
    })();
    pending = { generation, promise };
    return promise;
  };

  const lookup: ImageLookup = (src: string): ImageSource | undefined => {
    const entry = current?.index.entries.get(src);
    if (!entry) return undefined;
    // An SVG, and an animated GIF (its frames would be lost in a WebP variant): the file as it is, with its size.
    if (entry.kind === "svg" || entry.kind === "animated") return { kind: "single", url: src, width: entry.width, height: entry.height };
    if (entry.kind === "svg-unsized") {
      return { kind: "unavailable", reason: `${src} is an SVG with no width and height and no viewBox, so its size can't be known: give it a width and height or a viewBox` };
    }
    const sharpError = current!.index.sharpError;
    if (sharpError) {
      if (options.build) return { kind: "unavailable", reason: sharpError.message };
      if (!warned) { warned = true; options.warn(`${sharpError.message} Until it loads, images are shown as they are, not as variants.`); }
      return { kind: "single", url: src, width: entry.width, height: entry.height };
    }
    // The variant's name: the path under /assets/, or an image beside the pages' URL path, without the extension. An
    // asset and a page image may share one (guide/shot); the hash in the URL tells them apart (image-route.ts).
    const name = (src.startsWith(PD_ROUTE_PREFIX.assets) ? src.slice(PD_ROUTE_PREFIX.assets.length) : src.slice(1)).replace(/\.[^./]+$/, "");
    return {
      kind: "variants", width: entry.width, height: entry.height,
      variantUrl: (width, settings) => imageUrl(name,
        imageVariantKeyFromSourceHash(entry.sourceHash, width, settings === "site" && options.siteImages ? options.siteImages : options.images), width),
    };
  };

  return { ready, lookup };
}
