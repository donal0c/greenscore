import { GoogleGenAI } from '@google/genai';

async function main() {
  const ai = new GoogleGenAI({ vertexai: true, project: 'alludiumai-backend', location: 'global' });
  const address = process.argv[2] || 'Blackrock, Dublin, Ireland';
  
  console.log(`\n🏠 GreenScore — REAL API exploration for: ${address}\n`);
  console.log('='.repeat(70));

  // 1. Geocode via Nominatim
  console.log('\n📍 1. GEOCODING (Nominatim)\n');
  const geoRes = await fetch(
    `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(address)}&format=json&limit=1&countrycodes=ie`,
    { headers: { 'User-Agent': 'GreenScore-POC/1.0' } }
  );
  const geo = (await geoRes.json())[0];
  if (!geo) { console.log('❌ Could not geocode address'); return; }
  const lat = parseFloat(geo.lat);
  const lng = parseFloat(geo.lon);
  console.log(`  Address: ${geo.display_name}`);
  console.log(`  Coords:  ${lat}, ${lng}`);
  console.log(`  Type:    ${geo.type} (${geo.addresstype})`);

  // 2. Flood risk via OPW ArcGIS
  console.log('\n🌊 2. FLOOD RISK (OPW via ArcGIS)\n');
  const floodUrl = `https://services.arcgis.com/hQOfkHGHCu8mgDpG/ArcGIS/rest/services/Flood_Zone_A_CFRAM_Fluvial_Extents/FeatureServer/0/query?where=1=1&geometry=${lng},${lat}&geometryType=esriGeometryPoint&inSR=4326&spatialRel=esriSpatialRelIntersects&distance=200&units=esriSRUnit_Meter&outFields=*&returnGeometry=false&returnCountOnly=true&f=json`;
  try {
    const floodRes = await fetch(floodUrl);
    const floodData = await floodRes.json() as any;
    if (floodData.count !== undefined) {
      console.log(`  Flood Zone A features within 200m: ${floodData.count}`);
      console.log(`  Risk level: ${floodData.count > 0 ? '⚠️ IN FLOOD ZONE' : '✅ Low risk'}`);
    } else {
      console.log('  ArcGIS error:', JSON.stringify(floodData).substring(0, 200));
      // Try Zone B
      const floodBUrl = floodUrl.replace('Flood_Zone_A_CFRAM_Fluvial_Extents', 'Flood_Zone_B_CFRAM_Fluvial_Extents');
      const floodBRes = await fetch(floodBUrl);
      const floodBData = await floodBRes.json() as any;
      console.log('  Zone B attempt:', JSON.stringify(floodBData).substring(0, 200));
    }
  } catch (e: any) {
    console.log(`  Flood API error: ${e.message}`);
  }

  // 3. Gemini Maps — Walkability (real amenities)
  console.log('\n🚶 3. WALKABILITY — Gemini Maps Grounding\n');
  const walkRes = await ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: `For the location at coordinates ${lat}, ${lng} (${address}), find ALL of these within 1km walking distance:
- Grocery stores / supermarkets
- Pharmacies
- GP surgeries / medical centres
- Primary schools
- Parks / green spaces
- Cafes

For each, give: name, type, approximate distance in meters.
Return ONLY a JSON array like: [{"name":"...", "type":"grocery|pharmacy|gp|school|park|cafe", "distance_m": 123}]`,
    config: { tools: [{ googleMaps: {} }] }
  });
  const walkText = walkRes.text || '';
  console.log(walkText.substring(0, 1500));
  
  // Parse and count
  try {
    const cleaned = walkText.replace(/```json\s*/g, '').replace(/```/g, '').trim();
    const amenities = JSON.parse(cleaned);
    if (Array.isArray(amenities)) {
      const types = amenities.reduce((acc: Record<string, number>, a: any) => { acc[a.type] = (acc[a.type] || 0) + 1; return acc; }, {});
      console.log(`\n  📊 Total amenities found: ${amenities.length}`);
      Object.entries(types).forEach(([type, count]) => console.log(`     ${type}: ${count}`));
      const walkScore = Math.min(100, Math.round((amenities.length / 8) * 100));
      console.log(`  🏆 Walkability score: ${walkScore}/100`);
    }
  } catch { console.log('  (Could not parse as JSON — raw text above)'); }

  // 4. Gemini Maps — Transport
  console.log('\n🚌 4. PUBLIC TRANSPORT — Gemini Maps Grounding\n');
  const transRes = await ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: `For the location at coordinates ${lat}, ${lng} (${address}), find ALL public transport stops and stations within 1km:
- DART/rail stations
- Bus stops (include Dublin Bus and Go-Ahead route numbers)
- Luas stops

For each give: name, type (dart|bus|luas), distance in meters, routes served.
Return ONLY a JSON array like: [{"name":"...", "type":"dart|bus|luas", "distance_m": 123, "routes": ["4","7"]}]`,
    config: { tools: [{ googleMaps: {} }] }
  });
  const transText = transRes.text || '';
  console.log(transText.substring(0, 1500));
  
  try {
    const cleaned = transText.replace(/```json\s*/g, '').replace(/```/g, '').trim();
    const stops = JSON.parse(cleaned);
    if (Array.isArray(stops)) {
      console.log(`\n  📊 Total transport stops: ${stops.length}`);
      const transScore = Math.min(100, Math.round((stops.length / 5) * 100));
      console.log(`  🏆 Transport score: ${transScore}/100`);
    }
  } catch { console.log('  (Could not parse as JSON — raw text above)'); }

  // 5. Gemini Search — BER area data
  console.log('\n🏠 5. BER RATING — Gemini Search Grounding\n');
  const berRes = await ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: `What is the average BER (Building Energy Rating) for residential properties in the ${address} area? 
Include: most common BER rating, percentage of properties at each rating level if available, any SEAI data.
Also: what is the typical energy performance in kWh/m²/yr for this area?`,
    config: { tools: [{ googleSearch: {} }] }
  });
  console.log((berRes.text || '').substring(0, 1000));

  // 6. Gemini Search — Air quality
  console.log('\n💨 6. AIR QUALITY — Gemini Search Grounding\n');
  const aqRes = await ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: `What is the current air quality near ${address}? 
Include: EPA AQIH reading, PM2.5 level, PM10 level, NO2 level if available.
Name the nearest EPA monitoring station and its current readings.`,
    config: { tools: [{ googleSearch: {} }] }
  });
  console.log((aqRes.text || '').substring(0, 1000));

  console.log('\n' + '='.repeat(70));
  console.log('✅ All 6 real API calls complete. No mock data. No fixtures.');
  console.log('='.repeat(70));
}

main().catch(console.error);
