function haversineKm(origin, destination) {
  const toRadians = (value) => (value * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const latDistance = toRadians(destination.lat - origin.lat);
  const lngDistance = toRadians(destination.lng - origin.lng);
  const lat1 = toRadians(origin.lat);
  const lat2 = toRadians(destination.lat);
  const a =
    Math.sin(latDistance / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(lngDistance / 2) ** 2;
  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function buildOfficerMapContext({
  farmers = [],
  locations = {},
  visits = {},
  mapCenter = null,
}) {
  const origin = mapCenter &&
    Number.isFinite(Number(mapCenter.latitude)) &&
    Number.isFinite(Number(mapCenter.longitude))
    ? { lat: Number(mapCenter.latitude), lng: Number(mapCenter.longitude) }
    : null;

  const pending = [];
  const missingLocation = [];

  for (const farmer of farmers) {
    if (!farmer || farmer.isSample) continue;
    if (visits[farmer.id]?.visitedAt) continue;

    const location = locations[farmer.id];
    if (!location ||
      !Number.isFinite(Number(location.lat)) ||
      !Number.isFinite(Number(location.lng))) {
      missingLocation.push(`- คุณ${farmer.name || farmer.id} (ไม่มีพิกัดแปลงในแผนที่)`);
      continue;
    }

    const destination = { lat: Number(location.lat), lng: Number(location.lng) };
    const distanceKm = origin ? haversineKm(origin, destination) : null;
    const routeUrl = origin
      ? `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${origin.lat},${origin.lng};${destination.lat},${destination.lng}`
      : `https://www.openstreetmap.org/?mlat=${destination.lat}&mlon=${destination.lng}#map=15/${destination.lat}/${destination.lng}`;

    pending.push({
      name: farmer.name || farmer.id,
      id: farmer.id,
      distanceKm,
      location,
      routeUrl,
    });
  }

  pending.sort((a, b) => {
    if (a.distanceKm === null) return 1;
    if (b.distanceKm === null) return -1;
    return a.distanceKm - b.distanceKm;
  });

  const referenceText = origin
    ? `จุดอ้างอิงแผนที่: ${origin.lat.toFixed(6)}, ${origin.lng.toFixed(6)} (จุดกึ่งกลางแผนที่ ไม่ใช่ตำแหน่งเจ้าหน้าที่ล่าสุด)`
    : 'จุดอ้างอิงระยะทาง: ไม่พบจุดอ้างอิงแผนที่';

  const pendingText = pending.map((item, index) =>
    `- ลำดับ ${index + 1}: คุณ${item.name} (ID ${item.id}), ` +
    (item.distanceKm === null
      ? 'ยังไม่สามารถคำนวณระยะทางได้'
      : `ระยะทางเส้นตรงประมาณ ${item.distanceKm.toFixed(2)} กม.`) +
    `, พิกัด ${Number(item.location.lat).toFixed(6)}, ${Number(item.location.lng).toFixed(6)}, ` +
    `เส้นทาง: ${item.routeUrl}`
  );

  return `\n\nข้อมูลแผนที่การลงพื้นที่ของเจ้าหน้าที่:\n${referenceText}\n` +
    `เกษตรกรที่ยังไม่มีบันทึกว่าลงพื้นที่:\n` +
    (pendingText.length ? pendingText.join('\n') : '- ไม่มีรายชื่อที่ยืนยันเป็นยังไม่ได้ลงพื้นที่') +
    (missingLocation.length ? `\nรายชื่อที่ไม่มีพิกัด:\n${missingLocation.join('\n')}` : '') +
    '\nกติกาการตอบ: ระยะทางคือระยะเส้นตรงจากจุดกึ่งกลางแผนที่ ไม่ใช่ระยะถนน/เวลาขับจริง; ต้องกล่าวว่าระยะเวลาและเส้นทางจริงอาจต่างกันและให้เปิดลิงก์ OpenStreetMap ตรวจเส้นทาง';
}
