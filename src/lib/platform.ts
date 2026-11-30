/** True on iPhone / iPad / Android webviews. */
export const isTouchDevice =
  typeof navigator !== "undefined" && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

export const isIOS = typeof navigator !== "undefined" && /iPhone|iPad|iPod/i.test(navigator.userAgent);

/**
 * The phone layout: navigation stack, sheets, keyboard toolbar.
 * iPads and wide windows keep the desktop layout, which has room for the sidebar.
 */
export function wantsMobileUI(): boolean {
  if (typeof window === "undefined") return false;
  const narrow = window.matchMedia("(max-width: 700px)").matches;
  const phone = /iPhone|iPod|Android.+Mobile/i.test(navigator.userAgent);
  return narrow || phone;
}
