import { useEffect, useMemo, useState } from 'react';
import { Alert, Image, Platform, StyleSheet } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { View, ScrollView } from '../components/ui/Primitives';
import { TouchableOpacity } from '../components/ui/Touch';
import { Text, TextInput } from '../components/ui/Typography';
import { HOME_GROUP, NETWORK_FARMERS, POOLS, POOL_SEASON_YEAR } from '../data/farmerNetwork';
import {
  canInvite,
  cancelInvite,
  cropKgThisSeason,
  deleteSale,
  getFarmer,
  loadNetworkState,
  recordSale,
  removeMember,
  resetNetworkState,
  sendInvite,
  simulateInviteResponse,
  splitRevenue,
  summarizeFarmer,
  summarizeGroup,
  summarizePool,
} from '../services/farmerNetworkService';

// สีแท่งกองกลาง: ข้าว = เขียว, ถั่วเหลือง = เหลืองอำพัน (แยกด้วยสีให้เห็นชัด)
const POOL_BAR_COLORS = {
  rice: { fill: '#1f8a4c', track: '#d9eadf' },
  soy: { fill: '#d08a12', track: '#f6e7c8' },
};

const GAP_BADGE = {
  passed: { label: 'ผ่าน GAP ✓', bg: '#dcfce7', fg: '#166534' },
  pending: { label: 'รอตรวจ GAP', bg: '#fef3c7', fg: '#92400e' },
  expired: { label: 'GAP หมดอายุ', bg: '#fee2e2', fg: '#991b1b' },
  renewing: { label: 'รอต่ออายุ GAP', bg: '#ffedd5', fg: '#9a3412' },
};

const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
// '2024-09' -> 'ก.ย. 2567'
const formatYearMonth = (value) => {
  const [year, month] = String(value || '').split('-').map(Number);
  if (!year || !month) return '-';
  return `${TH_MONTHS[month - 1]} ${year + 543}`;
};
const formatThaiDate = (value) => {
  const [year, month, day] = String(value || '').split('-').map(Number);
  if (!year || !month || !day) return '-';
  return `${day} ${TH_MONTHS[month - 1]} ${year + 543}`;
};
const gapStatusKey = (farmer) => (farmer.gap === 'expired' && farmer.renewal ? 'renewing' : farmer.gap);
const gapCredit = (farmer) => {
  const passedRounds = (farmer.gapHistory || []).filter((item) => item.result === 'passed');
  if (passedRounds.length === 0) return null;
  const firstYear = Math.min(...passedRounds.map((item) => Number(item.from.slice(0, 4)))) + 543;
  return { rounds: passedRounds.length, firstYear };
};

const INVITE_STATUS = {
  pending: { label: 'รอตอบรับ', fg: '#92400e' },
  accepted: { label: 'ตอบรับแล้ว ✓', fg: '#166534' },
  declined: { label: 'ปฏิเสธ', fg: '#991b1b' },
};

const formatKg = (kg) => kg.toLocaleString('th-TH');
const formatBaht = (baht) => baht.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const formatPct = (share) => `${(share * 100).toFixed(1)}%`;
const parsePrice = (text) => {
  const value = Number(String(text).replace(/[,\s]/g, ''));
  return Number.isFinite(value) && value > 0 ? value : null;
};

const showMessage = (title, message) => {
  if (Platform.OS === 'web') window.alert(message ? `${title}\n\n${message}` : title);
  else Alert.alert(title, message);
};

const confirmAction = (title, message, onConfirm) => {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: 'ยกเลิก', style: 'cancel' },
    { text: 'ยืนยัน', style: 'destructive', onPress: onConfirm },
  ]);
};

// เครื่องหมายยืนยัน (คล้ายติ๊กฟ้าของ Instagram) = ผ่านมาตรฐาน GAP แล้ว
function VerifiedTick() {
  return (
    <View style={n.tick} accessibilityLabel="ผ่านมาตรฐาน GAP แล้ว" accessible>
      <Text style={n.tickText}>✓</Text>
    </View>
  );
}

