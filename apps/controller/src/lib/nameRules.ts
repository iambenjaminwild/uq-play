/** Display-name rules for the join screen — shared with tests. */

export const NAME_KEY = 'uqname';
export const NAME_MAX = 16;

/** collapse inner whitespace + trim — a name is 1–16 printable chars */
export const cleanName = (v: string) => v.replace(/\s+/g, ' ').trim();

export const nameOk = (v: string) => {
  const c = cleanName(v);
  return c.length >= 1 && c.length <= NAME_MAX;
};
