import type { Audience } from "@/lib/schema";
import { GlobeIcon, UserIcon, UsersIcon } from "./icons";

const ICONS = { personal: UserIcon, internal: UsersIcon, external: GlobeIcon };

export function AudienceIcon({
  audience,
  className,
}: {
  audience: Audience;
  className?: string;
}) {
  const Icon = ICONS[audience];
  return <Icon className={className} />;
}
