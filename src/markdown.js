// Turns a guide written as a Markdown outline into the JSON format.
// It is a one-way trip: the JSON file is what the widget reads.
// The format is described in docs/markdown.html.

const GUIDE_KEYS = {
  id: 'id', kind: 'kind', language: 'language', 'language name': 'languageName', 'time zone': 'timeZone',
  start: 'start', stuck: 'stuck', intro: 'intro', note: 'note',
};
const CONTACT_KEYS = ['whatsapp', 'email', 'phone'];
const STEP_KEYS = {
  type: 'type', next: 'next', label: 'label', unit: 'unit', outcome: 'outcome', comment: 'comment',
  min: 'min', max: 'max', decimals: 'decimals', 'max length': 'maxLength', 'min length': 'minLength', format: 'format', optional: 'optional', 'allow future': 'allowFuture',
};
const PART_KEYS = ['id', 'note', 'rule', 'reason', 'link', 'optional', 'only if', 'comment'];
const UNITS = { day: 'Days', days: 'Days', month: 'Months', months: 'Months', year: 'Years', years: 'Years' };

const yes = (v) => /^(yes|true)$/i.test(v);
const no = (v) => /^(no|false)$/i.test(v);
export const slug = (s) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 40);

/** Reads one limit, such as "within 365 days" or "at least 5". Returns the fields of a rule, or null. */
function limit(phrase, type) {
  const p = phrase.trim().toLowerCase();
  if (p === 'otherwise' || p === 'anything else') return { otherwise: true };
  let m;
  if (type === 'date') {
    if ((m = /^(within|older than) (\d+) (days?|months?|years?)$/.exec(p))) {
      return { [(m[1] === 'within' ? 'within' : 'olderThan') + UNITS[m[3]]]: Number(m[2]) };
    }
    if ((m = /^on or (after|before) (\d{4}-\d{2}-\d{2})$/.exec(p))) return { [m[1] === 'after' ? 'onOrAfter' : 'onOrBefore']: m[2] };
    if (p === 'in the future') return { future: true };
    return null;
  }
  const n = '(-?\\d+(?:\\.\\d+)?)';
  if ((m = new RegExp(`^${n} to ${n}$`).exec(p))) return { min: Number(m[1]), max: Number(m[2]) };
  const words = { 'at least': 'min', 'at most': 'max', 'more than': 'above', 'less than': 'below' };
  if ((m = new RegExp(`^(at least|at most|more than|less than) ${n}$`).exec(p))) return { [words[m[1]]]: Number(m[2]) };
  return null;
}

/**
 * Returns { guide, problems }. Each problem is { line, message }, with lines counted from 1.
 * The guide should still go through checkGuide: this only reads the outline.
 */
