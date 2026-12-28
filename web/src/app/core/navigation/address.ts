/** The address without its query and fragment, and without a slash at the end: "/projects/1/costs/?new=1" gives "/projects/1/costs". */
export function pathOf(url: string): string {
  return (url.split(/[?#]/)[0] ?? url).replace(/(.)\/$/, '$1');
}

/** How well an address matches a prefix: the length of the prefix when it is the address or a folder over it, else 0. */
export function matchLength(path: string, prefix: string): number {
  return path === prefix || path.startsWith(`${prefix}/`) ? prefix.length : 0;
}

/** The position of the entry an address belongs to: the longest prefix wins, so "/purchasing/suppliers" beats "/purchasing". -1 for none. */
export function bestMatch(path: string, prefixesOf: readonly (readonly string[])[]): number {
  let best = -1;
  let length = 0;
  prefixesOf.forEach((prefixes, index) => {
    for (const prefix of prefixes) {
      const match = matchLength(path, prefix);
      if (match > length) {
        best = index;
        length = match;
      }
    }
  });
  return best;
}
