/**
 * The Home hero is a full-width picture, so a "medium" background looks soft on a big window. Addons usually serve the same image in
 * several sizes and say which in the address; ask for the biggest where we recognise the pattern:
 *   Metahub (Cinemeta)  …/background/medium/tt123/img   →  …/background/large/tt123/img
 *   TMDB                …/t/p/w780/abc.jpg              →  …/t/p/original/abc.jpg
 * Anything else is returned unchanged. The caller falls back to the original address if the bigger one fails to load.
 */
export function sharpBackdrop(url: string | null | undefined): string | null {
  if (!url) return null;
  return url
    .replace(/(\/background\/)(?:small|medium)(\/)/i, "$1large$2")
    .replace(/(\/t\/p\/)w(?:300|500|780|1280)(\/)/i, "$1original$2");
}

/** The same for a poster shown larger than a list thumbnail: Metahub's "small" (300 wide) and TMDB's w92…w342 become about 500 wide. The caller falls back to the original address. */
export function sharpPoster(url: string | null | undefined): string | null {
  if (!url) return null;
  return url.replace(/(\/poster\/)small(\/)/i, "$1medium$2").replace(/(\/t\/p\/)w(?:92|154|185|342)(\/)/i, "$1w500$2");
}

/** The other way round, for a picture that is only blurred into light (see HomeGlow): the smallest copy there is. */
export function glowBackdrop(url: string): string {
  return url.replace(/(\/(?:background|poster)\/)(?:medium|large)(\/)/i, "$1small$2").replace(/(\/t\/p\/)(?:original|w\d+)(\/)/i, "$1w300$2");
}

/** A poster drawn small, `width` pixels across: the smallest copy that is still sharp. The caller falls back to the original address. */
export function thumbPoster(url: string, width: number): string {
  return url
    .replace(/(\/poster\/)(?:medium|large)(\/)/i, "$1small$2")
    .replace(/(images\.justwatch\.com\/poster\/\d+\/)s\d+(\/)/i, `$1${width <= 180 ? "s166" : width <= 300 ? "s276" : "s332"}$2`)
    .replace(/(\/t\/p\/)(?:original|w\d+)(\/)/i, `$1${width <= 200 ? "w185" : "w342"}$2`);
}