export function fromMarkdown(source) {
  const lines = String(source).replace(/^\uFEFF/, '').split(/\r?\n/);
  const guide = { guidetree: 1 };
  const steps = {};
  const problems = [];
  const complain = (line, message) => problems.push({ line: line + 1, message });

  let step = null; // { id, data, line, bullets: [], numbered: [], text: [], links: [] }
  let part = null; // the bullet that indented lines belong to
  let paragraph = [];
  const all = [];

  const endParagraph = () => {
    if (!paragraph.length) return;
    const words = paragraph.join(' ');
    if (step) step.text.push(words);
    else if (guide.title !== undefined && guide.intro === undefined) guide.intro = words;
    else complain(paragraph.line, 'This text is not inside a step. Steps begin with "## id: Title".');
    paragraph = [];
  };

  lines.forEach((full, i) => {
    const line = full.trim();
    if (!line) { endParagraph(); return; }
    if (/^<!--.*-->$/.test(line)) return;
    let m;

    if ((m = /^#\s+(.+)$/.exec(line))) {
      endParagraph();
      if (guide.title !== undefined || step) complain(i, 'Only the first line may start with one #. It is the title of the guide.');
      else guide.title = m[1].trim();
      return;
    }
    if ((m = /^##\s+(.+)$/.exec(line))) {
      endParagraph();
      const head = /^([A-Za-z0-9_-]+)\s*:\s*(.+)$/.exec(m[1]);
      const id = head ? head[1] : slug(m[1]);
      if (!head) complain(i, `Write the step as "## id: Title", for example "## ${id || 'first'}: ${m[1].trim()}".`);
      if (Object.hasOwn(steps, id) || id === '__proto__') complain(i, `Two steps are called "${id}".`);
      step = { id, line: i, data: { title: (head ? head[2] : m[1]).trim() }, bullets: [], numbered: [], text: [], links: [] };
      all.push(step);
      if (id !== '__proto__') steps[id] = step.data;
      part = null;
      return;
    }
    if (/^#{3,}/.test(line)) { complain(i, 'Headings below ## are not used. Write the words as plain text.'); return; }

    // Lines indented under a bullet describe that answer, rule or item.
    if (part && /^(\s{2,}|\t)\S/.test(full) && !/^([-*]|\d+[.)])\s/.test(line)) {
      m = /^([a-z ]+?)\s*:\s*(.+)$/i.exec(line);
      const key = m && m[1].toLowerCase();
      if (!PART_KEYS.includes(key)) complain(i, `This indented line is not understood. Under an answer, rule or item, use one of: ${PART_KEYS.join(', ')}.`);
      else if (part.more.some((x) => x.key === key) && key !== 'only if') complain(i, `"${key}" is written twice for the same line.`);
      else part.more.push({ key, value: m[2].trim(), line: i });
      return;
    }

    if ((m = /^[-*]\s+(.+)$/.exec(line))) {
      endParagraph();
      if (!step) { complain(i, 'A list must be inside a step.'); return; }
      const box = /^\[( |x|X)?\]\s+(.+)$/.exec(m[1]);
      const arrow = /^(.*\S)\s*(?:->|→)\s*([A-Za-z0-9_-]+)$/.exec(box ? '' : m[1]);
      part = { line: i, more: [], item: !!box, label: (box ? box[2] : arrow ? arrow[1] : m[1]).trim(), next: arrow ? arrow[2] : undefined };
      step.bullets.push(part);
      return;
    }
    part = null;
    if ((m = /^\d+[.)]\s+(.+)$/.exec(line))) {
      endParagraph();
      if (step) step.numbered.push(m[1].trim()); else complain(i, 'A numbered list must be inside a step.');
      return;
    }
    if ((m = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(line))) {
      endParagraph();
      if (step) step.data.image = { src: m[2], alt: m[1] }; else complain(i, 'An image must be inside a step.');
      return;
    }
    if ((m = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(line))) {
      endParagraph();
      if (step) step.links.push({ label: m[1], url: m[2] }); else complain(i, 'A link must be inside a step.');
      return;
    }
    if ((m = /^(?:->|→)\s*([A-Za-z0-9_-]+)$/.exec(line))) {
      endParagraph();
      if (step) step.data.next = m[1]; else complain(i, 'An arrow must be inside a step.');
      return;
    }
    if (!paragraph.length && (m = /^([a-z ]+?)\s*:\s*(.+)$/i.exec(line))) {
      const key = m[1].toLowerCase();
      const value = m[2].trim();
      if (!step && Object.hasOwn(GUIDE_KEYS, key)) { guide[GUIDE_KEYS[key]] = value; return; }
      if (!step && CONTACT_KEYS.includes(key)) { guide.support = { ...guide.support, [key]: value }; return; }
      if (step && Object.hasOwn(STEP_KEYS, key)) { setting(step, STEP_KEYS[key], value, i); return; }
    }
    if (!paragraph.length) paragraph.line = i;
    paragraph.push(line);
  });
  endParagraph();

  function setting(s, key, value, i) {
    if (['min', 'max'].includes(key) && /^\d{4}-\d{2}-\d{2}$/.test(value)) s.data[key] = value;
    else if (['min', 'max', 'decimals', 'maxLength', 'minLength'].includes(key)) {
      if (/^-?\d+(\.\d+)?$/.test(value)) s.data[key] = Number(value);
      else complain(i, `"${key}" must be a number.`);
    } else if (['optional', 'allowFuture'].includes(key)) {
      if (yes(value)) s.data[key] = true;
      else if (!no(value)) complain(i, `Write "${key === 'optional' ? 'optional' : 'allow future'}: yes" or leave the line out.`);
    } else s.data[key] = value;
  }

  for (const s of all) finish(s);

  function finish(s) {
    const d = s.data;
    if (s.text.length) d.text = s.text.join('\n\n');
    const items = s.bullets.filter((b) => b.item);
    const arrows = s.bullets.filter((b) => !b.item && b.next);
    const plain = s.bullets.filter((b) => !b.item && !b.next);
    if (!d.type) {
      if (items.length) d.type = 'checklist';
      else if (arrows.length) d.type = s.numbered.length ? 'instruction' : 'question';
      else if (plain.length) d.type = 'multiple';
      else if (d.next) d.type = 'instruction';
      else d.type = 'end';
    }
    const isRule = d.type === 'date' || d.type === 'number';
    const taken = new Set();
    const name = (b, fallback) => {
      const own = b.more.find((x) => x.key === 'id');
      let id = own?.value || fallback;
      if (own && taken.has(id)) complain(own.line, `The id "${id}" is used twice in this step.`);
      for (let n = 2; taken.has(id); n++) id = `${fallback}-${n}`;
      taken.add(id);
      return id;
    };
    const extra = (b, target, allowed) => {
      for (const { key, value, line } of b.more) {
        if (key === 'id') continue;
        if (!allowed.includes(key)) { complain(line, `"${key}" cannot be used here.`); continue; }
        if (key === 'optional') {
          if (yes(value)) target.optional = true;
          else if (!no(value)) complain(line, 'Write "optional: yes" or leave the line out.');
          continue;
        }
        if (key === 'only if') {
          const c = /^([A-Za-z0-9_-]+) is (.+)$/.exec(value);
          if (!c) { complain(line, 'Write the condition as "only if: step is answer", or "step is answer, other answer".'); continue; }
          const condition = { step: c[1], is: c[2].split(',').map((x) => x.trim()).filter(Boolean) };
          // Several "only if" lines: all of them must be true.
          target.showIf = target.showIf ? [target.showIf, condition].flat() : condition;
          continue;
        }
        target[key] = value;
      }
    };

    if (d.type === 'checklist') {
      d.items = items.map((b, n) => {
        const optional = /\s*\(optional\)$/i.test(b.label);
        const item = { id: '', label: b.label.replace(/\s*\(optional\)$/i, '') };
        item.id = name(b, slug(item.label) || `item-${n + 1}`);
        if (optional) item.optional = true;
        extra(b, item, ['note', 'link', 'optional', 'only if', 'comment']);
        return item;
      });
      for (const b of [...arrows, ...plain]) complain(b.line, 'Write checklist items as "- [ ] Item".');
    } else if (isRule) {
      d.rules = arrows.map((b, n) => {
        const rule = { id: name(b, `rule-${n + 1}`) };
        for (const phrase of b.label.split(/\s+and\s+/i)) {
          const fields = limit(phrase, d.type);
          if (fields) Object.assign(rule, fields);
          else complain(b.line, d.type === 'date'
            ? `"${phrase}" is not a limit this reads. Use "within 30 days", "older than 2 years", "on or after 2026-01-31", "on or before 2026-01-31", "in the future" or "otherwise".`
            : `"${phrase}" is not a limit this reads. Use "at least 5", "at most 5", "more than 5", "less than 5", "1 to 5" or "otherwise".`);
        }
        rule.next = b.next;
        extra(b, rule, ['rule', 'reason', 'comment']);
        return rule;
      });
      for (const b of [...items, ...plain]) complain(b.line, 'Write each rule as "- limit -> step", for example "- within 30 days -> yes".');
    } else if (d.type === 'multiple') {
      const boxes = s.bullets.filter((b) => !b.item);
      d.options = boxes.map((b, n) => {
        const o = { id: name(b, slug(b.label) || `option-${n + 1}`), label: b.label, ...(b.next ? { next: b.next } : {}) };
        extra(b, o, ['note', 'rule', 'reason', 'comment']);
        return o;
      });
      for (const b of items) complain(b.line, 'Write the boxes of a "choose all that apply" step as "- Box", without [ ].');
    } else if (d.type === 'question' || d.type === 'instruction') {
      if (arrows.length) {
        d.options = arrows.map((b, n) => {
          const o = { id: name(b, slug(b.label) || `answer-${n + 1}`), label: b.label, next: b.next };
          extra(b, o, ['note', 'rule', 'reason', 'comment']);
          return o;
        });
      }
      for (const b of [...plain, ...items]) complain(b.line, 'This answer does not say where it leads. Write "- Answer -> step".');
    } else {
      for (const b of s.bullets) complain(b.line, `A step of type "${d.type}" has no list of answers.`);
    }

    if (s.numbered.length) {
      if (d.type === 'instruction') d.list = s.numbered;
      else complain(s.line, 'A numbered list only shows in an instruction step. Add "type: instruction" or remove the list.');
    }
    if (s.links.length) {
      if (['checklist', 'support', 'end'].includes(d.type)) d.links = s.links;
      else complain(s.line, 'Links only show on a checklist, a support step or a result.');
    }
    // Type, title and text first, so the JSON reads in the order a person expects.
    const { type, title, text, ...rest } = d;
    if (s.id !== '__proto__' && steps[s.id] === d) steps[s.id] = { type, title, ...(text === undefined ? {} : { text }), ...rest };
  }

  if (guide.title === undefined) complain(0, 'Start the file with "# Title of the guide".');
  if (!all.length) complain(0, 'The guide has no steps. Steps begin with "## id: Title".');
  if (guide.start === undefined && all.length) guide.start = all[0].id;
  guide.steps = steps;
  return { guide, problems };
}
