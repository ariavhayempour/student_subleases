'use client';

import { LocateFixed } from 'lucide-react';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useControl } from 'react-map-gl/mapbox';

// A one-button Mapbox control group, so it stacks under the zoom control in Mapbox's own style.
export function RecenterControl({ onRecenter }: { onRecenter: () => void }) {
  const [container] = useState(() => {
    const element = document.createElement('div');
    element.className = 'mapboxgl-ctrl mapboxgl-ctrl-group';
    return element;
  });

  useControl(
    () => ({
      onAdd: () => container,
      onRemove: () => container.remove(),
    }),
    { position: 'top-right' },
  );

  return createPortal(
    <button type="button" aria-label="Recenter map" title="Recenter map" onClick={onRecenter}>
      <LocateFixed aria-hidden="true" className="mx-auto block size-[17px] text-[#333]" />
    </button>,
    container,
  );
}
