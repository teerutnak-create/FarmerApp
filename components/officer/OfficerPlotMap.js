import React, { useEffect, useMemo, useState } from 'react';
import { Linking, Modal, Platform, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ScrollView, View } from '../ui/Primitives';
import { TouchableOpacity } from '../ui/Touch';
import { Text, TextInput } from '../ui/Typography';
import { PHAKMAI_PLOTS } from '../../data/phakmaiPlots';
import { hasValidGpsCoordinates } from '../../utils/farmerMapData';
import { notify } from '../../utils/notify';

const CUSTOM_PLOTS_KEY = 'officer_custom_plots_v1';
const DEFAULT_CENTER = { latitude: 14.955, longitude: 104.002 };

let MapContainer, TileLayer, MarkerWeb, PolygonWeb, TooltipWeb, useMapEvents, createMarkerIcon;
if (Platform.OS === 'web') {
  const ReactLeaflet = require('react-leaflet');
  const Leaflet = require('leaflet');
  MapContainer = ReactLeaflet.MapContainer;
  TileLayer = ReactLeaflet.TileLayer;
  MarkerWeb = ReactLeaflet.Marker;
  PolygonWeb = ReactLeaflet.Polygon;
  TooltipWeb = ReactLeaflet.Tooltip;
  useMapEvents = ReactLeaflet.useMapEvents;
  createMarkerIcon = (color) =>
    Leaflet.icon({
      iconUrl: `data:image/svg+xml,${encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="36" viewBox="0 0 32 42"><path d="M16 1C7.7 1 1 7.7 1 16c0 11 15 25 15 25s15-14 15-25C31 7.7 24.3 1 16 1Z" fill="${color}" stroke="#fff" stroke-width="2"/><circle cx="16" cy="16" r="5" fill="#fff"/></svg>`
      )}`,
      iconSize: [28, 36],
      iconAnchor: [14, 36],
    });
}

let MapView, MarkerNative, PolygonNative;
if (Platform.OS !== 'web') {
  const Maps = require('react-native-maps');
  MapView = Maps.default;
  MarkerNative = Maps.Marker;
  PolygonNative = Maps.Polygon;
}

const WebClickCapture = ({ enabled, onPick }) => {
  useMapEvents({
    click(event) {
      if (!enabled) return;
      onPick({ lat: event.latlng.lat, lng: event.latlng.lng });
    },
  });
  return null;
};

const getCenterOfCoords = (coords) => {
  if (!Array.isArray(coords) || coords.length === 0) return null;
  const sum = coords.reduce((acc, c) => ({ lat: acc.lat + c.lat, lng: acc.lng + c.lng }), { lat: 0, lng: 0 });
  return {
    lat: Number((sum.lat / coords.length).toFixed(6)),
    lng: Number((sum.lng / coords.length).toFixed(6)),
  };
};

const openGpsNavigation = async (lat, lng, label) => {
  const url = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  try {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
      return;
    }
    const canOpen = await Linking.canOpenURL(url);
    if (canOpen) {
      await Linking.openURL(url);
    } else {
      notify('เปิดนำทางไม่ได้', `พิกัดของ ${label}: ${lat.toFixed(6)}, ${lng.toFixed(6)}`);
    }
  } catch (error) {
    notify('เกิดข้อผิดพลาด', error?.message || 'ไม่สามารถเปิดแอปนำทางได้');
  }
};

export default function OfficerPlotMap({ farmers = [], legacyFarmersWithLocations = [], fieldVisits = {} }) {
  const [customPlots, setCustomPlots] = useState([]);
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState('view'); // 'view' | 'pin' | 'draw'
  const [draftPoints, setDraftPoints] = useState([]);
  const [selectedPlot, setSelectedPlot] = useState(null);
  const [mapCenter, setMapCenter] = useState(DEFAULT_CENTER);
  const [mapZoom, setMapZoom] = useState(14);
  const [mapVersion, setMapVersion] = useState(0);
  const [saveModalVisible, setSaveModalVisible] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [draftOwnerId, setDraftOwnerId] = useState('');
  const [draftOwnerName, setDraftOwnerName] = useState('');
  const [showKml, setShowKml] = useState(true);
  const [mapLayer, setMapLayer] = useState('satellite'); // 'satellite' | 'street'

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(CUSTOM_PLOTS_KEY)
      .then((raw) => {
        if (!active || !raw) return;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setCustomPlots(parsed);
      })
      .catch((error) => console.warn('Load custom plots failed:', error));
    return () => {
      active = false;
    };
  }, []);

  const persistCustomPlots = async (next) => {
    setCustomPlots(next);
    await AsyncStorage.setItem(CUSTOM_PLOTS_KEY, JSON.stringify(next));
  };

  const legacyPlots = useMemo(
    () =>
      legacyFarmersWithLocations
        .filter(({ location }) => location && hasValidGpsCoordinates(location.lat, location.lng))
        .map(({ farmer, location }) => ({
          id: `legacy-${farmer.id}`,
          code: farmer.id,
          name: `คุณ${farmer.name}${location.plot ? ` · ${location.plot}` : ''}`,
          ownerName: `คุณ${farmer.name}`,
          type: 'point',
          lat: location.lat,
          lng: location.lng,
          source: 'legacy',
          visited: Boolean(fieldVisits?.[farmer.id]?.visitedAt),
          isSample: Boolean(farmer.isSample),
        })),
    [legacyFarmersWithLocations, fieldVisits]
  );

  const allPlots = useMemo(() => {
    const kmlItems = showKml ? PHAKMAI_PLOTS.map((p) => ({ ...p, source: 'kml' })) : [];
    const customItems = customPlots.map((p) => ({ ...p, source: 'custom' }));
    return [...customItems, ...legacyPlots, ...kmlItems];
  }, [showKml, customPlots, legacyPlots]);

  const searchResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return allPlots
      .filter((p) =>
        `${p.code || ''} ${p.name || ''} ${p.ownerName || ''} ${p.ownerId || ''}`
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 12);
  }, [allPlots, search]);

  const focusPlot = (plot) => {
    setSelectedPlot(plot);
    setMapCenter({ latitude: plot.lat, longitude: plot.lng });
    setMapZoom(plot.type === 'polygon' ? 16 : 17);
    setMapVersion((v) => v + 1);
  };

  const handleMapTap = (coord) => {
    if (mode === 'view') return;
    if (mode === 'pin') {
      setDraftPoints([coord]);
      setSaveModalVisible(true);
      return;
    }
    setDraftPoints((prev) => [...prev, coord]);
  };

  const handleStartSaveDraft = () => {
    if (mode === 'draw' && draftPoints.length < 3) {
      notify('จุดยังไม่พอ', 'กรุณาแตะบนแผนที่อย่างน้อย 3 จุดเพื่อวาดขอบเขตแปลงนา');
      return;
    }
    if (draftPoints.length === 0) {
      notify('ยังไม่ได้เลือกจุด', 'กรุณาแตะบนแผนที่ก่อนบันทึก');
      return;
    }
    setSaveModalVisible(true);
  };

  const handleSavePlot = async () => {
    const name = draftName.trim();
    if (!name) {
      notify('กรุณากรอกชื่อแปลง', 'เช่น แปลงนาบ้านหนอง หรือ รหัส 01-05');
      return;
    }
    const center = getCenterOfCoords(draftPoints);
    if (!center) return;
    const ownerObj = farmers.find((f) => f.id === draftOwnerId);
    const ownerLabel = ownerObj ? `คุณ${ownerObj.name}` : draftOwnerName.trim() || 'ไม่ระบุเจ้าของ';
    const isPolygon = mode === 'draw' && draftPoints.length >= 3;
    const newPlot = {
      id: `custom-${Date.now()}`,
      code: ownerObj ? ownerObj.id : 'CUSTOM',
      name,
      ownerId: ownerObj ? ownerObj.id : '',
      ownerName: ownerLabel,
      type: isPolygon ? 'polygon' : 'point',
      lat: center.lat,
      lng: center.lng,
      ...(isPolygon ? { coordinates: draftPoints } : {}),
    };
    await persistCustomPlots([newPlot, ...customPlots]);
    setDraftName('');
    setDraftOwnerId('');
    setDraftOwnerName('');
    setDraftPoints([]);
    setSaveModalVisible(false);
    setMode('view');
    focusPlot({ ...newPlot, source: 'custom' });
    notify('บันทึกแปลงสำเร็จ ✅', `บันทึก "${name}" ของ ${ownerLabel} แล้ว`);
  };

  const handleDeleteCustomPlot = async (plotId) => {
    const next = customPlots.filter((p) => p.id !== plotId);
    await persistCustomPlots(next);
    setSelectedPlot(null);
  };

  const webIcons = useMemo(() => {
    if (Platform.OS !== 'web') return null;
    return {
      kml: createMarkerIcon('#0284c7'),
      custom: createMarkerIcon('#d97706'),
      legacy: createMarkerIcon('#16a34a'),
      draft: createMarkerIcon('#dc2626'),
    };
  }, []);

  const mapKey = `plotmap-${mapVersion}-${showKml ? 1 : 0}-${customPlots.length}`;
  const latDelta = Math.max(0.004, 0.36 / Math.pow(2, mapZoom - 10));

  return (
    <View style={s.card}>
      <View style={s.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={s.title}>🗺️ แผนที่พิกัดแปลง (Phakmai + วาดแปลง)</Text>
          <Text style={s.sub}>
            ทั้งหมด {allPlots.length} รายการ (KML {PHAKMAI_PLOTS.length} · วาดเพิ่ม {customPlots.length})
          </Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <TouchableOpacity
            style={[s.toggleChip, mapLayer === 'satellite' && s.toggleChipActive]}
            onPress={() => setMapLayer((l) => (l === 'satellite' ? 'street' : 'satellite'))}
          >
            <Text style={[s.toggleChipText, mapLayer === 'satellite' && s.toggleChipTextActive]}>
              {mapLayer === 'satellite' ? '🛰️ ดาวเทียม' : '🗺️ แผนที่'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.toggleChip, showKml && s.toggleChipActive]}
            onPress={() => setShowKml((v) => !v)}
          >
            <Text style={[s.toggleChipText, showKml && s.toggleChipTextActive]}>KML</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={s.searchBox}>
        <Text style={{ fontSize: 14, marginRight: 6 }}>🔍</Text>
        <TextInput
          style={s.searchInput}
          placeholder="ค้นหารหัสแปลง (เช่น 01-01) ชื่อแปลง หรือชื่อเกษตรกร..."
          placeholderTextColor="#7b8aa0"
          value={search}
          onChangeText={setSearch}
        />
        {search.length > 0 && (
          <TouchableOpacity onPress={() => setSearch('')} style={{ padding: 4 }}>
            <Text style={{ color: '#64748b', fontSize: 13 }}>✕</Text>
          </TouchableOpacity>
        )}
      </View>

      {searchResults.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.resultScroll} contentContainerStyle={{ gap: 6 }}>
          {searchResults.map((p) => (
            <TouchableOpacity key={p.id} style={s.resultChip} onPress={() => focusPlot(p)}>
              <Text style={s.resultText} numberOfLines={1}>
                {p.type === 'polygon' ? '⬟ ' : '📍 '}{p.name}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      <View style={s.modeRow}>
        {[
          { key: 'view', label: 'ดูแผนที่' },
          { key: 'pin', label: '📍 ปักหมุด' },
          { key: 'draw', label: '⬟ วาดแปลง' },
        ].map((item) => {
          const active = mode === item.key;
          return (
            <TouchableOpacity
              key={item.key}
              style={[s.modeBtn, active && s.modeBtnActive]}
              onPress={() => {
                setMode(item.key);
                setDraftPoints([]);
              }}
            >
              <Text style={[s.modeBtnText, active && s.modeBtnTextActive]}>{item.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {mode !== 'view' && (
        <View style={s.draftBar}>
          <Text style={s.draftText}>
            {mode === 'pin'
              ? 'แตะบนแผนที่ 1 จุดเพื่อปักหมุดแปลงนา'
              : `แตะมุมแปลงบนแผนที่ (${draftPoints.length} จุด)`}
          </Text>
          {mode === 'draw' && draftPoints.length > 0 && (
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <TouchableOpacity style={s.smallBtn} onPress={() => setDraftPoints((p) => p.slice(0, -1))}>
                <Text style={s.smallBtnText}>ย้อนจุด</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.smallBtn} onPress={() => setDraftPoints([])}>
                <Text style={s.smallBtnText}>ล้าง</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.smallBtn, { backgroundColor: '#15803d' }]} onPress={handleStartSaveDraft}>
                <Text style={[s.smallBtnText, { color: '#fff' }]}>บันทึกแปลง</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      )}

      <View style={s.mapWrap}>
        {Platform.OS === 'web' ? (
          <div style={{ height: '100%', width: '100%' }}>
            <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
            <MapContainer
              key={mapKey}
              center={[mapCenter.latitude, mapCenter.longitude]}
              zoom={mapZoom}
              style={{ height: '100%', width: '100%' }}
            >
              {mapLayer === 'satellite' ? (
                <>
                  <TileLayer
                    url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
                    attribution="Tiles &copy; Esri"
                  />
                  <TileLayer
                    url="https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"
                  />
                </>
              ) : (
                <TileLayer
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  attribution="&copy; OpenStreetMap"
                />
              )}
              <WebClickCapture enabled={mode !== 'view'} onPick={handleMapTap} />

              {allPlots.map((plot) => {
                const labelText = plot.ownerName || plot.name;
                if (plot.type === 'polygon' && plot.coordinates?.length >= 3) {
                  const isCustom = plot.source === 'custom';
                  const color = mapLayer === 'satellite'
                    ? (isCustom ? '#fb923c' : '#facc15')
                    : (isCustom ? '#d97706' : '#0284c7');
                  return (
                    <PolygonWeb
                      key={plot.id}
                      positions={plot.coordinates.map((c) => [c.lat, c.lng])}
                      pathOptions={{ color, weight: selectedPlot?.id === plot.id ? 3.5 : 2.2, fillColor: color, fillOpacity: selectedPlot?.id === plot.id ? 0.35 : 0.16 }}
                      eventHandlers={{ click: () => setSelectedPlot(plot) }}
                    >
                      <TooltipWeb permanent direction="center" opacity={0.9}>
                        <span style={{ fontSize: 10, fontWeight: 700, color: '#0f172a' }}>{labelText}</span>
                      </TooltipWeb>
                    </PolygonWeb>
                  );
                }
                const icon =
                  plot.source === 'custom'
                    ? webIcons.custom
                    : plot.source === 'legacy'
                      ? webIcons.legacy
                      : webIcons.kml;
                return (
                  <MarkerWeb
                    key={plot.id}
                    position={[plot.lat, plot.lng]}
                    icon={icon}
                    title={labelText}
                    eventHandlers={{ click: () => setSelectedPlot(plot) }}
                  >
                    <TooltipWeb permanent direction="top" offset={[0, -30]} opacity={0.92}>
                      <span style={{ fontSize: 10, fontWeight: 700, color: '#0f172a' }}>{labelText}</span>
                    </TooltipWeb>
                  </MarkerWeb>
                );
              })}

              {draftPoints.length >= 3 && (
                <PolygonWeb
                  positions={draftPoints.map((c) => [c.lat, c.lng])}
                  pathOptions={{ color: '#dc2626', fillColor: '#dc2626', fillOpacity: 0.25 }}
                />
              )}
              {draftPoints.map((pt, idx) => (
                <MarkerWeb
                  key={`draft-${idx}`}
                  position={[pt.lat, pt.lng]}
                  icon={webIcons.draft}
                />
              ))}
            </MapContainer>
          </div>
        ) : (
          <MapView
            key={mapKey}
            style={{ flex: 1 }}
            mapType={mapLayer === 'satellite' ? 'hybrid' : 'standard'}
            initialRegion={{
              latitude: mapCenter.latitude,
              longitude: mapCenter.longitude,
              latitudeDelta: latDelta,
              longitudeDelta: latDelta,
            }}
            onPress={(e) => {
              if (mode === 'view') return;
              const { latitude, longitude } = e.nativeEvent.coordinate;
              handleMapTap({ lat: latitude, lng: longitude });
            }}
          >
            {allPlots.map((plot) => {
              const labelText = plot.ownerName || plot.name;
              if (plot.type === 'polygon' && plot.coordinates?.length >= 3) {
                const isCustom = plot.source === 'custom';
                const strokeColor = mapLayer === 'satellite'
                  ? (isCustom ? '#fb923c' : '#facc15')
                  : (isCustom ? '#d97706' : '#0284c7');
                const fillColor = mapLayer === 'satellite'
                  ? (isCustom ? 'rgba(251,146,60,0.28)' : 'rgba(250,204,21,0.2)')
                  : (isCustom ? 'rgba(217,119,6,0.28)' : 'rgba(2,132,199,0.22)');
                return (
                  <React.Fragment key={plot.id}>
                    <PolygonNative
                      coordinates={plot.coordinates.map((c) => ({ latitude: c.lat, longitude: c.lng }))}
                      strokeColor={strokeColor}
                      fillColor={fillColor}
                      strokeWidth={selectedPlot?.id === plot.id ? 3.5 : 2.2}
                      tappable
                      onPress={() => setSelectedPlot(plot)}
                    />
                    <MarkerNative
                      coordinate={{ latitude: plot.lat, longitude: plot.lng }}
                      anchor={{ x: 0.5, y: 0.5 }}
                      onPress={() => setSelectedPlot(plot)}
                    >
                      <View style={s.pinLabel}>
                        <Text style={s.pinLabelText} numberOfLines={1}>{labelText}</Text>
                      </View>
                    </MarkerNative>
                  </React.Fragment>
                );
              }
              return (
                <MarkerNative
                  key={plot.id}
                  coordinate={{ latitude: plot.lat, longitude: plot.lng }}
                  pinColor={plot.source === 'custom' ? 'orange' : plot.source === 'legacy' ? 'green' : 'blue'}
                  title={labelText}
                  description={plot.code ? `รหัส ${plot.code}` : ''}
                  onPress={() => setSelectedPlot(plot)}
                >
                  <View style={s.pinWrap}>
                    <View style={s.pinLabel}>
                      <Text style={s.pinLabelText} numberOfLines={1}>{labelText}</Text>
                    </View>
                    <Text style={s.pinDot}>📍</Text>
                  </View>
                </MarkerNative>
              );
            })}
            {draftPoints.length >= 3 && (
              <PolygonNative
                coordinates={draftPoints.map((c) => ({ latitude: c.lat, longitude: c.lng }))}
                strokeColor="#dc2626"
                fillColor="rgba(220,38,38,0.25)"
                strokeWidth={2}
              />
            )}
            {draftPoints.map((pt, idx) => (
              <MarkerNative
                key={`draft-${idx}`}
                coordinate={{ latitude: pt.lat, longitude: pt.lng }}
                pinColor="red"
              />
            ))}
          </MapView>
        )}
      </View>

      {selectedPlot && (
        <View style={s.infoCard}>
          <View style={s.headerRow}>
            <View style={{ flex: 1 }}>
              <Text style={s.infoTitle}>{selectedPlot.name}</Text>
              <Text style={s.infoMeta}>
                {selectedPlot.ownerName ? `เจ้าของ: ${selectedPlot.ownerName} · ` : ''}
                {selectedPlot.type === 'polygon' ? 'ขอบเขตแปลง' : 'หมุดพิกัด'}
                {' · '}
                {selectedPlot.lat.toFixed(5)}, {selectedPlot.lng.toFixed(5)}
              </Text>
            </View>
            <TouchableOpacity onPress={() => setSelectedPlot(null)} style={{ padding: 4 }}>
              <Text style={{ color: '#64748b', fontSize: 15 }}>✕</Text>
            </TouchableOpacity>
          </View>
          <View style={s.actionRow}>
            <TouchableOpacity
              style={s.navBtn}
              onPress={() => openGpsNavigation(selectedPlot.lat, selectedPlot.lng, selectedPlot.name)}
            >
              <Text style={s.navBtnText}>🧭 นำทาง GPS</Text>
            </TouchableOpacity>
            {selectedPlot.source === 'custom' && (
              <TouchableOpacity
                style={s.delBtn}
                onPress={() => handleDeleteCustomPlot(selectedPlot.id)}
              >
                <Text style={s.delBtnText}>ลบแปลง</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}

      <Modal visible={saveModalVisible} transparent animationType="fade" onRequestClose={() => setSaveModalVisible(false)}>
        <View style={s.modalBg}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>
              {mode === 'draw' ? 'บันทึกขอบเขตแปลงนา' : 'บันทึกหมุดแปลงนา'}
            </Text>
            <Text style={s.label}>ชื่อแปลง / รหัสแปลง</Text>
            <TextInput
              style={s.input}
              placeholder="เช่น แปลง 01-05 นาทุ่งกลาง"
              value={draftName}
              onChangeText={setDraftName}
            />
            <Text style={s.label}>เลือกเจ้าของแปลง (จากรายชื่อในระบบ)</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginBottom: 10 }}>
              {farmers.map((f) => {
                const active = draftOwnerId === f.id;
                return (
                  <TouchableOpacity
                    key={f.id}
                    style={[s.ownerChip, active && s.ownerChipActive]}
                    onPress={() => {
                      setDraftOwnerId(active ? '' : f.id);
                      if (!active) setDraftOwnerName('');
                    }}
                  >
                    <Text style={[s.ownerChipText, active && s.ownerChipTextActive]}>
                      {f.id} · {f.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            {!draftOwnerId && (
              <>
                <Text style={s.label}>หรือพิมพ์ชื่อเจ้าของเอง</Text>
                <TextInput
                  style={s.input}
                  placeholder="เช่น นายสมชาย ใจดี"
                  value={draftOwnerName}
                  onChangeText={setDraftOwnerName}
                />
              </>
            )}
            <View style={s.actionRow}>
              <TouchableOpacity
                style={s.cancelBtn}
                onPress={() => {
                  setSaveModalVisible(false);
                  if (mode === 'pin') setDraftPoints([]);
                }}
              >
                <Text style={s.cancelBtnText}>ยกเลิก</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.saveBtn} onPress={handleSavePlot}>
                <Text style={s.saveBtnText}>บันทึก</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: '#ffffff', borderRadius: 18, padding: 14, borderWidth: 1, borderColor: '#dbeafe', gap: 10 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { fontSize: 15, fontWeight: '700', color: '#0f172a' },
  sub: { fontSize: 11.5, color: '#64748b', marginTop: 1 },
  toggleChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: '#f1f5f9', borderWidth: 1, borderColor: '#cbd5e1' },
  toggleChipActive: { backgroundColor: '#e0f2fe', borderColor: '#0284c7' },
  toggleChipText: { fontSize: 11, fontWeight: '700', color: '#475569' },
  toggleChipTextActive: { color: '#0369a1' },
  searchBox: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 12, paddingHorizontal: 10, backgroundColor: '#f8fafc' },
  searchInput: { flex: 1, paddingVertical: 8, fontSize: 13, color: '#0f172a' },
  resultScroll: { flexGrow: 0 },
  resultChip: { backgroundColor: '#e0f2fe', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, maxWidth: 220 },
  resultText: { fontSize: 11.5, fontWeight: '600', color: '#0369a1' },
  modeRow: { flexDirection: 'row', gap: 6 },
  modeBtn: { flex: 1, paddingVertical: 8, borderRadius: 10, backgroundColor: '#f1f5f9', alignItems: 'center', borderWidth: 1, borderColor: '#e2e8f0' },
  modeBtnActive: { backgroundColor: '#0369a1', borderColor: '#0369a1' },
  modeBtnText: { fontSize: 12, fontWeight: '700', color: '#334155' },
  modeBtnTextActive: { color: '#ffffff' },
  draftBar: { backgroundColor: '#fef3c7', borderRadius: 10, padding: 8, gap: 6, borderWidth: 1, borderColor: '#fcd34d' },
  draftText: { fontSize: 11.5, fontWeight: '600', color: '#92400e' },
  smallBtn: { backgroundColor: '#ffffff', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, borderWidth: 1, borderColor: '#cbd5e1' },
  smallBtnText: { fontSize: 11, fontWeight: '700', color: '#334155' },
  mapWrap: { height: 340, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#e2e8f0' },
  pinWrap: { alignItems: 'center' },
  pinLabel: { backgroundColor: 'rgba(255,255,255,0.92)', paddingHorizontal: 5, paddingVertical: 2, borderRadius: 6, borderWidth: 1, borderColor: '#cbd5e1', maxWidth: 130 },
  pinLabelText: { fontSize: 10, fontWeight: '700', color: '#0f172a' },
  pinDot: { fontSize: 16, lineHeight: 18 },
  infoCard: { backgroundColor: '#f0f9ff', borderRadius: 12, padding: 12, borderWidth: 1, borderColor: '#bae6fd', gap: 8 },
  infoTitle: { fontSize: 14, fontWeight: '700', color: '#0f172a' },
  infoMeta: { fontSize: 11.5, color: '#475569', marginTop: 2 },
  actionRow: { flexDirection: 'row', gap: 8 },
  navBtn: { flex: 1, backgroundColor: '#0369a1', borderRadius: 999, paddingVertical: 9, alignItems: 'center' },
  navBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 13 },
  delBtn: { backgroundColor: '#fee2e2', borderRadius: 999, paddingVertical: 9, paddingHorizontal: 16, alignItems: 'center' },
  delBtnText: { color: '#b91c1c', fontWeight: '700', fontSize: 13 },
  modalBg: { flex: 1, backgroundColor: 'rgba(15,23,42,0.6)', justifyContent: 'center', alignItems: 'center', padding: 18 },
  modalCard: { width: '100%', maxWidth: 400, backgroundColor: '#ffffff', borderRadius: 20, padding: 18, gap: 6 },
  modalTitle: { fontSize: 16, fontWeight: '700', color: '#0f172a', marginBottom: 4 },
  label: { fontSize: 12, fontWeight: '600', color: '#475569', marginTop: 4 },
  input: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14, color: '#0f172a', backgroundColor: '#f8fafc', marginBottom: 4 },
  ownerChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: '#f1f5f9', borderWidth: 1, borderColor: '#cbd5e1' },
  ownerChipActive: { backgroundColor: '#0369a1', borderColor: '#0369a1' },
  ownerChipText: { fontSize: 11.5, color: '#334155', fontWeight: '600' },
  ownerChipTextActive: { color: '#ffffff' },
  cancelBtn: { flex: 1, backgroundColor: '#e2e8f0', borderRadius: 999, paddingVertical: 10, alignItems: 'center', marginTop: 8 },
  cancelBtnText: { color: '#334155', fontWeight: '700', fontSize: 13.5 },
  saveBtn: { flex: 1, backgroundColor: '#0369a1', borderRadius: 999, paddingVertical: 10, alignItems: 'center', marginTop: 8 },
  saveBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 13.5 },
});
