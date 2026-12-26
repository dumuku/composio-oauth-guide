import type { Capability } from "@/lib/schema";
import {
  BuildingIcon,
  ContactsIcon,
  DocumentIcon,
  EditIcon,
  KeyIcon,
  ListIcon,
  MailIcon,
  MessageIcon,
  OrderIcon,
  ProductIcon,
  SendIcon,
} from "./icons";

const ICONS = {
  list: ListIcon,
  building: BuildingIcon,
  message: MessageIcon,
  send: SendIcon,
  document: DocumentIcon,
  mail: MailIcon,
  contacts: ContactsIcon,
  product: ProductIcon,
  edit: EditIcon,
  order: OrderIcon,
};

export function CapabilityIcon({
  icon,
  className,
}: {
  icon: Capability["icon"];
  className?: string;
}) {
  const Icon = icon ? ICONS[icon] : KeyIcon;
  return <Icon className={className} />;
}
