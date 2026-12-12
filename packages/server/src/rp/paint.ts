/** The few styles a terminal table uses. Without colour every one of them returns the text as it is. */
export interface Paint {
  bold: (text: string) => string;
  dim: (text: string) => string;
  red: (text: string) => string;
  yellow: (text: string) => string;
  green: (text: string) => string;
  /** A link the terminal can open, where it knows how. Elsewhere it is plain text. */
  link: (text: string, url: string) => string;
}

const same = (text: string) => text;
const wrap = (open: number, close: number) => (text: string) =>
  text === '' ? text : `\u001b[${open}m${text}\u001b[${close}m`;

export function paintFor(color: boolean): Paint {
  if (!color) {
    return { bold: same, dim: same, red: same, yellow: same, green: same, link: same };
  }
  return {
    bold: wrap(1, 22),
    dim: wrap(2, 22),
    red: wrap(31, 39),
    yellow: wrap(33, 39),
    green: wrap(32, 39),
    // Only web addresses, so that nothing the cache holds can make a terminal open anything else.
    link: (text, url) =>
      /^https?:\/\/[^\s\p{Cc}]+$/u.test(url)
        ? `\u001b]8;;${url}\u001b\\${text}\u001b]8;;\u001b\\`
        : text,
  };
}

/** Text from the cache, with anything that could steer a terminal taken out. */
export function plain(text: string): string {
  return text.replace(/\p{Cc}/gu, ' ');
}
