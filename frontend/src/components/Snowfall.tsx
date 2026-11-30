"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface Flake {
  x: number;
  y: number;
  r: number;
  speedY: number;
  speedX: number;
  opacity: number;
  swayPhase: number;
  swaySpeed: number;
}

const SNOW_DURATION_MS = 5000;
const FADE_OUT_MS = 1000;

export default function Snowfall() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [active, setActive] = useState(true);
  const [fading, setFading] = useState(false);
  const fadeTimerRef = useRef<number | null>(null);
  const stopTimerRef = useRef<number | null>(null);

  const triggerSnow = useCallback(() => {
    if (fadeTimerRef.current) window.clearTimeout(fadeTimerRef.current);
    if (stopTimerRef.current) window.clearTimeout(stopTimerRef.current);

    setActive(true);
    setFading(false);

    fadeTimerRef.current = window.setTimeout(() => {
      setFading(true);
    }, SNOW_DURATION_MS - FADE_OUT_MS);

    stopTimerRef.current = window.setTimeout(() => {
      setActive(false);
      setFading(false);
    }, SNOW_DURATION_MS);
  }, []);

  useEffect(() => {
    triggerSnow();
    const onTrigger = () => triggerSnow();
    window.addEventListener("tf-snowfall-trigger", onTrigger);
    return () => {
      window.removeEventListener("tf-snowfall-trigger", onTrigger);
      if (fadeTimerRef.current) window.clearTimeout(fadeTimerRef.current);
      if (stopTimerRef.current) window.clearTimeout(stopTimerRef.current);
    };
  }, [triggerSnow]);

  useEffect(() => {
    if (!active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId = 0;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const handleResize = () => {
      if (!canvas) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener("resize", handleResize);

    const count = Math.min(65, Math.max(32, Math.floor(width / 24)));
    const flakes: Flake[] = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: Math.random() * 2.4 + 1.1,
      speedY: Math.random() * 0.85 + 0.45,
      speedX: (Math.random() - 0.5) * 0.35,
      opacity: Math.random() * 0.5 + 0.3,
      swayPhase: Math.random() * Math.PI * 2,
      swaySpeed: Math.random() * 0.018 + 0.008,
    }));

    const render = () => {
      ctx.clearRect(0, 0, width, height);
      const isDark = document.documentElement.classList.contains("dark");

      for (const f of flakes) {
        f.swayPhase += f.swaySpeed;
        f.y += f.speedY;
        f.x += f.speedX + Math.sin(f.swayPhase) * 0.35;

        if (f.y > height + 8) {
          f.y = -8;
          f.x = Math.random() * width;
        }
        if (f.x > width + 8) f.x = -8;
        if (f.x < -8) f.x = width + 8;

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = isDark
          ? `rgba(241, 245, 249, ${f.opacity})`
          : `rgba(96, 165, 250, ${f.opacity * 0.72})`;
        ctx.fill();
      }

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener("resize", handleResize);
    };
  }, [active]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 z-40 transition-opacity duration-[1000ms] ${
        fading ? "opacity-0" : "opacity-100"
      }`}
    />
  );
}
