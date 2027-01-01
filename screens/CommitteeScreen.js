// หน้าของกรรมการวิสาหกิจชุมชน: รับผิดชอบระบบเบิกทั้งวงจร (คำขอ → สลิป → ส่งมอบ → คลัง → ยอดค้าง) และมอบบทบาทเจ้าหน้าที่
import { useFeedbackFeature, withFeedback } from '../components/FeedbackPrompt';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { SafeAreaView, ScrollView, View } from '../components/ui/Primitives';
import { TouchableOpacity } from '../components/ui/Touch';
import { Text } from '../components/ui/Typography';
import TabHeader from '../components/ui/TabHeader';
import { BRAND, useThemeMode } from '../components/ui/theme';
import RoleSwitch from '../components/RoleSwitch';
import StaffRolesView from '../components/committee/StaffRolesView';
import { USERS } from '../data/users';
import { isCommitteePending, isDualRole } from '../lib/roles';
import { listMembers, loadNetworkState } from '../services/farmerNetworkService';
import { listStaff } from '../services/staffRoleService';
import { creditBalances, fmtBaht, isOverdue, loadSupplyData, subscribeSupplyChanges } from '../services/supplyWithdrawalService';
import SupplyWithdrawalScreen from './SupplyWithdrawalScreen';
import { SharedBottomNav, SharedTabContent } from './SharedBottomTabs';

const LOW_STOCK = 10;

const summarize = (data) => {
  const memberIds = new Set((data.members || []).map((m) => m.farmer_id));
  const rows = data.withdrawals;
  return {
    inbox: rows.filter((r) => r.status === 'requested' && memberIds.has(r.farmer_id)).length,
    pickup: rows.filter((r) => r.status === 'approved').length,
    unconfirmed: rows.filter((r) => r.status === 'handed_over').length,
    overdue: rows.filter((r) => isOverdue(r)).length,
    owed: [...creditBalances(data.ledger).values()].reduce((sum, b) => sum + (b < 0 ? -b : 0), 0),
    lowStock: data.catalog.filter((c) => c.active && c.stock_qty - c.reserved_qty <= LOW_STOCK).length,
    members: memberIds.size,
  };
};

