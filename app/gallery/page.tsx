import { GalleryView } from "@/components/organisms/gallery/gallery-view";

/**
 * Gallery page: every checked photo as a tile, with date and classification filters.
 *
 * @returns The page content. The app shell wraps it.
 */
export default function GalleryPage() {
  return <GalleryView />;
}
