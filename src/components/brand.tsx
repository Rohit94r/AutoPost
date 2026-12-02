import Link from "next/link";
import { cn } from "@/lib/utils";

const TRAIL_STEPS = [
  { distance: "5%", at: "0.144" },
  { distance: "15%", at: "0.253" },
  { distance: "25%", at: "0.333" },
  { distance: "35%", at: "0.403" },
  { distance: "45%", at: "0.468" },
  { distance: "55%", at: "0.532" },
  { distance: "65%", at: "0.597" },
  { distance: "75%", at: "0.667" },
  { distance: "85%", at: "0.747" },
  { distance: "95%", at: "0.856" },
];

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={cn("size-6 shrink-0", className)} viewBox="11 9 45 45">
      <path d="M13 31 52 14 31 37Z" fill="currentColor" />
      <path d="M31 37 52 14 41.5 50Z" fill="currentColor" fillOpacity="0.35" />
    </svg>
  );
}

export function Logo({
  href = "/",
  className,
  animated = true,
}: {
  href?: string;
  className?: string;
  animated?: boolean;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex items-center gap-2 rounded-lg px-1 py-1 text-foreground",
        animated && "wordmark-flight -ml-1",
        className,
      )}
    >
      {animated ? (
        <span
          className="relative grid shrink-0"
          style={{
            ["--wordmark-loop" as string]:
              'path("M12 12L12.743 11.331C17.245 7.278 16.21 1.62 11.34 -2.13C6.48 -5.88 -1.11 -5.64 -5.61 -1.58C-10.12 2.47 -9.82 8.8 -4.96 12.55C-0.09 16.3 6.755 16.722 11.257 12.669L12 12")',
          }}
        >
          <span aria-hidden="true" className="wordmark-trail pointer-events-none absolute inset-0 text-foreground/30">
            {TRAIL_STEPS.map((s) => (
              <span
                key={s.distance}
                className="wordmark-trail-dash absolute top-0 left-0 h-[1.5px] w-[2.5px] rounded-full bg-current"
                style={{ ["--distance" as string]: s.distance, ["--at" as string]: s.at }}
              />
            ))}
          </span>
          <LogoMark className="wordmark-plane" />
        </span>
      ) : (
        <LogoMark />
      )}
      <span className="text-[17px] font-semibold tracking-tight">FLOWT</span>
    </Link>
  );
}
