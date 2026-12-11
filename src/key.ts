/** Separator between the series key and the field name inside a TSM key. */
export const FIELD_SEPARATOR = '#!~#';

export interface ParsedKey {
  /** The series key, e.g. `cpu,host=a` (still escaped as in line protocol). */
  seriesKey: string;
  measurement: string;
  tags: Record<string, string>;
  field: string;
}

/** Splits `s` on `sep` characters that are not escaped with a backslash. */
function splitUnescaped(s: string, sep: string): string[] {
  const parts: string[] = [];
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\' && i + 1 < s.length) {
      cur += c + s[i + 1];
      i++;
    } else if (c === sep) {
      parts.push(cur);
      cur = '';
    } else {
      cur += c;
    }
  }
  parts.push(cur);
  return parts;
}

function unescape(s: string): string {
  return s.replace(/\\([, =])/g, '$1');
}

/**
 * Parses a TSM composite key (`measurement,tag=value#!~#field`) into its parts.
 * Measurement, tag keys and tag values are unescaped (`\,` `\ ` `\=`).
 */
export function parseKey(key: string): ParsedKey {
  const sep = key.indexOf(FIELD_SEPARATOR);
  const seriesKey = sep === -1 ? key : key.slice(0, sep);
  const field = sep === -1 ? '' : key.slice(sep + FIELD_SEPARATOR.length);

  const [measurement, ...tagParts] = splitUnescaped(seriesKey, ',');
  const tags: Record<string, string> = {};
  for (const part of tagParts) {
    const [k, ...rest] = splitUnescaped(part, '=');
    // defineProperty, not assignment, so a tag named "__proto__" can't touch the prototype.
    Object.defineProperty(tags, unescape(k), {
      value: unescape(rest.join('=')),
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return { seriesKey, measurement: unescape(measurement), tags, field };
}
