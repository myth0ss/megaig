export function videoReturnPath(value: unknown): `/video/${string}` | null {
  if (typeof value !== "string" || !/^\/video\/[a-zA-Z0-9_-]{1,80}(?:\?comments=1)?$/.test(value)) return null;
  return value as `/video/${string}`;
}
