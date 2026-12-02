export interface PlanPrice {
  price: string;
  monthly: string;
  perThousand: string;
  href: string;
}

export interface Plan {
  id: string;
  name: string;
  emails: string;
  emailsShort: string;
  subscribers: string;
  bar: number;
  prices: {
    month: PlanPrice;
    year: PlanPrice;
  };
}

export const plans: Plan[] = [
  {
    id: "starter",
    name: "Starter",
    emails: "20,000",
    emailsShort: "20K",
    subscribers: "10,000",
    bar: 0.2514866859365871,
    prices: {
      month: {
        price: "$19",
        monthly: "$1.58",
        perThousand: "$0.95",
        href: "/billing/checkout?plan=starter&interval=month",
      },
      year: {
        price: "$190",
        monthly: "$15.83",
        perThousand: "$0.79",
        href: "/billing/checkout?plan=starter&interval=year",
      },
    },
  },
  {
    id: "growth",
    name: "Growth",
    emails: "75,000",
    emailsShort: "75K",
    subscribers: "40,000",
    bar: 0.34996355115805833,
    prices: {
      month: {
        price: "$39",
        monthly: "$3.25",
        perThousand: "$0.52",
        href: "/billing/checkout?plan=growth&interval=month",
      },
      year: {
        price: "$390",
        monthly: "$32.50",
        perThousand: "$0.43",
        href: "/billing/checkout?plan=growth&interval=year",
      },
    },
  },
  {
    id: "pro",
    name: "Pro",
    emails: "200,000",
    emailsShort: "200K",
    subscribers: "100,000",
    bar: 0.4472135954999579,
    prices: {
      month: {
        price: "$79",
        monthly: "$6.58",
        perThousand: "$0.40",
        href: "/billing/checkout?plan=pro&interval=month",
      },
      year: {
        price: "$790",
        monthly: "$65.83",
        perThousand: "$0.33",
        href: "/billing/checkout?plan=pro&interval=year",
      },
    },
  },
  {
    id: "scale",
    name: "Scale",
    emails: "500,000",
    emailsShort: "500K",
    subscribers: "250,000",
    bar: 0.5623413251903491,
    prices: {
      month: {
        price: "$149",
        monthly: "$12.42",
        perThousand: "$0.30",
        href: "/billing/checkout?plan=scale&interval=month",
      },
      year: {
        price: "$1,490",
        monthly: "$124.17",
        perThousand: "$0.25",
        href: "/billing/checkout?plan=scale&interval=year",
      },
    },
  },
  {
    id: "max",
    name: "Max",
    emails: "2,000,000",
    emailsShort: "2M",
    subscribers: "1,000,000",
    bar: 0.7952707287670506,
    prices: {
      month: {
        price: "$349",
        monthly: "$29.08",
        perThousand: "$0.17",
        href: "/billing/checkout?plan=max&interval=month",
      },
      year: {
        price: "$3,490",
        monthly: "$290.83",
        perThousand: "$0.15",
        href: "/billing/checkout?plan=max&interval=year",
      },
    },
  },
  {
    id: "ultra",
    name: "Ultra",
    emails: "5,000,000",
    emailsShort: "5M",
    subscribers: "2,500,000",
    bar: 1,
    prices: {
      month: {
        price: "$799",
        monthly: "$66.58",
        perThousand: "$0.16",
        href: "/billing/checkout?plan=ultra&interval=month",
      },
      year: {
        price: "$7,990",
        monthly: "$665.83",
        perThousand: "$0.13",
        href: "/billing/checkout?plan=ultra&interval=year",
      },
    },
  },
];

export const planFeatures: string[] = [
  "Campaigns",
  "Scheduling",
  "Automations",
  "Segments",
  "Website",
  "Your own domain",
  "Signup forms",
  "Welcome emails",
  "Imports",
  "Stats",
  "AI agents and API",
  "Chat support",
];

