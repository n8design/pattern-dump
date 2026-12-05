// The old addresses redirectFrom takes and refuses, in one place: the build's front matter check
// (storefront-frontmatter.spec.ts) and the published schema (frontmatter-schema.spec.ts) both read these lists, so a
// change to the build's rule that the schema doesn't follow fails a test.

/** Old addresses from other generators that the build takes: any case, underscores, dots, escapes, a folder
 *  with or without its slash, a file ending in .html or .htm. */
export const OLD_ROUTES_TAKEN = ["/2019/My_Post/", "/Downloads/Guide.html", "/my%20notes/", "/my notes/", "/v1.2/", "/Old.Page.html",
  "/caf%C3%A9/", "/old-page", "/2019/My_Post", "/old.htm"];

/** Addresses the build refuses as no old route at all, each on its own: dots, empty parts, schemes, backslashes,
 *  control characters, escaped separators. */
export const OLD_ROUTES_REFUSED = ["/x.htm#y", "/x.html?y", "/../x.html", "x.html", "/a/./x.html", "/.html", "/a/.", "/a/..",
  "/a//b/", "//evil.example/x/", "/https:/x/", "/javascript:x/", "/a\\b/", "/a%2Fb/", "/a%2fb/", "/%2E%2E/x/",
  "/a%2e/", "/a%5Cb/", "/a%00b/", "/a%0Ab/", "/a%zz/", "/a\tb/", "/a/../x.pdf", "/old-page."];

/** Old addresses of another kind of file: refused too, with a message of their own, since only the host's
 *  redirect rules can move them. */
export const OTHER_FILES = ["/Downloads/Guide.pdf", "/old/page.aspx", "/index.php", "/old/page.HTML", "/feed.xml"];
