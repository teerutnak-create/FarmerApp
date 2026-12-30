// หน้าจอฝั่งเกษตรกรของระบบเบิกสินค้า ดีไซน์ "ผืนนาแปลงใจ"
// หัวจอเป็นทุ่งนา · ของวางบนชั้นไม้ · คำขอโตเหมือนต้นข้าว · ปุ่มสูงอย่างน้อย 48 และตัวอักษรไม่ต่ำกว่า 14
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Modal, Platform, StyleSheet, useWindowDimensions } from 'react-native';
import { ActivityIndicator, KeyboardAvoidingView, ScrollView, View } from '../ui/Primitives';
import { TouchableOpacity } from '../ui/Touch';
import { Text, TextInput } from '../ui/Typography';
import { CREDIT_KIND_LABEL, fmtBaht, fmtQty } from '../../services/supplyWithdrawalService';
import { PICKUP_OPTIONS, available, cartItems } from './FarmerSupplyViews';
import { formatDate, formatDateTime, lineQty, localDateKey } from './SupplyParts';
import { BasketArt, FarmScene, HutArt, ProductArt, RiceStage, WaveEdge, WeaveBand } from '../ui/FarmArt';

const TABS = {
  stock: { title: 'ขอเบิกของ', icon: '📦', viewBox: '60 120 430 200' },
  mine: { title: 'คำขอของฉัน', icon: '🌱', viewBox: '420 130 430 200' },
  credit: { title: 'ยอดค้าง', icon: '💰', viewBox: '250 90 430 200' },
};

const STATUS = {
  requested: { label: 'รอกรรมการตรวจ', stage: 1, color: '#6b3f00', bg: '#ffe9b0' },
  approved: { label: 'มารับของได้แล้ว', stage: 2, color: '#0f3f66', bg: '#cbe9ff' },
  handed_over: { label: 'รับของแล้ว กดยืนยัน', stage: 3, color: '#4d1f96', bg: '#e9ddff' },
  completed: { label: 'เสร็จเรียบร้อย', stage: 4, color: '#0e3b2c', bg: '#bff3d9' },
  rejected: { label: 'ไม่อนุมัติ', color: '#8f1010', bg: '#ffd9d6' },
  cancelled: { label: 'ยกเลิกแล้ว', color: '#37463e', bg: '#e3e9e5' },
  void: { label: 'สลิปถูกยกเลิก', color: '#8f1010', bg: '#ffd9d6' },
};
const STEPS = ['ส่งคำขอ', 'มารับได้', 'ยืนยัน', 'เรียบร้อย'];
const ORDER = { handed_over: 0, approved: 1 }; // เรื่องที่เกษตรกรต้องทำต่อขึ้นก่อน

