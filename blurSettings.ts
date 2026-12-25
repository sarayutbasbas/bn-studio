// Older edits stored either the lens or the effect in the same blur field.
export function blurSettings(a) {
  const legacyEffect = a.blurFilter && a.blurPower == null;
  return {
    blur: legacyEffect ? 0 : a.blur || 0,
    blurPower: legacyEffect ? a.blur || 0 : a.blurPower || 0,
  };
}
