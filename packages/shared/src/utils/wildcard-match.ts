/**
 * Simple wildcard matcher. Converts `*` to `.*` regex, anchored.
 * Only supports `*` as wildcard. Special regex chars are escaped.
 */
export function wildcardMatch(pattern: string, value: string): boolean {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  const regexStr = '^' + escaped.replace(/\*/g, '.*') + '$';
  return new RegExp(regexStr).test(value);
}
