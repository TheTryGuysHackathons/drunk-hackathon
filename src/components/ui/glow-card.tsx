'use client';
import { motion, useMotionTemplate, useMotionValue, useReducedMotion } from 'motion/react';
import type { ReactNode, MouseEvent } from 'react';

// Aceternity-style pointer-following radial card spotlight.
export function GlowCard({ children, className = '' }: { children: ReactNode; className?: string }) {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const reducedMotion = useReducedMotion();
  const background = useMotionTemplate`radial-gradient(420px circle at ${x}px ${y}px, rgba(163,230,53,.07), transparent 80%)`;
  function move(event: MouseEvent<HTMLDivElement>) {
    if (reducedMotion) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    x.set(event.clientX - bounds.left); y.set(event.clientY - bounds.top);
  }
  return <div className={`glow-card ${className}`} onMouseMove={move}>
    <motion.div className="card-glow" style={{ background }} aria-hidden="true" />
    <div className="card-content">{children}</div>
  </div>;
}
