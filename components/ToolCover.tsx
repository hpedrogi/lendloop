import Image from "next/image";

type ToolCoverProps = {
  toolName: string;
  imageUrl: string | null;
  /** Tailwind height class; the photo always fills the card's width. */
  heightClass?: string;
  /** Rendered width hint for the image optimizer; defaults to a grid card. */
  sizes?: string;
};

const GRID_CARD_SIZES =
  "(min-width: 1280px) 25vw, (min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw";

// Cover photo at the top of a tool card. Tools listed before photos existed
// have none, so they keep the illustrated placeholder.
export function ToolCover({
  toolName,
  imageUrl,
  heightClass = "h-40",
  sizes = GRID_CARD_SIZES,
}: ToolCoverProps) {
  if (imageUrl === null) {
    return (
      <div
        aria-hidden="true"
        className={`flex ${heightClass} items-center justify-center bg-gradient-to-br from-primary/10 via-muted to-primary-fixed/30 text-primary`}
      >
        <ToolGlyph />
      </div>
    );
  }

  return (
    <div className={`relative ${heightClass} overflow-hidden bg-muted`}>
      <Image
        src={imageUrl}
        alt={`Photo of ${toolName}`}
        fill
        sizes={sizes}
        className="object-cover transition-transform duration-500 group-hover:scale-105"
      />
    </div>
  );
}

function ToolGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-10 transition-transform duration-500 group-hover:scale-110"
    >
      <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z" />
    </svg>
  );
}
