import type { SVGProps } from "react";

// A small set of icons on a 16 px grid. They are decorative: the text next to
// each one carries the meaning.

function Icon({ children, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}

type Props = SVGProps<SVGSVGElement>;

export const SearchIcon = (props: Props) => (
  <Icon {...props}>
    <circle cx="7" cy="7" r="4.5" />
    <path d="m10.5 10.5 3 3" />
  </Icon>
);

export const ArrowRightIcon = (props: Props) => (
  <Icon {...props}>
    <path d="M3 8h10M9 4l4 4-4 4" />
  </Icon>
);

export const ArrowLeftIcon = (props: Props) => (
  <Icon {...props}>
    <path d="M13 8H3M7 4 3 8l4 4" />
  </Icon>
);

export const ExternalIcon = (props: Props) => (
  <Icon {...props}>
    <path d="M6 3.5H3.5v9h9V10M9 3.5h3.5V7M12.5 3.5 7.5 8.5" />
  </Icon>
);

export const ChevronIcon = (props: Props) => (
  <Icon {...props}>
    <path d="m4 6 4 4 4-4" />
  </Icon>
);

export const CheckIcon = (props: Props) => (
  <Icon {...props}>
    <path d="m3.5 8.5 3 3 6-7" />
  </Icon>
);

export const CrossIcon = (props: Props) => (
  <Icon {...props}>
    <path d="m4 4 8 8M12 4l-8 8" />
  </Icon>
);

export const CopyIcon = (props: Props) => (
  <Icon {...props}>
    <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
    <path d="M10.5 5.5V4A1.5 1.5 0 0 0 9 2.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h1.5" />
  </Icon>
);

export const LinkIcon = (props: Props) => (
  <Icon {...props}>
    <path d="M6.5 9.5 9.5 6.5M7 4.5l1-1a3.2 3.2 0 0 1 4.5 4.5l-1 1M9 11.5l-1 1A3.2 3.2 0 0 1 3.5 8l1-1" />
  </Icon>
);

export const AlertIcon = (props: Props) => (
  <Icon {...props}>
    <path d="M8 2.5 14 13H2L8 2.5ZM8 6.8v2.8M8 11.4v.1" />
  </Icon>
);

export const ClockIcon = (props: Props) => (
  <Icon {...props}>
    <circle cx="8" cy="8" r="6" />
    <path d="M8 4.8V8l2.2 1.4" />
  </Icon>
);

export const ShieldIcon = (props: Props) => (
  <Icon {...props}>
    <path d="M8 1.8 13 3.6v4c0 3-2 5.3-5 6.6-3-1.3-5-3.6-5-6.600v-4l5-1.800Z" />
    <path d="m5.9 8 1.5 1.5 2.8-3" />
  </Icon>
);

export const FlagIcon = (props: Props) => (
  <Icon {...props}>
    <path d="M3.5 14V2.500M3.5 3h8.500l-1.8 2.900L12 8.800H3.5" />
  </Icon>
);

/** Something an agent can do. */
export const AgentIcon = (props: Props) => (
  <Icon {...props}>
    <rect x="2.5" y="5.5" width="11" height="7.5" rx="2" />
    <path d="M8 5.500V3M6 8.800v.900M10 8.800v.9" />
    <circle cx="8" cy="2.3" r=".7" fill="currentColor" />
  </Icon>
);

export const UserIcon = (props: Props) => (
  <Icon {...props}>
    <circle cx="8" cy="5.2" r="2.7" />
    <path d="M3 13.500c.5-2.7 2.5-4 5-4s4.5 1.3 5 4" />
  </Icon>
);

export const UsersIcon = (props: Props) => (
  <Icon {...props}>
    <circle cx="6" cy="5.5" r="2.3" />
    <path d="M1.8 13c.4-2.4 2-3.6 4.2-3.600s3.8 1.2 4.2 3.600M10.5 3.400a2.3 2.3 0 0 1 0 4.200M12 9.800c1.2.5 2 1.6 2.3 3.2" />
  </Icon>
);

export const BuildingIcon = (props: Props) => (
  <Icon {...props}>
    <path d="M3 13.500v-10L9 2v11.500M9 6l4 1.200v6.300M1.8 13.500h12.400M5.4 6h1.200M5.4 8.500h1.200M5.4 11h1.2" />
  </Icon>
);

export const GlobeIcon = (props: Props) => (
  <Icon {...props}>
    <circle cx="8" cy="8" r="6" />
    <path d="M2 8h12M8 2c2 1.8 2.6 3.8 2.6 6S10 12.2 8 14c-2-1.8-2.6-3.8-2.6-6S6 3.8 8 2Z" />
  </Icon>
);

export const ListIcon = (props: Props) => (
  <Icon {...props}>
    <path d="M6 4h7.500M6 8h7.500M6 12h7.500M2.8 4h.1M2.8 8h.1M2.8 12h.1" />
  </Icon>
);

export const MessageIcon = (props: Props) => (
  <Icon {...props}>
    <path d="M2.5 3.500h11v7.500H7.500l-3 2.500V11h-2v-7.500ZM5.5 6.300h5M5.5 8.500h3" />
  </Icon>
);

export const SendIcon = (props: Props) => (
  <Icon {...props}>
    <path d="M13.5 2.500 7 9M13.5 2.500l-4 11L7 9 2.500 6.500l11-4Z" />
  </Icon>
);

export const DocumentIcon = (props: Props) => (
  <Icon {...props}>
    <path d="M4 2h5.500L12.500 5v9H4V2ZM6.300 7.500h4M6.300 10.500h4" />
  </Icon>
);

export const MailIcon = (props: Props) => (
  <Icon {...props}>
    <rect x="2" y="3.5" width="12" height="9" rx="1.5" />
    <path d="m2.6 4.6 5.4 4 5.4-4" />
  </Icon>
);

export const ContactsIcon = (props: Props) => (
  <Icon {...props}>
    <rect x="3.5" y="2" width="9.500" height="12" rx="1.5" />
    <circle cx="8.2" cy="6.4" r="1.500" />
    <path d="M5.700 11c.4-1.4 1.3-2 2.500-2s2.100.600 2.500 2M2 5h1.500M2 8h1.500M2 11h1.500" />
  </Icon>
);

export const ProductIcon = (props: Props) => (
  <Icon {...props}>
    <path d="M8 1.800 13.500 4.700v6.600L8 14.200l-5.500-2.900V4.700L8 1.800ZM2.700 4.800 8 7.600l5.300-2.800M8 7.600v6.400" />
  </Icon>
);

export const OrderIcon = (props: Props) => (
  <Icon {...props}>
    <path d="M1.800 2.500h1.700l1.500 7.500h7l1.500-5.500H4M5.600 13.300h.1M11.200 13.300h.1" />
  </Icon>
);

export const KeyIcon = (props: Props) => (
  <Icon {...props}>
    <circle cx="5.3" cy="10.7" r="2.8" />
    <path d="m7.3 8.7 5.7-5.700M10.5 5.500l2 2" />
  </Icon>
);

export const EditIcon = (props: Props) => (
  <Icon {...props}>
    <path d="M3 13l.6-2.800L10.8 3l2.2 2.2-7.2 7.200L3 13Z" />
  </Icon>
);

export const CompareIcon = (props: Props) => (
  <Icon {...props}>
    <rect x="2.5" y="3" width="4.5" height="10" rx="1" />
    <rect x="9" y="3" width="4.5" height="10" rx="1" />
  </Icon>
);

/** We did it ourselves. */
export const TestedIcon = (props: Props) => (
  <Icon {...props}>
    <circle cx="8" cy="8" r="6.25" fill="currentColor" stroke="none" />
    <path d="m5.2 8.3 1.9 1.9 3.7-4.2" stroke="white" />
  </Icon>
);

/** An official page says so. */
export const DocumentedIcon = (props: Props) => (
  <Icon {...props}>
    <path d="M4 2.5h5L12 5.5v8H4v-11ZM6.2 8h3.6M6.2 10.5h3.6" />
  </Icon>
);

/** We concluded it. */
export const InferredIcon = (props: Props) => (
  <Icon {...props}>
    <circle cx="8" cy="8" r="5.75" strokeDasharray="2.6 2.4" />
    <circle cx="8" cy="8" r="1.4" fill="currentColor" stroke="none" />
  </Icon>
);

/** A number that we worked out and did not measure. */
export const EstimateIcon = (props: Props) => (
  <Icon {...props}>
    <path d="M3 6.3c1.7-1.8 3.3-1.8 5 0s3.3 1.8 5 0M3 10.7c1.7-1.8 3.3-1.8 5 0s3.3 1.8 5 0" />
  </Icon>
);

/** The sources are missing or disagree. */
export const UncertainIcon = (props: Props) => (
  <Icon {...props}>
    <circle cx="8" cy="8" r="6" />
    <path d="M6.3 6.4a1.75 1.75 0 1 1 2.5 1.6c-.5.25-.8.6-.8 1.1M8 11.2v.1" />
  </Icon>
);

/** Two routes that lead to the same place. */
export const ProductMark = (props: Props) => (
  <svg
    width="28"
    height="28"
    viewBox="0 0 28 28"
    fill="none"
    aria-hidden="true"
    {...props}
  >
    <rect width="28" height="28" rx="7" fill="var(--color-accent)" />
    <path
      d="M7.5 9h4.2c4.4 0 2.8 5 7.2 5"
      stroke="white"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
    <path
      d="M7.5 19h4.2c4.4 0 2.8-5 7.2-5"
      stroke="white"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeDasharray="0.1 3.6"
    />
    <circle cx="20.3" cy="14" r="2.5" fill="white" />
  </svg>
);
