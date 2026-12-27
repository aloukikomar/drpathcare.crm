import { useEffect, useRef, useState } from "react";
import { loadGoogleMaps, mapsAuthFailed, onMapsAuthFailure } from "./googleMaps";

type LatLng = { lat: number; lng: number };

interface Props {
  apiKey: string;
  mapId: string | null;
  center: LatLng;
  zoom: number;
  marker: LatLng | null;
  draggable: boolean;
  onMove?: (lat: number, lng: number) => void;
  /** Called when the map can't be shown (load failed or key refused). */
  onUnavailable?: () => void;
  className?: string;
}

/** Google map with one marker; drag it or tap the map to move it. */
export default function GeoMap({ apiKey, mapId, center, zoom, marker, draggable, onMove, onUnavailable, className = "" }: Props) {
  const divRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const markerRef = useRef<any>(null);
  const advancedRef = useRef(false);
  const onMoveRef = useRef(onMove);
  const draggableRef = useRef(draggable);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  onMoveRef.current = onMove;
  draggableRef.current = draggable;

  // Load + create the map once
  useEffect(() => {
    let cancelled = false;
    const fail = () => {
      if (cancelled) return;
      setFailed(true);
      onUnavailable?.();
    };
    if (mapsAuthFailed()) {
      fail();
      return;
    }
    const off = onMapsAuthFailure(fail);
    loadGoogleMaps(apiKey)
      .then(async (maps) => {
        if (cancelled || !divRef.current) return;
        const map = new maps.Map(divRef.current, {
          center: marker ?? center,
          zoom: marker ? 17 : zoom,
          ...(mapId ? { mapId } : {}),
          gestureHandling: "greedy",
          streetViewControl: false,
          fullscreenControl: false,
          clickableIcons: false,
        });
        mapRef.current = map;

        let AdvancedMarker: any = null;
        if (mapId) {
          try {
            const lib = await maps.importLibrary("marker");
            AdvancedMarker = lib?.AdvancedMarkerElement ?? null;
          } catch {
            AdvancedMarker = null;
          }
        }
        if (cancelled) return;
        advancedRef.current = !!AdvancedMarker;
        markerRef.current = AdvancedMarker
          ? new AdvancedMarker({ map: null, gmpDraggable: draggableRef.current })
          : new maps.Marker({ map: null, draggable: draggableRef.current });

        const emitFromMarker = () => {
          const p = markerRef.current?.position;
          if (!p) return;
          const lat = typeof p.lat === "function" ? p.lat() : p.lat;
          const lng = typeof p.lng === "function" ? p.lng() : p.lng;
          onMoveRef.current?.(Number(lat), Number(lng));
        };
        if (advancedRef.current) markerRef.current.addListener("dragend", emitFromMarker);
        else markerRef.current.addListener("dragend", (e: any) => onMoveRef.current?.(e.latLng.lat(), e.latLng.lng()));

        map.addListener("click", (e: any) => {
          if (!draggableRef.current || !e?.latLng) return;
          onMoveRef.current?.(e.latLng.lat(), e.latLng.lng());
        });
        setReady(true);
      })
      .catch(fail);
    return () => {
      cancelled = true;
      off();
      if (markerRef.current) {
        if (advancedRef.current) markerRef.current.map = null;
        else markerRef.current.setMap(null);
      }
      markerRef.current = null;
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKey, mapId]);

  // Marker position / draggable
  useEffect(() => {
    const m = markerRef.current;
    const map = mapRef.current;
    if (!ready || !m || !map) return;
    if (advancedRef.current) {
      m.gmpDraggable = draggable;
      m.position = marker ?? null;
      m.map = marker ? map : null;
    } else {
      m.setDraggable(draggable);
      if (marker) {
        m.setPosition(marker);
        m.setMap(map);
      } else m.setMap(null);
    }
    if (marker) {
      map.panTo(marker);
      if ((map.getZoom() ?? 0) < 15) map.setZoom(17);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, marker?.lat, marker?.lng, draggable]);

  // Re-centre when there is no marker (e.g. the area hint arrived)
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || marker) return;
    map.setCenter(center);
    map.setZoom(zoom);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, center.lat, center.lng, zoom]);

  if (failed) {
    return (
      <div className={`flex items-center justify-center rounded-lg border border-dashed bg-gray-50 p-4 text-center text-sm text-gray-500 ${className}`}>
        The map isn't available right now. Use current location or paste a link or coordinates.
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden rounded-lg border bg-gray-100 ${className}`}>
      <div ref={divRef} className="absolute inset-0" />
      {!ready && (
        <div className="absolute inset-0 flex items-center justify-center text-sm text-gray-500">Loading map…</div>
      )}
    </div>
  );
}
