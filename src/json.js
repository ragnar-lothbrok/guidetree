// JSON.parse silently keeps only the last of two steps with the same name.
// This finds such repeats so the checker can report them.

export function parseGuide(source) {
  const clean = source.replace(/^\uFEFF/, '');
  return { guide: JSON.parse(clean), repeated: repeatedKeys(clean) };
}

/** Expects valid JSON. Returns the repeated names as paths, for example "steps.lights". */
export function repeatedKeys(source) {
  const found = [];
  const stack = [];
  const token = /"(?:[^"\\]|\\.)*"|[{}[\],:]/g;
  let pending = null;
  let m;
  while ((m = token.exec(source))) {
    const c = m[0];
    const top = stack[stack.length - 1];
    if (c === '{' || c === '[') {
      stack.push({ keys: c === '{' ? new Set() : null, name: null, index: 0 });
    } else if (c === '}' || c === ']') {
      stack.pop();
    } else if (c === ',') {
      if (top) { top.name = null; top.index++; }
    } else if (c === ':') {
      if (top.keys.has(pending)) found.push([...stack.slice(0, -1).map((s) => s.name ?? s.index), pending].join('.'));
      top.keys.add(pending);
      top.name = pending;
    } else {
      pending = JSON.parse(c);
    }
  }
  return found;
}
