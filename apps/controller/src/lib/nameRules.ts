/** Display-name rules for the join screen — shared with tests. */

export const NAME_KEY = 'uqname';
export const NAME_MAX = 16;

// strip control/format/private-use chars (zero-width, RTL overrides, BOM…)
// so what you type is what the TV shows — uq's stageName() enforces the rest
const STRIP = /[\p{Cc}\p{Cf}\p{Co}]/gu;

/** collapse inner whitespace + trim — a name is 1–16 printable chars */
export const cleanName = (v: string) => v.replace(/\uFEFF/g, '').replace(/\s+/g, ' ').replace(STRIP, '').trim();

export const nameOk = (v: string) => {
  const c = cleanName(v);
  return c.length >= 1 && c.length <= NAME_MAX;
};
