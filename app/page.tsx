import Image from "next/image";
import type { ReactNode } from "react";
import { HomeCallToAction } from "@/components/HomeCallToAction";
import { HomeFooter } from "@/components/HomeFooter";
import { HomeHeader } from "@/components/HomeHeader";
import {
  BellIcon,
  BoltIcon,
  CalendarIcon,
  CheckIcon,
  FlowIcon,
  LayersIcon,
  SearchIcon,
  ShieldIcon,
  ArrowIcon,
} from "@/components/HomeIcons";
import { PageShell } from "@/components/PageShell";
import { PublicToolList } from "@/components/PublicToolList";
import { PAGE_CONTAINER_CLASS } from "@/lib/layout";
import drillImage from "@/public/images/drill.jpg";

// Copy describes only what LendLoop actually does (or is being built to do);
// the mockup's sample stats, partners and catalog photos were intentionally left out.
const STACK_ITEMS = [
  { label: "Clerk Identity", icon: <ShieldIcon /> },
  { label: "Convex Reactive Database", icon: <BoltIcon /> },
  { label: "n8n Automation", icon: <FlowIcon /> },
  { label: "Next.js App Router", icon: <LayersIcon /> },
] as const;

const STEPS = [
  {
    title: "Browse the live catalog",
    body: "Listings come straight from Convex in real time, so what you see is what neighbors are lending right now.",
    chip: "Convex · live queries",
    icon: <SearchIcon />,
  },
  {
    title: "Request your dates",
    body: "Sign in with Clerk, pick a date range, and the owner approves or declines. Overlapping bookings are rejected on the server.",
    chip: "Clerk · server-side checks",
    icon: <CalendarIcon />,
  },
  {
    title: "Automatic notifications",
    body: "n8n tells the right person when a request changes and reminds borrowers the day before a return is due and again while it is overdue.",
    chip: "n8n · signed webhooks",
    icon: <BellIcon />,
  },
] as const;

const SECURITY_PILLARS = [
  {
    title: "Clerk identity",
    body: "Every call carries a Clerk-issued token that Convex verifies. Roles live in the database, never in the browser.",
    badge: "Server-side roles",
    icon: <ShieldIcon />,
  },
  {
    title: "Convex authorization",
    body: "Each function checks who you are and whether you own the tool or loan before touching data. Visitors see only a tool's name and category.",
    badge: "Least data exposed",
    icon: <BoltIcon />,
  },
  {
    title: "n8n automations",
    body: "Calls between Convex and n8n are HMAC-signed in both directions, and write-backs are idempotent, so a retry never sends twice.",
    badge: "Signed & idempotent",
    icon: <FlowIcon />,
  },
] as const;

const LOAN_LIFECYCLE = ["Requested", "Approved", "Returned"] as const;

export default function HomePage() {
  return (
    <PageShell header={<HomeHeader />} footer={<HomeFooter />}>
      <HeroSection />
      <StackStrip />
      <HowItWorksSection />
      <CatalogSection />
      <SecuritySection />
      <ClosingSection />
    </PageShell>
  );
}

