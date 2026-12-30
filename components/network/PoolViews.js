// กองกลางของบัญชีจริง: บันทึกน้ำหนักที่สมาชิกส่งเข้ากอง และรูปใบเสร็จการขาย
import { useEffect, useState } from 'react';
import { Image, StyleSheet } from 'react-native';
import { View } from '../ui/Primitives';
import { TouchableOpacity } from '../ui/Touch';
import { Text, TextInput } from '../ui/Typography';
import { POOL_SEASON_YEAR } from '../../data/farmerNetwork';
import { listMembers, recordDelivery, voidDelivery } from '../../services/farmerNetworkService';
import { loadSaleReceipt } from '../../services/groupNetworkService';
import { formatThaiDay } from './MembershipViews';

const toNumber = (text) => {
  const value = Number(String(text).replace(/[,\s]/g, ''));
  return String(text).trim() && Number.isFinite(value) ? value : null;
};

// เจ้าหน้าที่บันทึกน้ำหนักตามใบชั่ง · ตัวเลขนี้เป็นฐานแบ่งเงินตอนขาย
export function PoolDeliveryCard({ state, user, pool, run, confirmAction }) {
  const [farmerId, setFarmerId] = useState(null);
  const [kgText, setKgText] = useState('');
  const [moistureText, setMoistureText] = useState('');
  const members = listMembers(state);
  const kg = toNumber(kgText);
  const moisture = toNumber(moistureText);
  const moistureOk = !moistureText.trim() || (moisture !== null && moisture >= 0 && moisture <= 100);
  const ready = Boolean(farmerId && kg > 0 && moistureOk);
  const deliveries = members
    .flatMap((farmer) => farmer.lots.filter((lot) => lot.crop === pool.crop && lot.season.endsWith(POOL_SEASON_YEAR)).map((lot) => ({ ...lot, farmerName: farmer.name })))
    .sort((a, b) => String(b.deliveredAt).localeCompare(String(a.deliveredAt)));

  const save = async () => {
    if (await run(() => recordDelivery(state, user, { farmerId, crop: pool.crop, kg, moisture }))) {
      setFarmerId(null);
      setKgText('');
      setMoistureText('');
    }
  };

  return (
    <View style={p.card}>
      <Text style={p.title}>⚖️ บันทึกน้ำหนักที่สมาชิกส่งเข้ากอง</Text>
      <Text style={p.note}>กรอกตามใบชั่งจริง · ใช้เป็นสัดส่วนแบ่งเงินตอนขาย{pool.crop} ปี {POOL_SEASON_YEAR}</Text>
      {members.length === 0 ? <Text style={p.note}>ยังไม่มีสมาชิกในกลุ่ม</Text> : (
        <>
          <Text style={p.label}>สมาชิกที่ส่ง</Text>
          <View style={p.chips}>
            {members.map((farmer) => (
              <TouchableOpacity
                key={farmer.id}
                style={[p.chip, farmerId === farmer.id && p.chipOn]}
                onPress={() => setFarmerId(farmer.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: farmerId === farmer.id }}
              >
                <Text style={[p.chipText, farmerId === farmer.id && p.chipTextOn]}>{farmerId === farmer.id ? '✓ ' : ''}{farmer.name}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={p.label}>น้ำหนัก (กก.)</Text>
          <TextInput style={p.input} value={kgText} onChangeText={setKgText} placeholder="น้ำหนักตามใบชั่ง เช่น 1250" placeholderTextColor="#78909c" keyboardType="numeric" />
          <Text style={p.label}>ความชื้น % (ถ้ามี)</Text>
          <TextInput style={p.input} value={moistureText} onChangeText={setMoistureText} placeholder="ความชื้น เช่น 14" placeholderTextColor="#78909c" keyboardType="numeric" />
          {!moistureOk && <Text style={p.error}>ความชื้นต้องเป็นตัวเลข 0–100</Text>}
          <TouchableOpacity style={[p.primary, !ready && p.disabled]} disabled={!ready} onPress={save}>
            <Text style={p.primaryText}>บันทึกน้ำหนักเข้ากอง</Text>
          </TouchableOpacity>
        </>
      )}
      {deliveries.length > 0 && <Text style={p.label}>รายการที่บันทึกแล้ว ({deliveries.length})</Text>}
      {deliveries.map((item) => (
        <View key={item.lot} style={p.row}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={p.rowName}>{item.farmerName}</Text>
            <Text style={p.note}>{formatThaiDay(item.deliveredAt)} · {item.kg.toLocaleString('th-TH')} กก.{item.moisture !== null ? ` · ชื้น ${item.moisture}%` : ''}</Text>
          </View>
          <TouchableOpacity
            style={p.remove}
            onPress={() => confirmAction('ลบน้ำหนักที่บันทึก', `ลบ ${item.kg.toLocaleString('th-TH')} กก. ของ ${item.farmerName} ใช่ไหม`, () => run(() => voidDelivery(state, user, item.lot)))}
          >
            <Text style={p.removeText}>ลบ</Text>
          </TouchableOpacity>
        </View>
      ))}
    </View>
  );
}

// รูปใบเสร็จ: บัญชีจริงโหลดจากฐานข้อมูลเมื่อเปิดดู
export function SaleReceipt({ sale }) {
  const [uri, setUri] = useState(sale.receipt?.uri || null);
  const [note, setNote] = useState(sale.remote ? 'กำลังโหลดใบเสร็จ...' : '');
  useEffect(() => {
    if (!sale.remote) return undefined;
    let active = true;
    loadSaleReceipt(sale.id)
      .then((image) => { if (active) { setUri(image); setNote(image ? '' : 'ไม่พบรูปใบเสร็จ'); } })
      .catch((error) => { if (active) setNote(error.message); });
    return () => { active = false; };
  }, [sale.id, sale.remote]);
  if (!uri) return note ? <Text style={p.note}>{note}</Text> : null;
  return <Image source={{ uri }} style={p.receipt} resizeMode="contain" accessibilityLabel="รูปใบเสร็จการขาย" />;
}

const p = StyleSheet.create({
  card: { backgroundColor: '#ffffff', borderRadius: 20, padding: 14, gap: 8, borderWidth: 1.5, borderColor: '#e3ebe4' },
  title: { fontSize: 17, fontWeight: '800', color: '#1d2a22' },
  note: { fontSize: 13, color: '#5b6b61', lineHeight: 19 },
  label: { fontSize: 14, fontWeight: '700', color: '#33443a', marginTop: 4 },
  error: { fontSize: 13, color: '#991b1b', fontWeight: '700' },
  input: { borderWidth: 1.5, borderColor: '#d6e2d9', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, minHeight: 48, fontSize: 16, color: '#1d2a22', backgroundColor: '#fbfdfb' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, justifyContent: 'center', borderRadius: 22, borderWidth: 1.5, borderColor: '#cfe0d3', backgroundColor: '#f6faf6', paddingHorizontal: 14 },
  chipOn: { backgroundColor: '#1f8a4c', borderColor: '#1f8a4c' },
  chipText: { fontSize: 14, fontWeight: '700', color: '#33443a' },
  chipTextOn: { color: '#ffffff' },
  primary: { backgroundColor: '#1f8a4c', borderRadius: 14, minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  primaryText: { color: '#ffffff', fontWeight: '800', fontSize: 15 },
  disabled: { opacity: 0.45 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderColor: '#eef3ef', paddingTop: 8 },
  rowName: { fontSize: 15, fontWeight: '700', color: '#1d2a22' },
  remove: { minHeight: 44, minWidth: 52, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1.5, borderColor: '#f3caca' },
  removeText: { color: '#b91c1c', fontWeight: '700', fontSize: 14 },
  receipt: { width: '100%', height: 260, borderRadius: 12, backgroundColor: '#eef3ef', marginTop: 8 },
});
