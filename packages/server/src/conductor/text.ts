/** The longest a mission's or an agent's name may be. */
export const NAME_MAX = 120;
/** The longest an attention item's title may be. */
export const TITLE_MAX = 300;
/** The longest any other text from Conductor may be. */
export const OTHER_MAX = 80;

/**
 * Characters that end a line. They become a space, so two words on two
 * lines stay two words on one.
 */
const BREAKS = /[\n\r\t\v\f\u0085\u2028\u2029]/g;

/**
 * Characters that are never shown: the other control characters (C0, DEL
 * and C1), the marks that turn text around (which could make a name read
 * backwards or hide part of it), the ones of no width and the fillers that
 * show as nothing (which could make two different names look the same),
 * and the tag characters, which can carry a whole hidden text that another
 * agent reading the name would still see.
 */
const UNSEEN =
  // eslint-disable-next-line no-control-regex -- removing control characters is the point
  /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u115f\u1160\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2069\u3164\ufeff\uffa0\ufff9-\ufffb\u{e0000}-\u{e007f}]|\u034f/gu;

/**
 * A text from Conductor made safe to keep and show: in one normal form,
 * on one line, without invisible or reordering characters, without white
 * space at either end and no longer than `max` characters. Every string
 * Conductor sends goes through this before it is stored, so a name can
 * neither break a page nor pretend to be something it is not.
 */
export function text(value: string, max: number): string {
  // Normal form last: a hidden character between a letter and its accent
  // would otherwise keep the two apart.
  const cleaned = value
    .replace(BREAKS, ' ')
    .replace(UNSEEN, '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim();
  // Counted in characters, not in UTF-16 units, so the cut never splits one in two.
  const characters = Array.from(cleaned);
  return characters.length <= max ? cleaned : characters.slice(0, max).join('').trimEnd();
}
