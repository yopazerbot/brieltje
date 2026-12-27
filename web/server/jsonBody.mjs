/**
 * A request's body (its bytes) as an object: none sent is {}. Anything else that JSON can say (null, a number, a list, a
 * text) is refused with 400: every route reads named fields, and `null` made each of them fail with a 500 and a line in the
 * error log, as often as anyone sent it (malformed input).
 */
export function jsonBody(bytes) {
  let b;
  try {
    b = JSON.parse(bytes.toString('utf8') || '{}');
  } catch {
    // no JSON at all: refused below
  }
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw Object.assign(new Error('Bad JSON'), { status: 400 });
  return b;
}
