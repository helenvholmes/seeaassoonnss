"use client";

import { useEffect, useRef, type ImgHTMLAttributes } from "react";
import { photoRect } from "@/lib/crop";
import type { Crop } from "@/lib/schema";

/** How far the photo drifts while its box crosses the screen, as a share of the screen height. */
export const PARALLAX_DRIFT = 0.1;

/**
 * A photo seen through its box as through a window. The photo covers the whole
 * screen (plus room for the drift) and stays fixed while the page scrolls, so the
 * box reveals a different part of it; across the box's pass over the screen the
 * photo also drifts down by 2 × PARALLAX_DRIFT of the screen height.
 *
 * In an unrotated item the layer is `position: fixed`, clipped to the box by the
 * frame's clip-path, so it never adds to the page's width: an absolute screen-wide
 * layer, though clipped by the frame's overflow, made published pages scroll
 * sideways in Firefox. The script only moves it for the drift (and makes up for an
 * ancestor that moves, such as a cursor-follow item, which fixed elements then follow).
 *
 * In a rotated item a fixed layer would be placed relative to the item, not the
 * screen, so there the layer stays absolute and is turned back by `rotation` about
 * the box's center, so the photo stays level and still on screen. With reduced
 * motion the photo simply fills its box.
 */
export function ParallaxPhoto({ attrs, alt, width, height, crop, rotation = 0 }: { attrs: ImgHTMLAttributes<HTMLImageElement>; alt: string; width: number; height: number; crop: Crop | null | undefined; rotation?: number }) {
  const frame = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const box = frame.current;
    const l = layer.current;
    const im = img.current;
    if (!box || !l || !im) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let raf = 0;
    let lastW = 0;
    let lastH = 0;
    // Fixed layer: where its containing block starts on screen, and where the layer was last put.
    let offX = 0;
    let offY = 0;
    let shownX = 0;
    let shownY = 0;

    // Back to filling the box: with reduced motion, and while the box is off screen,
    // so a layer never keeps a size from before the window changed (a sidebar opened,
    // say), which made pages scroll sideways in Firefox.
    const rest = () => {
      if (!lastW) return;
      l.removeAttribute("style");
      im.removeAttribute("style");
      l.classList.remove("is-moving", "is-fixed");
      lastW = lastH = offX = offY = shownX = shownY = 0;
    };
    const update = () => {
      raf = 0;
      if (motion.matches) return rest();
      const vw = document.documentElement.clientWidth;
      const vh = window.innerHeight;
      // The box's own (unrotated) position: its center does not move when it rotates.
      const r = box.getBoundingClientRect();
      const bw = box.offsetWidth;
      const bh = box.offsetHeight;
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const top = cy - bh / 2;
      // Hidden (the other layout) or off screen: nothing to show.
      if (!bw || top > vh || top + bh < 0) return rest();
      const layerH = vh * (1 + 2 * PARALLAX_DRIFT);
      if (vw !== lastW || layerH !== lastH) {
        lastW = vw;
        lastH = layerH;
        l.style.width = `${vw}px`;
        l.style.height = `${layerH}px`;
        const p = photoRect(width, height, vw, layerH, crop);
        Object.assign(im.style, { left: `${p.left * 100}%`, top: `${p.top * 100}%`, width: `${p.width * 100}%`, height: `${p.height * 100}%` });
      }
      // 0 when the box's top enters at the bottom of the screen, 1 when its bottom leaves at the top.
      const progress = Math.min(1, Math.max(0, (vh - top) / (vh + bh)));
      const drift = (-PARALLAX_DRIFT + 2 * PARALLAX_DRIFT * progress) * vh;
      // Screen position of the layer's top: from -2·drift (start) to 0 (end), so it always covers the screen.
      const screenTop = -PARALLAX_DRIFT * vh + drift;
      if (!rotation) {
        // Fixed: place the layer on the screen, less wherever its containing block
        // starts (the screen itself, unless an ancestor is transformed).
        l.classList.add("is-moving", "is-fixed");
        const at = l.getBoundingClientRect();
        offX += at.left - shownX;
        offY += at.top - shownY;
        shownX = 0;
        shownY = screenTop;
        l.style.transform = `translate(${-offX}px, ${screenTop - offY}px)`;
        return;
      }
      // Map the screen to the box's own frame: move to the box's center, undo its
      // rotation, then offset by the center's screen position.
      l.style.transform = `translate(${bw / 2}px, ${bh / 2}px) rotate(${-rotation}deg) translate(${-cx}px, ${screenTop - cy}px)`;
      l.classList.add("is-moving");
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    motion.addEventListener("change", schedule);
    const ro = new ResizeObserver(schedule);
    ro.observe(box);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      motion.removeEventListener("change", schedule);
      ro.disconnect();
      if (raf) cancelAnimationFrame(raf);
      lastW = 1;
      rest();
    };
  }, [width, height, crop, rotation]);

  // Before the script runs (and with reduced motion), the photo fills its box (see globals.css).
  return (
    <div className="photo-frame" ref={frame}>
      <div className="parallax-layer" ref={layer}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img ref={img} className="photo-cropped" {...attrs} sizes="100vw" alt={alt} loading="lazy" />
      </div>
    </div>
  );
}
