"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { motion } from "motion/react";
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

interface FlightInstance {
  id: number;
  startX: number;
  startY: number;
  waypointsX: number[];
  waypointsY: number[];
  rotates: number[];
}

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
  const planeRef = useRef<HTMLSpanElement>(null);
  const [flights, setFlights] = useState<FlightInstance[]>([]);

  function launchCrazyPlane(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    const rect = planeRef.current?.getBoundingClientRect();
    const startX = rect ? rect.left : 40;
    const startY = rect ? rect.top : 20;
    const w = typeof window !== "undefined" ? window.innerWidth : 1200;
    const h = typeof window !== "undefined" ? window.innerHeight : 800;

    // Pick a random crazy trajectory that swings across the viewport and exits off-screen
    const midX1 = w * (0.25 + Math.random() * 0.45);
    const midY1 = h * (0.15 + Math.random() * 0.55);
    const midX2 = w * (0.35 + Math.random() * 0.45);
    const midY2 = h * (0.1 + Math.random() * 0.65);

    const exitEdge = Math.floor(Math.random() * 3);
    const exitX = exitEdge === 0 ? w + 140 : exitEdge === 1 ? -140 : w * (0.2 + Math.random() * 0.6);
    const exitY = exitEdge === 2 ? -140 : h * (0.1 + Math.random() * 0.7);

    const id = Date.now() + Math.random();
    setFlights((prev) => [
      ...prev,
      {
        id,
        startX,
        startY,
        waypointsX: [0, midX1 - startX, midX2 - startX, exitX - startX],
        waypointsY: [0, midY1 - startY, midY2 - startY, exitY - startY],
        rotates: [0, -35 + Math.random() * 70, -140 + Math.random() * 280, 45 + Math.random() * 180],
      },
    ]);

    setTimeout(() => {
      setFlights((prev) => prev.filter((f) => f.id !== id));
    }, 1700);
  }

  return (
    <>
      <div className={cn("inline-flex items-center gap-2 rounded-lg px-1 py-1 text-foreground", animated && "wordmark-flight -ml-1", className)}>
        <span
          ref={planeRef}
          role="button"
          tabIndex={0}
          title="Launch paper airplane!"
          aria-label="Launch paper airplane animation"
          onClick={launchCrazyPlane}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") launchCrazyPlane(e as unknown as React.MouseEvent);
          }}
          className="relative grid shrink-0 cursor-pointer transition-transform hover:scale-110 active:scale-90"
          style={
            animated
              ? {
                  ["--wordmark-loop" as string]:
                    'path("M12 12L12.743 11.331C17.245 7.278 16.21 1.62 11.34 -2.13C6.48 -5.88 -1.11 -5.64 -5.61 -1.58C-10.12 2.47 -9.82 8.8 -4.96 12.55C-0.09 16.3 6.755 16.722 11.257 12.669L12 12")',
                }
              : undefined
          }
        >
          {animated && (
            <span aria-hidden="true" className="wordmark-trail pointer-events-none absolute inset-0 text-foreground/30">
              {TRAIL_STEPS.map((s) => (
                <span
                  key={s.distance}
                  className="wordmark-trail-dash absolute top-0 left-0 h-[1.5px] w-[2.5px] rounded-full bg-current"
                  style={{ ["--distance" as string]: s.distance, ["--at" as string]: s.at }}
                />
              ))}
            </span>
          )}
          <LogoMark className={animated ? "wordmark-plane" : undefined} />
        </span>
        <Link href={href} className="text-[17px] font-semibold tracking-tight hover:opacity-85">
          FLOWT
        </Link>
      </div>

      {typeof document !== "undefined" &&
        flights.length > 0 &&
        createPortal(
          <div className="pointer-events-none fixed inset-0 z-[100] overflow-hidden" aria-hidden="true">
            {flights.map((f) => (
              <motion.div
                key={f.id}
                initial={{ x: 0, y: 0, scale: 1, rotate: 0, opacity: 1 }}
                animate={{
                  x: f.waypointsX,
                  y: f.waypointsY,
                  scale: [1, 1.85, 1.35, 0.9],
                  rotate: f.rotates,
                  opacity: [1, 1, 1, 0],
                }}
                transition={{
                  duration: 1.55,
                  times: [0, 0.35, 0.72, 1],
                  ease: [0.22, 1, 0.36, 1],
                }}
                style={{ position: "fixed", left: f.startX, top: f.startY }}
                className="text-foreground drop-shadow-[0_6px_18px_rgba(255,255,255,0.28)]"
              >
                <LogoMark className="size-8" />
              </motion.div>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