function HeroSection() {
  return (
    <section className="relative overflow-hidden bg-hero pt-20 pb-28 text-white">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_80%_60%_at_50%_-10%,color-mix(in_oklab,var(--color-primary)_35%,transparent),transparent)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-12 -right-24 hidden h-[720px] w-[520px] rounded-t-full border border-primary-fixed-dim/10 lg:block"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-20 -right-16 hidden h-[640px] w-[440px] rounded-t-full border border-primary-fixed-dim/10 lg:block"
      />

      <div
        className={`${PAGE_CONTAINER_CLASS} relative grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-8`}
      >
        <div className="flex flex-col items-start lg:col-span-7">
          <p className="mb-6 flex items-center gap-2 font-mono text-xs font-medium tracking-[0.25em] text-primary-fixed-dim uppercase">
            LendLoop · Neighborhood tool lending
            <span aria-hidden="true" className="h-px w-8 bg-primary-fixed-dim/40" />
          </p>
          <h1 className="mb-6 font-serif text-4xl font-normal tracking-tight sm:text-5xl lg:text-hero-title">
            <span className="font-light text-primary-fixed italic">Borrow</span> what you need.
            <br />
            Lend what you don&apos;t.
          </h1>
          <p className="mb-10 max-w-xl text-base leading-relaxed font-light text-on-hero-muted sm:text-lg">
            LendLoop turns your street into a shared toolshed. Identity is verified by{" "}
            <strong className="font-normal text-white">Clerk</strong>, listings sync in real time
            with <strong className="font-normal text-white">Convex</strong>, and reminders run on{" "}
            <strong className="font-normal text-white">n8n automations</strong>.
          </p>
          <div className="flex w-full flex-wrap items-center gap-4 sm:w-auto">
            <HomeCallToAction />
            <a
              href="#catalog"
              className="focus-ring-inverse flex w-full items-center justify-center gap-2 rounded-full border border-white/30 px-8 py-4 text-sm font-medium text-white transition-colors hover:bg-white/10 sm:w-auto"
            >
              Explore the local catalog
              <ArrowIcon />
            </a>
          </div>
          <p className="mt-8 flex items-center gap-3 font-mono text-xs text-on-hero-subtle">
            <span aria-hidden="true" className="relative flex size-2">
              <span className="absolute inline-flex size-full rounded-full bg-primary-fixed-dim opacity-75 motion-safe:animate-ping" />
              <span className="relative inline-flex size-2 rounded-full bg-secondary-container" />
            </span>
            Live inventory from Convex
          </p>
        </div>

        {/* Decorative: the lifecycle shown here is explained in "How it works". */}
        <div aria-hidden="true" className="flex justify-center lg:col-span-5 lg:justify-end">
          <div className="relative aspect-[4/5] w-full max-w-[380px] rounded-[180px_180px_24px_24px] bg-gradient-to-b from-white/20 via-primary/20 to-transparent p-2 shadow-2xl backdrop-blur-sm">
            <div className="group relative h-full w-full overflow-hidden rounded-[172px_172px_18px_18px] bg-hero-raised">
              {/* Decorative (alt=""): the wrapper is aria-hidden and the text tells the story. */}
              <Image
                src={drillImage}
                alt=""
                fill
                preload
                placeholder="blur"
                sizes="380px"
                className="object-cover opacity-90 transition-transform duration-700 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-hero-deep via-transparent to-black/30" />
              <div className="absolute right-6 bottom-6 left-6 rounded-2xl border border-white/10 bg-hero/90 p-4 shadow-xl backdrop-blur-md">
                <p className="mb-3 font-mono text-xs text-primary-fixed-dim">HOW A LOAN MOVES</p>
                <ol className="flex items-center gap-2 text-xs font-semibold text-white">
                  {LOAN_LIFECYCLE.map((step, index) => (
                    <li key={step} className="flex items-center gap-2">
                      {index > 0 && <span className="text-primary-fixed-dim">→</span>}
                      <span className="rounded-full bg-primary/60 px-2.5 py-1">{step}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function StackStrip() {
  return (
    <section aria-label="Built on" className="border-y border-white/5 bg-hero-deep py-8">
      <div
        className={`${PAGE_CONTAINER_CLASS} flex flex-col items-center justify-between gap-6 md:flex-row`}
      >
        <p className="shrink-0 text-center font-mono text-xs tracking-[0.2em] text-primary-fixed/60 uppercase md:text-left">
          Built on a security-first stack
        </p>
        <ul className="flex flex-wrap items-center justify-center gap-8 text-sm text-on-hero-muted md:justify-end lg:gap-12">
          {STACK_ITEMS.map((item) => (
            <li key={item.label} className="flex items-center gap-2">
              <span className="text-primary-fixed-dim">{item.icon}</span>
              {item.label}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function HowItWorksSection() {
  return (
    <section
      id="how-it-works"
      aria-labelledby="how-it-works-title"
      className="scroll-mt-20 bg-white py-24"
    >
      <div className={`${PAGE_CONTAINER_CLASS} flex flex-col gap-16`}>
        <SectionHeading
          id="how-it-works-title"
          eyebrow="Step-by-step"
          description="Structured, no-awkwardness lending between neighbors."
        >
          How do you borrow in{" "}
          <span className="font-normal text-primary italic">3 simple steps?</span>
        </SectionHeading>
        <ol className="grid grid-cols-1 gap-8 md:grid-cols-3">
          {STEPS.map((step, index) => (
            <li
              key={step.title}
              className="group flex flex-col overflow-hidden rounded-3xl border border-line bg-muted transition-shadow hover:shadow-popover"
            >
              <div className="p-6 pb-4">
                <p className="flex items-center gap-2 font-serif text-base font-semibold text-primary italic">
                  <span className="flex size-6 items-center justify-center rounded-full bg-primary/10 font-mono text-xs not-italic">
                    {index + 1}
                  </span>
                  Step {index + 1}
                </p>
                <h3 className="mt-2 font-serif text-xl font-normal text-ink">{step.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-ink-subtle">{step.body}</p>
              </div>
              <div
                aria-hidden="true"
                className="relative mt-auto flex h-40 items-center justify-center overflow-hidden bg-gradient-to-br from-primary/15 via-muted to-primary-fixed/40 text-primary"
              >
                <span className="transition-transform duration-500 group-hover:scale-110 [&>svg]:size-14">
                  {step.icon}
                </span>
                <span className="absolute bottom-3 left-3 rounded bg-hero/70 px-2 py-0.5 font-mono text-label-sm font-normal text-white backdrop-blur-sm">
                  {step.chip}
                </span>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function CatalogSection() {
  return (
    <section id="catalog" aria-labelledby="catalog-title" className="scroll-mt-20 bg-canvas py-20">
      <div className={`${PAGE_CONTAINER_CLASS} flex flex-col gap-10`}>
        <div className="border-b border-line pb-6">
          <p className="mb-1 flex items-center gap-2 font-mono text-xs text-secondary uppercase">
            <span
              aria-hidden="true"
              className="size-2 rounded-full bg-secondary motion-safe:animate-pulse"
            />
            Live from Convex
          </p>
          <h2 id="catalog-title" className="font-serif text-3xl font-light text-ink sm:text-4xl">
            Available in the neighborhood
          </h2>
          <p className="mt-1 text-sm text-ink-subtle">
            A read-only preview of what neighbors are lending. Sign in to see availability and
            request a tool.
          </p>
        </div>
        <PublicToolList />
      </div>
    </section>
  );
}

function SecuritySection() {
  return (
    <section
      id="security"
      aria-labelledby="security-title"
      className="relative scroll-mt-20 overflow-hidden bg-hero py-24 text-white"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 right-0 size-96 rounded-full bg-primary/10 blur-3xl"
      />
      <div className={`${PAGE_CONTAINER_CLASS} relative flex flex-col gap-16`}>
        <div className="max-w-2xl">
          <p className="font-mono text-xs font-medium tracking-[0.2em] text-primary-fixed-dim uppercase">
            Trust & security
          </p>
          <h2
            id="security-title"
            className="mt-2 font-serif text-3xl font-light text-white sm:text-5xl"
          >
            Built for trust,{" "}
            <span className="font-light text-primary-fixed italic">not stranger anxiety.</span>
          </h2>
          <p className="mt-4 text-sm leading-relaxed font-light text-on-hero-muted sm:text-base">
            Authorization runs on the server for every action, and each screen gets only the data it
            needs. Contact details stay private to the people in a loan.
          </p>
        </div>
        <ul className="grid grid-cols-1 gap-8 md:grid-cols-3">
          {SECURITY_PILLARS.map((pillar) => (
            <li
              key={pillar.title}
              className="flex flex-col justify-between rounded-3xl border border-white/10 bg-white/5 p-8 backdrop-blur-sm transition-colors hover:bg-white/[0.08]"
            >
              <div>
                <span
                  aria-hidden="true"
                  className="mb-6 flex size-12 items-center justify-center rounded-2xl border border-primary-fixed-dim/30 bg-primary/20 text-primary-fixed-dim [&>svg]:size-6"
                >
                  {pillar.icon}
                </span>
                <h3 className="font-serif text-2xl font-normal text-white">{pillar.title}</h3>
                <p className="mt-3 text-sm leading-relaxed text-on-hero-muted">{pillar.body}</p>
              </div>
              <p className="mt-8 flex items-center gap-2 border-t border-white/10 pt-4 font-mono text-xs text-primary-fixed">
                <CheckIcon />
                {pillar.badge}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function ClosingSection() {
  return (
    <section aria-labelledby="closing-title" className="bg-canvas py-20">
      <div className={PAGE_CONTAINER_CLASS}>
        <div className="relative flex flex-col items-center justify-between gap-10 overflow-hidden rounded-[36px] border border-white/10 bg-gradient-to-r from-hero via-hero-raised to-hero p-10 text-white shadow-xl sm:p-16 md:flex-row">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-12 -left-12 size-64 rounded-full bg-primary/15 blur-2xl"
          />
          <div className="relative max-w-xl">
            <p className="font-mono text-xs font-medium tracking-widest text-primary-fixed-dim uppercase">
              Ready to start sharing?
            </p>
            <h2
              id="closing-title"
              className="mt-2 font-serif text-3xl leading-tight font-light text-white sm:text-4xl"
            >
              Stop buying tools you only use{" "}
              <span className="font-normal text-primary-fixed italic">twice a decade.</span>
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-on-hero-muted">
              Sign in with Clerk, list what sits in your garage, and borrow what you need from the
              people next door.
            </p>
          </div>
          <div className="relative w-full shrink-0 md:w-auto">
            <HomeCallToAction />
          </div>
        </div>
      </div>
    </section>
  );
}

function SectionHeading({
  id,
  eyebrow,
  description,
  children,
}: {
  id: string;
  eyebrow: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-xl text-center">
      <p className="font-mono text-xs font-semibold tracking-widest text-primary uppercase">
        {eyebrow}
      </p>
      <h2 id={id} className="mt-2 font-serif text-3xl font-light text-ink sm:text-4xl">
        {children}
      </h2>
      <p className="mt-3 text-sm text-ink-subtle">{description}</p>
    </div>
  );
}
