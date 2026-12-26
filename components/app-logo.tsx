import Image from "next/image";

const SIZES = {
  small: "size-8 rounded-lg p-1.5 text-sm",
  medium: "size-12 rounded-xl p-2.5 text-lg",
  large: "size-14 rounded-xl p-3 text-xl",
};

/** An app's logo, or its first letter when the guide has none. */
export function AppLogo({
  name,
  logo,
  size = "medium",
}: {
  name: string;
  logo?: string | null;
  size?: keyof typeof SIZES;
}) {
  return (
    <span
      className={`flex shrink-0 items-center justify-center border border-line bg-white font-medium text-ink ${SIZES[size]}`}
    >
      {logo ? (
        <Image src={logo} alt="" width={40} height={40} unoptimized />
      ) : (
        <span aria-hidden="true">{name[0]}</span>
      )}
    </span>
  );
}
