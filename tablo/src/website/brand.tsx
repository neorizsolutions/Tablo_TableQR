import { FestivalLogoAccent } from "./festival-effects";

export function BrandLogo({
  compact = false,
  seasonal = false,
}: {
  compact?: boolean;
  seasonal?: boolean;
}) {
  return (
    <span className="tablo-brand" aria-hidden="true">
      {seasonal && <FestivalLogoAccent />}
      {compact && (
        <>
          <img
            className="tablo-brand-symbol tablo-symbol-default"
            src="/brand/tablo-symbol-v4.svg"
            width={38}
            height={38}
            alt=""
          />
          <img
            className="tablo-brand-symbol tablo-symbol-inverse"
            src="/brand/tablo-symbol-v4-inverse.svg"
            width={38}
            height={38}
            alt=""
          />
        </>
      )}
      {!compact && (
        <span className="tablo-brand-word">
          <img
            className="tablo-word-default"
            src="/brand/tablo-wordmark-v4.svg"
            width={132}
            height={34}
            alt=""
          />
          <img
            className="tablo-word-inverse"
            src="/brand/tablo-wordmark-v4-inverse.svg"
            width={132}
            height={34}
            alt=""
          />
        </span>
      )}
    </span>
  );
}
