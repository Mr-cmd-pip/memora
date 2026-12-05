"use client";

import { useState } from "react";
import { Camera, ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ScanPage } from "@/lib/scan/types";

const tool =
  "touch-target touch-target-x grid h-8 w-8 shrink-0 place-items-center rounded-md text-ink-soft hover:bg-sunken hover:text-ink disabled:opacity-40 disabled:hover:bg-transparent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent";

/**
 * The scan's pages as thumbnails. Pages can be dragged into a new order, and every drag has a
 * button equivalent (move earlier or later), so ordering never needs a pointer.
 */
export function PageStrip({
  pages,
  activeId,
  onSelect,
  onMove,
  onReorder,
  onRemove,
  onRetake,
}: {
  pages: ScanPage[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onMove: (id: string, by: -1 | 1) => void;
  onReorder: (from: number, to: number) => void;
  onRemove: (id: string) => void;
  onRetake: (id: string) => void;
}) {
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  if (!pages.length) return null;
  return (
    <ol className="flex gap-3 overflow-x-auto pb-2" aria-label="Pages in this scan">
      {pages.map((p, i) => {
        const active = p.id === activeId;
        return (
          <li
            key={p.id}
            draggable
            onDragStart={(e) => {
              setDragging(i);
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", String(i));
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(i);
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (dragging !== null && dragging !== i) onReorder(dragging, i);
              setDragging(null);
              setOver(null);
            }}
            onDragEnd={() => {
              setDragging(null);
              setOver(null);
            }}
            className={cn("w-36 shrink-0 rounded-xl border bg-surface p-1.5", active ? "border-accent ring-2 ring-accent/30" : "border-line", over === i && dragging !== i && "border-accent bg-accent-soft")}
          >
            <button
              type="button"
              onClick={() => onSelect(p.id)}
              aria-current={active ? "true" : undefined}
              aria-label={`Page ${i + 1} of ${pages.length}${active ? ", selected" : ""}`}
              className="block w-full overflow-hidden rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- a blob: URL of the student's own photo */}
              <img src={p.thumb} alt="" className="aspect-square w-full bg-sunken object-contain" draggable={false} />
            </button>
            <p className="mt-1 text-center text-xs font-medium text-ink-soft">Page {i + 1}</p>
            {active && (
              <div className="mt-1 flex justify-center gap-0.5" role="group" aria-label={`Page ${i + 1} actions`}>
                <button type="button" className={tool} onClick={() => onMove(p.id, -1)} disabled={i === 0} aria-label={`Move page ${i + 1} earlier`}>
                  <ChevronLeft className="h-4 w-4" aria-hidden />
                </button>
                <button type="button" className={tool} onClick={() => onMove(p.id, 1)} disabled={i === pages.length - 1} aria-label={`Move page ${i + 1} later`}>
                  <ChevronRight className="h-4 w-4" aria-hidden />
                </button>
                <button type="button" className={tool} onClick={() => onRetake(p.id)} aria-label={`Retake page ${i + 1}`}>
                  <Camera className="h-4 w-4" aria-hidden />
                </button>
                <button type="button" className={cn(tool, "text-danger hover:bg-danger-soft hover:text-danger")} onClick={() => onRemove(p.id)} aria-label={`Remove page ${i + 1}`}>
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
