// ระบบเบิกสินค้าแบบไฮบริด (เกษตรกรขอเบิก → กรรมการวิสาหกิจอนุมัติด้วยรหัสผ่าน → สลิป → ส่งมอบ → ยืนยันรับ)
// ข้อมูลและกติกาอยู่ใน services/supplyWithdrawalService.js · ชิ้นส่วนหน้าจออยู่ใน components/supply/
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Platform, StyleSheet } from 'react-native';
import { ActivityIndicator, ScrollView, View } from '../components/ui/Primitives';
import { TouchableOpacity } from '../components/ui/Touch';
import { Text, TextInput } from '../components/ui/Typography';
import { notify } from '../utils/notify';
import { syncMemberAdd, syncMemberRemove } from '../services/groupMemberService';
import {
  approveSupplyWithdrawal,
  cancelSupplyRequest,
  confirmSupplyReceipt,
  createSupplyWalkin,
  deleteLegacySupplyWithdrawal,
  handOverSupplyWithdrawal,
  isOverdue,
  loadSupplyData,
  receiveSupplyStock,
  recordMemberCredit,
  rejectSupplyRequest,
  subscribeSupplyChanges,
  submitSupplyRequest,
  upsertSupplyCatalogItem,
  voidSupplyWithdrawal,
} from '../services/supplyWithdrawalService';
import { ActionButton, EmptyBox, PromptModal, SlipModal, WithdrawalCard } from '../components/supply/SupplyParts';
import { CreditLedger, MyRequestsView, RequestView, cartItems, pickupDateFor } from '../components/supply/FarmerSupplyViews';
import {
  CatalogItemModal,
  CreditAdminView,
  HandOverModal,
  MembersAdminView,
  ReviewModal,
  StockAdminView,
  WalkinModal,
} from '../components/supply/OfficerSupplyViews';

const confirmAction = (title, message, onConfirm) => {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: 'ยกเลิก', style: 'cancel' },
    { text: 'ยืนยัน', onPress: onConfirm },
  ]);
};

const EMPTY = { withdrawals: [], catalog: [], ledger: [], members: [], isDemo: false };

