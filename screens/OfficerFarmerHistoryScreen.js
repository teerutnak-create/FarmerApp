import React, { useMemo, useState } from 'react';
import { Image, Modal, StyleSheet } from 'react-native';
import { ScrollView, View } from '../components/ui/Primitives';
import { TouchableOpacity } from '../components/ui/Touch';
import { Text, TextInput } from '../components/ui/Typography';
import FarmerHistoryScreen, { getLogKind } from './FarmerHistoryScreen';
import { findFarmer } from '../services/farmerNetworkService';
import { MEMBER_STATUS } from '../data/icsRules';
import ReceiptsView from '../components/receipts/ReceiptsView';
import { describeInput, logInputs } from '../lib/logDetails';

const THREE_YEARS_MS = 3 * 365.25 * 24 * 60 * 60 * 1000;

const parseLogDate = (log) => {
  const ts = Date.parse(log?.time || log?.recordedAt || log?.photoTime || '');
  return Number.isNaN(ts) ? null : new Date(ts);
};

const getLogYearBE = (log) => {
  const d = parseLogDate(log);
  return d ? d.getFullYear() + 543 : null;
};

const isWithinThreeYears = (log, cutoffMs) => {
  const d = parseLogDate(log);
  if (!d) return false;
  return d.getTime() >= cutoffMs;
};

const getYearBEFromSeason = (season) => {
  const match = String(season || '').match(/(25\d{2})/);
  return match ? Number(match[1]) : null;
};

const formatDateShort = (value) => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });
};

const extractPhotoEntries = (logs = [], evidenceMap = {}) => {
  const seen = new Set();
  const photos = [];

  const pushPhoto = (uri, label, time, plot, receiptNo) => {
    const cleanUri = typeof uri === 'string' ? uri.trim() : uri?.uri?.trim();
    if (!cleanUri || seen.has(cleanUri)) return;
    seen.add(cleanUri);
    photos.push({ uri: cleanUri, label, time, plot, receiptNo });
  };

  for (const log of logs) {
    const plot = log.plot || '';
    const time = log.photoTime || log.time || '';
    const receiptNo = log.input?.receiptNo || log.sale?.receiptNo || '';

    pushPhoto(log.photoUri, log.type || 'รูปภาพจากบันทึก', time, plot, receiptNo);

    if (Array.isArray(log.photos)) {
      log.photos.forEach((p, idx) => {
        const tag = typeof p === 'object' && p?.tag ? p.tag : `รูปประกอบ #${idx + 1}`;
        pushPhoto(p, tag, time, plot, receiptNo);
      });
    }

    const groups = [
      [log.input?.photoUris, log.input?.photoUri, receiptNo ? `ใบเสร็จ/ปัจจัย (${receiptNo})` : 'ปุ๋ย/ปัจจัยที่ใช้'],
      [log.input?.receiptPhotos, null, receiptNo ? `ใบเสร็จ/ปัจจัย (${receiptNo})` : 'ใบเสร็จปุ๋ย/ปัจจัย'],
      [log.selfMade?.photoUris, log.selfMade?.photoUri, 'น้ำหมัก/สารทำเอง'],
      [log.selfMade?.receiptPhotos, null, 'ใบเสร็จวัตถุดิบน้ำหมัก/สารชีวภัณฑ์'],
      [log.water?.photoUris, log.water?.photoUri, 'การจัดการน้ำ'],
      [log.workerPhotoUris, log.workerPhotoUri, 'ผู้ปฏิบัติงาน/เครื่องจักร'],
      [log.additionalActivityPhotoUris, log.additionalActivityPhotoUri, 'กิจกรรมเพิ่มเติม'],
      [log.moisturePhotoUris, log.moisturePhotoUri, 'วัดความชื้น'],
      // บันทึกจากแชท: ปัจจัยรายการที่ 2 เป็นต้นไป (รายการแรกอยู่ใน input แล้ว)
      ...(Array.isArray(log.inputs) ? log.inputs.slice(1).map((inp) => [inp.receiptPhotos, null, inp.receiptNo ? `ใบเสร็จ/ปัจจัย (${inp.receiptNo})` : `ใบเสร็จ${inp.type || 'ปุ๋ย/ปัจจัย'}`]) : []),
    ];

    for (const [list, single, label] of groups) {
      if (Array.isArray(list)) {
        list.forEach((u) => pushPhoto(u, label, time, plot, label.startsWith('ใบเสร็จ') ? receiptNo : ''));
      }
      pushPhoto(single, label, time, plot, label.startsWith('ใบเสร็จ') ? receiptNo : '');
    }
  }

  // รวมรูปหลักฐาน/ใบเสร็จที่เจ้าหน้าที่แนบในหน้าตรวจ ICS
  if (evidenceMap && typeof evidenceMap === 'object') {
    for (const [key, list] of Object.entries(evidenceMap)) {
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        const uri = typeof item === 'string' ? item : item?.uri;
        const label = typeof item === 'object' && item?.label ? item.label : `หลักฐาน ICS (${key})`;
        const time = typeof item === 'object' ? item?.at || item?.time || '' : '';
        pushPhoto(uri, label, time, '', '');
      }
    }
  }

  return photos;
};

