import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Image, Modal, Platform, StyleSheet } from 'react-native';
import { ActivityIndicator, ScrollView, View } from '../components/ui/Primitives';
import { TouchableOpacity } from '../components/ui/Touch';
import { Text, TextInput } from '../components/ui/Typography';
import { pickPhoto } from '../lib/pickPhoto';
import {
  createSupplyWithdrawal,
  deleteSupplyWithdrawal,
  listSupplyWithdrawals,
} from '../services/supplyWithdrawalService';
import { notify } from '../utils/notify';

const formatDateTime = (value) => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('th-TH', {
    day: 'numeric',
    month: 'short',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const confirmDelete = (onConfirm) => {
  if (Platform.OS === 'web') {
    if (window.confirm('ต้องการลบรายการเบิกสินค้านี้ใช่หรือไม่?')) onConfirm();
    return;
  }
  Alert.alert('ยืนยันการลบ', 'ต้องการลบรายการเบิกสินค้านี้ใช่หรือไม่?', [
    { text: 'ยกเลิก', style: 'cancel' },
    { text: 'ลบรายการ', style: 'destructive', onPress: onConfirm },
  ]);
};

export default function SupplyWithdrawalScreen({
  user,
  role = 'farmer',
  farmers = [],
  onClose,
}) {
  const isOfficer = role === 'officer';
  const accent = isOfficer ? '#0369a1' : '#1f8a4c';
  const bg = isOfficer ? '#eff7ff' : '#f5f8f4';
  const softBorder = isOfficer ? '#dbeafe' : '#dcebdf';

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState('');
  const [search, setSearch] = useState('');
  const [previewRow, setPreviewRow] = useState(null);

  // ฟอร์มสำหรับเจ้าหน้าที่
  const [showForm, setShowForm] = useState(false);
  const [selectedFarmerId, setSelectedFarmerId] = useState('');
  const [farmerQuery, setFarmerQuery] = useState('');
  const [itemSummary, setItemSummary] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [note, setNote] = useState('');
  const [receiptPhoto, setReceiptPhoto] = useState(null);
  const [saving, setSaving] = useState(false);

  const farmerById = useMemo(() => {
    const map = new Map();
    for (const f of farmers) {
      if (f?.id) map.set(f.id, f);
    }
    return map;
  }, [farmers]);

  const loadRows = useCallback(async () => {
    setLoading(true);
    setErrorText('');
    try {
      const data = await listSupplyWithdrawals({ user, role });
      setRows(data);
    } catch (error) {
      setErrorText(error?.message || 'โหลดรายการเบิกสินค้าไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, [user, role]);

  useEffect(() => {
    let active = true;
    listSupplyWithdrawals({ user, role })
      .then((data) => {
        if (active) {
          setRows(data);
          setErrorText('');
        }
      })
      .catch((error) => {
        if (active) setErrorText(error?.message || 'โหลดรายการเบิกสินค้าไม่สำเร็จ');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user, role]);

  const handlePickReceipt = async (camera) => {
    try {
      const picked = await pickPhoto({ camera });
      if (picked?.uri) setReceiptPhoto(picked.uri);
    } catch (error) {
      notify('เปิดรูปใบเสร็จไม่ได้', error?.message || 'กรุณาตรวจสอบสิทธิ์กล้องหรือคลังภาพ');
    }
  };

  const matchingFarmers = useMemo(() => {
    const sorted = [...farmers].sort((a, b) =>
      String(a?.id || '').localeCompare(String(b?.id || ''), undefined, {
        numeric: true,
        sensitivity: 'base',
      })
    );
    const q = farmerQuery.trim().toLowerCase();
    if (!q) return sorted.slice(0, 3);
    return sorted.filter((f) =>
      `${f.id || ''} ${f.name || ''} ${f.login || ''}`.toLowerCase().includes(q)
    );
  }, [farmers, farmerQuery]);

  const resetForm = () => {
    setSelectedFarmerId('');
    setFarmerQuery('');
    setItemSummary('');
    setTotalAmount('');
    setNote('');
    setReceiptPhoto(null);
  };

  const handleSave = async () => {
    const farmer = farmerById.get(selectedFarmerId);
    if (!selectedFarmerId) {
      notify('ข้อมูลไม่ครบ', 'กรุณาเลือกเกษตรกรที่มาเบิกสินค้า');
      return;
    }
    if (!itemSummary.trim()) {
      notify('ข้อมูลไม่ครบ', 'กรุณาระบุรายการสินค้าและจำนวนที่เบิก');
      return;
    }
    setSaving(true);
    try {
      await createSupplyWithdrawal({
        user,
        farmerId: selectedFarmerId,
        farmerName: farmer?.name || '',
        itemSummary,
        totalAmount,
        note,
        receiptPhotoUrl: receiptPhoto,
      });
      resetForm();
      setShowForm(false);
      await loadRows();
      notify('บันทึกสำเร็จ ✅', 'บันทึกการเบิกสินค้าและใบเสร็จเรียบร้อยแล้ว');
    } catch (error) {
      notify('บันทึกไม่สำเร็จ', error?.message || 'กรุณาลองใหม่อีกครั้ง');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (id) => {
    confirmDelete(async () => {
      try {
        await deleteSupplyWithdrawal({ user, id });
        setRows((prev) => prev.filter((row) => row.id !== id));
      } catch (error) {
        notify('ลบไม่สำเร็จ', error?.message || 'กรุณาลองใหม่อีกครั้ง');
      }
    });
  };

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) => {
      const farmer = farmerById.get(row.farmer_id);
      return `${row.farmer_id} ${farmer?.name || row.farmer_name || ''} ${row.item_summary || ''} ${row.note || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [rows, search, farmerById]);

  const totalSum = useMemo(
    () =>
      filteredRows.reduce(
        (sum, row) => sum + (Number.isFinite(Number(row.total_amount)) ? Number(row.total_amount) : 0),
        0
      ),
    [filteredRows]
  );

  return (
    <View style={[s.container, { backgroundColor: bg }]}>
      <View style={[s.header, { borderBottomColor: softBorder }]}>
        {onClose ? (
          <TouchableOpacity style={[s.backBtn, { backgroundColor: isOfficer ? '#e0f2fe' : '#e8f5e9' }]} onPress={onClose}>
            <Text style={[s.backBtnText, { color: accent }]}>❮ กลับ</Text>
          </TouchableOpacity>
        ) : null}
        <View style={{ flex: 1, marginLeft: onClose ? 10 : 0 }}>
          <Text style={s.headerTitle}>🧾 ระบบเบิกสินค้า</Text>
          <Text style={s.headerSub}>
            {isOfficer ? 'บันทึกใบเสร็จและดูรายการเบิกของทุกคน' : 'ประวัติการเบิกสินค้าของคุณจากวิสาหกิจ'}
          </Text>
        </View>
        {isOfficer && (
          <TouchableOpacity
            style={[s.addBtn, { backgroundColor: accent }]}
            onPress={() => setShowForm((v) => !v)}
          >
            <Text style={s.addBtnText}>{showForm ? 'ปิดฟอร์ม' : '+ บันทึกเบิก'}</Text>
          </TouchableOpacity>
        )}
      </View>

      <ScrollView contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
        {isOfficer && showForm && (
          <View style={[s.card, { borderColor: softBorder }]}>
            <Text style={s.cardTitle}>บันทึกการเบิกสินค้าวันนี้</Text>
            <Text style={s.label}>เลือกเกษตรกร *</Text>
            <TextInput
              style={s.input}
              placeholder="พิมพ์ชื่อ รหัส หรือเบอร์โทรเกษตรกร..."
              value={farmerQuery}
              onChangeText={(text) => {
                setFarmerQuery(text);
                if (selectedFarmerId) setSelectedFarmerId('');
              }}
            />
            {selectedFarmerId ? (
              <View style={s.selectedFarmerRow}>
                <Text style={[s.selectedFarmerText, { color: accent }]}>
                  ✓ เลือกแล้ว: คุณ{farmerById.get(selectedFarmerId)?.name || selectedFarmerId} ({selectedFarmerId})
                </Text>
                <TouchableOpacity onPress={() => { setSelectedFarmerId(''); setFarmerQuery(''); }}>
                  <Text style={s.clearFarmerText}>เปลี่ยน</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={s.farmerListBox}>
                {matchingFarmers.length === 0 ? (
                  <Text style={s.farmerEmptyText}>ไม่พบรายชื่อเกษตรกรที่ค้นหา</Text>
                ) : (
                  matchingFarmers.map((f) => (
                    <TouchableOpacity
                      key={f.id}
                      style={s.farmerOption}
                      onPress={() => {
                        setSelectedFarmerId(f.id);
                        setFarmerQuery(`${f.name} (${f.id})`);
                      }}
                    >
                      <Text style={s.farmerOptionText}>คุณ{f.name}</Text>
                      <Text style={s.farmerOptionSub}>{f.id}{f.login ? ` · ${f.login}` : ''}</Text>
                    </TouchableOpacity>
                  ))
                )}
              </View>
            )}

            <Text style={s.label}>รายการสินค้าและจำนวนที่เบิก *</Text>
            <TextInput
              style={s.input}
              placeholder="เช่น ปุ๋ยอินทรีย์ 5 กระสอบ, เมล็ดพันธุ์ 20 กก."
              value={itemSummary}
              onChangeText={setItemSummary}
            />

            <Text style={s.label}>ยอดเงินรวม (บาท, ถ้ามี)</Text>
            <TextInput
              style={s.input}
              placeholder="เช่น 1500"
              keyboardType="numeric"
              value={totalAmount}
              onChangeText={setTotalAmount}
            />

            <Text style={s.label}>หมายเหตุ (ถ้ามี)</Text>
            <TextInput
              style={s.input}
              placeholder="รายละเอียดเพิ่มเติม"
              value={note}
              onChangeText={setNote}
            />

            <Text style={s.label}>รูปใบเสร็จ</Text>
            <View style={s.rowGap}>
              <TouchableOpacity style={s.photoBtn} onPress={() => handlePickReceipt(true)}>
                <Text style={s.photoBtnText}>📷 ถ่ายใบเสร็จ</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.photoBtn} onPress={() => handlePickReceipt(false)}>
                <Text style={s.photoBtnText}>🖼️ เลือกรูป</Text>
              </TouchableOpacity>
            </View>
            {receiptPhoto && (
              <View style={s.previewWrap}>
                <Image source={{ uri: receiptPhoto }} style={s.previewImg} />
                <TouchableOpacity onPress={() => setReceiptPhoto(null)} style={s.removePhotoBtn}>
                  <Text style={s.removePhotoText}>ลบรูป</Text>
                </TouchableOpacity>
              </View>
            )}

            <TouchableOpacity
              style={[s.saveBtn, { backgroundColor: accent }, saving && { opacity: 0.6 }]}
              onPress={handleSave}
              disabled={saving}
            >
              <Text style={s.saveBtnText}>{saving ? 'กำลังบันทึก...' : 'บันทึกรายการเบิกสินค้า'}</Text>
            </TouchableOpacity>
          </View>
        )}

        <View style={s.statRow}>
          <View style={[s.statBox, { borderColor: softBorder }]}>
            <Text style={[s.statNum, { color: accent }]}>{filteredRows.length}</Text>
            <Text style={s.statLabel}>รายการเบิก</Text>
          </View>
          <View style={[s.statBox, { borderColor: softBorder }]}>
            <Text style={[s.statNum, { color: accent }]}>
              {totalSum.toLocaleString('th-TH', { maximumFractionDigits: 2 })}
            </Text>
            <Text style={s.statLabel}>ยอดรวม (บาท)</Text>
          </View>
        </View>

        {isOfficer && (
          <View style={s.searchBox}>
            <Text style={{ fontSize: 14, marginRight: 6 }}>🔍</Text>
            <TextInput
              style={s.searchInput}
              placeholder="ค้นหาชื่อ รหัสเกษตรกร หรือรายการสินค้า..."
              placeholderTextColor="#7b8aa0"
              value={search}
              onChangeText={setSearch}
            />
          </View>
        )}

        {loading ? (
          <View style={s.centerBox}>
            <ActivityIndicator size="small" color={accent} />
            <Text style={s.mutedText}>กำลังโหลดรายการเบิกสินค้า...</Text>
          </View>
        ) : errorText ? (
          <View style={s.errorBox}>
            <Text style={s.errorText}>{errorText}</Text>
            <TouchableOpacity onPress={loadRows} style={s.retryBtn}>
              <Text style={s.retryText}>ลองใหม่</Text>
            </TouchableOpacity>
          </View>
        ) : filteredRows.length === 0 ? (
          <View style={[s.card, { borderColor: softBorder, alignItems: 'center', paddingVertical: 28 }]}>
            <Text style={{ fontSize: 30 }}>🧾</Text>
            <Text style={s.emptyTitle}>ยังไม่มีรายการเบิกสินค้า</Text>
            <Text style={s.mutedText}>
              {isOfficer ? 'กดปุ่ม "+ บันทึกเบิก" ด้านบนเพื่อเพิ่มรายการใหม่' : 'เมื่อมีการเบิกสินค้าจากวิสาหกิจ รายการจะแสดงที่นี่'}
            </Text>
          </View>
        ) : (
          filteredRows.map((row) => {
            const farmer = farmerById.get(row.farmer_id);
            const displayFarmerName = farmer?.name || row.farmer_name || row.farmer_id;
            return (
              <View key={row.id} style={[s.card, { borderColor: softBorder }]}>
                <View style={s.rowBetween}>
                  <Text style={[s.farmerBadge, { color: accent }]}>
                    {isOfficer ? `คุณ${displayFarmerName} (${row.farmer_id})` : formatDateTime(row.withdrawn_at)}
                  </Text>
                  {row.total_amount !== null && row.total_amount !== undefined && (
                    <Text style={s.amountPill}>
                      {Number(row.total_amount).toLocaleString('th-TH', { maximumFractionDigits: 2 })} บาท
                    </Text>
                  )}
                </View>
                <Text style={s.itemText}>{row.item_summary}</Text>
                {row.note ? <Text style={s.noteText}>หมายเหตุ: {row.note}</Text> : null}
                {isOfficer && <Text style={s.dateText}>{formatDateTime(row.withdrawn_at)}</Text>}

                {row.receipt_photo_url && (
                  <TouchableOpacity onPress={() => setPreviewRow(row)} activeOpacity={0.85}>
                    <Image source={{ uri: row.receipt_photo_url }} style={s.thumb} />
                    <Text style={[s.viewHint, { color: accent }]}>แตะเพื่อดูรูปใบเสร็จขนาดเต็ม</Text>
                  </TouchableOpacity>
                )}

                {isOfficer && (
                  <TouchableOpacity style={s.deleteBtn} onPress={() => handleDelete(row.id)}>
                    <Text style={s.deleteBtnText}>🗑️ ลบรายการ</Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          })
        )}
      </ScrollView>

      <Modal visible={Boolean(previewRow)} transparent animationType="fade" onRequestClose={() => setPreviewRow(null)}>
        <View style={s.modalBg}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>{previewRow?.item_summary || 'รูปใบเสร็จ'}</Text>
            {previewRow?.receipt_photo_url && (
              <Image source={{ uri: previewRow.receipt_photo_url }} style={s.modalImg} resizeMode="contain" />
            )}
            <Text style={s.modalMeta}>{formatDateTime(previewRow?.withdrawn_at)}</Text>
            <TouchableOpacity style={[s.saveBtn, { backgroundColor: accent }]} onPress={() => setPreviewRow(null)}>
              <Text style={s.saveBtnText}>ปิด</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12, backgroundColor: '#ffffff', borderBottomWidth: 1 },
  backBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  backBtnText: { fontWeight: '700', fontSize: 13 },
  headerTitle: { fontSize: 16, fontWeight: '700', color: '#0f172a' },
  headerSub: { fontSize: 11.5, color: '#64748b', marginTop: 1 },
  addBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 },
  addBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 12.5 },
  body: { padding: 14, gap: 10, paddingBottom: 32 },
  card: { backgroundColor: '#ffffff', borderRadius: 16, padding: 14, borderWidth: 1, gap: 6 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: '#0f172a', marginBottom: 4 },
  label: { fontSize: 12, fontWeight: '600', color: '#475569', marginTop: 4 },
  input: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, color: '#0f172a', backgroundColor: '#f8fafc' },
  farmerListBox: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, backgroundColor: '#ffffff', overflow: 'hidden' },
  farmerOption: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  farmerOptionText: { fontSize: 13.5, fontWeight: '600', color: '#0f172a' },
  farmerOptionSub: { fontSize: 11.5, color: '#64748b' },
  farmerEmptyText: { fontSize: 12.5, color: '#64748b', padding: 10, textAlign: 'center' },
  selectedFarmerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#f0f9ff', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: '#bae6fd' },
  selectedFarmerText: { fontSize: 12.5, fontWeight: '700', flex: 1 },
  clearFarmerText: { fontSize: 12, fontWeight: '700', color: '#64748b', marginLeft: 8 },
  rowGap: { flexDirection: 'row', gap: 8 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  photoBtn: { flex: 1, backgroundColor: '#f1f5f9', borderRadius: 10, paddingVertical: 10, alignItems: 'center', borderWidth: 1, borderColor: '#cbd5e1' },
  photoBtnText: { fontSize: 13, fontWeight: '700', color: '#1e293b' },
  previewWrap: { marginTop: 6, gap: 6 },
  previewImg: { width: '100%', height: 180, borderRadius: 12, resizeMode: 'cover' },
  removePhotoBtn: { alignSelf: 'flex-end', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: '#fee2e2' },
  removePhotoText: { fontSize: 11.5, fontWeight: '700', color: '#b91c1c' },
  saveBtn: { borderRadius: 999, paddingVertical: 11, alignItems: 'center', marginTop: 8 },
  saveBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 14 },
  statRow: { flexDirection: 'row', gap: 8 },
  statBox: { flex: 1, backgroundColor: '#ffffff', borderRadius: 14, paddingVertical: 10, alignItems: 'center', borderWidth: 1 },
  statNum: { fontSize: 18, fontWeight: '800' },
  statLabel: { fontSize: 11.5, color: '#64748b' },
  searchBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#ffffff', borderRadius: 12, paddingHorizontal: 10, borderWidth: 1, borderColor: '#cbd5e1' },
  searchInput: { flex: 1, paddingVertical: 9, fontSize: 13.5, color: '#0f172a' },
  centerBox: { alignItems: 'center', padding: 24, gap: 8 },
  errorBox: { backgroundColor: '#fef2f2', borderRadius: 14, padding: 14, borderWidth: 1, borderColor: '#fca5a5', alignItems: 'center', gap: 8 },
  errorText: { color: '#b91c1c', fontSize: 13, textAlign: 'center' },
  retryBtn: { backgroundColor: '#b91c1c', paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999 },
  retryText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: '#0f172a', marginTop: 6 },
  mutedText: { fontSize: 12.5, color: '#64748b', textAlign: 'center' },
  farmerBadge: { fontSize: 12.5, fontWeight: '700', flex: 1 },
  amountPill: { fontSize: 11.5, fontWeight: '700', color: '#15803d', backgroundColor: '#dcfce7', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  itemText: { fontSize: 14.5, fontWeight: '700', color: '#0f172a' },
  noteText: { fontSize: 12.5, color: '#475569' },
  dateText: { fontSize: 11.5, color: '#64748b' },
  thumb: { width: '100%', height: 150, borderRadius: 12, marginTop: 4, resizeMode: 'cover' },
  viewHint: { fontSize: 11.5, fontWeight: '600', marginTop: 3 },
  deleteBtn: { alignSelf: 'flex-end', backgroundColor: '#fee2e2', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, marginTop: 4 },
  deleteBtnText: { fontSize: 11.5, fontWeight: '700', color: '#b91c1c' },
  modalBg: { flex: 1, backgroundColor: 'rgba(15,23,42,0.75)', justifyContent: 'center', alignItems: 'center', padding: 18 },
  modalCard: { width: '100%', maxWidth: 420, backgroundColor: '#ffffff', borderRadius: 20, padding: 16, gap: 8 },
  modalTitle: { fontSize: 15, fontWeight: '700', color: '#0f172a' },
  modalImg: { width: '100%', height: 320, borderRadius: 12, backgroundColor: '#f1f5f9' },
  modalMeta: { fontSize: 12, color: '#64748b', textAlign: 'center' },
});
