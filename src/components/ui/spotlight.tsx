'use client';

import { useId } from 'react';
import { motion, useReducedMotion } from 'motion/react';

// Aceternity-inspired spotlight treatment, locally implemented for this layout.
// Reference: https://ui.aceternity.com/components/spotlight
export function Spotlight() {
  const id = useId();
  const reducedMotion = useReducedMotion();
  return <motion.svg aria-hidden="true" className="spotlight" viewBox="0 0 1000 650" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: reducedMotion ? 0 : 1.4 }}>
    <defs><radialGradient id={id}><stop stopColor="#a3e635" stopOpacity=".15" /><stop offset="1" stopColor="#a3e635" stopOpacity="0" /></radialGradient></defs>
    <ellipse cx="500" cy="30" rx="480" ry="580" fill={`url(#${id})`} transform="rotate(-25 500 30)" />
  </motion.svg>;
}
