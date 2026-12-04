import { NextRequest, NextResponse } from 'next/server';
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get('q')?.trim();
  if (!q || q.length < 2) return NextResponse.json({ features: [] });
  const url = new URL('https://api-adresse.data.gouv.fr/search/');
  url.searchParams.set('q', q);
  url.searchParams.set('type', 'municipality');
  url.searchParams.set('limit', '6');
  const response = await fetch(url, {
    next: { revalidate: 3600 },
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) return NextResponse.json({ features: [] }, { status: 502 });
  const data = await response.json();
  const features = (data.features ?? [])
    .map(
      (feature: {
        properties: { label?: string; city?: string };
        geometry?: { coordinates?: [number, number] };
      }) => ({
        label: feature.properties.label ?? feature.properties.city ?? q,
        city: feature.properties.city ?? q,
        longitude: feature.geometry?.coordinates?.[0],
        latitude: feature.geometry?.coordinates?.[1],
      }),
    )
    .filter(
      (item: { latitude?: number; longitude?: number }) =>
        Number.isFinite(item.latitude) && Number.isFinite(item.longitude),
    );
  return NextResponse.json({ features });
}