export default function SupplyWithdrawalScreen({ user, role = 'farmer', farmers = [], initialTab, onClose }) {
  const isManager = role === 'committee'; // กรรมการวิสาหกิจ = ผู้ดูแลระบบเบิก
  const accent = isManager ? '#0369a1' : '#1f8a4c';
  const bg = isManager ? '#eff7ff' : '#f5f8f4';

  const [data, setData] = useState(EMPTY);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState('');
  const [tab, setTab] = useState(initialTab || (isManager ? 'inbox' : 'stock'));
  const [search, setSearch] = useState('');

  // ฝั่งเกษตรกร: ตะกร้าขอเบิก
  const [cart, setCart] = useState({});
  const [pickup, setPickup] = useState('none');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // หน้าต่างย่อย
  const [slipRow, setSlipRow] = useState(null);
  const [reviewRow, setReviewRow] = useState(null);
  const [handRow, setHandRow] = useState(null);
  const [walkinOpen, setWalkinOpen] = useState(false);
  const [itemEdit, setItemEdit] = useState(undefined); // undefined = ปิด · null = เพิ่มใหม่ · object = แก้
  const [prompt, setPrompt] = useState(null);

  const farmerById = useMemo(() => new Map(farmers.filter((f) => f?.id).map((f) => [f.id, f])), [farmers]);
  const nameOf = useCallback(
    (farmerId, row) =>
      farmerById.get(farmerId)?.name || row?.farmer_name || (farmerId === user?.id ? user?.name : '') || 'ไม่ทราบชื่อ',
    [farmerById, user]
  );

  const reload = useCallback(async () => {
    try {
      const next = await loadSupplyData({ user, role });
      setData(next);
      setErrorText('');
      return next;
    } catch (error) {
      setErrorText(error?.message || 'โหลดข้อมูลการเบิกสินค้าไม่สำเร็จ');
      return null;
    } finally {
      setLoading(false);
    }
  }, [user, role]);

  useEffect(() => {
    let active = true;
    loadSupplyData({ user, role })
      .then((next) => {
        if (active) {
          setData(next);
          setErrorText('');
        }
      })
      .catch((error) => {
        if (active) setErrorText(error?.message || 'โหลดข้อมูลการเบิกสินค้าไม่สำเร็จ');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    // Realtime: คำขอใหม่หรือคลังเปลี่ยนจากเครื่องอื่น → โหลดใหม่
    const unsubscribe = subscribeSupplyChanges(user, () => {
      if (active) reload();
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [user, role, reload]);

  // เรียกคำสั่ง แล้วโหลดข้อมูลใหม่ · คืน true เมื่อสำเร็จ (หน้าต่างย่อยจะได้ปิด)
  const act = async (fn, successTitle, successMessage) => {
    try {
      const result = await fn();
      await reload();
      if (successTitle) notify(successTitle, typeof successMessage === 'function' ? successMessage(result) : successMessage);
      return true;
    } catch (error) {
      notify('ทำรายการไม่สำเร็จ', error?.message || 'กรุณาลองใหม่อีกครั้ง');
      return false;
    }
  };

  const memberIds = useMemo(() => new Set((data.members || []).map((m) => m.farmer_id)), [data.members]);
  const isMemberId = (id) => memberIds.has(id);
  const amMember = isMemberId(user?.id);
  const rows = data.withdrawals;
  const inbox = rows.filter((r) => r.status === 'requested' && isMemberId(r.farmer_id));
  const pickupRows = rows.filter((r) => r.status === 'approved' || r.status === 'handed_over');
  const overdueCount = rows.filter((r) => isOverdue(r)).length;
  const activeMine = rows.filter((r) => ['requested', 'approved', 'handed_over'].includes(r.status)).length;
  const myBalance = data.ledger.reduce((sum, l) => sum + Number(l.amount || 0), 0);

  const tabs = isManager
    ? [
        { key: 'inbox', label: 'คำขอใหม่', count: inbox.length },
        { key: 'pickup', label: 'รอรับของ', count: pickupRows.length, alert: overdueCount > 0 },
        { key: 'all', label: 'ทั้งหมด' },
        { key: 'stock', label: 'คลัง' },
        { key: 'credit', label: 'ยอดค้าง' },
        { key: 'members', label: 'สมาชิก' },
      ]
    : [
        { key: 'stock', label: 'คลังวิสาหกิจ' },
        { key: 'mine', label: 'คำขอของฉัน', count: activeMine },
        { key: 'credit', label: 'ยอดค้าง', badge: myBalance < 0 ? '!' : '' },
      ];

  const searchedRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      `${r.slip_no || ''} ${r.request_no || ''} ${nameOf(r.farmer_id, r)} ${r.item_summary || ''} ${r.note || ''}`.toLowerCase().includes(q)
    );
  }, [rows, search, nameOf]);

  // ───── ฝั่งเกษตรกร ─────
  const handleSubmitRequest = async () => {
    const items = cartItems(cart);
    if (items.length === 0) return;
    setSubmitting(true);
    const ok = await act(
      () => submitSupplyRequest(user, { items, pickupDate: pickupDateFor(pickup), note }),
      'ส่งคำขอแล้ว ✅',
      'รอกรรมการวิสาหกิจตรวจและอนุมัติ เมื่ออนุมัติแล้วจะได้เลขสลิปสำหรับไปรับของ'
    );
    setSubmitting(false);
    if (ok) {
      setCart({});
      setNote('');
      setPickup('none');
      setTab('mine');
    }
  };

  const handleCancel = (row) =>
    confirmAction('ยกเลิกคำขอ', `ยกเลิกคำขอ ${row.request_no} ใช่หรือไม่?`, () =>
      act(() => cancelSupplyRequest(user, row.id), 'ยกเลิกคำขอแล้ว')
    );

  const handleConfirm = (row) =>
    confirmAction('ยืนยันรับของ', `ได้รับของตามสลิป ${row.slip_no} ครบแล้วใช่หรือไม่?`, () =>
      act(() => confirmSupplyReceipt(user, row.id), 'ยืนยันรับของแล้ว ✅', 'สลิปนี้เสร็จสิ้นและถูกล็อกแล้ว')
    );

  // ───── ฝั่งกรรมการวิสาหกิจ ─────
  const handleApprove = async (payload) => {
    const ok = await act(
      () => approveSupplyWithdrawal(user, { id: reviewRow.id, ...payload }),
      'อนุมัติแล้ว ✅',
      (slip) => `ออกสลิป ${slip} แล้ว เกษตรกรจะเห็นว่ามารับของได้`
    );
    if (ok) setReviewRow(null);
  };

  const handleReject = async (reason) => {
    const ok = await act(() => rejectSupplyRequest(user, { id: reviewRow.id, reason }), 'บันทึกว่าไม่อนุมัติแล้ว');
    if (ok) setReviewRow(null);
  };

  const handleHandOver = async (payload) => {
    const ok = await act(
      () => handOverSupplyWithdrawal(user, { id: handRow.id, ...payload }),
      'ส่งมอบแล้ว ✅',
      payload.closeForFarmer ? 'ปิดงานแทนเกษตรกรเรียบร้อย' : 'รอเกษตรกรกดยืนยันรับของในแอป'
    );
    if (ok) setHandRow(null);
  };

  const handleVoid = (row) =>
    setPrompt({
      id: `void-${row.id}`,
      title: `ยกเลิกสลิป ${row.slip_no}`,
      message: 'สลิปจะไม่ถูกลบ ระบบคืนของเข้าคลังและคืนยอดค้างให้อัตโนมัติ',
      placeholder: 'เหตุผลที่ยกเลิก *',
      confirmLabel: 'ยืนยันยกเลิกสลิป',
      color: '#b91c1c',
      onSubmit: (reason) => {
        if (!reason.trim()) {
          notify('กรุณาใส่เหตุผล');
          return false;
        }
        return act(() => voidSupplyWithdrawal(user, { id: row.id, reason }), 'ยกเลิกสลิปแล้ว');
      },
    });

  const handleLegacyDelete = (row) =>
    confirmAction('ลบรายการแบบเดิม', 'ต้องการลบรายการเบิกที่บันทึกแบบเดิมนี้ใช่หรือไม่?', () =>
      act(() => deleteLegacySupplyWithdrawal(user, row.id), 'ลบรายการแล้ว')
    );

  const handleWalkin = async ({ farmer, items, note: walkinNote }) => {
    try {
      const id = await createSupplyWalkin(user, { farmerId: farmer.id, farmerName: farmer.name, items, note: walkinNote });
      const next = await reload();
      setWalkinOpen(false);
      const row = next?.withdrawals.find((r) => r.id === id);
      if (row) setReviewRow(row);
    } catch (error) {
      notify('สร้างรายการไม่สำเร็จ', error?.message || 'กรุณาลองใหม่อีกครั้ง');
    }
  };

  const handleReceive = (item) =>
    setPrompt({
      id: `recv-${item.id}`,
      title: `รับ ${item.name} เข้าคลัง`,
      message: `คงเหลือตอนนี้ ${item.stock_qty} ${item.unit}`,
      placeholder: `จำนวน (${item.unit})`,
      numeric: true,
      confirmLabel: 'รับเข้าคลัง',
      color: accent,
      onSubmit: (qty) => act(() => receiveSupplyStock(user, { catalogId: item.id, qty, note: 'รับของเข้าคลัง' }), 'รับของเข้าคลังแล้ว'),
    });

  const handleSaveItem = async (payload) => {
    const ok = await act(() => upsertSupplyCatalogItem(user, payload), 'บันทึกสินค้าแล้ว');
    if (ok) setItemEdit(undefined);
  };

  const CREDIT_PROMPT = {
    sale_deduction: { title: 'หักจากส่วนแบ่งการขาย', message: 'ใส่ยอดที่หักออกจากส่วนแบ่งรายได้รอบนี้' },
    cash_repayment: { title: 'รับเงินสดคืน', message: 'ใส่ยอดเงินสดที่สมาชิกนำมาจ่าย' },
    adjustment: { title: 'ปรับยอด', message: 'ใส่ยอดบวกเพื่อลดยอดค้าง หรือติดลบ (เช่น -50) เพื่อเพิ่มยอดค้าง' },
  };
  const handleRecordCredit = (farmerId, kind, balance) =>
    setPrompt({
      id: `credit-${farmerId}-${kind}`,
      title: `${CREDIT_PROMPT[kind].title} · คุณ${nameOf(farmerId)}`,
      message: CREDIT_PROMPT[kind].message,
      initial: kind !== 'adjustment' && balance < 0 ? String(-balance) : '',
      placeholder: 'จำนวนเงิน (บาท)',
      numeric: kind !== 'adjustment',
      confirmLabel: 'บันทึก',
      color: accent,
      onSubmit: (amount) => act(() => recordMemberCredit(user, { farmerId, amount, kind, note: CREDIT_PROMPT[kind].title }), 'บันทึกยอดแล้ว'),
    });

  const handleAddMember = (farmer) =>
    setPrompt({
      id: `member-add-${farmer.id}`,
      title: `เพิ่มคุณ${farmer.name} เป็นสมาชิก`,
      message: 'ใส่รหัสสมาชิก (ถ้ามี) เช่น 01-05 · เว้นว่างได้',
      placeholder: 'รหัสสมาชิก',
      confirmLabel: 'เพิ่มเป็นสมาชิก',
      color: accent,
      onSubmit: (code) => act(() => syncMemberAdd(user, farmer.id, { memberCode: code.trim() || null }), 'เพิ่มสมาชิกแล้ว ✅'),
    });

  const handleRemoveMember = (farmer) =>
    setPrompt({
      id: `member-remove-${farmer.id}`,
      title: `นำคุณ${farmer.name} ออกจากสมาชิก`,
      message: 'นำออกแล้วจะขอเบิกสินค้าไม่ได้ ยอดค้างเดิมยังอยู่ (เก็บประวัติไว้ ไม่ลบ)',
      placeholder: 'เหตุผล',
      confirmLabel: 'นำออก',
      color: '#b91c1c',
      onSubmit: (reason) => act(() => syncMemberRemove(user, farmer.id, reason), 'นำออกจากสมาชิกแล้ว'),
    });

  // ───── เนื้อหาตามแท็บ ─────
  const renderManagerRows = (list, emptyTitle, emptySub) =>
    list.length === 0 ? (
      <EmptyBox title={emptyTitle} sub={emptySub} />
    ) : (
      list.map((row) => (
        <WithdrawalCard key={row.id} row={row} farmerName={nameOf(row.farmer_id, row)} accent={accent} onOpen={() => setSlipRow(row)}>
          {row.status === 'requested' && <ActionButton label="ตรวจคำขอ ›" color={accent} onPress={() => setReviewRow(row)} />}
          {row.status === 'approved' && <ActionButton label="ส่งมอบของ ›" color={accent} onPress={() => setHandRow(row)} />}
          {row.status === 'handed_over' && <Text style={st.waitText}>รอเกษตรกรกดยืนยันรับของ</Text>}
          {['approved', 'handed_over', 'completed'].includes(row.status) && row.source !== 'officer_direct' && (
            <ActionButton label="ยกเลิกสลิป" outline color="#b91c1c" onPress={() => handleVoid(row)} />
          )}
          {row.source === 'officer_direct' && (
            <ActionButton label="🗑️ ลบ (แบบเดิม)" outline color="#b91c1c" onPress={() => handleLegacyDelete(row)} />
          )}
        </WithdrawalCard>
      ))
    );

  const renderBody = () => {
    if (loading) {
      return (
        <View style={st.center}>
          <ActivityIndicator size="small" color={accent} />
          <Text style={st.muted}>กำลังโหลดข้อมูลการเบิกสินค้า...</Text>
        </View>
      );
    }
    if (errorText) {
      return (
        <View style={st.errorBox}>
          <Text style={st.errorText}>{errorText}</Text>
          <ActionButton label="ลองใหม่" color="#b91c1c" onPress={reload} />
        </View>
      );
    }
    if (!isManager) {
      if (tab === 'stock') {
        return (
          <RequestView
            catalog={data.catalog}
            cart={cart}
            setCart={setCart}
            pickup={pickup}
            setPickup={setPickup}
            note={note}
            setNote={setNote}
            onSubmit={handleSubmitRequest}
            busy={submitting}
            accent={accent}
          />
        );
      }
      if (tab === 'mine') {
        return <MyRequestsView rows={rows} accent={accent} onOpen={setSlipRow} onCancel={handleCancel} onConfirm={handleConfirm} />;
      }
      return <CreditLedger ledger={data.ledger} accent={accent} />;
    }
    if (tab === 'inbox') return renderManagerRows(inbox, 'ไม่มีคำขอที่รอตรวจ', 'คำขอใหม่จากเกษตรกรจะขึ้นที่นี่ทันที');
    if (tab === 'pickup') {
      const sorted = [...pickupRows].sort((a, b) => Number(isOverdue(b)) - Number(isOverdue(a)));
      return renderManagerRows(sorted, 'ไม่มีสลิปที่รอรับของ');
    }
    if (tab === 'all') {
      return (
        <>
          <View style={st.searchBox}>
            <Text style={{ fontSize: 14, marginRight: 6 }}>🔍</Text>
            <TextInput
              style={st.searchInput}
              placeholder="ค้นหาเลขสลิป ชื่อเกษตรกร หรือสินค้า..."
              value={search}
              onChangeText={setSearch}
            />
          </View>
          {renderManagerRows(searchedRows, 'ยังไม่มีรายการเบิกสินค้า')}
        </>
      );
    }
    if (tab === 'stock') {
      return <StockAdminView catalog={data.catalog} accent={accent} onReceive={handleReceive} onEditItem={(item) => setItemEdit(item)} />;
    }
    if (tab === 'members') {
      return (
        <MembersAdminView
          farmers={farmers}
          members={data.members || []}
          accent={accent}
          isDemo={data.isDemo}
          onAdd={handleAddMember}
          onRemove={handleRemoveMember}
        />
      );
    }
    return <CreditAdminView ledger={data.ledger} farmerName={(id) => nameOf(id)} accent={accent} onRecord={handleRecordCredit} />;
  };

  // เกษตรกรที่ไม่ใช่สมาชิก: ไม่แสดงอะไรของระบบเบิกเลย และปิดหน้านี้ทันที
  const blocked = !isManager && !loading && !amMember;
  useEffect(() => {
    if (blocked && onClose) onClose();
  }, [blocked, onClose]);
  if (!isManager && (loading || !amMember)) {
    return <View style={[st.container, { backgroundColor: bg }]} />;
  }

  return (
    <View style={[st.container, { backgroundColor: bg }]}>
      <View style={st.header}>
        {onClose ? (
          <TouchableOpacity style={[st.backBtn, { backgroundColor: isManager ? '#e0f2fe' : '#e8f5e9' }]} onPress={onClose}>
            <Text style={[st.backText, { color: accent }]}>❮ กลับ</Text>
          </TouchableOpacity>
        ) : null}
        <View style={{ flex: 1, marginLeft: onClose ? 10 : 0 }}>
          <Text style={st.title}>🧾 ระบบเบิกสินค้า</Text>
          <Text style={st.sub}>
            {isManager ? 'ตรวจคำขอ · ออกสลิป · ส่งมอบ · คลังและยอดค้าง' : 'ดูของในคลัง · ขอเบิก · สลิปและยอดค้างของฉัน'}
          </Text>
        </View>
        {isManager && (
          <TouchableOpacity style={[st.addBtn, { backgroundColor: accent }]} onPress={() => setWalkinOpen(true)}>
            <Text style={st.addText}>＋ เบิกหน้าร้าน</Text>
          </TouchableOpacity>
        )}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={st.tabsScroll} contentContainerStyle={st.tabs}>
        {tabs.map((t) => {
          const on = tab === t.key;
          return (
            <TouchableOpacity key={t.key} style={[st.tab, on && { backgroundColor: accent, borderColor: accent }]} onPress={() => setTab(t.key)}>
              <Text style={[st.tabText, on && { color: '#ffffff' }]}>
                {t.label}
                {t.count ? ` (${t.count})` : ''}
                {t.alert || t.badge ? ' ⚠️' : ''}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <ScrollView contentContainerStyle={st.body} showsVerticalScrollIndicator={false}>
        {data.isDemo && <Text style={st.demoNote}>บัญชีทดลอง: ข้อมูลการเบิกเก็บในเครื่องนี้เท่านั้น</Text>}
        {isManager && overdueCount > 0 && tab !== 'pickup' && (
          <TouchableOpacity style={st.overdueBox} onPress={() => setTab('pickup')}>
            <Text style={st.overdueText}>⏰ มีสลิป {overdueCount} ใบที่เลยวันนัดรับเกิน 7 วัน · แตะเพื่อดู</Text>
          </TouchableOpacity>
        )}
        {renderBody()}
      </ScrollView>

      {slipRow && (
        <SlipModal row={slipRow} farmerName={nameOf(slipRow.farmer_id, slipRow)} accent={accent} onClose={() => setSlipRow(null)} />
      )}
      {reviewRow && (
        <ReviewModal
          key={reviewRow.id}
          row={reviewRow}
          farmerName={nameOf(reviewRow.farmer_id, reviewRow)}
          catalog={data.catalog}
          accent={accent}
          isDemo={data.isDemo}
          isMember={isMemberId(reviewRow.farmer_id)}
          onClose={() => setReviewRow(null)}
          onApprove={handleApprove}
          onReject={handleReject}
        />
      )}
      {handRow && (
        <HandOverModal
          key={handRow.id}
          row={handRow}
          farmerName={nameOf(handRow.farmer_id, handRow)}
          accent={accent}
          onClose={() => setHandRow(null)}
          onHandOver={handleHandOver}
        />
      )}
      {walkinOpen && (
        <WalkinModal farmers={farmers.filter((f) => isMemberId(f.id))} catalog={data.catalog} accent={accent} onClose={() => setWalkinOpen(false)} onCreate={handleWalkin} />
      )}
      {itemEdit !== undefined && (
        <CatalogItemModal key={itemEdit?.id || 'new'} item={itemEdit} accent={accent} onClose={() => setItemEdit(undefined)} onSave={handleSaveItem} />
      )}
      {prompt && <PromptModal key={prompt.id} prompt={prompt} onClose={() => setPrompt(null)} />}
    </View>
  );
}

const st = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12, backgroundColor: '#ffffff', borderBottomWidth: 1, borderBottomColor: '#e2e8f0' },
  backBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  backText: { fontWeight: '700', fontSize: 13 },
  title: { fontSize: 16, fontWeight: '700', color: '#0f172a' },
  sub: { fontSize: 11.5, color: '#64748b', marginTop: 1 },
  addBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 },
  addText: { color: '#ffffff', fontWeight: '700', fontSize: 12.5 },
  tabsScroll: { flexGrow: 0, flexShrink: 0, backgroundColor: '#ffffff' },
  tabs: { paddingHorizontal: 12, paddingVertical: 8, gap: 6 },
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#ffffff' },
  tabText: { fontSize: 13, fontWeight: '700', color: '#334155' },
  body: { padding: 14, gap: 10, paddingBottom: 40 },
  demoNote: { fontSize: 12, color: '#475569', backgroundColor: '#f1f5f9', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, overflow: 'hidden' },
  overdueBox: { backgroundColor: '#fef2f2', borderRadius: 12, padding: 10, borderWidth: 1, borderColor: '#fca5a5' },
  overdueText: { color: '#b91c1c', fontSize: 12.5, fontWeight: '700' },
  center: { alignItems: 'center', padding: 24, gap: 8 },
  muted: { fontSize: 12.5, color: '#64748b', textAlign: 'center' },
  errorBox: { backgroundColor: '#fef2f2', borderRadius: 14, padding: 14, borderWidth: 1, borderColor: '#fca5a5', alignItems: 'center', gap: 8 },
  errorText: { color: '#b91c1c', fontSize: 13, textAlign: 'center' },
  searchBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#ffffff', borderRadius: 12, paddingHorizontal: 10, borderWidth: 1, borderColor: '#cbd5e1' },
  searchInput: { flex: 1, paddingVertical: 9, fontSize: 16, color: '#0f172a' },
  waitText: { fontSize: 12.5, fontWeight: '700', color: '#6d28d9', alignSelf: 'center', flex: 1 },
});
