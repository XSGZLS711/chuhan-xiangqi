/** The page's canonical address, for search engines, is the one it was loaded at. Once the
 * address changes in place it names another screen, and a browser's share menu may prefer it
 * to the address shown: a room's link would send a friend to the lobby. */
export function forgetCanonical() {
  document
    .querySelectorAll('link[rel="canonical"], meta[property="og:url"]')
    .forEach((tag) => tag.remove());
}
