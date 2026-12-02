"use client";

import React from "react";
import { motion } from "motion/react";
import { AirplaneConnections } from "@/components/marketing/AirplaneConnections";

export function UseCases() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay: 0.22, ease: [0.2, 0, 0, 1] }}
      className="mt-10 w-full max-w-4xl sm:mt-12"
    >
      <AirplaneConnections />
    </motion.div>
  );
}