const extractReceipts = (logs = []) => {
  const receipts = [];
  for (const log of logs) {
    logInputs(log).forEach((inp, idx) => {
      if (!inp.receiptNo) return;
      receipts.push({
        id: `${log.id}-input${idx ? `-${idx}` : ''}`,
        kind: inp.source === 'กลุ่ม/สหกรณ์' ? 'ใบเสร็จการเบิกปัจจัยการผลิต' : 'ใบเสร็จซื้อปัจจัยการผลิต',
        receiptNo: inp.receiptNo,
        detail: describeInput(inp),
        plot: log.plot || '',
        time: log.time,
        photoUri: inp.photoUri || inp.photoUris?.[0] || inp.receiptPhotos?.[0] || null,
      });
    });
    if (log.sale?.receiptNo) {
      receipts.push({
        id: `${log.id}-sale`,
        kind: 'ใบเสร็จขายผลผลิต',
        receiptNo: log.sale.receiptNo,
        detail: [
          log.crop,
          log.sale.soldKg ? `${log.sale.soldKg} กก.` : '',
          log.sale.price ? `${log.sale.price} บาท` : '',
          log.sale.buyer,
        ].filter(Boolean).join(' · '),
        plot: log.plot || '',
        time: log.time,
        photoUri: log.photoUri || null,
      });
    }
  }
  return receipts;
};

