// Numbers as customers type them: 1,500.5 in one language is 1.500,5 in another.

// The digit zero in the scripts people type numbers in. The other nine follow it.
const ZEROS = [0x660, 0x6f0, 0x966, 0x9e6, 0xa66, 0xae6, 0xb66, 0xbe6, 0xc66, 0xce6, 0xd66, 0xe50, 0xff10];

const plainDigit = (c) => {
  const code = c.charCodeAt(0);
  const zero = ZEROS.find((z) => code >= z && code <= z + 9);
  return zero === undefined ? c : String(code - zero);
};

/** Does this language write a half as 0,5? */
export function usesDecimalComma(language) {
  try {
    return new Intl.NumberFormat(language || 'en').formatToParts(1.5).some((p) => p.type === 'decimal' && p.value === ',');
  } catch { return false; }
}

/** Reads a typed number in the customer's language. Refuses anything unclear. */
export function parseNumber(input, language = 'en') {
  let s = String(input ?? '').trim().replace(/[^\x00-\x7f]/g, plainDigit).replace(/٫/g, '.').replace(/[−–]/g, '-'); // eslint-disable-line no-control-regex
  if (/^-?\d{1,3}(٬\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/٬/g, '');
  if (usesDecimalComma(language)) {
    // 1.500,5 and 1 500,5. One dot before three digits groups thousands here, so 1.500 is fifteen hundred.
    if (/^-?\d{1,3}([.\s'’])\d{3}(\1\d{3})*(,\d+)?$/.test(s)) s = s.replace(/[.\s'’]/g, '');
    s = s.replace(/^(-?\d*),(\d+)$/, '$1.$2');
  } else if (/^-?\d{1,3}(,\d{2,3})*,\d{3}(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) && Math.abs(n) < 1e12 ? n : null;
}

/** A number, or a saved answer like "2.5", the way this language writes it. */
export const showNumber = (n, language) => (usesDecimalComma(language) ? String(n).replace('.', ',') : String(n));
