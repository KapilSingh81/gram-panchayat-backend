const isFiniteCoordPair = (pt) =>
    Array.isArray(pt) &&
    pt.length >= 2 &&
    Number.isFinite(Number(pt[0])) &&
    Number.isFinite(Number(pt[1]));

const normalizeRing = (ring) => {
    if (!Array.isArray(ring)) return null;
    const coords = [];
    for (const pt of ring) {
        if (!isFiniteCoordPair(pt)) return null;
        coords.push([Number(pt[0]), Number(pt[1])]);
    }
    if (coords.length < 3) return null;

    const first = coords[0];
    const last = coords[coords.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) {
        coords.push([first[0], first[1]]);
    }
    if (coords.length < 4) return null;
    return coords;
};

const normalizePolygonCoordinates = (rings) => {
    if (!Array.isArray(rings) || rings.length === 0) return null;
    const normalized = [];
    for (const ring of rings) {
        const cleanRing = normalizeRing(ring);
        if (!cleanRing) return null;
        normalized.push(cleanRing);
    }
    return normalized;
};

export const normalizeGeofencePolygon = (raw) => {
    if (!raw) {
        return { error: "Field geofence polygon (geojson) is required" };
    }

    let parsed = raw;
    if (typeof parsed === "string") {
        try {
            parsed = JSON.parse(parsed);
        } catch {
            return { error: "Invalid GeoJSON format" };
        }
    }

    // Allow raw array of coordinate pairs [[lon, lat], ...]
    if (Array.isArray(parsed)) {
        if (parsed.length > 0 && isFiniteCoordPair(parsed[0])) {
            const ring = normalizeRing(parsed);
            if (!ring) {
                return { error: "Polygon geofence must have at least 3 valid coordinate points" };
            }
            return { geometry: { type: "Polygon", coordinates: [ring] } };
        }
        return { error: "Unsupported coordinate array format for geofence polygon" };
    }

    if (!parsed || typeof parsed !== "object") {
        return { error: "Invalid geofence geometry object" };
    }

    if (parsed.type === "Feature") {
        return normalizeGeofencePolygon(parsed.geometry);
    }

    if (parsed.type === "FeatureCollection") {
        if (!Array.isArray(parsed.features) || parsed.features.length === 0) {
            return { error: "GeoJSON FeatureCollection contains no features" };
        }
        const polyCoords = [];
        for (const feature of parsed.features) {
            const res = normalizeGeofencePolygon(feature?.geometry ?? feature);
            if (res.error) return res;
            if (res.geometry.type === "Polygon") {
                polyCoords.push(res.geometry.coordinates);
            } else if (res.geometry.type === "MultiPolygon") {
                polyCoords.push(...res.geometry.coordinates);
            }
        }
        if (polyCoords.length === 1) {
            return { geometry: { type: "Polygon", coordinates: polyCoords[0] } };
        }
        return { geometry: { type: "MultiPolygon", coordinates: polyCoords } };
    }

    if (parsed.type === "Polygon") {
        const coords = normalizePolygonCoordinates(parsed.coordinates);
        if (!coords) {
            return { error: "Polygon geofence must contain at least 3 valid boundary points" };
        }
        return { geometry: { type: "Polygon", coordinates: coords } };
    }

    if (parsed.type === "MultiPolygon") {
        if (!Array.isArray(parsed.coordinates) || parsed.coordinates.length === 0) {
            return { error: "MultiPolygon geofence has no polygons" };
        }
        const polys = [];
        for (const poly of parsed.coordinates) {
            const coords = normalizePolygonCoordinates(poly);
            if (!coords) {
                return { error: "Each polygon in MultiPolygon must have at least 3 valid boundary points" };
            }
            polys.push(coords);
        }
        return { geometry: { type: "MultiPolygon", coordinates: polys } };
    }

    return { error: "Geofence must be a GeoJSON Polygon, MultiPolygon, Feature, or FeatureCollection" };
};