function CommitteeScreen({ user, allUsers = [], onLogout, onSwitchRole }) {
  const [tab, setTab] = useState('home');
  useFeedbackFeature(tab !== 'home' ? tab : null);
  const [supplyTab, setSupplyTab] = useState('inbox');
  const [stats, setStats] = useState(null);
  const [errorText, setErrorText] = useState('');
  const [pendingStaff, setPendingStaff] = useState(0);
  const [demoFarmers, setDemoFarmers] = useState([]);
  const dark = useThemeMode() === 'dark';
  const dual = isDualRole(user);

  // บัญชีทดลอง: รายชื่อเกษตรกรมาจากข้อมูลในเครื่อง
  useEffect(() => {
    if (!user?.isDemo) return undefined;
    let active = true;
    loadNetworkState()
      .then((state) => { if (active) setDemoFarmers(listMembers(state)); })
      .catch(() => {});
    return () => { active = false; };
  }, [user]);

  const farmers = useMemo(() => {
    if (!user?.isDemo) return allUsers.filter((u) => u.role === 'farmer');
    const byId = new Map([...demoFarmers, ...USERS.filter((u) => u.role === 'farmer')].map((f) => [f.id, f]));
    return [...byId.values()];
  }, [allUsers, demoFarmers, user]);

  const refresh = useCallback(
    () =>
      loadSupplyData({ user, role: 'committee' })
        .then((data) => {
          setStats(summarize(data));
          setErrorText('');
        })
        .catch((error) => setErrorText(error?.message || 'โหลดข้อมูลการเบิกไม่สำเร็จ')),
    [user]
  );

  // ตัวเลขสรุปและป้ายแจ้งเตือน: โหลดใหม่เมื่อเปลี่ยนแท็บ และเมื่อมีคำขอใหม่ (Realtime)
  useEffect(() => {
    refresh();
  }, [refresh, tab]);

  useEffect(() => subscribeSupplyChanges(user, refresh), [user, refresh]);

  useEffect(() => {
    let active = true;
    listStaff(user)
      .then((list) => { if (active) setPendingStaff(list.filter(isCommitteePending).length); })
      .catch(() => {});
    return () => { active = false; };
  }, [user]);

  const openSupply = (key) => {
    setSupplyTab(key);
    setTab('supply');
  };

  const n = (value) => (stats ? value : '–');
  const inbox = stats?.inbox || 0;

  const rows = [
    { key: 'pickup', title: 'รอรับของ', sub: stats ? `รอมารับ ${stats.pickup} ใบ · รอเกษตรกรยืนยัน ${stats.unconfirmed} ใบ` : 'สลิปที่อนุมัติแล้ว' },
    { key: 'stock', title: 'คลังวิสาหกิจ', sub: stats?.lowStock ? `ใกล้หมด ${stats.lowStock} รายการ` : 'รับของเข้า · แก้ราคา · เพิ่มสินค้า' },
    { key: 'credit', title: 'ยอดค้างสมาชิก', sub: 'หักจากส่วนแบ่ง · รับเงินสด · ปรับยอด' },
    { key: 'members', title: 'สมาชิกที่เบิกได้', sub: stats ? `${stats.members} คน` : 'เฉพาะสมาชิกวิสาหกิจ' },
    { key: 'all', title: 'ประวัติการเบิกทั้งหมด', sub: 'ค้นหาตามเลขสลิป ชื่อ หรือสินค้า' },
  ];

  const renderHome = () => (
    <ScrollView contentContainerStyle={st.home} showsVerticalScrollIndicator={false}>
      <View style={st.top}>
        <Svg style={st.wave} width="100%" height="100%" viewBox="0 0 390 250" preserveAspectRatio="none" pointerEvents="none">
          <Path d="M0 0 H390 V204 C330 250 250 190 180 226 C110 258 50 236 0 248 Z" fill={dark ? BRAND.committee.deep : BRAND.committee.accent} />
        </Svg>
        <Text style={st.hello}>สวัสดีครับ</Text>
        <Text style={st.name} numberOfLines={1}>{user?.name || 'กรรมการวิสาหกิจ'}</Text>
        <Text style={st.meta} numberOfLines={2}>กรรมการวิสาหกิจ · {user?.groupName || 'กลุ่มวิสาหกิจชุมชน'}</Text>
        {dual && <RoleSwitch view="committee" onChange={onSwitchRole} style={{ marginTop: 14 }} />}
      </View>

      {!!errorText && (
        <TouchableOpacity style={st.errorBox} onPress={refresh}>
          <Text style={st.errorText}>{errorText} · แตะเพื่อลองใหม่</Text>
        </TouchableOpacity>
      )}

      <TouchableOpacity style={st.cta} onPress={() => openSupply('inbox')} accessibilityLabel="ตรวจคำขอเบิก">
        <Text style={st.ctaTitle}>{inbox > 0 ? `คำขอเบิกรอตรวจ ${inbox} รายการ` : 'ไม่มีคำขอที่รอตรวจ'}</Text>
        <Text style={st.ctaSub}>{inbox > 0 ? 'ตรวจจำนวนและราคา แล้วยืนยันด้วยรหัสผ่าน' : 'คำขอใหม่จากสมาชิกจะขึ้นที่นี่ทันที'}</Text>
        <View style={st.ctaBtn}><Text style={st.ctaBtnText}>{inbox > 0 ? 'ตรวจคำขอ →' : 'เปิดงานเบิก →'}</Text></View>
      </TouchableOpacity>

      {(stats?.overdue || 0) > 0 && (
        <TouchableOpacity style={st.errorBox} onPress={() => openSupply('pickup')}>
          <Text style={st.errorText}>มีสลิป {stats.overdue} ใบที่เลยวันนัดรับเกิน 7 วัน · แตะเพื่อดู</Text>
        </TouchableOpacity>
      )}
      {pendingStaff > 0 && (
        <TouchableOpacity style={st.noticeBox} onPress={() => setTab('roles')}>
          <Text style={st.noticeText}>มีคนสมัครเป็นกรรมการ {pendingStaff} คน รออนุมัติ · แตะเพื่อดู</Text>
        </TouchableOpacity>
      )}

      <View style={st.statRow}>
        <View style={st.stat}>
          <Text style={st.statValue}>{n(stats?.pickup)}</Text>
          <Text style={st.statLabel}>สลิปรอรับของ</Text>
        </View>
        <View style={[st.stat, { flex: 2 }]}>
          <Text style={st.statValue} numberOfLines={1}>{stats ? fmtBaht(stats.owed) : '–'}</Text>
          <Text style={st.statLabel}>ยอดค้างรวมทั้งกลุ่ม</Text>
        </View>
      </View>

      {rows.map((item) => (
        <TouchableOpacity key={item.key} style={st.listRow} onPress={() => openSupply(item.key)}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={st.listTitle}>{item.title}</Text>
            <Text style={st.listSub}>{item.sub}</Text>
          </View>
          <Text style={st.chevron}>›</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );

  return (
    <SafeAreaView style={st.page}>
      <View style={{ flex: 1 }}>
        {tab === 'home' && renderHome()}
        {tab === 'supply' && (
          <SupplyWithdrawalScreen key={supplyTab} user={user} role="committee" farmers={farmers} initialTab={supplyTab} />
        )}
        {tab === 'roles' && (
          <>
            <TabHeader title="บทบาทเจ้าหน้าที่" subtitle="มอบ ถอน และอนุมัติกรรมการ" />
            <StaffRolesView user={user} onPendingCount={setPendingStaff} />
          </>
        )}
        {tab === 'settings' && (
          <>
            <TabHeader title="บัญชีและตั้งค่า" subtitle={user?.name} />
            {dual && <RoleSwitch view="committee" onChange={onSwitchRole} style={{ marginHorizontal: 14 }} />}
            <SharedTabContent activeTab="settings" user={user} role="committee" onLogout={onLogout} />
          </>
        )}
      </View>
      <SharedBottomNav
        role="committee"
        activeTab={tab}
        onSelectTab={(key) => (key === 'supply' ? openSupply('inbox') : setTab(key))}
        tabs={[
          { key: 'home', icon: '🏠', label: 'หน้าหลัก' },
          { key: 'supply', icon: '🧾', label: 'งานเบิก', badge: inbox },
          { key: 'roles', icon: '👤', label: 'บทบาท', badge: pendingStaff },
          { key: 'settings', icon: '⚙️', label: 'บัญชี' },
        ]}
      />
    </SafeAreaView>
  );
}

// คนที่สมัครเป็นกรรมการแล้ว แต่กรรมการคนเดิมยังไม่อนุมัติ: ยังไม่เห็นข้อมูลใดๆ ของกลุ่ม
export function CommitteePendingScreen({ user, onLogout, onCheckAgain }) {
  const [checking, setChecking] = useState(false);
  const check = async () => {
    setChecking(true);
    try {
      await onCheckAgain();
    } finally {
      setChecking(false);
    }
  };
  return (
    <SafeAreaView style={st.page}>
      <View style={st.pending}>
      <Text style={st.pendingTitle}>รออนุมัติเป็นกรรมการวิสาหกิจ</Text>
      <Text style={st.pendingText}>
        คุณ{user?.name} สมัครเรียบร้อยแล้ว กรรมการวิสาหกิจคนใดคนหนึ่งต้องอนุมัติก่อนจึงจะใช้งานได้ เพราะบทบาทนี้ดูแลคลังและยอดเงินของกลุ่ม
      </Text>
      <Text style={st.pendingText}>แจ้งกรรมการให้เปิดแอป ไปที่แท็บ “บทบาท” แล้วเลือกบทบาทให้บัญชี {user?.phone || user?.login}</Text>
      <TouchableOpacity style={st.pendingBtn} onPress={check} disabled={checking}>
        <Text style={st.pendingBtnText}>{checking ? 'กำลังตรวจสอบ...' : 'ตรวจสอบอีกครั้ง'}</Text>
      </TouchableOpacity>
      <TouchableOpacity style={st.pendingOut} onPress={onLogout}>
        <Text style={st.pendingOutText}>ออกจากระบบ</Text>
      </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#eaf6ef' },
  home: { gap: 12, paddingBottom: 28 },
  top: { paddingHorizontal: 20, paddingTop: 22, paddingBottom: 48, position: 'relative', overflow: 'hidden' },
  wave: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  hello: { fontSize: 24, fontWeight: '700', color: '#0e3b2c', lineHeight: 32 },
  name: { fontSize: 24, fontWeight: '700', color: '#0e3b2c', lineHeight: 34 },
  meta: { fontSize: 13, color: '#0e3b2c', marginTop: 2 },

  cta: { marginHorizontal: 16, backgroundColor: '#0e3b2c', borderRadius: 30, paddingVertical: 18, paddingHorizontal: 20 },
  ctaTitle: { fontSize: 20, fontWeight: '700', color: '#ffffff' },
  ctaSub: { fontSize: 13, color: '#ffffff', opacity: 0.85, marginTop: 4 },
  ctaBtn: { alignSelf: 'flex-start', marginTop: 12, backgroundColor: '#54ffb1', borderRadius: 999, paddingVertical: 8, paddingHorizontal: 16 },
  ctaBtnText: { fontSize: 14, fontWeight: '700', color: '#0e3b2c' },

  errorBox: { marginHorizontal: 16, backgroundColor: '#fef2f2', borderWidth: 1, borderColor: '#fca5a5', borderRadius: 16, padding: 12 },
  errorText: { fontSize: 13, fontWeight: '700', color: '#b91c1c' },
  noticeBox: { marginHorizontal: 16, backgroundColor: '#d2f3e2', borderRadius: 16, padding: 12 },
  noticeText: { fontSize: 13, fontWeight: '700', color: '#0e3b2c' },

  statRow: { flexDirection: 'row', gap: 8, marginHorizontal: 16 },
  stat: { flex: 1, backgroundColor: '#ffffff', borderRadius: 22, paddingVertical: 12, paddingHorizontal: 8, alignItems: 'center' },
  statValue: { fontSize: 22, fontWeight: '700', color: '#0e3b2c' },
  statLabel: { fontSize: 12, color: '#1d6b4e' },

  listRow: { marginHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#ffffff', borderRadius: 24, paddingVertical: 13, paddingHorizontal: 18 },
  listTitle: { fontSize: 15, fontWeight: '700', color: '#0e3b2c' },
  listSub: { fontSize: 12.5, color: '#1d6b4e', marginTop: 2 },
  chevron: { fontSize: 22, color: '#0e3b2c', fontWeight: '700' },

  pending: { flex: 1, justifyContent: 'center', padding: 28, gap: 14 },
  pendingTitle: { fontSize: 24, fontWeight: '700', color: '#0e3b2c' },
  pendingText: { fontSize: 15, lineHeight: 23, color: '#0e3b2c' },
  pendingBtn: { minHeight: 50, borderRadius: 999, backgroundColor: '#0e3b2c', alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  pendingBtnText: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
  pendingOut: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  pendingOutText: { color: '#b91c1c', fontSize: 15, fontWeight: '700' },
});

export default withFeedback(CommitteeScreen, 'committee');