export function BigButton({ label, onPress, kind = 'primary', disabled = false, style }) {
  return (
    <TouchableOpacity
      style={[s.btn, s[`btn_${kind}`], disabled && { opacity: 0.5 }, style]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
    >
      <Text style={[s.btnText, s[`btnText_${kind}`]]}>{label}</Text>
    </TouchableOpacity>
  );
}

// ───── โครงหน้าจอ ─────
export function FarmerHeader({ tab, name, onClose }) {
  const meta = TABS[tab] || TABS.stock;
  return (
    <View style={s.header}>
      <View style={s.fill}><FarmScene viewBox={meta.viewBox} buffalo={tab === 'mine' ? 556 : undefined} /></View>
      <View style={s.headerArt}>
        {tab === 'mine' ? <RiceStage stage={4} size={116} /> : tab === 'credit' ? <BasketArt size={118} /> : <HutArt size={118} />}
      </View>
      <View style={s.headerEdge}><WaveEdge /></View>
      {onClose ? (
        <TouchableOpacity style={s.back} onPress={onClose} accessibilityRole="button" accessibilityLabel="กลับหน้าหลัก">
          <Text style={s.backText}>‹ กลับ</Text>
        </TouchableOpacity>
      ) : null}
      <Text style={s.title} accessibilityRole="header">{meta.title}</Text>
      {name ? <Text style={s.subtitle} numberOfLines={1}>คุณ{name}</Text> : null}
    </View>
  );
}

export function FarmerTabBar({ tab, onChange, activeCount = 0 }) {
  return (
    <View style={s.nav} accessibilityRole="tablist">
      {Object.entries(TABS).map(([key, meta]) => {
        const on = key === tab;
        const count = key === 'mine' ? activeCount : 0;
        return (
          <TouchableOpacity
            key={key}
            style={[s.navItem, on && s.navItemOn]}
            onPress={() => onChange(key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={count ? `${meta.title} มี ${count} เรื่องที่ยังไม่เสร็จ` : meta.title}
          >
            <View>
              <Text style={s.navIcon}>{meta.icon}</Text>
              {count > 0 && <View style={s.badge}><Text style={s.badgeText}>{count}</Text></View>}
            </View>
            <Text style={s.navText}>{meta.title}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export function FarmerLoading() {
  return (
    <View style={[s.panel, s.centered]}>
      <RiceStage stage={1} size={90} />
      <ActivityIndicator size="large" color="#1d6b4e" />
      <Text style={s.big}>กำลังโหลดข้อมูล...</Text>
    </View>
  );
}

// ข้อความจากระบบที่เป็นภาษาอังกฤษล้วน (เช่น Network request failed) ไม่ช่วยเกษตรกร จึงไม่แสดง
const isThai = (message) => /[ก-๙]/.test(message || '');

export function FarmerLoadError({ message, onRetry, busy }) {
  return (
    <View style={[s.panel, s.centered]} accessibilityRole="alert">
      <RiceStage stage={2} size={100} faded />
      <Text style={s.big}>โหลดข้อมูลไม่ได้</Text>
      <Text style={[s.body, s.center]}>ตรวจสัญญาณอินเทอร์เน็ต แล้วกดลองใหม่</Text>
      {isThai(message) ? <Text style={[s.muted, s.center]}>{message}</Text> : null}
      <BigButton label={busy ? 'กำลังลองใหม่...' : 'ลองใหม่'} onPress={onRetry} disabled={busy} style={s.stretch} />
    </View>
  );
}

function Empty({ title, sub, art }) {
  return (
    <View style={[s.panel, s.centered]}>
      {art}
      <Text style={[s.big, s.center]}>{title}</Text>
      {sub ? <Text style={[s.body, s.center]}>{sub}</Text> : null}
    </View>
  );
}

// ───── เลือกของ ─────
function Stepper({ item, value, max, onChange }) {
  const n = Number(value) || 0;
  const set = (next) => onChange(String(Math.round(Math.max(0, Math.min(max, next)) * 100) / 100));
  return (
    <View style={s.stepper}>
      <TouchableOpacity style={s.stepBtn} onPress={() => set(n - 1)} accessibilityRole="button" accessibilityLabel={`ลด ${item.name}`}>
        <Text style={s.stepText}>−</Text>
      </TouchableOpacity>
      <TextInput
        style={s.stepInput}
        value={value}
        onChangeText={(t) => onChange(t.replace(/[^0-9.]/g, ''))}
        keyboardType="decimal-pad"
        placeholder="0"
        placeholderTextColor="#3d6655"
        accessibilityLabel={`จำนวน ${item.name} หน่วย${item.unit}`}
      />
      <TouchableOpacity style={[s.stepBtn, s.stepBtnAdd]} onPress={() => set(n + 1)} accessibilityRole="button" accessibilityLabel={`เพิ่ม ${item.name}`}>
        <Text style={s.stepText}>+</Text>
      </TouchableOpacity>
    </View>
  );
}

function ProductCard({ item, value, onChange }) {
  const left = available(item);
  const n = Number(value) || 0;
  return (
    <View style={[s.product, n > 0 && s.productOn]}>
      <View style={s.shelf}>
        <View style={s.shelfHalo} />
        <ProductArt item={item} size={108} faded={left === 0} />
      </View>
      <View style={s.plank} />
      <View style={s.productBody}>
        <Text style={s.productName}>{item.name}</Text>
        <Text style={s.body}><Text style={s.price}>{fmtQty(item.unit_price)}</Text> บาท/{item.unit}</Text>
        {left > 0 ? (
          <>
            <Text style={s.muted}>เหลือ {fmtQty(left)} {item.unit}</Text>
            <View style={{ flex: 1 }} />
            {n > left && <Text style={s.error}>มีให้เบิก {fmtQty(left)} {item.unit}</Text>}
            <Stepper item={item} value={value} max={left} onChange={onChange} />
          </>
        ) : (
          <Text style={s.soldOut}>ของหมด</Text>
        )}
      </View>
    </View>
  );
}

export function FarmerCatalog({ catalog, cart, setCart }) {
  const [category, setCategory] = useState('');
  const { width, fontScale } = useWindowDimensions();
  if (catalog.length === 0) {
    return <Empty art={<HutArt size={130} />} title="ยังไม่มีสินค้าในคลัง" sub="กรรมการวิสาหกิจยังไม่ได้เพิ่มสินค้าที่ให้เบิก" />;
  }
  const groups = catalog.reduce((acc, item) => {
    (acc[item.category] = acc[item.category] || []).push(item);
    return acc;
  }, {});
  const names = Object.keys(groups);
  const shown = groups[category] ? [category] : names;
  // จอแคบหรือขยายตัวอักษรของเครื่องมาก ให้เหลือคอลัมน์เดียว ปุ่มจะได้ไม่เบียด
  const columns = width < 340 || fontScale > 1.3 ? 1 : width >= 900 ? 4 : width >= 640 ? 3 : 2;
  return (
    <View style={{ gap: 12 }}>
      {names.length > 1 && (
        <View style={s.chips}>
          {['', ...names].map((name) => {
            const on = name === (groups[category] ? category : '');
            return (
              <TouchableOpacity key={name || 'all'} style={[s.chip, on && s.chipOn]} onPress={() => setCategory(name)} accessibilityRole="button" accessibilityState={{ selected: on }}>
                <Text style={[s.chipText, on && s.chipTextOn]}>{name || 'ทั้งหมด'}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}
      {catalog.some((item) => item.is_sample) && <Text style={s.sample}>ตัวเลขในคลังตอนนี้เป็นข้อมูลตัวอย่าง</Text>}
      {shown.map((name) => (
        <View key={name} style={{ gap: 8 }}>
          <Text style={s.section}>{name}</Text>
          <WeaveBand />
          <View style={s.grid}>
            {groups[name].map((item) => (
              <View key={item.id} style={[s.cell, { width: `${100 / columns}%` }]}>
                <ProductCard item={item} value={cart[item.id] || ''} onChange={(v) => setCart((prev) => ({ ...prev, [item.id]: v }))} />
              </View>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

const withItems = (cart, catalog) =>
  cartItems(cart)
    .map((line) => ({ ...line, item: catalog.find((c) => c.id === line.catalog_id) }))
    .filter((line) => line.item);
const estimate = (lines) => lines.reduce((sum, { item, qty }) => sum + item.unit_price * qty, 0);

export function CartBar({ cart, catalog, onNext }) {
  const lines = withItems(cart, catalog);
  if (lines.length === 0) return null;
  return (
    <View style={s.cart}>
      <BasketArt size={58} />
      <View style={{ flex: 1, minWidth: 0 }} accessibilityLiveRegion="polite">
        <Text style={s.cartCount}>{lines.length} รายการ</Text>
        <Text style={s.cartSum}>ประมาณ {fmtBaht(estimate(lines))}</Text>
      </View>
      <BigButton label="ต่อไป" onPress={onNext} />
    </View>
  );
}

// ───── คำขอของฉัน ─────
function GrowthTrack({ stage }) {
  return (
    <View style={s.track} accessible accessibilityLabel={`ขั้นที่ ${stage} จาก 4 ${STEPS[stage - 1]}`}>
      {STEPS.map((label, i) => {
        const current = i + 1 === stage;
        return (
          <View key={label} style={s.trackStep}>
            <RiceStage stage={i + 1} size={current ? 88 : 68} faded={i + 1 > stage} />
            <View style={[s.trackLabel, current && s.trackLabelOn]}>
              <Text style={[s.trackText, current && s.trackTextOn]}>{label}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

function RequestCard({ row, onOpen, onCancel, onConfirm }) {
  const meta = STATUS[row.status] || STATUS.completed;
  const lines = row.items || [];
  return (
    <View style={s.request}>
      {meta.stage && row.source !== 'officer_direct' ? <GrowthTrack stage={meta.stage} /> : null}
      <View style={s.requestBody}>
        <View style={s.between}>
          <View style={[s.status, { backgroundColor: meta.bg }]}><Text style={[s.statusText, { color: meta.color }]}>{meta.label}</Text></View>
          {row.total_amount !== null && row.total_amount !== undefined ? <Text style={s.amount}>{fmtBaht(row.total_amount)}</Text> : null}
        </View>
        {row.status === 'approved' && (
          <View style={s.slipBox}>
            <WeaveBand />
            <Text style={[s.body, s.center]}>บอกเลขนี้กับกรรมการตอนมารับของ</Text>
            <Text style={s.slipNo} adjustsFontSizeToFit numberOfLines={1}>{row.slip_no}</Text>
            <WeaveBand />
          </View>
        )}
        {lines.length > 0 ? lines.map((line) => (
          <View key={line.id} style={s.between}>
            <Text style={[s.body, { flex: 1 }]}>{line.item_name}</Text>
            <Text style={s.amount}>{fmtQty(lineQty(line, row.status))} {line.unit}</Text>
          </View>
        )) : <Text style={s.body}>{row.item_summary}</Text>}
        {row.status === 'rejected' && row.rejected_reason ? <Text style={s.error}>เหตุผล: {row.rejected_reason}</Text> : null}
        {row.status === 'void' && row.void_reason ? <Text style={s.error}>เหตุผลที่ยกเลิก: {row.void_reason}</Text> : null}
        {row.closed_by_officer ? <Text style={s.muted}>กรรมการปิดงานแทน</Text> : null}
        <Text style={s.muted}>
          {row.source === 'officer_walkin' ? 'เบิกหน้าวิสาหกิจ · ' : ''}
          {formatDateTime(row.requested_at || row.created_at)}
          {row.pickup_date ? ` · นัดรับ ${formatDate(row.pickup_date)}` : ''}
        </Text>
        {row.status === 'handed_over' && <BigButton label="ฉันได้รับของแล้ว" onPress={() => onConfirm(row)} />}
        {row.status === 'requested' && <BigButton label="ยกเลิกคำขอ" kind="dangerOutline" onPress={() => onCancel(row)} />}
        <View style={s.between}>
          <Text style={[s.muted, { flex: 1 }]}>{row.slip_no || row.request_no || 'บันทึกแบบเดิม'}</Text>
          <TouchableOpacity style={s.link} onPress={() => onOpen(row)} accessibilityRole="button">
            <Text style={s.linkText}>{row.slip_no ? 'ดูสลิป' : 'ดูรายละเอียด'}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

export function FarmerRequests({ rows, onOpen, onCancel, onConfirm }) {
  if (rows.length === 0) {
    return <Empty art={<RiceStage stage={1} size={110} />} title="ยังไม่มีคำขอเบิก" sub="กด “ขอเบิกของ” ด้านล่าง แล้วเลือกของที่ต้องการ" />;
  }
  const sorted = [...rows].sort((a, b) => (ORDER[a.status] ?? 2) - (ORDER[b.status] ?? 2));
  return (
    <View style={[s.narrow, { gap: 16 }]}>
      {sorted.map((row) => <RequestCard key={row.id} row={row} onOpen={onOpen} onCancel={onCancel} onConfirm={onConfirm} />)}
    </View>
  );
}

// ───── ยอดค้าง ─────
export function FarmerCredit({ ledger }) {
  const balance = ledger.reduce((sum, l) => sum + Number(l.amount || 0), 0);
  const taken = ledger.reduce((sum, l) => sum + Math.max(0, -l.amount), 0);
  const paid = ledger.reduce((sum, l) => sum + Math.max(0, l.amount), 0);
  return (
    <View style={[s.narrow, { gap: 14 }]}>
      <View style={[s.panel, s.centered]}>
        <Text style={s.body}>{balance < 0 ? 'ยอดค้างกับวิสาหกิจ' : balance > 0 ? 'ยอดเครดิตคงเหลือ' : 'ไม่มียอดค้าง'}</Text>
        <Text style={s.balance} adjustsFontSizeToFit numberOfLines={1}>{fmtBaht(Math.abs(balance))}</Text>
        {taken > 0 && (
          <>
            <View style={s.meter}><View style={[s.meterFill, { width: `${Math.min(100, (paid / taken) * 100)}%` }]} /></View>
            <Text style={s.body}>หักแล้ว {fmtQty(paid)} จาก {fmtBaht(taken)}</Text>
          </>
        )}
        <Text style={[s.muted, s.center]}>ยอดค้างหักออกเมื่อแบ่งรายได้จากการขายผลผลิตกองกลาง</Text>
      </View>
      <Text style={s.section}>รายการที่ผ่านมา</Text>
      <WeaveBand />
      <View style={s.panel}>
        {ledger.length === 0 ? <Text style={[s.body, s.center]}>ยังไม่มีรายการ</Text> : ledger.map((l, i) => (
          <View key={l.id} style={[s.between, s.ledger, i === 0 && { borderTopWidth: 0 }]}>
            <View style={{ flex: 1 }}>
              <Text style={s.itemTitle}>{CREDIT_KIND_LABEL[l.kind] || l.kind}</Text>
              <Text style={s.muted}>{formatDateTime(l.created_at)}{l.note ? ` · ${l.note}` : ''}</Text>
            </View>
            <Text style={[s.price, { color: l.amount < 0 ? '#b3261e' : '#1d6b4e' }]}>{l.amount < 0 ? '−' : '+'}{fmtQty(Math.abs(l.amount))}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

// ───── แผ่นเลื่อนจากล่าง: ตรวจก่อนส่ง · ยืนยัน · ต้นข้าวโต ─────
// ใช้ Modal ตัวเดียวแล้วเปลี่ยนเนื้อหา เพราะ iOS เปิด Modal ใหม่พร้อมกับปิดตัวเดิมไม่ได้
const dayLabel = (offset) =>
  new Date(`${localDateKey(offset)}T00:00:00`).toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'short' });

function CheckoutBody({ cart, catalog, pickup, setPickup, note, setNote }) {
  const lines = withItems(cart, catalog);
  return (
    <>
      <Text style={s.sheetTitle} accessibilityRole="header">ตรวจแล้วส่งคำขอ</Text>
      {lines.map(({ item, qty }) => (
        <View key={item.id} style={s.between}>
          <ProductArt item={item} size={48} />
          <View style={{ flex: 1 }}>
            <Text style={s.itemTitle}>{item.name}</Text>
            <Text style={s.muted}>{fmtQty(qty)} {item.unit}</Text>
            {qty > available(item) && <Text style={s.error}>มีให้เบิก {fmtQty(available(item))} {item.unit}</Text>}
          </View>
          <Text style={s.amount}>{fmtBaht(item.unit_price * qty)}</Text>
        </View>
      ))}
      <WeaveBand />
      <View style={s.between}><Text style={s.itemTitle}>รวมประมาณ</Text><Text style={s.price}>{fmtBaht(estimate(lines))}</Text></View>
      <Text style={s.label}>จะมารับของวันไหน</Text>
      <View style={s.chips}>
        {PICKUP_OPTIONS.map((o) => {
          const on = pickup === o.key;
          return (
            <TouchableOpacity key={o.key} style={[s.chip, on && s.chipOn]} onPress={() => setPickup(o.key)} accessibilityRole="radio" accessibilityState={{ checked: on }}>
              <Text style={[s.chipText, on && s.chipTextOn]}>{o.offset === null ? 'ยังไม่แน่ใจ' : o.label}</Text>
              {o.offset !== null && <Text style={[s.chipDate, on && s.chipTextOn]}>{dayLabel(o.offset)}</Text>}
            </TouchableOpacity>
          );
        })}
      </View>
      <Text style={s.label}>บอกกรรมการเพิ่มเติม (ไม่ใส่ก็ได้)</Text>
      <TextInput style={s.input} value={note} onChangeText={setNote} placeholder="เช่น ใช้กับแปลงที่ 2" placeholderTextColor="#3d6655" accessibilityLabel="บอกกรรมการเพิ่มเติม" />
      <Text style={s.muted}>กรรมการยืนยันราคาอีกครั้งตอนอนุมัติ ยอดจะบันทึกเป็นยอดค้าง หักเมื่อแบ่งรายได้จากการขายผลผลิต</Text>
    </>
  );
}

function GrowBody({ stage, title, text }) {
  const [grow] = useState(() => new Animated.Value(0));
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (!active) return;
        if (reduce) grow.setValue(1);
        else Animated.spring(grow, { toValue: 1, speed: 3, bounciness: 9, useNativeDriver: Platform.OS !== 'web' }).start();
      });
    return () => { active = false; };
  }, [grow]);
  return (
    <>
      <View style={s.growScene}>
        <View style={s.fill}><FarmScene viewBox="250 110 430 300" /></View>
        <View style={s.growHalo} />
        <Animated.View style={{ transformOrigin: 'bottom', transform: [{ scale: grow }] }}>
          <RiceStage stage={stage} size={stage === 1 ? 290 : 220} />
        </Animated.View>
      </View>
      <Text style={[s.sheetTitle, s.center]} accessibilityRole="header">{title}</Text>
      <Text style={[s.body, s.center]}>{text}</Text>
    </>
  );
}

const CONFIRM = {
  cancel: (row) => ({ title: 'ยกเลิกคำขอนี้ใช่ไหม', text: `คำขอ ${row.request_no} กรรมการจะไม่เห็นคำขอนี้อีก ส่งใหม่ได้ทุกเมื่อ`, no: 'ไม่ยกเลิก', yes: 'ใช่ ยกเลิกคำขอ', kind: 'danger' }),
  receive: (row) => ({ title: 'ได้รับของครบแล้วใช่ไหม', text: `ของตามสลิป ${row.slip_no}`, no: 'ยังไม่ครบ', yes: 'ได้รับครบแล้ว', kind: 'primary' }),
};

export function FarmerSheet({ sheet, busy, error, onClose, onSubmit, checkout }) {
  if (!sheet) return null;
  const confirm = CONFIRM[sheet.kind]?.(sheet.row);
  const lines = sheet.kind === 'checkout' ? withItems(checkout.cart, checkout.catalog) : [];
  const tooMany = lines.some(({ item, qty }) => qty > available(item));
  const close = () => { if (!busy) onClose(); };
  return (
    <Modal visible transparent animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView style={s.sheetBg} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={s.sheet}>
          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={s.sheetBody} keyboardShouldPersistTaps="handled">
            {sheet.kind === 'checkout' && <CheckoutBody {...checkout} />}
            {sheet.kind === 'grow' && <GrowBody {...sheet} />}
            {confirm && (
              <>
                <Text style={s.sheetTitle} accessibilityRole="header">{confirm.title}</Text>
                <Text style={s.body}>{confirm.text}</Text>
                {(sheet.row.items || []).map((line) => (
                  <View key={line.id} style={s.between}>
                    <Text style={[s.body, { flex: 1 }]}>{line.item_name}</Text>
                    <Text style={s.amount}>{fmtQty(lineQty(line, sheet.row.status))} {line.unit}</Text>
                  </View>
                ))}
              </>
            )}
          </ScrollView>
          <View style={s.sheetFoot}>
            {error ? <Text style={s.error} accessibilityRole="alert">{isThai(error) ? error : 'ทำรายการไม่สำเร็จ ตรวจสัญญาณอินเทอร์เน็ต แล้วลองใหม่อีกครั้ง'}</Text> : null}
            {sheet.kind === 'grow' ? (
              <BigButton label="ตกลง" onPress={close} />
            ) : (
              <View style={s.actions}>
                <BigButton label={confirm ? confirm.no : 'เลือกของเพิ่ม'} kind="outline" onPress={close} disabled={busy} style={s.grow} />
                <BigButton
                  label={busy ? 'กำลังบันทึก...' : confirm ? confirm.yes : 'ส่งคำขอเบิก'}
                  kind={confirm?.kind}
                  onPress={onSubmit}
                  disabled={busy || (sheet.kind === 'checkout' && (tooMany || lines.length === 0))}
                  style={s.grow}
                />
              </View>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const DEEP = '#0e3b2c';
const MID = '#1d6b4e';
const s = StyleSheet.create({
  fill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  center: { textAlign: 'center' },
  centered: { alignItems: 'center' },
  stretch: { alignSelf: 'stretch' },
  grow: { flexGrow: 1, flexBasis: 140 },
  narrow: { width: '100%', maxWidth: 640, alignSelf: 'center' },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },

  header: { minHeight: 186, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 40, overflow: 'hidden' },
  headerArt: { position: 'absolute', right: 14, bottom: 14 },
  headerEdge: { position: 'absolute', left: 0, right: 0, bottom: -1 },
  back: { alignSelf: 'flex-start', minHeight: 48, justifyContent: 'center', paddingHorizontal: 18, borderRadius: 999, backgroundColor: '#ffffff', marginBottom: 8 },
  backText: { fontSize: 17, fontWeight: '700', color: DEEP },
  title: { fontSize: 28, lineHeight: 38, fontWeight: '700', color: DEEP },
  subtitle: { fontSize: 16, fontWeight: '600', color: DEEP, maxWidth: '60%' },

  nav: { flexDirection: 'row', gap: 4, paddingHorizontal: 8, paddingTop: 8, paddingBottom: 10, backgroundColor: '#ffffff', borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  navItem: { flex: 1, minHeight: 66, alignItems: 'center', justifyContent: 'center', gap: 3, borderRadius: 24 },
  navItemOn: { backgroundColor: '#54ffb1' },
  navIcon: { fontSize: 23 },
  navText: { fontSize: 15, fontWeight: '600', color: DEEP, textAlign: 'center' },
  badge: { position: 'absolute', top: -5, right: -20, minWidth: 23, height: 23, paddingHorizontal: 6, borderRadius: 999, backgroundColor: '#b3261e', alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 14, lineHeight: 19, fontWeight: '700', color: '#ffffff' },

  panel: { backgroundColor: '#ffffff', borderRadius: 30, padding: 18, gap: 10 },
  big: { fontSize: 20, lineHeight: 28, fontWeight: '700', color: DEEP },
  section: { fontSize: 22, lineHeight: 30, fontWeight: '700', color: DEEP, marginTop: 4 },
  body: { fontSize: 17, lineHeight: 25, color: DEEP },
  itemTitle: { fontSize: 17, lineHeight: 25, fontWeight: '700', color: DEEP },
  label: { fontSize: 17, fontWeight: '700', color: DEEP, marginTop: 4 },
  muted: { fontSize: 15, lineHeight: 22, color: MID },
  error: { fontSize: 16, lineHeight: 23, fontWeight: '700', color: '#b3261e' },
  amount: { fontSize: 17, fontWeight: '700', color: DEEP },
  price: { fontSize: 20, fontWeight: '700', color: DEEP },
  sample: { fontSize: 15, color: '#6b3f00', backgroundColor: '#ffe9b0', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, overflow: 'hidden' },

  btn: { minHeight: 56, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  btn_primary: { backgroundColor: '#54ffb1', borderBottomWidth: 4, borderBottomColor: '#36d695' },
  btn_outline: { backgroundColor: '#ffffff', borderWidth: 2, borderColor: '#36d695' },
  btn_danger: { backgroundColor: '#b3261e' },
  btn_dangerOutline: { backgroundColor: '#ffffff', borderWidth: 2, borderColor: '#e5a19c' },
  btnText: { fontSize: 18, lineHeight: 25, fontWeight: '700', textAlign: 'center' },
  btnText_primary: { color: DEEP },
  btnText_outline: { color: DEEP },
  btnText_danger: { color: '#ffffff' },
  btnText_dangerOutline: { color: '#b3261e' },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 50, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 6, borderRadius: 999, borderWidth: 2, borderColor: '#bff3d9', backgroundColor: '#ffffff' },
  chipOn: { backgroundColor: DEEP, borderColor: DEEP },
  chipText: { fontSize: 17, fontWeight: '600', color: DEEP },
  chipTextOn: { color: '#ffffff' },
  chipDate: { fontSize: 14, color: MID },

  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6 },
  cell: { padding: 6 },
  product: { flex: 1, backgroundColor: '#ffffff', borderRadius: 28, borderBottomLeftRadius: 11, overflow: 'hidden', borderWidth: 3, borderColor: '#ffffff' },
  productOn: { borderColor: '#36d695' },
  shelf: { height: 132, alignItems: 'center', justifyContent: 'flex-end', backgroundColor: '#bff3d9' },
  shelfHalo: { position: 'absolute', top: 14, width: 108, height: 108, borderRadius: 999, backgroundColor: '#ffffff', opacity: 0.5 },
  plank: { height: 10, backgroundColor: '#c99662', borderBottomWidth: 3, borderBottomColor: '#94663a' },
  productBody: { flex: 1, padding: 8, gap: 2 },
  productName: { fontSize: 17, lineHeight: 24, fontWeight: '700', color: DEEP },
  soldOut: { alignSelf: 'flex-start', fontSize: 16, fontWeight: '700', color: '#37463e', backgroundColor: '#e3e9e5', paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999, overflow: 'hidden', marginTop: 8 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 4 },
  stepBtn: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: '#d2f3e2' },
  stepBtnAdd: { backgroundColor: '#54ffb1' },
  stepText: { fontSize: 26, lineHeight: 34, fontWeight: '700', color: DEEP },
  stepInput: { flex: 1, minWidth: 0, minHeight: 48, padding: 0, textAlign: 'center', fontSize: 21, fontWeight: '700', color: DEEP },

  cart: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 12, marginVertical: 8, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 32, borderBottomLeftRadius: 12, backgroundColor: DEEP },
  cartCount: { fontSize: 17, fontWeight: '700', color: '#f1fff7' },
  cartSum: { fontSize: 16, color: '#f1fff7' },

  request: { backgroundColor: '#ffffff', borderRadius: 30, borderBottomLeftRadius: 11, overflow: 'hidden' },
  requestBody: { padding: 16, gap: 10 },
  track: { flexDirection: 'row', alignItems: 'flex-end', paddingTop: 10, backgroundColor: '#d2f3e2' },
  trackStep: { flex: 1, alignItems: 'center' },
  trackLabel: { alignSelf: 'stretch', alignItems: 'center', paddingVertical: 5, backgroundColor: MID },
  trackLabelOn: { backgroundColor: '#54ffb1' },
  trackText: { fontSize: 15, lineHeight: 21, fontWeight: '600', color: '#f1fff7', textAlign: 'center' },
  trackTextOn: { color: DEEP, fontWeight: '700' },
  status: { flexShrink: 1, paddingHorizontal: 14, paddingVertical: 5, borderRadius: 999 },
  statusText: { fontSize: 16, lineHeight: 23, fontWeight: '700' },
  slipBox: { backgroundColor: '#d2f3e2', borderRadius: 20, paddingVertical: 8, gap: 6, overflow: 'hidden' },
  slipNo: { fontSize: 32, lineHeight: 42, fontWeight: '700', color: DEEP, textAlign: 'center', paddingHorizontal: 8 },
  link: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 6 },
  linkText: { fontSize: 17, fontWeight: '700', color: MID, textDecorationLine: 'underline' },

  balance: { fontSize: 44, lineHeight: 56, fontWeight: '700', color: DEEP },
  meter: { alignSelf: 'stretch', height: 24, borderRadius: 999, backgroundColor: '#d2f3e2', overflow: 'hidden' },
  meterFill: { height: 24, borderRadius: 999, backgroundColor: '#36d695' },
  ledger: { paddingVertical: 10, borderTopWidth: 1, borderTopColor: '#d2f3e2' },

  sheetBg: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(4,18,12,0.72)' },
  sheet: { width: '100%', maxWidth: 560, maxHeight: '92%', alignSelf: 'center', backgroundColor: '#ffffff', borderTopLeftRadius: 34, borderTopRightRadius: 34, overflow: 'hidden' },
  sheetBody: { padding: 20, gap: 12 },
  sheetFoot: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 22, gap: 8, borderTopWidth: 1, borderTopColor: '#d2f3e2' },
  sheetTitle: { fontSize: 24, lineHeight: 33, fontWeight: '700', color: DEEP },
  input: { minHeight: 54, borderWidth: 2, borderColor: '#bff3d9', borderRadius: 27, paddingHorizontal: 18, paddingVertical: 10, fontSize: 18, color: DEEP, backgroundColor: '#ffffff' },
  growHalo: { position: 'absolute', bottom: 16, width: 236, height: 236, borderRadius: 118, backgroundColor: '#ffffff' },
  growScene: { paddingBottom: 34, height: 270, marginHorizontal: -20, marginTop: -20, alignItems: 'center', justifyContent: 'flex-end', overflow: 'hidden' },
});
