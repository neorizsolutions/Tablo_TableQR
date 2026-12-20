import type { RestaurantImageName } from "./restaurant-media-config";
import screens from "./module-images.json";
import "./module-images.css";

export function ModuleImage({
  name,
  alt,
  priority = false,
  sizes = "100vw",
  className = "",
}: {
  name: RestaurantImageName;
  alt: string;
  priority?: boolean;
  sizes?: string;
  className?: string;
}) {
  const screen = screens[name];
  return (
    <picture className={`web-restaurant-picture web-module-picture ${className}`}>
      <img
        src={screen.src}
        width={screen.width}
        height={screen.height}
        sizes={sizes}
        alt={alt}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "auto"}
        decoding="async"
      />
    </picture>
  );
}
