/**
 * Public origin for the join page — used for share links / QR deep links.
 * Override at build time with VITE_PUBLIC_ORIGIN; defaults to the custom domain.
 */
export const PUBLIC_ORIGIN: string =
  (import.meta.env.VITE_PUBLIC_ORIGIN as string | undefined)?.replace(/\/$/, '') ??
  'https://play.benjaminwild.co.uk';

export const PUBLIC_HOST = new URL(PUBLIC_ORIGIN).host;

export function roomUrl(code: string): string {
  return `${PUBLIC_ORIGIN}/${code}`;
}
