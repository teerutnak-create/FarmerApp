import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Image, Platform, StyleSheet } from 'react-native';
import { View, ScrollView } from '../components/ui/Primitives';
import { TouchableOpacity } from '../components/ui/Touch';
import { Text, TextInput } from '../components/ui/Typography';
import { HOME_GROUP, NETWORK_FARMERS, POOLS, POOL_SEASON_YEAR } from '../data/farmerNetwork';
import { MEMBER_STATUS, STATUS_ORDER } from '../data/icsRules';
import { pickPhoto } from '../lib/pickPhoto';
import { NETWORK_SQL_FILE, isRealUser, subscribeGroupNetwork } from '../services/groupNetworkService';
import { PoolDeliveryCard, SaleReceipt } from '../components/network/PoolViews';
import { JoinRequestForm, JoinRequestInbox, JoinRequestStatus, requestToPrefill } from '../components/network/JoinRequestViews';
import { APPLICANT_STATUS, ApplicationCard, ApplicationForm, StepTracker, formatThaiDay } from '../components/network/MembershipViews';
import {
  buildAfl,
  cropKgThisSeason,
  deleteSale,
  findMyApplication,
  findMyJoinRequest,
  isGroupMember,
  listMembers,
  loadNetworkStateFor,
  recordSale,
  removeMember,
  resetNetworkState,
  setMemberStatus,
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

// ป้ายสถานะในตาราง AFL (กำหนดโดยคณะกรรมการพิจารณาสถานะ) ไม่ใช่ใบรับรอง
const statusBadge = (farmer, mode, app) => {
  if (mode !== 'member' && app && typeof app.current === 'number') return { label: `ผู้สมัคร · ${APPLICANT_STATUS[app.current].short}`, bg: '#ffedd5', fg: '#9a3412' };
  if (mode !== 'member') return { label: 'ยังไม่เป็นสมาชิก', bg: '#e9eef0', fg: '#475569' };
  if (!farmer.status) return { label: 'รอพิจารณาสถานะ', bg: '#e9eef0', fg: '#475569' };
  const info = MEMBER_STATUS[farmer.status];
  return { label: farmer.status === 'O' ? `${info.label} ✓` : info.label, bg: info.bg, fg: info.fg };
};

const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const formatThaiDate = (value) => {
  const [year, month, day] = String(value || '').split('-').map(Number);
  if (!year || !month || !day) return '-';
  return `${day} ${TH_MONTHS[month - 1]} ${year + 543}`;
};
// รหัสสมาชิก · เป็นสมาชิกตั้งแต่ปีไหน · ตรวจ ICS มาแล้วกี่ครั้ง
const memberTrack = (farmer) => {
  if (!farmer?.memberCode) return null;
  return {
    code: farmer.memberCode,
    sinceYear: farmer.joinedAt ? Number(farmer.joinedAt.slice(0, 4)) + 543 : '-',
    count: (farmer.icsHistory || []).length,
  };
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

// เครื่องหมายยืนยัน (คล้ายติ๊กฟ้าของ Instagram) = สถานะ O อินทรีย์ (CB อนุมัติแล้ว)
function VerifiedTick() {
  return (
    <View style={n.tick} accessibilityLabel="สถานะอินทรีย์ O" accessible>
      <Text style={n.tickText}>✓</Text>
    </View>
  );
}

export default function FarmerNetworkScreen({ user }) {
  const isOfficer = user?.role === 'officer';
  const [state, setState] = useState(null);
  const [rawTab, setTab] = useState('members');
  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState(null);
  const [historyId, setHistoryId] = useState(null);
  const [poolKey, setPoolKey] = useState(POOLS[0].key);
  const [priceText, setPriceText] = useState('');
  const [soldKgText, setSoldKgText] = useState('');
  const [receipt, setReceipt] = useState(null);
  const [calc, setCalc] = useState(null);
  const [openSaleId, setOpenSaleId] = useState(null);
  const [applyFor, setApplyFor] = useState(null); // null | 'new' | farmer
  const [statusDraft, setStatusDraft] = useState(null); // { id, status, noConflict, cbApproved }
  const [showAfl, setShowAfl] = useState(false);

  const real = isRealUser(user);
  const [loadError, setLoadError] = useState('');
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(
    () => loadNetworkStateFor(user).then((loaded) => {
      // กำลังบันทึกอยู่: ผลของรายการนั้นจะพาข้อมูลล่าสุดกลับมาเอง
      if (!busyRef.current) setState(loaded);
      setLoadError('');
    }),
    [user]
  );

  useEffect(() => {
    let active = true;
    refresh().catch((error) => { if (active) setLoadError(error.message); });
    // เจ้าหน้าที่เห็นคำขอใหม่ และผู้สมัครเห็นใบสมัครเดินขั้น โดยไม่ต้องเปิดหน้าใหม่
    const stop = subscribeGroupNetwork(user, () => { if (active) refresh().catch(() => {}); });
    return () => { active = false; stop(); };
  }, [refresh, user]);

  // ทำทีละรายการ กันกดซ้ำแล้วบันทึกสองครั้ง · คืน true เมื่อสำเร็จ
  const run = async (action) => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    try {
      setState(await action());
      return true;
    } catch (error) {
      showMessage('ทำรายการไม่สำเร็จ', error.message);
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const members = useMemo(() => (state ? listMembers(state) : []), [state]);
  const openApps = useMemo(
    () => (state?.applications || []).filter((app) => typeof app.current === 'number'),
    [state]
  );
  const pendingIds = useMemo(() => new Set(openApps.map((app) => app.applicantId).filter(Boolean)), [openApps]);
  // ใบสมัครเป็นงานของเจ้าหน้าที่เท่านั้น เกษตรกรไม่เห็นแท็บนี้
  const visibleApps = useMemo(() => (isOfficer ? state?.applications || [] : []), [state, isOfficer]);
  // ผู้สมัครที่ล็อกอินด้วยบัญชีที่เจ้าหน้าที่สร้างให้ เห็นใบสมัครของตัวเอง (อ่านอย่างเดียว)
  const myApp = useMemo(() => (isOfficer ? null : findMyApplication(state, user?.id)), [state, isOfficer, user?.id]);
  // บัญชีใหม่ที่ยังไม่มีกลุ่ม (ไม่เป็นสมาชิก ไม่มีใบสมัคร) ส่งคำขอเข้าร่วมกลุ่มได้เอง
  const myRequest = useMemo(() => (isOfficer ? null : findMyJoinRequest(state, user?.id)), [state, isOfficer, user?.id]);
  const canRequestJoin = !isOfficer && Boolean(state) && !isGroupMember(state, user?.id) && !myApp;
  // คนที่ยังไม่ได้เป็นสมาชิก ไม่เห็นรายชื่อ ตัวเลข หรือกองกลางของกลุ่ม เห็นแค่การยื่นคำขอ/ใบสมัครของตัวเอง
  const isOutsider = !isOfficer && Boolean(state) && !isGroupMember(state, user?.id);
  const outsiderTabs = [...(myApp ? ['mine'] : []), ...(canRequestJoin ? ['join'] : [])];
  const tab = isOutsider && !outsiderTabs.includes(rawTab) ? outsiderTabs[0] || 'join' : rawTab;
  const pendingRequests = (state?.joinRequests || []).filter((req) => req.status === 'pending');
  const [acceptReq, setAcceptReq] = useState(null);
  const autoTabbed = useRef(false);
  useEffect(() => {
    if (!state || autoTabbed.current) return;
    autoTabbed.current = true;
    if (myApp && myApp.current !== 'member') setTab('mine');
    else if (canRequestJoin) setTab('join');
  }, [state, myApp, canRequestJoin]);
  const outsiders = useMemo(() => {
    if (!state || real) return []; // รายชื่อเกษตรกรนอกกลุ่มเป็นข้อมูลตัวอย่าง ใช้กับบัญชีทดลองเท่านั้น
    const q = query.trim().toLowerCase();
    return NETWORK_FARMERS
      .filter((farmer) => !state.memberIds.includes(farmer.id))
      .filter((farmer) => !q || `${farmer.name} ${farmer.area} ${farmer.crops.join(' ')}`.toLowerCase().includes(q))
      .sort((a, b) => a.distanceKm - b.distanceKm);
  }, [state, query, real]);

  if (!state) {
    return (
      <View style={n.loading}>
        <Text style={n.muted}>{loadError ? `โหลดข้อมูลไม่สำเร็จ · ${loadError}` : 'กำลังโหลด...'}</Text>
        {loadError ? (
          <TouchableOpacity style={n.historyBtn} onPress={() => { setLoadError(''); refresh().catch((error) => setLoadError(error.message)); }}>
            <Text style={n.historyBtnText}>ลองใหม่</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  }

  const group = summarizeGroup(state);
  const pendingCount = openApps.length + pendingRequests.length;
  const pool = POOLS.find((item) => item.key === poolKey);
  const poolSummary = summarizePool(state, pool);

  const choosePool = (key) => {
    setPoolKey(key);
    setCalc(null);
  };

  const pickReceipt = async () => {
    try {
      const photo = await pickPhoto();
      if (photo) setReceipt({ ...photo, name: 'รูปใบเสร็จ' });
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
    if (!(await run(() => recordSale(state, user, { ...calc, receipt })))) return;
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
    const badge = statusBadge(farmer, mode, isOfficer ? openApps.find((app) => app.applicantId === farmer.id) : null);
    const expanded = expandedId === farmer.id;
    const showHistory = historyId === farmer.id;
    const track = mode === 'member' ? memberTrack(farmer) : null;
    const draft = statusDraft?.id === farmer.id ? statusDraft : null;
    const isSelf = farmer.id === user?.id;
    return (
      <View key={farmer.id} style={[n.card, isSelf && n.cardSelf]}>
        <TouchableOpacity onPress={() => setExpandedId(expanded ? null : farmer.id)} accessibilityLabel={`ดูข้อมูลของ ${farmer.name}`}>
          <View style={n.cardHead}>
            <View style={n.avatar}><Text style={n.avatarText}>{farmer.name.replace(/^(นาย|นางสาว|นาง|ลุง|ป้า)/, '').charAt(0)}</Text></View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={n.nameRow}>
                <Text style={[n.name, n.nameShrink]} numberOfLines={1}>{farmer.name}</Text>
                {mode === 'member' && farmer.status === 'O' && <VerifiedTick />}
                {isSelf && <Text style={n.name}> (คุณ)</Text>}
              </View>
              <Text style={n.sub} numberOfLines={1}>📍 {farmer.area}</Text>
              {farmer.distanceKm !== null && farmer.distanceKm !== undefined && (
                <Text style={n.distance} numberOfLines={1}>
                  {farmer.distanceKm > 3 ? `🚜 ห่างศูนย์กลุ่มราว ${farmer.distanceKm} กม.` : '🏠 อยู่ในพื้นที่ศูนย์กลุ่ม'}
                </Text>
              )}
              <Text style={n.sub} numberOfLines={1}>🌾 {farmer.crops.join(' · ') || 'ยังไม่มีข้อมูลพืชที่ปลูก'}</Text>
              {track && (
                <Text style={n.creditLine} numberOfLines={2}>
                  🪪 {track.code} · สมาชิกตั้งแต่ {track.sinceYear} · ตรวจ ICS {track.count} ครั้ง
                </Text>
              )}
            </View>
            <View style={[n.badge, { backgroundColor: badge.bg }]}>
              <Text style={[n.badgeText, { color: badge.fg }]}>{badge.label}</Text>
            </View>
          </View>
          <View style={n.statRow}>
            <View style={n.stat}><Text style={n.statNum}>{farmer.rai || '-'}</Text><Text style={n.statLabel}>ไร่</Text></View>
            <View style={n.stat}><Text style={n.statNum}>{stats.avgKgPerRai || '-'}</Text><Text style={n.statLabel}>กก./ไร่ เฉลี่ย</Text></View>
            <View style={n.stat}><Text style={n.statNum}>{stats.lotCount}</Text><Text style={n.statLabel}>ล็อต</Text></View>
            <View style={n.stat}><Text style={n.statNum}>{stats.avgMoisture ? `${stats.avgMoisture}%` : '-'}</Text><Text style={n.statLabel}>ความชื้นเฉลี่ย</Text></View>
          </View>
          <View style={n.expandBtn}>
            <Text style={n.expandBtnText}>{expanded ? '▲ ซ่อนผลผลิตรายล็อต' : '▼ ดูผลผลิตรายล็อต'}</Text>
          </View>
        </TouchableOpacity>

        {mode === 'member' && (
          <TouchableOpacity
            style={n.historyBtn}
            onPress={() => setHistoryId(showHistory ? null : farmer.id)}
            accessibilityLabel={`ประวัติการตรวจ ICS ของ ${farmer.name}`}
          >
            <Text style={n.historyBtnText}>
              {showHistory ? '▲ ซ่อนประวัติการตรวจ ICS' : `📜 ประวัติการตรวจ ICS (${(farmer.icsHistory || []).length} ครั้ง)`}
            </Text>
          </TouchableOpacity>
        )}

        {mode === 'member' && showHistory && (
          <View style={n.detailBox}>
            <View style={[n.renewBox, farmer.status === 'O' && n.convDoneBox]}>
              <Text style={[n.renewTitle, farmer.status === 'O' && { color: '#166534' }]}>
                สถานะ AFL: {farmer.status ? MEMBER_STATUS[farmer.status].label : 'รอคณะกรรมการพิจารณาสถานะ'}
              </Text>
              <Text style={n.renewText}>{farmer.status ? MEMBER_STATUS[farmer.status].desc : 'สมาชิกใหม่ คณะกรรมการจะประเมินสถานะเบื้องต้นหลังรายงานตรวจภายใน'}</Text>
              {(farmer.statusHistory || []).map((item) => (
                <Text key={`${item.status}-${item.at}`} style={n.historyCert}>
                  • {formatThaiDay(item.at)} → {MEMBER_STATUS[item.status]?.label || item.status}{item.note ? ` · ${item.note}` : ''}{item.by ? ` · ${item.by}` : ''}
                </Text>
              ))}
              {farmer.status !== 'O' && <Text style={n.renewNote}>ขายเป็นอินทรีย์ได้เฉพาะสถานะ O ที่ CB อนุมัติแล้ว</Text>}
            </View>
            {isOfficer && (
              <View style={n.statusEditor}>
                <Text style={n.fieldLabel}>คณะกรรมการพิจารณาสถานะ · บันทึกลงตาราง AFL</Text>
                <View style={n.chipRow}>
                  {STATUS_ORDER.map((code) => (
                    <TouchableOpacity
                      key={code}
                      style={[n.chip, (draft?.status || farmer.status) === code && n.chipActive]}
                      onPress={() => setStatusDraft({ id: farmer.id, status: code, noConflict: draft?.noConflict || false, cbApproved: draft?.cbApproved || false })}
                    >
                      <Text style={[n.chipText, (draft?.status || farmer.status) === code && n.chipTextActive]}>{code}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                {draft && (
                  <>
                    <TouchableOpacity onPress={() => setStatusDraft({ ...draft, noConflict: !draft.noConflict })}>
                      <Text style={n.checkLine}>{draft.noConflict ? '☑' : '☐'} ผู้ทบทวนไม่มีผลประโยชน์ทับซ้อนกับสมาชิกรายนี้</Text>
                    </TouchableOpacity>
                    {draft.status === 'O' && (
                      <TouchableOpacity onPress={() => setStatusDraft({ ...draft, cbApproved: !draft.cbApproved })}>
                        <Text style={n.checkLine}>{draft.cbApproved ? '☑' : '☐'} หน่วยรับรอง (CB) อนุมัติแล้ว</Text>
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity
                      style={n.inviteBtn}
                      onPress={async () => {
                        if (await run(() => setMemberStatus(state, user, farmer.id, draft.status, draft))) setStatusDraft(null);
                      }}
                    >
                      <Text style={n.inviteText}>บันทึกสถานะ {draft.status}</Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            )}
            {farmer.ics?.followUp && (
              <View style={[n.renewBox, n.expiredBox]}>
                <Text style={[n.renewTitle, { color: '#991b1b' }]}>⚠️ ต้องแก้ไข · นัดตรวจซ้ำ</Text>
                <Text style={n.renewText}>{farmer.ics.followUp}</Text>
                <Text style={n.renewNote}>ยังเป็นสมาชิกกลุ่มได้ตามปกติ ระหว่างแก้ไขตามคำแนะนำของ ICS</Text>
              </View>
            )}
            {!farmer.ics && (
              <Text style={n.renewText}>ยังไม่มีรายงานตรวจภายในประจำปี · ผู้จัดการ ICS จะมอบหมายผู้ตรวจจากหมู่บ้านอื่นลงตรวจ</Text>
            )}
            {(farmer.icsHistory || []).map((item, index) => {
              const full = item.passed >= item.total;
              return (
                <View key={item.at} style={[n.historyItem, index === 0 && full && n.historyItemCurrent]}>
                  <View style={n.historyHead}>
                    <Text style={n.historyRound}>{formatThaiDate(item.at)}</Text>
                    <View style={[n.historyChip, { backgroundColor: full ? '#dcfce7' : '#ffedd5' }]}>
                      <Text style={[n.historyChipText, { color: full ? '#166534' : '#9a3412' }]}>
                        ผ่าน {item.passed}/{item.total} ข้อ
                      </Text>
                    </View>
                  </View>
                  {item.note ? <Text style={n.historyCert}>{item.note}</Text> : null}
                </View>
              );
            })}
            <Text style={n.historyCert}>ผลตรวจภายในของกลุ่ม ไม่ใช่ใบรับรอง · ใบรับรองเกษตรอินทรีย์ออกโดยหน่วยรับรอง (CB)</Text>
          </View>
        )}

        {expanded && (
          <View style={n.detailBox}>
            {farmer.lots.length === 0 && <Text style={n.empty}>ยังไม่มีผลผลิตที่ส่งเข้ากองกลาง</Text>}
            {farmer.lots.map((lot) => (
              <View key={lot.lot} style={n.detailLot}>
                <Text style={n.detailTitle}>{lot.crop}</Text>
                <Text style={n.detailSeason}>{lot.season}</Text>
                {[
                  ['น้ำหนักรวม', `${formatKg(lot.kg)} กก.`],
                  ['ผลผลิตต่อไร่', lot.kgPerRai ? `${lot.kgPerRai} กก./ไร่` : null],
                  ['ความชื้น', lot.moisture !== null ? `${lot.moisture}%` : null],
                ].filter(([, value]) => value).map(([label, value]) => (
                  <View key={label} style={n.detailRow}>
                    <Text style={n.detailLabel}>{label}</Text>
                    <Text style={n.detailValue}>{value}</Text>
                  </View>
                ))}
                <Text style={n.detailLotId}>{lot.deliveredAt ? `ส่งเข้ากองเมื่อ ${formatThaiDate(lot.deliveredAt)}` : `เลขล็อต ${lot.lot}`}</Text>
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
            ถ้าได้รับอนุมัติเป็นสมาชิก: {POOLS.map((item) => ({ item, kg: cropKgThisSeason(farmer, item.crop) }))
              .filter(({ kg }) => kg > 0)
              .map(({ item, kg }) => `${item.icon} +${(kg / 1000).toFixed(1)} ตัน`)
              .join('  ') || 'ไม่มีผลผลิตปีนี้'}
          </Text>
        )}

        {mode === 'outsider' && isOfficer && (
          pendingIds.has(farmer.id) ? (
            <View style={[n.inviteBtn, n.inviteBtnWaiting]}>
              <Text style={n.inviteWaitingText}>รับใบสมัครแล้ว · ติดตามความคืบหน้าในแท็บใบสมัคร</Text>
            </View>
          ) : (
            <TouchableOpacity style={n.inviteBtn} onPress={() => setApplyFor(farmer)}>
              <Text style={n.inviteText}>📝 รับใบสมัคร</Text>
            </TouchableOpacity>
          )
        )}
      </View>
    );
  };

  return (
    <ScrollView contentContainerStyle={n.content} keyboardShouldPersistTaps="handled">
      {(!real || state.needsSql || busy) && (
        <View style={n.protoBanner}>
          <Text style={n.protoText}>
            {busy ? '⏳ กำลังบันทึก...' : state.needsSql
              ? `⚠️ ฐานข้อมูลยังไม่พร้อม คำขอ ใบสมัคร และกองกลางยังบันทึกไม่ได้ · ให้ผู้ดูแลรันไฟล์ ${NETWORK_SQL_FILE}`
              : '🧪 บัญชีทดลอง: ใช้ข้อมูลตัวอย่าง เก็บในเครื่องนี้เท่านั้น'}
          </Text>
        </View>
      )}

      <View style={n.groupCard}>
        <Text style={n.groupName}>{HOME_GROUP.name}</Text>
        <Text style={n.sub}>🏠 ศูนย์กลุ่ม {HOME_GROUP.hq}</Text>
        {!(real && isOutsider) && group.districtCount > 0 && <Text style={n.reachLine}>
          🗺️ สมาชิกมาจาก {group.districtCount} อำเภอ{group.provinceCount > 1 ? ` · ${group.provinceCount} จังหวัด` : ''} · รวมผลผลิตเป็นกองใหญ่ เพิ่มอำนาจต่อรอง
        </Text>}
        {!isOutsider && (<>
        <View style={n.statRow}>
          <View style={n.stat}><Text style={n.statNum}>{group.memberCount}</Text><Text style={n.statLabel}>สมาชิก</Text></View>
          <View style={n.stat}><Text style={n.statNum}>{group.organicCount}</Text><Text style={n.statLabel}>อินทรีย์ (O)</Text></View>
          <View style={n.stat}><Text style={n.statNum}>{group.conversionCount}</Text><Text style={n.statLabel}>ปรับเปลี่ยน (T)</Text></View>
          <View style={n.stat}><Text style={n.statNum}>{group.totalRai}</Text><Text style={n.statLabel}>ไร่รวม</Text></View>
        </View>
        {POOLS.map((item) => {
          const summary = summarizePool(state, item);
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
        </>)}
      </View>

      <View style={n.tabs}>
        {[
          ...(myApp ? [{ key: 'mine', label: 'ใบสมัคร' }] : []),
          ...(canRequestJoin ? [{ key: 'join', label: 'เข้าร่วมกลุ่ม' }] : []),
          ...(isOutsider
            ? []
            : [
                { key: 'members', label: `สมาชิก (${members.length})` },
                { key: 'pool', label: 'กองกลาง' },
                { key: 'find', label: isOfficer ? 'รับสมัคร' : real ? 'วิธีสมัคร' : 'ค้นหา' },
              ]),
          ...(isOfficer ? [{ key: 'invites', label: `ใบสมัคร${pendingCount ? ` (${pendingCount})` : ''}` }] : []),
        ].map((item) => (
          <TouchableOpacity key={item.key} style={[n.tab, tab === item.key && n.tabActive]} onPress={() => setTab(item.key)}>
            <Text style={[n.tabText, tab === item.key && n.tabTextActive]}>{item.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {tab === 'join' && canRequestJoin && (
        <>
          <Text style={n.note}>บัญชีของคุณยังไม่ได้อยู่ในกลุ่มวิสาหกิจชุมชน · ส่งคำขอถึงเจ้าหน้าที่ของกลุ่มในพื้นที่ แล้วเจ้าหน้าที่จะติดต่อกลับเพื่อรับใบสมัคร</Text>
          {myRequest && myRequest.status !== 'accepted' && <JoinRequestStatus req={myRequest} state={state} user={user} run={run} />}
          {myRequest?.status !== 'pending' && <JoinRequestForm state={state} user={user} run={run} />}
        </>
      )}

      {tab === 'mine' && myApp && (
        <>
          <Text style={n.note}>ติดตามว่าใบสมัครของคุณอยู่ขั้นไหนของการตรวจสอบ · เจ้าหน้าที่ของกลุ่มเป็นผู้ดำเนินการแต่ละขั้น หากมีข้อสงสัยติดต่อเจ้าหน้าที่ ICS</Text>
          <ApplicationCard app={myApp} state={state} user={user} run={run} />
        </>
      )}

      {tab === 'members' && (
        <>
          <Text style={n.note}>
            {isOfficer
              ? 'เจ้าหน้าที่นำสมาชิกออกจากกลุ่มได้ ข้อมูลที่แสดงเป็นข้อมูลการเกษตรที่เปิดเผยได้เท่านั้น'
              : 'แสดงเฉพาะข้อมูลการเกษตรที่เปิดเผยได้ · การนำสมาชิกออกทำได้โดยเจ้าหน้าที่เท่านั้น'}
          </Text>
          <View style={n.nameRow}>
            <VerifiedTick />
            <Text style={[n.note, n.nameShrink]}>= สถานะ O อินทรีย์ (CB อนุมัติแล้ว) · T1–T3 = ระยะปรับเปลี่ยน · C = ทั่วไป</Text>
          </View>
          {isOfficer && (
            <TouchableOpacity style={n.historyBtn} onPress={() => setShowAfl(!showAfl)}>
              <Text style={n.historyBtnText}>{showAfl ? '▲ ซ่อนตาราง AFL' : '📑 ตาราง AFL (Approved Farmer List) สำหรับส่ง CB'}</Text>
            </TouchableOpacity>
          )}
          {isOfficer && showAfl && (
            <View style={n.card}>
              <Text style={n.name}>ตาราง AFL · {HOME_GROUP.name}</Text>
              <Text style={n.note}>สถานะกำหนดโดยคณะกรรมการพิจารณาสถานะ · ส่งพร้อม OMP ยอดซื้อขาย และสรุปผลตรวจภายในให้ CB (CERES)</Text>
              {buildAfl(state).map((row) => (
                <View key={row.memberCode + row.name} style={n.aflRow}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={n.shareName} numberOfLines={1}>{row.memberCode} · {row.name}</Text>
                    <Text style={n.lotText} numberOfLines={1}>{row.village} · {row.rai} ไร่ · {row.crops} · ICS {row.icsResult}</Text>
                  </View>
                  <View style={[n.badge, { backgroundColor: row.status ? MEMBER_STATUS[row.status].bg : '#e9eef0' }]}>
                    <Text style={[n.badgeText, { color: row.status ? MEMBER_STATUS[row.status].fg : '#475569' }]}>{row.status || 'รอ'}</Text>
                  </View>
                </View>
              ))}
            </View>
          )}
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
            <View style={n.splitBox}>
              <Text style={n.splitText}>🌿 อินทรีย์ (สถานะ O): {formatKg(poolSummary.organicKg)} กก. · ขายเป็นอินทรีย์ได้</Text>
              <Text style={n.splitTextMuted}>⏳ ระยะปรับเปลี่ยน / ทั่วไป: {formatKg(poolSummary.otherKg)} กก. · ขายเป็นอินทรีย์ไม่ได้ ต้องแยกกองและแยกป้าย</Text>
            </View>
            {poolSummary.rows.length === 0 && <Text style={n.empty}>ยังไม่มีสมาชิกส่ง{pool.crop}เข้ากอง</Text>}
            {poolSummary.rows.map((row) => (
              <View key={row.id} style={n.shareRow}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={n.shareName} numberOfLines={1}>{row.name}{row.id === user?.id ? ' (คุณ)' : ''} · {row.status || 'รอสถานะ'}</Text>
                  <View style={n.shareTrack}><View style={[n.shareFill, { width: `${row.share * 100}%` }]} /></View>
                </View>
                <Text style={n.shareKg}>{formatKg(row.kg)} กก.</Text>
                <Text style={n.sharePct}>{formatPct(row.share)}</Text>
              </View>
            ))}
          </View>

          {isOfficer && real && (
            <PoolDeliveryCard key={pool.key} state={state} user={user} pool={pool} run={run} confirmAction={confirmAction} />
          )}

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
                  {openSaleId === sale.id && <SaleReceipt sale={sale} />}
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
                      <SaleReceipt sale={sale} />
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
          {!real && <TextInput
            style={n.search}
            placeholder="ค้นหาชื่อ อำเภอ จังหวัด หรือพืช..."
            placeholderTextColor="#78909c"
            value={query}
            onChangeText={setQuery}
          />}
          <View style={n.reachBox}>
            <Text style={n.reachTitle}>🤝 สมัครได้ทุกพื้นที่ ไม่จำกัดตำบลหรือจังหวัด</Text>
            <Text style={n.reachText}>
              ขั้นตอน 5 ขั้น: ① ยื่นใบสมัคร + เอกสาร → ② ลงตรวจแปลงและประเมินความเสี่ยง → ③ กรรมการอนุมัติ + ค่าสมัคร/ค่าหุ้น → ④ เซ็นสัญญาการผลิต + รหัสสมาชิก → ⑤ อบรม · ผลผลิตยิ่งรวมมาก กองกลางยิ่งใหญ่ ต่อรองราคาได้มากขึ้น
            </Text>
          </View>
          {!isOfficer && (
            <View style={n.reachBox}>
              <Text style={n.reachTitle}>📋 สนใจสมัครเป็นสมาชิก?</Text>
              <Text style={n.reachText}>
                ผู้สมัครยื่นคำร้องกับเจ้าหน้าที่ ICS ของกลุ่มโดยตรง พร้อมสำเนาบัตรประชาชนและเอกสารสิทธิ์ที่ดิน (หรือสัญญาเช่า) · เจ้าหน้าที่เป็นผู้รับและบันทึกใบสมัครในแอป สมาชิกสมัครแทนกันผ่านแอปไม่ได้
              </Text>
            </View>
          )}
          {!isOfficer ? null : applyFor ? (
            <ApplicationForm
              key={applyFor === 'new' ? 'new' : applyFor.id}
              state={state}
              user={user}
              prefill={applyFor === 'new' ? null : applyFor}
              run={run}
              onCancel={() => setApplyFor(null)}
              onDone={() => { setApplyFor(null); setTab('invites'); }}
            />
          ) : (
            <TouchableOpacity style={n.inviteBtn} onPress={() => setApplyFor('new')}>
              <Text style={n.inviteText}>📝 รับใบสมัครจากผู้สมัครรายใหม่{real ? '' : ' (ไม่มีในรายชื่อ)'}</Text>
            </TouchableOpacity>
          )}
          {real ? null : outsiders.length === 0
            ? <Text style={n.empty}>ไม่พบเกษตรกรที่ตรงกับคำค้นหา</Text>
            : outsiders.map((farmer) => renderFarmerCard(farmer, 'outsider'))}
        </>
      )}

      {tab === 'invites' && (
        <>
          {isOfficer && acceptReq && (
            <ApplicationForm
              key={acceptReq.id}
              state={state}
              user={user}
              prefill={requestToPrefill(acceptReq)}
              fromRequest={acceptReq}
              run={run}
              onCancel={() => setAcceptReq(null)}
              onDone={() => setAcceptReq(null)}
            />
          )}
          {isOfficer && !acceptReq && <JoinRequestInbox state={state} user={user} run={run} onAccept={setAcceptReq} />}
          {isOfficer && (
            <View style={n.boardRow}>
              {[1, 2, 3, 4, 5].map((step) => (
                <View key={step} style={n.boardCell}>
                  <Text style={n.boardNum}>{openApps.filter((app) => app.current === step).length}</Text>
                  <Text style={n.boardLabel}>ขั้น {step}</Text>
                </View>
              ))}
            </View>
          )}
          <Text style={n.note}>
            {isOfficer
              ? 'งานในแอป: ตรวจเอกสาร ลงตรวจแปลง · งานนอกแอป (ประชุม ลงนาม รับเงิน เซ็นสัญญา อบรม): ทำแล้วมาติ๊กพร้อมวันที่และรูปหลักฐาน'
              : 'ติดตามใบสมัครที่คุณยื่นหรือกรอกแทน · เจ้าหน้าที่ของกลุ่มเป็นผู้ดำเนินการแต่ละขั้น'}
          </Text>
          {visibleApps.length === 0 && <Text style={n.empty}>ยังไม่มีใบสมัคร ไปที่แท็บ "รับสมัคร" เพื่อบันทึกใบสมัครที่ได้รับ</Text>}
          {visibleApps.map((app) => (
            <ApplicationCard key={app.id} app={app} state={state} user={user} run={run} />
          ))}
        </>
      )}

      {!real && (
        <TouchableOpacity
          style={n.resetBtn}
          onPress={() => confirmAction('รีเซ็ตข้อมูลตัวอย่าง', 'คืนสมาชิก สถานะ และล้างใบสมัครทั้งหมดในต้นแบบนี้', () => run(resetNetworkState))}
        >
          <Text style={n.resetText}>↺ รีเซ็ตข้อมูลตัวอย่าง</Text>
        </TouchableOpacity>
      )}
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
  tabs: { flexDirection: 'row', flexWrap: 'wrap', backgroundColor: '#eaf2ea', borderRadius: 26, padding: 4, gap: 2 },
  tab: { flexGrow: 1, minHeight: 46, paddingHorizontal: 8, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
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
  stat: { flex: 1, backgroundColor: '#f1f6f0', borderRadius: 11, paddingHorizontal: 2, paddingVertical: 8, alignItems: 'center' },
  statNum: { fontSize: 16, fontWeight: '800', color: '#1d2a22' },
  statLabel: { fontSize: 11, color: '#5f6f66', textAlign: 'center' },
  expandHint: { fontSize: 12, color: '#1f8a4c', fontWeight: '700', marginTop: 8, textAlign: 'center' },
  expandBtn: { marginTop: 10, borderRadius: 14, borderWidth: 1.5, borderColor: '#1f8a4c', paddingVertical: 12, paddingHorizontal: 14, alignItems: 'center' },
  expandBtnText: { fontSize: 17, fontWeight: '800', color: '#1f8a4c' },
  detailBox: { gap: 10 },
  reachLine: { fontSize: 13, color: '#1f6f43', fontWeight: '600', marginTop: 2 },
  distance: { fontSize: 13, color: '#5b6b61' },
  reachBox: { backgroundColor: '#eef7f0', borderRadius: 16, padding: 12, gap: 2, borderWidth: 1, borderColor: '#cfe6d4' },
  reachTitle: { fontSize: 15, fontWeight: '800', color: '#1f6f43' },
  reachText: { fontSize: 13, color: '#3f4f46' },
  creditLine: { fontSize: 13, color: '#8a5a00', fontWeight: '700', marginTop: 2 },
  historyBtn: { borderRadius: 14, backgroundColor: '#fff8e6', borderWidth: 1.5, borderColor: '#f3d58b', paddingVertical: 12, paddingHorizontal: 14, alignItems: 'center' },
  historyBtnText: { fontSize: 17, fontWeight: '800', color: '#8a5a00' },
  renewBox: { backgroundColor: '#fff7ed', borderRadius: 16, padding: 14, gap: 4, borderWidth: 1.5, borderColor: '#fed7aa' },
  expiredBox: { backgroundColor: '#fef2f2', borderColor: '#fecaca' },
  statusEditor: { backgroundColor: '#f5f9ff', borderRadius: 16, padding: 12, gap: 8, borderWidth: 1, borderColor: '#cfe0f5' },
  checkLine: { fontSize: 15, color: '#1d2a22', fontWeight: '600' },
  aflRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#eef2ef' },
  splitBox: { backgroundColor: '#f1f6f0', borderRadius: 12, padding: 10, gap: 3 },
  splitText: { fontSize: 13, fontWeight: '700', color: '#166534' },
  splitTextMuted: { fontSize: 13, color: '#7a5b14' },
  boardRow: { flexDirection: 'row', gap: 6 },
  boardCell: { flex: 1, backgroundColor: '#ffffff', borderRadius: 14, paddingVertical: 8, alignItems: 'center', borderWidth: 1.5, borderColor: '#e3ebe4' },
  boardNum: { fontSize: 20, fontWeight: '800', color: '#1f8a4c' },
  boardLabel: { fontSize: 11, color: '#5b6b61' },
  convDoneBox: { backgroundColor: '#f0fbf3', borderColor: '#9fd8b0' },
  renewTitle: { fontSize: 18, fontWeight: '800', color: '#9a3412' },
  renewText: { fontSize: 16, color: '#3f4f46' },
  renewNote: { fontSize: 15, fontWeight: '700', color: '#166534', marginTop: 4 },
  historyItem: { backgroundColor: '#f8faf9', borderRadius: 16, padding: 14, gap: 4, borderWidth: 1.5, borderColor: '#e3ebe4' },
  historyItemCurrent: { backgroundColor: '#f0fbf3', borderColor: '#9fd8b0' },
  historyHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  historyRound: { fontSize: 19, fontWeight: '800', color: '#1d2a22' },
  historyChip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  historyChipText: { fontSize: 13, fontWeight: '800' },
  historyPeriod: { fontSize: 18, fontWeight: '700', color: '#1d2a22' },
  historyCert: { fontSize: 14, color: '#64748b' },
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
  shareFill: { height: 6, backgroundColor: '#1f8a4c', borderRadius: 4 },
  shareKg: { fontSize: 13, color: '#3f4f46', minWidth: 78, textAlign: 'right' },
  sharePct: { fontSize: 14, fontWeight: '800', color: '#1d2a22', minWidth: 52, textAlign: 'right' },
  fieldLabel: { fontSize: 13, fontWeight: '700', color: '#1d2a22' },
  attachBtn: { borderRadius: 14, borderWidth: 1.5, borderColor: '#2f6fd6', borderStyle: 'dashed', paddingVertical: 11, alignItems: 'center' },
  attachText: { color: '#2f6fd6', fontWeight: '700', fontSize: 14 },
  receiptRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  receiptThumb: { width: 56, height: 56, borderRadius: 10, backgroundColor: '#eaf2ea' },
  payRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  payKg: { fontSize: 12.5, color: '#3f4f46', minWidth: 66, textAlign: 'right' },
  myBaht: { fontSize: 18, fontWeight: '800', color: '#1f8a4c' },
  payBaht: { fontSize: 14, fontWeight: '800', color: '#1f8a4c', minWidth: 96, textAlign: 'right' },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: '#1d2a22', marginTop: 4 },
  resetBtn: { alignSelf: 'center', paddingVertical: 10, paddingHorizontal: 16 },
  resetText: { color: '#5f6f66', fontSize: 13, fontWeight: '600' },
});