export default function FarmerNetworkScreen({ user }) {
  const isOfficer = user?.role === 'officer';
  const [state, setState] = useState(null);
  const [tab, setTab] = useState('members');
  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState(null);
  const [historyId, setHistoryId] = useState(null);
  const [poolKey, setPoolKey] = useState(POOLS[0].key);
  const [priceText, setPriceText] = useState('');
  const [soldKgText, setSoldKgText] = useState('');
  const [receipt, setReceipt] = useState(null);
  const [calc, setCalc] = useState(null);
  const [openSaleId, setOpenSaleId] = useState(null);

  useEffect(() => {
    let active = true;
    loadNetworkState()
      .then((loaded) => { if (active) setState(loaded); })
      .catch((error) => showMessage('โหลดข้อมูลไม่สำเร็จ', error.message));
    return () => { active = false; };
  }, []);

  const run = async (action) => {
    try {
      setState(await action());
    } catch (error) {
      showMessage('ทำรายการไม่สำเร็จ', error.message);
    }
  };

  const members = useMemo(
    () => (state ? state.memberIds.map(getFarmer).filter(Boolean) : []),
    [state]
  );
  const pendingIds = useMemo(
    () => new Set((state?.invites || []).filter((i) => i.status === 'pending').map((i) => i.toId)),
    [state]
  );
  const outsiders = useMemo(() => {
    if (!state) return [];
    const q = query.trim().toLowerCase();
    return NETWORK_FARMERS
      .filter((farmer) => !state.memberIds.includes(farmer.id))
      .filter((farmer) => !q || `${farmer.name} ${farmer.area} ${farmer.crops.join(' ')}`.toLowerCase().includes(q))
      .sort((a, b) => Number(canInvite(b)) - Number(canInvite(a)) || a.distanceKm - b.distanceKm);
  }, [state, query]);

  if (!state) {
    return <View style={n.loading}><Text style={n.muted}>กำลังโหลด...</Text></View>;
  }

  const group = summarizeGroup(state.memberIds);
  const pendingCount = pendingIds.size;
  const pool = POOLS.find((item) => item.key === poolKey);
  const poolSummary = summarizePool(state.memberIds, pool);

  const choosePool = (key) => {
    setPoolKey(key);
    setCalc(null);
  };

  const pickReceipt = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        showMessage('ไม่ได้รับอนุญาต', 'กรุณาอนุญาตให้แอปเข้าถึงรูปภาพเพื่อแนบใบเสร็จ');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.4 });
      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      setReceipt({ uri: asset.uri, name: asset.fileName || 'ใบเสร็จ.jpg' });
    } catch (error) {
      showMessage('แนบใบเสร็จไม่สำเร็จ', error.message);
    }
  };

  const calculate = () => {
    const pricePerTon = parsePrice(priceText);
    if (!pricePerTon) {
      showMessage('กรุณากรอกราคา', 'ใส่ราคาขายต่อตันเป็นตัวเลข เช่น 15200');
      return;
    }
    if (!poolSummary.totalKg) {
      showMessage('ยังไม่มีผลผลิตในกอง', `ยังไม่มีสมาชิกส่ง${pool.crop}เข้ากองในปี ${POOL_SEASON_YEAR}`);
      return;
    }
    const soldKg = parsePrice(soldKgText);
    if (!soldKg) {
      showMessage('กรุณากรอกน้ำหนักจริง', 'ใส่น้ำหนักที่ชั่งขายได้จริง (กก.) ตามใบชั่ง/ใบเสร็จ เช่น 13800');
      return;
    }
    // เงินคิดจากน้ำหนักที่ขายได้จริง ส่วนสัดส่วน % ของแต่ละคนยังคงเดิมตามที่ส่งเข้ากอง
    const totalBaht = (pricePerTon * soldKg) / 1000;
    setCalc({
      poolKey,
      crop: pool.crop,
      pricePerTon,
      totalKg: poolSummary.totalKg,
      soldKg,
      totalBaht,
      payouts: splitRevenue(poolSummary.rows, totalBaht).map((row) => ({ ...row, soldKg: row.share * soldKg })),
    });
  };

  const saveSale = async () => {
    if (!calc) return;
    if (!receipt) {
      showMessage('ยังไม่ได้แนบใบเสร็จ', 'กรุณาแนบรูปใบเสร็จหรือหลักฐานการขายก่อนบันทึก');
      return;
    }
    await run(() => recordSale(state, user, { ...calc, receipt }));
    setCalc(null);
    setPriceText('');
    setSoldKgText('');
    setReceipt(null);
  };

  // เกษตรกรเห็นเฉพาะแถวของตัวเอง ไม่ส่งข้อมูลของคนอื่นไปแสดงผล
  const mySales = isOfficer
    ? []
    : state.sales
      .filter((sale) => sale.poolKey === poolKey)
      .map((sale) => ({ sale, mine: sale.payouts.find((row) => row.id === user?.id) }))
      .filter(({ mine }) => mine);

  const weightChangeText = (sale) => {
    const sold = sale.soldKg ?? sale.totalKg;
    const diff = sold - sale.totalKg;
    const pct = sale.totalKg ? (diff / sale.totalKg) * 100 : 0;
    if (!diff) return `น้ำหนักจริงเท่ากับที่บันทึกในกอง (${formatKg(sale.totalKg)} กก.)`;
    return `บันทึกในกอง ${formatKg(sale.totalKg)} กก. → ขายจริง ${formatKg(sold)} กก. (${diff > 0 ? '+' : ''}${pct.toFixed(1)}%)`;
  };

  const renderPayRow = (row) => (
    <View key={row.id} style={n.payRow}>
      <Text style={[n.lotText, { flex: 1 }]} numberOfLines={1}>{row.name}</Text>
      <Text style={n.lotText}>{formatPct(row.share)}</Text>
      <Text style={n.payKg}>{formatKg(Math.round(row.soldKg ?? row.kg))} กก.</Text>
      <Text style={n.payBaht}>{formatBaht(row.baht)} ฿</Text>
    </View>
  );

  const renderFarmerCard = (farmer, mode) => {
    const stats = summarizeFarmer(farmer);
    const badge = GAP_BADGE[gapStatusKey(farmer)];
    const expanded = expandedId === farmer.id;
    const showHistory = historyId === farmer.id;
    const credit = gapCredit(farmer);
    const isSelf = farmer.id === user?.id;
    return (
      <View key={farmer.id} style={[n.card, isSelf && n.cardSelf]}>
        <TouchableOpacity onPress={() => setExpandedId(expanded ? null : farmer.id)} accessibilityLabel={`ดูข้อมูลของ ${farmer.name}`}>
          <View style={n.cardHead}>
            <View style={n.avatar}><Text style={n.avatarText}>{farmer.name.replace(/^(นาย|นางสาว|นาง|ลุง|ป้า)/, '').charAt(0)}</Text></View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={n.nameRow}>
                <Text style={[n.name, n.nameShrink]} numberOfLines={1}>{farmer.name}</Text>
                {farmer.gap === 'passed' && <VerifiedTick />}
                {isSelf && <Text style={n.name}> (คุณ)</Text>}
              </View>
              <Text style={n.sub} numberOfLines={1}>📍 {farmer.area}</Text>
              <Text style={n.distance} numberOfLines={1}>
                {farmer.distanceKm > 3 ? `🚜 ห่างศูนย์กลุ่มราว ${farmer.distanceKm} กม.` : '🏠 อยู่ในพื้นที่ศูนย์กลุ่ม'}
              </Text>
              <Text style={n.sub} numberOfLines={1}>🌾 {farmer.crops.join(' · ')}</Text>
              {credit && (
                <Text style={n.creditLine} numberOfLines={2}>
                  🏅 เคยผ่าน GAP {credit.rounds} รอบ (ตั้งแต่ {credit.firstYear})
                </Text>
              )}
            </View>
            <View style={[n.badge, { backgroundColor: badge.bg }]}>
              <Text style={[n.badgeText, { color: badge.fg }]}>{badge.label}</Text>
            </View>
          </View>
          <View style={n.statRow}>
            <View style={n.stat}><Text style={n.statNum}>{farmer.rai}</Text><Text style={n.statLabel}>ไร่</Text></View>
            <View style={n.stat}><Text style={n.statNum}>{stats.avgKgPerRai}</Text><Text style={n.statLabel}>กก./ไร่ เฉลี่ย</Text></View>
            <View style={n.stat}><Text style={n.statNum}>{stats.lotCount}</Text><Text style={n.statLabel}>ล็อต</Text></View>
            <View style={n.stat}><Text style={n.statNum}>{stats.avgMoisture}%</Text><Text style={n.statLabel}>ความชื้นเฉลี่ย</Text></View>
          </View>
          <View style={n.expandBtn}>
            <Text style={n.expandBtnText}>{expanded ? '▲ ซ่อนผลผลิตรายล็อต' : '▼ ดูผลผลิตรายล็อต'}</Text>
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          style={n.historyBtn}
          onPress={() => setHistoryId(showHistory ? null : farmer.id)}
          accessibilityLabel={`ประวัติการรับรอง GAP ของ ${farmer.name}`}
        >
          <Text style={n.historyBtnText}>
            {showHistory ? '▲ ซ่อนประวัติการรับรอง' : `📜 ประวัติการรับรอง GAP (${(farmer.gapHistory || []).length} รอบ)`}
          </Text>
        </TouchableOpacity>

        {showHistory && (
          <View style={n.detailBox}>
            {farmer.renewal && (
              <View style={n.renewBox}>
                <Text style={n.renewTitle}>⏳ ยื่นต่ออายุแล้ว รอการรับรองรอบใหม่</Text>
                <Text style={n.renewText}>ยื่นคำขอเมื่อ {formatThaiDate(farmer.renewal.submittedAt)}</Text>
                <Text style={n.renewText}>{farmer.renewal.stage}</Text>
                <Text style={n.renewNote}>ยังเป็นสมาชิกกลุ่มได้ตามปกติระหว่างรอผล</Text>
              </View>
            )}
            {farmer.gap === 'expired' && !farmer.renewal && (
              <View style={[n.renewBox, n.expiredBox]}>
                <Text style={[n.renewTitle, { color: '#991b1b' }]}>หมดอายุเมื่อ {formatYearMonth(farmer.gapUntil)}</Text>
                <Text style={n.renewText}>ยังไม่ได้ยื่นต่ออายุ</Text>
              </View>
            )}
            {credit && (
              <Text style={n.creditSummary}>
                🏅 ผ่านมาตรฐานมาแล้ว {credit.rounds} รอบ ไม่เคยถูกพักหรือเพิกถอน
              </Text>
            )}
            {(farmer.gapHistory || []).map((item, index) => {
              const isCurrent = index === 0 && farmer.gap === 'passed';
              return (
                <View key={item.certNo} style={[n.historyItem, isCurrent && n.historyItemCurrent]}>
                  <View style={n.historyHead}>
                    <Text style={n.historyRound}>รอบที่ {item.round}</Text>
                    <View style={[n.historyChip, { backgroundColor: isCurrent ? '#dcfce7' : '#e9eef0' }]}>
                      <Text style={[n.historyChipText, { color: isCurrent ? '#166534' : '#475569' }]}>
                        {isCurrent ? '✓ ใช้งานอยู่' : '✓ ผ่าน · ครบอายุแล้ว'}
                      </Text>
                    </View>
                  </View>
                  <Text style={n.historyPeriod}>{formatYearMonth(item.from)} – {formatYearMonth(item.until)}</Text>
                  <Text style={n.historyCert}>เลขที่ใบรับรอง {item.certNo} (ตัวอย่าง)</Text>
                </View>
              );
            })}
            {(farmer.gapHistory || []).length === 0 && (
              <Text style={n.renewText}>ยังไม่เคยได้รับการรับรอง GAP</Text>
            )}
          </View>
        )}

        {expanded && (
          <View style={n.detailBox}>
            {farmer.gap === 'passed' && farmer.gapUntil && (
              <Text style={n.detailGap}>✓ มาตรฐาน GAP ใช้ได้ถึง {formatYearMonth(farmer.gapUntil)}</Text>
            )}
            {farmer.lots.map((lot) => (
              <View key={lot.lot} style={n.detailLot}>
                <Text style={n.detailTitle}>{lot.crop}</Text>
                <Text style={n.detailSeason}>{lot.season}</Text>
                {[
                  ['น้ำหนักรวม', `${formatKg(lot.kg)} กก.`],
                  ['ผลผลิตต่อไร่', `${lot.kgPerRai} กก./ไร่`],
                  ['ความชื้น', `${lot.moisture}%`],
                ].map(([label, value]) => (
                  <View key={label} style={n.detailRow}>
                    <Text style={n.detailLabel}>{label}</Text>
                    <Text style={n.detailValue}>{value}</Text>
                  </View>
                ))}
                <Text style={n.detailLotId}>เลขล็อต {lot.lot}</Text>
              </View>
            ))}
          </View>
        )}

        {mode === 'member' && isOfficer && (
          <TouchableOpacity
            style={n.removeBtn}
            onPress={() => confirmAction(
              'นำสมาชิกออกจากกลุ่ม',
              `ต้องการนำ ${farmer.name} ออกจาก${HOME_GROUP.name} ใช่ไหม`,
              () => run(() => removeMember(state, user, farmer.id))
            )}
          >
            <Text style={n.removeText}>นำออกจากกลุ่ม</Text>
          </TouchableOpacity>
        )}

        {mode === 'outsider' && (
          <Text style={n.addHint}>
            ถ้าเข้ากลุ่ม: {POOLS.map((item) => ({ item, kg: cropKgThisSeason(farmer, item.crop) }))
              .filter(({ kg }) => kg > 0)
              .map(({ item, kg }) => `${item.icon} +${(kg / 1000).toFixed(1)} ตัน`)
              .join('  ') || 'ไม่มีผลผลิตปีนี้'}
          </Text>
        )}

        {mode === 'outsider' && (
          pendingIds.has(farmer.id) ? (
            <View style={[n.inviteBtn, n.inviteBtnWaiting]}>
              <Text style={n.inviteWaitingText}>ส่งคำเชิญแล้ว · รอตอบรับ</Text>
            </View>
          ) : canInvite(farmer) ? (
            <TouchableOpacity
              style={n.inviteBtn}
              onPress={() => run(() => sendInvite(state, user, farmer.id))}
            >
              <Text style={n.inviteText}>✉️ เชิญเข้ากลุ่ม</Text>
            </TouchableOpacity>
          ) : (
            <View style={[n.inviteBtn, n.inviteBtnDisabled]}>
              <Text style={n.inviteDisabledText}>เชิญได้เมื่อผ่านมาตรฐาน GAP</Text>
            </View>
          )
        )}
      </View>
    );
  };

  return (
    <ScrollView contentContainerStyle={n.content} keyboardShouldPersistTaps="handled">
      <View style={n.protoBanner}>
        <Text style={n.protoText}>🧪 ต้นแบบ: ใช้ข้อมูลตัวอย่าง เก็บในเครื่องนี้เท่านั้น</Text>
      </View>

      <View style={n.groupCard}>
        <Text style={n.groupName}>{HOME_GROUP.name}</Text>
        <Text style={n.sub}>🏠 ศูนย์กลุ่ม {HOME_GROUP.hq}</Text>
        <Text style={n.reachLine}>
          🗺️ สมาชิกมาจาก {group.districtCount} อำเภอ{group.provinceCount > 1 ? ` · ${group.provinceCount} จังหวัด` : ''} · รวมผลผลิตเป็นกองใหญ่ เพิ่มอำนาจต่อรอง
        </Text>
        <View style={n.statRow}>
          <View style={n.stat}><Text style={n.statNum}>{group.memberCount}</Text><Text style={n.statLabel}>สมาชิก</Text></View>
          <View style={n.stat}><Text style={n.statNum}>{group.gapPassed}</Text><Text style={n.statLabel}>ผ่าน GAP</Text></View>
          <View style={n.stat}><Text style={n.statNum}>{group.totalRai}</Text><Text style={n.statLabel}>ไร่รวม</Text></View>
        </View>
        {POOLS.map((item) => {
          const summary = summarizePool(state.memberIds, item);
          const barColor = POOL_BAR_COLORS[item.key] || POOL_BAR_COLORS.rice;
          return (
            <View key={item.key} style={n.quotaBlock}>
              <View style={n.quotaHead}>
                <Text style={n.quotaLabel} numberOfLines={1}>
                  {item.icon} กอง{item.crop}
                </Text>
                <Text style={[n.quotaPct, { color: barColor.fill }]}>{Math.round(summary.progressPct)}%</Text>
              </View>
              <View style={[n.quotaTrack, { backgroundColor: barColor.track }]}>
                <View style={[n.quotaFill, { width: `${Math.max(summary.progressPct, summary.totalKg > 0 ? 3 : 0)}%`, backgroundColor: barColor.fill }]} />
              </View>
              <Text style={n.quotaSub}>
                {(summary.totalKg / 1000).toFixed(1)} / {item.targetTons} ตัน · ปี {POOL_SEASON_YEAR}
              </Text>
            </View>
          );
        })}
      </View>

      <View style={n.tabs}>
        {[
          { key: 'members', label: `สมาชิก (${members.length})` },
          { key: 'pool', label: 'กองกลาง' },
          { key: 'find', label: 'ค้นหา/เชิญ' },
          { key: 'invites', label: `คำเชิญ${pendingCount ? ` (${pendingCount})` : ''}` },
        ].map((item) => (
          <TouchableOpacity key={item.key} style={[n.tab, tab === item.key && n.tabActive]} onPress={() => setTab(item.key)}>
            <Text style={[n.tabText, tab === item.key && n.tabTextActive]}>{item.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {tab === 'members' && (
        <>
          <Text style={n.note}>
            {isOfficer
              ? 'เจ้าหน้าที่นำสมาชิกออกจากกลุ่มได้ ข้อมูลที่แสดงเป็นข้อมูลการเกษตรที่เปิดเผยได้เท่านั้น'
              : 'แสดงเฉพาะข้อมูลการเกษตรที่เปิดเผยได้ · การนำสมาชิกออกทำได้โดยเจ้าหน้าที่เท่านั้น'}
          </Text>
          {members.map((farmer) => renderFarmerCard(farmer, 'member'))}
        </>
      )}

      {tab === 'pool' && (
        <>
          <View style={n.chipRow}>
            {POOLS.map((item) => (
              <TouchableOpacity key={item.key} style={[n.chip, poolKey === item.key && n.chipActive]} onPress={() => choosePool(item.key)}>
                <Text style={[n.chipText, poolKey === item.key && n.chipTextActive]}>{item.icon} {item.crop}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={n.card}>
            <Text style={n.name}>กอง{pool.crop} ปี {POOL_SEASON_YEAR}</Text>
            <Text style={n.quotaLabel}>
              รวม {formatKg(poolSummary.totalKg)} กก. ({(poolSummary.totalKg / 1000).toFixed(1)} / {pool.targetTons} ตัน · {poolSummary.progressPct.toFixed(0)}%)
            </Text>
            <View style={n.quotaTrack}><View style={[n.quotaFill, { width: `${poolSummary.progressPct}%` }]} /></View>
            <Text style={n.note}>สัดส่วนคิดจากน้ำหนักที่แต่ละคนส่งเข้ากอง (ไม่แยกเกรด)</Text>
            {poolSummary.rows.length === 0 && <Text style={n.empty}>ยังไม่มีสมาชิกส่ง{pool.crop}เข้ากอง</Text>}
            {poolSummary.rows.map((row) => (
              <View key={row.id} style={n.shareRow}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={n.shareName} numberOfLines={1}>{row.name}{row.id === user?.id ? ' (คุณ)' : ''}</Text>
                  <View style={n.shareTrack}><View style={[n.shareFill, { width: `${row.share * 100}%` }]} /></View>
                </View>
                <Text style={n.shareKg}>{formatKg(row.kg)} กก.</Text>
                <Text style={n.sharePct}>{formatPct(row.share)}</Text>
              </View>
            ))}
          </View>

          {isOfficer ? (
            <View style={n.card}>
              <Text style={n.name}>💰 คำนวณเงินที่แต่ละคนได้รับ</Text>
              <Text style={n.note}>กรอกราคาที่ขายได้จริงหน้างาน แล้วกดคำนวณ (เฉพาะเจ้าหน้าที่)</Text>
              <Text style={n.fieldLabel}>ราคาขาย (บาท/ตัน)</Text>
              <TextInput
                style={n.search}
                placeholder="เช่น 15200"
                placeholderTextColor="#78909c"
                keyboardType="numeric"
                value={priceText}
                onChangeText={(text) => { setPriceText(text); setCalc(null); }}
              />
              <Text style={n.fieldLabel}>น้ำหนักที่ขายได้จริง (กก.)</Text>
              <TextInput
                style={n.search}
                placeholder={`ตามใบชั่ง เช่น ${formatKg(Math.round(poolSummary.totalKg * 0.95))}`}
                placeholderTextColor="#78909c"
                keyboardType="numeric"
                value={soldKgText}
                onChangeText={(text) => { setSoldKgText(text); setCalc(null); }}
              />
              <Text style={n.note}>น้ำหนักในกองตามบันทึก {formatKg(poolSummary.totalKg)} กก. · ใช้น้ำหนักจริงคิดเงิน แต่สัดส่วน % ของแต่ละคนคงเดิม</Text>
              <TouchableOpacity style={n.attachBtn} onPress={pickReceipt}>
                <Text style={n.attachText}>{receipt ? '🧾 เปลี่ยนรูปใบเสร็จ' : '🧾 แนบรูปใบเสร็จ / หลักฐานการขาย'}</Text>
              </TouchableOpacity>
              {receipt && (
                <View style={n.receiptRow}>
                  <Image source={{ uri: receipt.uri }} style={n.receiptThumb} />
                  <Text style={[n.sub, { flex: 1 }]} numberOfLines={2}>{receipt.name}</Text>
                </View>
              )}
              <TouchableOpacity style={n.inviteBtn} onPress={calculate}>
                <Text style={n.inviteText}>คำนวณ</Text>
              </TouchableOpacity>

              {calc && (
                <View style={n.lotBox}>
                  <Text style={n.lotId}>
                    น้ำหนักจริง {formatKg(calc.soldKg)} กก. × {formatBaht(calc.pricePerTon)} บาท/ตัน = {formatBaht(calc.totalBaht)} บาท
                  </Text>
                  <Text style={n.sub}>{weightChangeText(calc)}</Text>
                  {calc.payouts.map((row) => renderPayRow(row))}
                  <TouchableOpacity style={[n.inviteBtn, { marginTop: 6 }]} onPress={saveSale}>
                    <Text style={n.inviteText}>บันทึกการขายนี้</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          ) : (
            <View style={n.card}>
              <Text style={n.name}>💰 เงินของคุณจากการขาย{pool.crop}</Text>
              <Text style={n.note}>เจ้าหน้าที่เป็นผู้กรอกราคาขายและน้ำหนักจริง · คุณเห็นเฉพาะยอดของตัวเอง</Text>
              {mySales.length === 0 && <Text style={n.empty}>ยังไม่มีการขายที่มีส่วนของคุณ</Text>}
              {mySales.map(({ sale, mine }) => (
                <View key={sale.id} style={n.lotBox}>
                  <Text style={n.lotId}>{new Date(sale.createdAt).toLocaleDateString('th-TH')} · {formatBaht(sale.pricePerTon)} บาท/ตัน</Text>
                  <Text style={n.lotText}>สัดส่วนของคุณในกอง {formatPct(mine.share)} · น้ำหนักจริงส่วนของคุณ {formatKg(Math.round(mine.soldKg ?? mine.kg))} กก.</Text>
                  <Text style={n.myBaht}>คุณได้รับ {formatBaht(mine.baht)} บาท</Text>
                  <TouchableOpacity onPress={() => setOpenSaleId(openSaleId === sale.id ? null : sale.id)}>
                    <Text style={n.expandHint}>{openSaleId === sale.id ? '▲ ซ่อนใบเสร็จ' : '▼ ดูใบเสร็จ'}</Text>
                  </TouchableOpacity>
                  {openSaleId === sale.id && sale.receipt?.uri && (
                    <Image source={{ uri: sale.receipt.uri }} style={n.receiptLarge} resizeMode="contain" />
                  )}
                </View>
              ))}
            </View>
          )}

          {isOfficer && state.sales.filter((sale) => sale.poolKey === poolKey).length > 0 && (
            <>
              <Text style={n.sectionTitle}>ประวัติการขาย{pool.crop}</Text>
              {state.sales.filter((sale) => sale.poolKey === poolKey).map((sale) => (
                <View key={sale.id} style={n.card}>
                  <TouchableOpacity onPress={() => setOpenSaleId(openSaleId === sale.id ? null : sale.id)}>
                    <Text style={n.lotId}>
                      {new Date(sale.createdAt).toLocaleDateString('th-TH')} · {formatBaht(sale.pricePerTon)} บาท/ตัน
                    </Text>
                    <Text style={n.sub}>
                      ขายจริง {formatKg(sale.soldKg ?? sale.totalKg)} กก. · รวม {formatBaht(sale.totalBaht)} บาท · บันทึกโดย {sale.recordedBy}
                    </Text>
                    <Text style={n.expandHint}>{openSaleId === sale.id ? '▲ ซ่อนรายละเอียด' : '▼ ดูเงินรายคนและใบเสร็จ'}</Text>
                  </TouchableOpacity>
                  {openSaleId === sale.id && (
                    <View style={n.lotBox}>
                      <Text style={n.sub}>{weightChangeText(sale)}</Text>
                      {sale.payouts.map((row) => renderPayRow(row))}
                      {sale.receipt?.uri && <Image source={{ uri: sale.receipt.uri }} style={n.receiptLarge} resizeMode="contain" />}
                      <TouchableOpacity
                        style={n.removeBtn}
                        onPress={() => confirmAction('ลบรายการขาย', 'ต้องการลบรายการขายนี้ใช่ไหม', () => run(() => deleteSale(state, user, sale.id)))}
                      >
                        <Text style={n.removeText}>ลบรายการนี้</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              ))}
            </>
          )}
        </>
      )}

      {tab === 'find' && (
        <>
          <TextInput
            style={n.search}
            placeholder="ค้นหาชื่อ อำเภอ จังหวัด หรือพืช..."
            placeholderTextColor="#78909c"
            value={query}
            onChangeText={setQuery}
          />
          <View style={n.reachBox}>
            <Text style={n.reachTitle}>🤝 ชวนได้ทุกพื้นที่ ไม่จำกัดตำบล</Text>
            <Text style={n.reachText}>
              แปลงอยู่ อำเภอหรือจังหวัดไหนก็เข้ากลุ่มได้ ขอแค่ผ่าน GAP · ผลผลิตยิ่งรวมมาก กองกลางยิ่งใหญ่ ต่อรองราคาได้มากขึ้น
            </Text>
          </View>
          <View style={n.nameRow}>
            <VerifiedTick />
            <Text style={[n.note, n.nameShrink]}>= ผ่านมาตรฐาน GAP แล้ว · ส่งคำเชิญได้เฉพาะคนที่มีเครื่องหมายนี้</Text>
          </View>
          {outsiders.length === 0
            ? <Text style={n.empty}>ไม่พบเกษตรกรที่ตรงกับคำค้นหา</Text>
            : outsiders.map((farmer) => renderFarmerCard(farmer, 'outsider'))}
        </>
      )}

      {tab === 'invites' && (
        <>
          {state.invites.length === 0 && <Text style={n.empty}>ยังไม่มีคำเชิญ ไปที่แท็บ "ค้นหา/เชิญ" เพื่อเชิญเกษตรกร</Text>}
          {state.invites.map((invite) => {
            const target = getFarmer(invite.toId);
            const status = INVITE_STATUS[invite.status];
            return (
              <View key={invite.id} style={n.card}>
                <View style={n.nameRow}>
                  <Text style={[n.name, n.nameShrink]} numberOfLines={1}>{target?.name || invite.toId}</Text>
                  {target?.gap === 'passed' && <VerifiedTick />}
                </View>
                <Text style={n.sub}>📍 {target?.area || '-'}</Text>
                <Text style={n.sub}>เชิญโดย {invite.fromName} · {new Date(invite.createdAt).toLocaleDateString('th-TH')}</Text>
                <Text style={[n.inviteStatus, { color: status.fg }]}>{status.label}</Text>
                {invite.status === 'pending' && (
                  <>
                    <Text style={n.simLabel}>ต้นแบบ: จำลองคำตอบของอีกฝ่าย</Text>
                    <View style={n.simRow}>
                      <TouchableOpacity style={[n.simBtn, n.simAccept]} onPress={() => run(() => simulateInviteResponse(state, invite.id, true))}>
                        <Text style={n.simAcceptText}>ตอบรับ</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={n.simBtn} onPress={() => run(() => simulateInviteResponse(state, invite.id, false))}>
                        <Text style={n.simText}>ปฏิเสธ</Text>
                      </TouchableOpacity>
                      {invite.fromId === user?.id && (
                        <TouchableOpacity style={n.simBtn} onPress={() => run(() => cancelInvite(state, invite.id))}>
                          <Text style={n.simText}>ยกเลิกคำเชิญ</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </>
                )}
              </View>
            );
          })}
        </>
      )}

      <TouchableOpacity
        style={n.resetBtn}
        onPress={() => confirmAction('รีเซ็ตข้อมูลตัวอย่าง', 'คืนสมาชิกและล้างคำเชิญทั้งหมดในต้นแบบนี้', () => run(resetNetworkState))}
      >
        <Text style={n.resetText}>↺ รีเซ็ตข้อมูลตัวอย่าง</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const n = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  content: { padding: 16, paddingBottom: 48, gap: 12 },
  protoBanner: { backgroundColor: '#fff7ed', borderRadius: 14, paddingVertical: 8, paddingHorizontal: 12, borderWidth: 1, borderColor: '#fed7aa' },
  protoText: { color: '#9a3412', fontSize: 13, fontWeight: '600' },
  groupCard: { backgroundColor: '#ffffff', borderRadius: 22, padding: 16, borderWidth: 1.5, borderColor: '#e3ebe4', gap: 6 },
  groupName: { fontSize: 18, fontWeight: '800', color: '#1d2a22' },
  quotaBlock: { gap: 5, marginTop: 8 },
  quotaHead: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8 },
  quotaLabel: { flex: 1, fontSize: 13, color: '#5b6b61', fontWeight: '500' },
  quotaPct: { fontSize: 18, fontWeight: '800' },
  quotaSub: { fontSize: 12, color: '#7a887f' },
  quotaTrack: { height: 18, borderRadius: 9, overflow: 'hidden' },
  quotaFill: { height: 18, borderRadius: 9 },
  tabs: { flexDirection: 'row', backgroundColor: '#eaf2ea', borderRadius: 16, padding: 4, gap: 4 },
  tab: { flex: 1, paddingVertical: 10, borderRadius: 12, alignItems: 'center' },
  tabActive: { backgroundColor: '#1f8a4c' },
  tabText: { fontSize: 14, fontWeight: '700', color: '#4b5b52' },
  tabTextActive: { color: '#ffffff' },
  note: { fontSize: 13, color: '#5f6f66' },
  empty: { fontSize: 14, color: '#5f6f66', textAlign: 'center', paddingVertical: 24 },
  muted: { color: '#5f6f66' },
  search: { backgroundColor: '#ffffff', borderRadius: 16, borderWidth: 1.5, borderColor: '#e3ebe4', paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: '#1d2a22' },
  card: { backgroundColor: '#ffffff', borderRadius: 20, padding: 14, borderWidth: 1.5, borderColor: '#e3ebe4', gap: 8 },
  cardSelf: { borderColor: '#1f8a4c' },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#e8f5e9', alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 18, fontWeight: '800', color: '#1f8a4c' },
  name: { fontSize: 16, fontWeight: '800', color: '#1d2a22' },
  sub: { fontSize: 12.5, color: '#5f6f66' },
  badge: { borderRadius: 12, paddingHorizontal: 8, paddingVertical: 4 },
  badgeText: { fontSize: 12, fontWeight: '700' },
  statRow: { flexDirection: 'row', gap: 6, marginTop: 8 },
  stat: { flex: 1, backgroundColor: '#f1f6f0', borderRadius: 12, paddingVertical: 8, alignItems: 'center' },
  statNum: { fontSize: 16, fontWeight: '800', color: '#1d2a22' },
  statLabel: { fontSize: 11, color: '#5f6f66', textAlign: 'center' },
  expandHint: { fontSize: 12, color: '#1f8a4c', fontWeight: '700', marginTop: 8, textAlign: 'center' },
  expandBtn: { marginTop: 10, borderRadius: 14, borderWidth: 1.5, borderColor: '#1f8a4c', paddingVertical: 12, alignItems: 'center' },
  expandBtnText: { fontSize: 17, fontWeight: '800', color: '#1f8a4c' },
  detailBox: { gap: 10 },
  reachLine: { fontSize: 13, color: '#1f6f43', fontWeight: '600', marginTop: 2 },
  distance: { fontSize: 13, color: '#5b6b61' },
  reachBox: { backgroundColor: '#eef7f0', borderRadius: 16, padding: 12, gap: 2, borderWidth: 1, borderColor: '#cfe6d4' },
  reachTitle: { fontSize: 15, fontWeight: '800', color: '#1f6f43' },
  reachText: { fontSize: 13, color: '#3f4f46' },
  creditLine: { fontSize: 13, color: '#8a5a00', fontWeight: '700', marginTop: 2 },
  historyBtn: { borderRadius: 14, backgroundColor: '#fff8e6', borderWidth: 1.5, borderColor: '#f3d58b', paddingVertical: 12, alignItems: 'center' },
  historyBtnText: { fontSize: 17, fontWeight: '800', color: '#8a5a00' },
  renewBox: { backgroundColor: '#fff7ed', borderRadius: 16, padding: 14, gap: 4, borderWidth: 1.5, borderColor: '#fed7aa' },
  expiredBox: { backgroundColor: '#fef2f2', borderColor: '#fecaca' },
  renewTitle: { fontSize: 18, fontWeight: '800', color: '#9a3412' },
  renewText: { fontSize: 16, color: '#3f4f46' },
  renewNote: { fontSize: 15, fontWeight: '700', color: '#166534', marginTop: 4 },
  creditSummary: { fontSize: 16, fontWeight: '700', color: '#8a5a00' },
  historyItem: { backgroundColor: '#f8faf9', borderRadius: 16, padding: 14, gap: 4, borderWidth: 1.5, borderColor: '#e3ebe4' },
  historyItemCurrent: { backgroundColor: '#f0fbf3', borderColor: '#9fd8b0' },
  historyHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  historyRound: { fontSize: 19, fontWeight: '800', color: '#1d2a22' },
  historyChip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  historyChipText: { fontSize: 13, fontWeight: '800' },
  historyPeriod: { fontSize: 18, fontWeight: '700', color: '#1d2a22' },
  historyCert: { fontSize: 14, color: '#64748b' },
  detailGap: { fontSize: 17, fontWeight: '800', color: '#166534' },
  detailLot: { backgroundColor: '#f1f6f0', borderRadius: 16, padding: 14, gap: 6 },
  detailTitle: { fontSize: 20, fontWeight: '800', color: '#1d2a22' },
  detailSeason: { fontSize: 16, color: '#3f4f46', marginBottom: 4 },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6, borderTopWidth: 1, borderTopColor: '#e3ebe4' },
  detailLabel: { fontSize: 17, color: '#3f4f46' },
  detailValue: { fontSize: 19, fontWeight: '800', color: '#1d2a22' },
  detailLotId: { fontSize: 14, color: '#5f6f66', marginTop: 4 },
  lotBox: { backgroundColor: '#f1f6f0', borderRadius: 14, padding: 10, gap: 8 },
  lotRow: { gap: 2 },
  lotId: { fontSize: 13, fontWeight: '800', color: '#1d2a22' },
  lotText: { fontSize: 12.5, color: '#3f4f46' },
  removeBtn: { borderRadius: 14, borderWidth: 1.5, borderColor: '#fca5a5', paddingVertical: 10, alignItems: 'center' },
  removeText: { color: '#b91c1c', fontWeight: '700', fontSize: 14 },
  inviteBtn: { backgroundColor: '#1f8a4c', borderRadius: 14, paddingVertical: 11, alignItems: 'center' },
  inviteText: { color: '#ffffff', fontWeight: '800', fontSize: 15 },
  inviteBtnWaiting: { backgroundColor: '#fef3c7' },
  inviteWaitingText: { color: '#92400e', fontWeight: '700', fontSize: 14 },
  inviteBtnDisabled: { backgroundColor: '#eaf2ea' },
  inviteDisabledText: { color: '#6b7280', fontWeight: '700', fontSize: 14 },
  inviteStatus: { fontSize: 14, fontWeight: '800' },
  simLabel: { fontSize: 12, color: '#9a3412', marginTop: 4 },
  simRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  simBtn: { borderRadius: 12, borderWidth: 1.5, borderColor: '#e3ebe4', paddingHorizontal: 12, paddingVertical: 8 },
  simAccept: { backgroundColor: '#1f8a4c', borderColor: '#1f8a4c' },
  simAcceptText: { color: '#ffffff', fontWeight: '700' },
  simText: { color: '#1d2a22', fontWeight: '700' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 5, minWidth: 0 },
  nameShrink: { flexShrink: 1 },
  tick: { width: 18, height: 18, borderRadius: 9, backgroundColor: '#1d9bf0', alignItems: 'center', justifyContent: 'center' },
  tickText: { color: '#ffffff', fontSize: 11, fontWeight: '900', lineHeight: 14 },
  addHint: { fontSize: 13, fontWeight: '700', color: '#1f8a4c' },
  chipRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip: { borderRadius: 20, borderWidth: 1.5, borderColor: '#e3ebe4', backgroundColor: '#ffffff', paddingHorizontal: 14, paddingVertical: 8 },
  chipActive: { backgroundColor: '#1f8a4c', borderColor: '#1f8a4c' },
  chipText: { fontSize: 14, fontWeight: '700', color: '#1d2a22' },
  chipTextActive: { color: '#ffffff' },
  shareRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  shareName: { fontSize: 14, fontWeight: '700', color: '#1d2a22' },
  shareTrack: { height: 6, backgroundColor: '#eaf2ea', borderRadius: 4, overflow: 'hidden', marginTop: 4 },
  shareFill: { height: 6, backgroundColor: '#2f6fd6', borderRadius: 4 },
  shareKg: { fontSize: 13, color: '#3f4f46', minWidth: 78, textAlign: 'right' },
  sharePct: { fontSize: 14, fontWeight: '800', color: '#1d2a22', minWidth: 52, textAlign: 'right' },
  fieldLabel: { fontSize: 13, fontWeight: '700', color: '#1d2a22' },
  attachBtn: { borderRadius: 14, borderWidth: 1.5, borderColor: '#2f6fd6', borderStyle: 'dashed', paddingVertical: 11, alignItems: 'center' },
  attachText: { color: '#2f6fd6', fontWeight: '700', fontSize: 14 },
  receiptRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  receiptThumb: { width: 56, height: 56, borderRadius: 10, backgroundColor: '#eaf2ea' },
  receiptLarge: { width: '100%', height: 220, borderRadius: 12, backgroundColor: '#eaf2ea' },
  payRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  payKg: { fontSize: 12.5, color: '#3f4f46', minWidth: 66, textAlign: 'right' },
  myBaht: { fontSize: 18, fontWeight: '800', color: '#1f8a4c' },
  payBaht: { fontSize: 14, fontWeight: '800', color: '#1f8a4c', minWidth: 96, textAlign: 'right' },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: '#1d2a22', marginTop: 4 },
  resetBtn: { alignSelf: 'center', paddingVertical: 10, paddingHorizontal: 16 },
  resetText: { color: '#5f6f66', fontSize: 13, fontWeight: '600' },
});
