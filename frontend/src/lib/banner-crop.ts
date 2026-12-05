/** The pictures a banner can have. "wide" is required; phone and tablet are optional. */
export const BANNER_SIZES = {
  wide: { width: 2156, height: 198 },
  tablet: { width: 1536, height: 512 },
  mobile: { width: 1080, height: 216 },
} as const;
export type BannerScreen = keyof typeof BANNER_SIZES;
export const MAX_PICTURES = 3; // for each screen; the server checks it too

/**
 * The part of a picture (in its own pixels) that becomes the banner: the largest area of the target's shape at zoom 1,
 * smaller as the zoom grows, centred where asked (0 to 1) but never outside the picture.
 */
export function cropArea(width: number, height: number, zoom: number, centre: { x: number; y: number }, target: { width: number; height: number } = BANNER_SIZES.wide) {
  const ratio = target.width / target.height;
  const w = Math.min(width, height * ratio) / Math.max(1, zoom);
  const h = w / ratio;
  const clamp = (value: number, max: number) => Math.min(Math.max(0, value), Math.max(0, max));
  return { x: clamp(centre.x * width - w / 2, width - w), y: clamp(centre.y * height - h / 2, height - h), width: w, height: h };
}
