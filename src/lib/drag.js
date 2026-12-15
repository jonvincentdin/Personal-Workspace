import { useCallback, useRef, useState } from "react";

const MIME_TYPE = "application/x-personal-space-drag";

/**
 * Unified Drag-and-Drop Interaction Contract.
 * Sets standardized data attributes (`data-dragging`, `data-drop-over`, `data-drop-edge`)
 * styled in `src/styles/reset.css` so every drag across Plan, Workspace, and Editors feels identical.
 */
export function useUnifiedDrag({ type = "item" } = {}) {
  const [draggedId, setDraggedId] = useState(null);
  const [overTarget, setOverTarget] = useState({ id: null, edge: null });
  const payloadRef = useRef(null);

  const reset = useCallback(() => {
    setDraggedId(null);
    setOverTarget({ id: null, edge: null });
    payloadRef.current = null;
  }, []);

  const getDragProps = useCallback(
    (id, payload = {}) => ({
      draggable: true,
      "data-dragging": draggedId === id ? "true" : undefined,
      onDragStart: (e) => {
        const data = { id, type, ...payload };
        payloadRef.current = data;
        setDraggedId(id);
        try {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData(MIME_TYPE, JSON.stringify(data));
          e.dataTransfer.setData("text/plain", String(id));
        } catch {
          // Ignore browser restrictions
        }
      },
      onDragEnd: () => {
        reset();
      },
    }),
    [draggedId, reset, type],
  );

  const getDropProps = useCallback(
    (targetId, { onDrop, mode = "inside", acceptTypes } = {}) => ({
      "data-drop-over":
        overTarget.id === targetId && mode === "inside" ? "true" : undefined,
      "data-drop-edge":
        overTarget.id === targetId && mode === "edge"
          ? overTarget.edge
          : undefined,
      onDragOver: (e) => {
        const current = payloadRef.current;
        if (acceptTypes && current && !acceptTypes.includes(current.type)) {
          return;
        }
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        let edge = "inside";
        if (mode === "edge") {
          const rect = e.currentTarget.getBoundingClientRect();
          const midpoint = rect.top + rect.height / 2;
          edge = e.clientY < midpoint ? "top" : "bottom";
        }
        setOverTarget((prev) =>
          prev.id === targetId && prev.edge === edge
            ? prev
            : { id: targetId, edge },
        );
      },
      onDragLeave: (e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setOverTarget((prev) =>
            prev.id === targetId ? { id: null, edge: null } : prev,
          );
        }
      },
      onDrop: (e) => {
        e.preventDefault();
        let data = payloadRef.current;
        if (!data) {
          try {
            const raw = e.dataTransfer.getData(MIME_TYPE);
            if (raw) data = JSON.parse(raw);
          } catch {
            // Ignore malformed transfer data
          }
        }
        const edge = overTarget.id === targetId ? overTarget.edge : mode;
        reset();
        if (data && data.id !== targetId) {
          onDrop?.(data, { targetId, edge });
        }
      },
    }),
    [overTarget.edge, overTarget.id, reset],
  );

  return {
    draggedId,
    overId: overTarget.id,
    dropEdge: overTarget.edge,
    getDragProps,
    getDropProps,
    reset,
  };
}
