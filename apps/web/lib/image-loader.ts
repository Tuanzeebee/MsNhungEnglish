// next/image loader: Unsplash resizes on its CDN, local files are served as-is.
// No Next image optimizer (and no sharp native build) needed.
export default function imageLoader({
  src,
  width,
  quality,
}: {
  src: string;
  width: number;
  quality?: number;
}) {
  if (!src.startsWith('https://images.unsplash.com/')) return src;
  return `${src}&w=${width}&q=${quality ?? 75}`;
}
