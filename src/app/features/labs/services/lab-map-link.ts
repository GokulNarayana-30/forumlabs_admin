export interface LabMapPoint {
  latitude: number;
  longitude: number;
}

/** A Google Maps link that opens the lab's saved pin (also what the lab page shows in its link field). */
export function labMapLink(point: LabMapPoint): string {
  return `https://www.google.com/maps?q=${point.latitude},${point.longitude}`;
}

/**
 * The map point to save for a lab from the "Google Maps link" field: empty clears it, the unchanged saved
 * link keeps the saved point, anything else is read by the server (which also opens maps.app.goo.gl links).
 */
export async function mapPointFromLinkField(
  text: string,
  saved: LabMapPoint | null,
  resolve: (link: string) => Promise<LabMapPoint>,
): Promise<LabMapPoint | null> {
  const link = text.trim();
  if (link === '') return null;
  if (saved && link === labMapLink(saved)) return saved;
  const found = await resolve(link);
  return { latitude: found.latitude, longitude: found.longitude };
}
