declare const __ASHEN_BUNDLE__: Record<string, string> | undefined;

// The release HTML resolves the same paths from embedded assets, even on file://.
export function asset(path: string) {
  if (typeof __ASHEN_BUNDLE__ !== 'undefined') return __ASHEN_BUNDLE__[path];
  return new URL(import.meta.env.BASE_URL + path, document.baseURI).href;
}