export default function OfficerFarmerHistoryScreen({
  user = null,
  farmers = [],
  logs = [],
  evidenceByFarmer = {},
  initialFarmerId = null,
  onClose,
}) {
  const [searchText, setSearchText] = useState('');
  const [selectedFarmerId, setSelectedFarmerId] = useState(initialFarmerId);
  const [yearFilter, setYearFilter] = useState('all3'); // 'all3' | yearBE number
  const [sectionTab, setSectionTab] = useState('logs'); // 'logs' | 'plots' | 'media'
  const [previewPhoto, setPreviewPhoto] = useState(null);

  const { cutoffMs, currentYearBE, yearOptions } = useMemo(() => {
    const now = new Date();
    const yr = now.getFullYear() + 543;
    return {
      cutoffMs: now.getTime() - THREE_YEARS_MS,
      currentYearBE: yr,
      yearOptions: [yr, yr - 1, yr - 2],
    };
  }, []);

  // จัดกลุ่มบันทึกย้อนหลัง 3 ปีแยกตามเกษตรกร
  const logs3yByFarmer = useMemo(() => {
    const map = new Map();
    for (const log of logs) {
      if (!log?.farmerId || !isWithinThreeYears(log, cutoffMs)) continue;
      const list = map.get(log.farmerId) || [];
      list.push(log);
      map.set(log.farmerId, list);
    }
    return map;
  }, [logs, cutoffMs]);

  // เรียงลำดับเกษตรกรตามรหัสเกษตรกร (id) เฉพาะหน้าประวัติ 3 ปี
  const sortedFilteredFarmers = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return [...farmers]
      .sort((a, b) =>
        String(a?.id || '').localeCompare(String(b?.id || ''), undefined, {
          numeric: true,
          sensitivity: 'base',
        })
      )
      .filter((f) => {
        if (!q) return true;
        return (
          String(f?.id || '').toLowerCase().includes(q) ||
          String(f?.name || '').toLowerCase().includes(q) ||
          String(f?.login || '').toLowerCase().includes(q)
        );
      });
  }, [farmers, searchText]);

  const selectedFarmer = useMemo(
    () => farmers.find((f) => f.id === selectedFarmerId) || null,
    [farmers, selectedFarmerId]
  );

  const networkProfile = useMemo(
    () => (selectedFarmerId ? findFarmer(selectedFarmerId) : null),
    [selectedFarmerId]
  );

  const farmer3yLogs = useMemo(
    () => (selectedFarmerId ? logs3yByFarmer.get(selectedFarmerId) || [] : []),
    [selectedFarmerId, logs3yByFarmer]
  );

  const filteredYearLogs = useMemo(() => {
    if (yearFilter === 'all3') return farmer3yLogs;
    return farmer3yLogs.filter((log) => getLogYearBE(log) === yearFilter);
  }, [farmer3yLogs, yearFilter]);

  const plotLogs = useMemo(
    () => filteredYearLogs.filter((log) => getLogKind(log) === 'plot'),
    [filteredYearLogs]
  );

  const filteredLots = useMemo(() => {
    const lots = networkProfile?.lots || [];
    const minYear = currentYearBE - 2;
    return lots.filter((lot) => {
      const y = getYearBEFromSeason(lot.season);
      if (yearFilter !== 'all3') return y === yearFilter;
      return y === null || y >= minYear;
    });
  }, [networkProfile, yearFilter, currentYearBE]);

  const receipts = useMemo(() => extractReceipts(filteredYearLogs), [filteredYearLogs]);

  const photos = useMemo(
    () =>
      extractPhotoEntries(
        filteredYearLogs,
        selectedFarmerId ? evidenceByFarmer?.[selectedFarmerId] : {}
      ),
    [filteredYearLogs, evidenceByFarmer, selectedFarmerId]
  );

  const handleSelectFarmer = (farmerId) => {
    setSelectedFarmerId(farmerId);
    setYearFilter('all3');
    setSectionTab('logs');
  };

  if (selectedFarmer) {
    return (
      <View style={s.container}>
        <View style={s.header}>
          <TouchableOpacity
            style={s.backBtn}
            onPress={() => (initialFarmerId ? onClose?.() : setSelectedFarmerId(null))}
          >
            <Text style={s.backBtnText}>{initialFarmerId ? '❮ กลับ' : '❮ รายชื่อ'}</Text>
          </TouchableOpacity>
          <View style={{ flex: 1, marginLeft: 10 }}>
            <Text style={s.headerTitle} numberOfLines={1}>
              คุณ{selectedFarmer.name}
            </Text>
            <Text style={s.headerSub} numberOfLines={1}>
              รหัส: {selectedFarmer.id} · โทร {selectedFarmer.login || '-'}
            </Text>
          </View>
          {initialFarmerId && (
            <TouchableOpacity style={s.switchBtn} onPress={() => setSelectedFarmerId(null)}>
              <Text style={s.switchBtnText}>เปลี่ยนคน</Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={s.summaryRow}>
          <View style={s.summaryBox}>
            <Text style={s.summaryNum}>{filteredYearLogs.length}</Text>
            <Text style={s.summaryLabel}>บันทึก</Text>
          </View>
          <View style={s.summaryBox}>
            <Text style={s.summaryNum}>{networkProfile?.plots ?? plotLogs.length}</Text>
            <Text style={s.summaryLabel}>แปลงนา</Text>
          </View>
          <View style={s.summaryBox}>
            <Text style={s.summaryNum}>{receipts.length + photos.length}</Text>
            <Text style={s.summaryLabel}>ใบเสร็จ/รูป</Text>
          </View>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.chipScroll} contentContainerStyle={s.chipRow}>
          <TouchableOpacity
            style={[s.yearChip, yearFilter === 'all3' && s.yearChipActive]}
            onPress={() => setYearFilter('all3')}
          >
            <Text style={[s.yearChipText, yearFilter === 'all3' && s.yearChipTextActive]}>ทั้ง 3 ปี</Text>
          </TouchableOpacity>
          {yearOptions.map((yr) => {
            const active = yearFilter === yr;
            return (
              <TouchableOpacity
                key={yr}
                style={[s.yearChip, active && s.yearChipActive]}
                onPress={() => setYearFilter(yr)}
              >
                <Text style={[s.yearChipText, active && s.yearChipTextActive]}>ปี {yr}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <View style={s.tabRow}>
          {[
            { key: 'logs', label: `ประวัติ (${filteredYearLogs.length})` },
            { key: 'plots', label: 'แปลงนา & ผลผลิต' },
            { key: 'receipts', label: 'ทะเบียนใบเสร็จ' },
            { key: 'media', label: `รูปจากบันทึก (${receipts.length + photos.length})` },
          ].map((tab) => {
            const active = sectionTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[s.tabBtn, active && s.tabBtnActive]}
                onPress={() => setSectionTab(tab.key)}
              >
                <Text style={[s.tabBtnText, active && s.tabBtnTextActive]} numberOfLines={1}>
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {sectionTab === 'receipts' && (
          <View style={{ flex: 1, paddingHorizontal: 16, paddingTop: 12 }}>
            <ReceiptsView
              key={selectedFarmer.id}
              actor={user}
              farmerId={selectedFarmer.id}
              farmerName={selectedFarmer.name}
              accent="#0284c7"
              soft="#e0f2fe"
            />
          </View>
        )}

        {sectionTab === 'logs' && (
          <View style={{ flex: 1 }}>
            <FarmerHistoryScreen logs={filteredYearLogs} />
          </View>
        )}

        {sectionTab === 'plots' && (
          <ScrollView contentContainerStyle={s.sectionBody} showsVerticalScrollIndicator={false}>
            <View style={s.card}>
              <Text style={s.cardTitle}>🗺️ ข้อมูลแปลงนาที่ครอบครอง</Text>
              {networkProfile ? (
                <View style={s.infoList}>
                  <InfoRow label="ที่ตั้งแปลง" value={networkProfile.area} />
                  <InfoRow label="จำนวนแปลง" value={`${networkProfile.plots ?? '-'} แปลง`} />
                  <InfoRow label="พื้นที่รวม" value={`${networkProfile.rai ?? '-'} ไร่`} />
                  <InfoRow label="พืชที่ปลูก" value={(networkProfile.crops || []).join(', ') || '-'} />
                  <InfoRow label="รหัสสมาชิก" value={networkProfile.memberCode || 'ยังไม่เป็นสมาชิก'} />
                  <InfoRow
                    label="สถานะ ICS"
                    value={
                      networkProfile.status
                        ? MEMBER_STATUS[networkProfile.status]?.label || networkProfile.status
                        : 'รอพิจารณา'
                    }
                  />
                </View>
              ) : (
                <Text style={s.mutedText}>ยังไม่มีข้อมูลแปลงนาในทะเบียนเครือข่าย</Text>
              )}
            </View>

            {plotLogs.length > 0 && (
              <View style={s.card}>
                <Text style={s.cardTitle}>📋 บันทึกข้อมูลแปลงในระบบ ({plotLogs.length})</Text>
                {plotLogs.map((log) => (
                  <View key={log.id} style={s.subCard}>
                    <Text style={s.subCardTitle}>{log.plot || 'แปลงนา'}</Text>
                    <Text style={s.subCardDesc}>
                      {[
                        log.rai !== undefined ? `${log.rai} ไร่` : '',
                        log.soil,
                        log.chem,
                      ].filter(Boolean).join(' · ') || '-'}
                    </Text>
                    <Text style={s.subCardTime}>{formatDateShort(log.time)}</Text>
                  </View>
                ))}
              </View>
            )}

            <View style={s.card}>
              <Text style={s.cardTitle}>🌾 ล็อตผลผลิต ({filteredLots.length})</Text>
              {filteredLots.length === 0 ? (
                <Text style={s.mutedText}>ยังไม่มีข้อมูลล็อตผลผลิตในช่วงปีที่เลือก</Text>
              ) : (
                filteredLots.map((lot) => (
                  <View key={lot.lot} style={s.subCard}>
                    <Text style={s.subCardTitle}>{lot.lot}</Text>
                    <Text style={s.subCardDesc}>
                      {lot.crop} · {lot.season} · {lot.kg} กก. ({lot.kgPerRai} กก./ไร่) · ความชื้น {lot.moisture}%
                    </Text>
                  </View>
                ))
              )}
            </View>
          </ScrollView>
        )}

        {sectionTab === 'media' && (
          <ScrollView contentContainerStyle={s.sectionBody} showsVerticalScrollIndicator={false}>
            <View style={s.card}>
              <Text style={s.cardTitle}>🧾 เลขที่ใบเสร็จในระบบ ({receipts.length})</Text>
              {receipts.length === 0 ? (
                <Text style={s.mutedText}>ยังไม่มีเลขที่ใบเสร็จในช่วงปีที่เลือก</Text>
              ) : (
                receipts.map((item) => (
                  <View key={item.id} style={s.subCard}>
                    <View style={s.rowBetween}>
                      <Text style={s.subCardTitle}>{item.receiptNo}</Text>
                      <Text style={s.badgeText}>{item.kind}</Text>
                    </View>
                    {item.detail ? <Text style={s.subCardDesc}>{item.detail}</Text> : null}
                    <Text style={s.subCardTime}>
                      {[item.plot, formatDateShort(item.time)].filter(Boolean).join(' · ')}
                    </Text>
                    {item.photoUri && (
                      <TouchableOpacity onPress={() => setPreviewPhoto({ uri: item.photoUri, label: `${item.kind} (${item.receiptNo})`, time: item.time, plot: item.plot })}>
                        <Image source={{ uri: item.photoUri }} style={s.receiptThumb} />
                      </TouchableOpacity>
                    )}
                  </View>
                ))
              )}
            </View>

            <View style={s.card}>
              <Text style={s.cardTitle}>📷 รูปภาพที่เกษตรกรถ่ายไว้ ({photos.length})</Text>
              {photos.length === 0 ? (
                <Text style={s.mutedText}>ยังไม่มีรูปภาพในช่วงปีที่เลือก</Text>
              ) : (
                <View style={s.photoGrid}>
                  {photos.map((photo) => (
                    <TouchableOpacity
                      key={photo.uri}
                      style={s.photoTile}
                      onPress={() => setPreviewPhoto(photo)}
                      activeOpacity={0.85}
                    >
                      <Image source={{ uri: photo.uri }} style={s.photoImg} />
                      <Text style={s.photoCaption} numberOfLines={1}>{photo.label}</Text>
                      {photo.time ? <Text style={s.photoDate}>{formatDateShort(photo.time)}</Text> : null}
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>
          </ScrollView>
        )}

        <Modal visible={Boolean(previewPhoto)} transparent animationType="fade" onRequestClose={() => setPreviewPhoto(null)}>
          <View style={s.modalBg}>
            <View style={s.modalCard}>
              <Text style={s.modalTitle}>{previewPhoto?.label || 'รูปภาพ'}</Text>
              {previewPhoto?.uri && (
                <Image source={{ uri: previewPhoto.uri }} style={s.modalImg} resizeMode="contain" />
              )}
              <Text style={s.modalMeta}>
                {[previewPhoto?.plot, previewPhoto?.time ? formatDateShort(previewPhoto.time) : ''].filter(Boolean).join(' · ')}
              </Text>
              <TouchableOpacity style={s.modalCloseBtn} onPress={() => setPreviewPhoto(null)}>
                <Text style={s.modalCloseText}>ปิด</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      </View>
    );
  }

  return (
    <View style={s.container}>
      <View style={s.header}>
        <TouchableOpacity style={s.backBtn} onPress={onClose}>
          <Text style={s.backBtnText}>❮ กลับ</Text>
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 10 }}>
          <Text style={s.headerTitle}>ประวัติเกษตรกรย้อนหลัง 3 ปี</Text>
          <Text style={s.headerSub}>เรียงลำดับตามรหัสเกษตรกร · {sortedFilteredFarmers.length} ราย</Text>
        </View>
      </View>

      <View style={s.searchWrap}>
        <Text style={s.searchIcon}>🔍</Text>
        <TextInput
          style={s.searchInput}
          placeholder="ค้นหารหัสเกษตรกร ชื่อ หรือเบอร์โทร..."
          placeholderTextColor="#7b8aa0"
          value={searchText}
          onChangeText={setSearchText}
        />
        {searchText.length > 0 && (
          <TouchableOpacity onPress={() => setSearchText('')} style={s.clearBtn}>
            <Text style={s.clearBtnText}>✕</Text>
          </TouchableOpacity>
        )}
      </View>

      <ScrollView contentContainerStyle={s.listBody} showsVerticalScrollIndicator={false}>
        {sortedFilteredFarmers.length === 0 ? (
          <View style={s.emptyBox}>
            <Text style={s.emptyTitle}>ไม่พบเกษตรกรที่ค้นหา</Text>
            <Text style={s.mutedText}>ลองค้นหาด้วยรหัสเกษตรกร ชื่อ หรือเบอร์โทรศัพท์</Text>
          </View>
        ) : (
          sortedFilteredFarmers.map((farmer) => {
            const farmerLogs = logs3yByFarmer.get(farmer.id) || [];
            const net = findFarmer(farmer.id);
            const photoCount = extractPhotoEntries(farmerLogs, evidenceByFarmer?.[farmer.id]).length;
            const receiptCount = extractReceipts(farmerLogs).length;

            return (
              <TouchableOpacity
                key={farmer.id}
                style={s.farmerCard}
                onPress={() => handleSelectFarmer(farmer.id)}
                activeOpacity={0.82}
              >
                <View style={s.rowBetween}>
                  <Text style={s.farmerCode}>รหัส: {farmer.id}</Text>
                  <Text style={s.countPill}>{farmerLogs.length} รายการ (3 ปี)</Text>
                </View>
                <Text style={s.farmerName}>คุณ{farmer.name}</Text>
                <Text style={s.farmerMeta}>
                  โทร {farmer.login || '-'}
                  {net ? ` · ${net.plots} แปลง (${net.rai} ไร่)` : ''}
                </Text>
                <View style={s.tagRow}>
                  <Text style={s.tag}>🧾 ใบเสร็จ {receiptCount}</Text>
                  <Text style={s.tag}>📷 รูปภาพ {photoCount}</Text>
                  {net?.crops?.length ? <Text style={s.tag}>🌾 {net.crops.join(', ')}</Text> : null}
                </View>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>
    </View>
  );
}

const InfoRow = ({ label, value }) => (
  <View style={s.infoRow}>
    <Text style={s.infoLabel}>{label}</Text>
    <Text style={s.infoValue}>{value || '-'}</Text>
  </View>
);

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#eff7ff' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#dbeafe',
  },
  backBtn: { backgroundColor: '#e0f2fe', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  backBtnText: { color: '#0369a1', fontWeight: '700', fontSize: 13 },
  switchBtn: { backgroundColor: '#f1f5f9', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
  switchBtnText: { color: '#334155', fontWeight: '600', fontSize: 12 },
  headerTitle: { fontSize: 16, fontWeight: '700', color: '#0f172a' },
  headerSub: { fontSize: 12, color: '#64748b', marginTop: 1 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    marginHorizontal: 14,
    marginTop: 12,
    marginBottom: 8,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#cbd5e1',
  },
  searchIcon: { fontSize: 15, marginRight: 8 },
  searchInput: { flex: 1, paddingVertical: 10, fontSize: 14, color: '#0f172a' },
  clearBtn: { padding: 4 },
  clearBtnText: { fontSize: 14, color: '#64748b' },
  listBody: { padding: 14, paddingTop: 6, gap: 10, paddingBottom: 32 },
  farmerCard: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#dbeafe',
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  farmerCode: { fontSize: 12, fontWeight: '700', color: '#0369a1' },
  countPill: { fontSize: 11, fontWeight: '700', color: '#075985', backgroundColor: '#e0f2fe', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  farmerName: { fontSize: 16, fontWeight: '700', color: '#0f172a', marginTop: 4 },
  farmerMeta: { fontSize: 12.5, color: '#475569', marginTop: 2 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  tag: { fontSize: 11, color: '#334155', backgroundColor: '#f1f5f9', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  summaryRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingTop: 10 },
  summaryBox: { flex: 1, backgroundColor: '#ffffff', borderRadius: 14, paddingVertical: 10, alignItems: 'center', borderWidth: 1, borderColor: '#dbeafe' },
  summaryNum: { fontSize: 18, fontWeight: '700', color: '#0369a1' },
  summaryLabel: { fontSize: 11.5, color: '#64748b', marginTop: 1 },
  chipScroll: { flexGrow: 0, marginTop: 10 },
  chipRow: { paddingHorizontal: 14, gap: 8 },
  yearChip: { paddingVertical: 6, paddingHorizontal: 14, borderRadius: 999, backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#cbd5e1' },
  yearChipActive: { backgroundColor: '#0369a1', borderColor: '#0369a1' },
  yearChipText: { fontSize: 12.5, fontWeight: '600', color: '#334155' },
  yearChipTextActive: { color: '#ffffff', fontWeight: '700' },
  tabRow: { flexDirection: 'row', gap: 6, paddingHorizontal: 14, marginTop: 10, marginBottom: 8 },
  tabBtn: { flex: 1, paddingVertical: 8, borderRadius: 12, backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#dbeafe', alignItems: 'center' },
  tabBtnActive: { backgroundColor: '#0369a1', borderColor: '#0369a1' },
  tabBtnText: { fontSize: 11.5, fontWeight: '600', color: '#334155' },
  tabBtnTextActive: { color: '#ffffff', fontWeight: '700' },
  sectionBody: { paddingHorizontal: 14, paddingBottom: 32, gap: 10 },
  card: { backgroundColor: '#ffffff', borderRadius: 16, padding: 14, borderWidth: 1, borderColor: '#dbeafe', gap: 8 },
  cardTitle: { fontSize: 14.5, fontWeight: '700', color: '#0f172a' },
  infoList: { gap: 4 },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  infoLabel: { fontSize: 12.5, color: '#64748b' },
  infoValue: { fontSize: 12.5, fontWeight: '600', color: '#0f172a', textAlign: 'right', flexShrink: 1 },
  subCard: { backgroundColor: '#f8fafc', borderRadius: 12, padding: 10, borderWidth: 1, borderColor: '#e2e8f0', gap: 3 },
  subCardTitle: { fontSize: 13.5, fontWeight: '700', color: '#0f172a' },
  subCardDesc: { fontSize: 12, color: '#334155' },
  subCardTime: { fontSize: 11, color: '#64748b' },
  badgeText: { fontSize: 10.5, fontWeight: '700', color: '#0369a1', backgroundColor: '#e0f2fe', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999 },
  receiptThumb: { width: '100%', height: 140, borderRadius: 10, marginTop: 6, resizeMode: 'cover' },
  photoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  photoTile: { width: '48%', backgroundColor: '#f8fafc', borderRadius: 12, padding: 6, borderWidth: 1, borderColor: '#e2e8f0' },
  photoImg: { width: '100%', height: 120, borderRadius: 8, resizeMode: 'cover' },
  photoCaption: { fontSize: 11.5, fontWeight: '600', color: '#0f172a', marginTop: 4 },
  photoDate: { fontSize: 10.5, color: '#64748b' },
  mutedText: { fontSize: 12.5, color: '#64748b' },
  emptyBox: { backgroundColor: '#ffffff', borderRadius: 16, padding: 28, alignItems: 'center', borderWidth: 1, borderColor: '#dbeafe', marginTop: 12 },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: '#0f172a', marginBottom: 4 },
  modalBg: { flex: 1, backgroundColor: 'rgba(15,23,42,0.75)', justifyContent: 'center', alignItems: 'center', padding: 18 },
  modalCard: { width: '100%', maxWidth: 420, backgroundColor: '#ffffff', borderRadius: 20, padding: 16, gap: 10 },
  modalTitle: { fontSize: 15, fontWeight: '700', color: '#0f172a' },
  modalImg: { width: '100%', height: 320, borderRadius: 12, backgroundColor: '#f1f5f9' },
  modalMeta: { fontSize: 12, color: '#64748b', textAlign: 'center' },
  modalCloseBtn: { backgroundColor: '#0369a1', borderRadius: 999, paddingVertical: 10, alignItems: 'center' },
  modalCloseText: { color: '#ffffff', fontWeight: '700', fontSize: 14 },
});
