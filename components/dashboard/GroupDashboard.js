// แดชบอร์ดกลุ่มแบบกราฟ (หน้า "ภาพรวมกลุ่ม" ฝั่งเกษตรกร)
// - ตัวเลขกลุ่ม สถานะสมาชิก และกองกลาง: คำนวณจากระบบเครือข่าย (บัญชีจริง = ฐานข้อมูล · บัญชีทดลอง = ข้อมูลตัวอย่างในเครื่อง)
// - ราคา/อากาศ: ใช้ข้อมูลจริงเมื่อเชื่อมต่อได้ ถ้าไม่ได้แสดงข้อมูลสาธิตและบอกไว้ในหัวการ์ด
// สีชุดสถานะผ่านตัวตรวจสี (ตาบอดสี/คอนทราสต์) ทั้งโหมดสว่างและมืด · สีเทาใช้กับกลุ่มที่ยังไม่เข้าระยะอินทรีย์
import { useState } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Circle, G, Line, Rect } from 'react-native-svg';
import { View } from '../ui/Primitives';
import { TouchableOpacity } from '../ui/Touch';
import { Text } from '../ui/Typography';
import { useThemeMode } from '../ui/theme';
import useOfficialDashboardData from '../../hooks/useOfficialDashboardData';
import { POOLS, POOL_SEASON_YEAR } from '../../data/farmerNetwork';
import { listMembers, summarizeGroup, summarizePool } from '../../services/farmerNetworkService';

const PALETTE = {
  light: { organic: '#22a06b', conversion: '#257de0', general: '#9aa5b1', waiting: '#cfd6dd', track: '#e6efe9', ink: '#0e3b2c', muted: '#5f6f66', bar: '#1d6b4e', surface: '#ffffff' },
  dark: { organic: '#36d695', conversion: '#338ced', general: '#6b7a89', waiting: '#3c4a57', track: '#23382d', ink: '#e6f4ec', muted: '#9fb5a8', bar: '#36d695', surface: '#16291f' },
};

const STAGES = ['เตรียมดิน', 'หว่าน', 'บำรุง', 'เก็บเกี่ยว'];
const CURRENT_STAGE = 2; // ข้อมูลสาธิต: ช่วงบำรุงต้นข้าว
const DEMO_RECORDED = { done: 18, total: 24 };
const DEMO_COST_PER_RAI = 1250;
const DEMO_PRICES = [
  { label: 'ข้าวเปลือกแห้ง (ชื้น ≤15%)', value: 15200 },
  { label: 'ข้าวเปลือกเกี่ยวสด (ชื้น 25%)', value: 12800 },
];
const DEMO_FORECASTS = [
  { date: 'พฤ.', max: 31, min: 22, rain: 10 },
  { date: 'ศ.', max: 30, min: 22, rain: 35 },
  { date: 'ส.', max: 29, min: 21, rain: 60 },
];

const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const fmt = (value, digits = 0) => Number(value).toLocaleString('th-TH', { maximumFractionDigits: digits });
const shortDate = (value) => {
  const m = /^(\d{1,2})\/(\d{1,2})\/\d{4}$/.exec(String(value || ''));
  if (m) return `${Number(m[1])} ${TH_MONTHS[Number(m[2]) - 1] || ''}`;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : `${date.getDate()} ${TH_MONTHS[date.getMonth()]}`;
};

function Card({ title, tag, children }) {
  return (
    <View style={d.card}>
      <View style={d.cardHead}>
        <Text style={d.cardTitle}>{title}</Text>
        {tag ? <Text style={d.tag}>{tag}</Text> : null}
      </View>
      {children}
    </View>
  );
}

// โดนัทสัดส่วน · เว้นช่อง 2px ระหว่างส่วน · ตัวเลขรวมอยู่ตรงกลาง
function Donut({ parts, size = 132, stroke = 18, track, centerTop, centerBottom }) {
  const radius = (size - stroke) / 2;
  const circ = 2 * Math.PI * radius;
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  const visible = parts.filter((part) => part.value > 0);
  const gap = visible.length > 1 ? 2 : 0;
  let offset = 0;
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={radius} stroke={track} strokeWidth={stroke} fill="none" />
        <G transform={`rotate(-90 ${size / 2} ${size / 2})`}>
          {total > 0 &&
            visible.map((part) => {
              const len = (part.value / total) * circ;
              const dash = Math.max(len - gap, 0.01);
              const el = (
                <Circle
                  key={part.key}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  stroke={part.color}
                  strokeWidth={stroke}
                  fill="none"
                  strokeDasharray={`${dash} ${circ - dash}`}
                  strokeDashoffset={-offset}
                />
              );
              offset += len;
              return el;
            })}
        </G>
      </Svg>
      <View style={[StyleSheet.absoluteFill, d.donutCenter]}>
        <Text style={d.donutNum}>{centerTop}</Text>
        <Text style={d.donutSub}>{centerBottom}</Text>
      </View>
    </View>
  );
}

// แถบความคืบหน้าแบบแบ่งส่วน (เว้นช่อง 2px) · วาดด้วย SVG เพื่อให้สีตรงกับคำอธิบายสีเสมอ
function SegmentBar({ segments, max, track, height = 14 }) {
  const [width, setWidth] = useState(0);
  const shown = segments.filter((segment) => segment.value > 0);
  // ตำแหน่งเริ่มของแต่ละส่วน (คำนวณก่อน ไม่แก้ตัวแปรระหว่างวาด)
  const placed = shown.reduce((list, segment) => {
    const prev = list[list.length - 1];
    const x = prev ? prev.x + prev.w + 2 : 0;
    return [...list, { ...segment, x, w: Math.max((segment.value / max) * width, 6) }];
  }, []);
  return (
    <View style={{ height }} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {width > 0 && (
        <Svg width={width} height={height}>
          <Rect x={0} y={0} width={width} height={height} rx={4} fill={track} />
          {placed.map((segment) => (
            <Rect key={segment.key} x={segment.x} y={0} width={Math.max(Math.min(segment.w, width - segment.x), 0)} height={height} rx={4} fill={segment.color} />
          ))}
        </Svg>
      )}
    </View>
  );
}

function Swatch({ color }) {
  return (
    <Svg width={12} height={12}>
      <Rect x={0} y={0} width={12} height={12} rx={3} fill={color} />
    </Svg>
  );
}

function Legend({ items }) {
  return (
    <View style={d.legend}>
      {items.map((item) => (
        <View key={item.key} style={d.legendItem}>
          <Swatch color={item.color} />
          <Text style={d.legendText}>
            {item.label}
            {item.value !== undefined ? <Text style={d.legendValue}> {item.value}</Text> : null}
          </Text>
        </View>
      ))}
    </View>
  );
}

export default function GroupDashboard({ netState: loaded, onAskAI }) {
  // บัญชีจริงที่ยังไม่อยู่ในกลุ่มไม่มีสิทธิ์เห็นตัวเลขกลุ่ม แสดงเป็นขีด ไม่ใช่ศูนย์
  const netState = loaded?.db && !loaded.memberIds.length ? null : loaded;
  const dark = useThemeMode() === 'dark';
  const c = dark ? PALETTE.dark : PALETTE.light;
  const data = useOfficialDashboardData();
  const livePrice = data?.priceStatus === 'live' ? data.prices?.[0] : null;
  const liveForecasts = data?.weatherStatus === 'live' ? data.weather?.forecasts || [] : [];

  const group = netState ? summarizeGroup(netState) : null;
  const members = netState ? listMembers(netState) : [];
  const generalCount = members.filter((farmer) => farmer.status === 'C').length;
  const statusParts = group
    ? [
        { key: 'O', label: 'อินทรีย์ (O)', value: group.organicCount, color: c.organic },
        { key: 'T', label: 'ปรับเปลี่ยน (T1–T3)', value: group.conversionCount, color: c.conversion },
        { key: 'C', label: 'ทั่วไป (C)', value: generalCount, color: c.general },
        { key: 'W', label: 'รอพิจารณาสถานะ', value: group.awaitingStatus, color: c.waiting },
      ]
    : [];
  const pools = netState ? POOLS.map((pool) => ({ pool, summary: summarizePool(netState, pool) })) : [];
  const pooledTons = pools.reduce((sum, item) => sum + item.summary.totalKg, 0) / 1000;
  const recordedPct = Math.round((DEMO_RECORDED.done / DEMO_RECORDED.total) * 100);

  const forecasts = liveForecasts.length
    ? liveForecasts.slice(0, 3).map((item) => ({
        date: shortDate(item.date),
        max: item.maximumTemperature,
        min: item.minimumTemperature,
        rain: item.rainProbability,
      }))
    : DEMO_FORECASTS;
  const temps = forecasts.flatMap((item) => [item.max, item.min]).filter((value) => Number.isFinite(value));
  const tMin = Math.min(...temps, 40) - 2;
  const tMax = Math.max(...temps, 0) + 2;

  return (
    <View>
      {/* ตัวเลขหลักของกลุ่ม */}
      <View style={d.kpiRow}>
        {[
          { key: 'm', icon: '👨‍🌾', value: group ? fmt(group.memberCount) : '–', unit: 'ราย', label: 'สมาชิก' },
          { key: 'r', icon: '🌾', value: group ? fmt(group.totalRai) : '–', unit: 'ไร่', label: 'พื้นที่รวม' },
          { key: 't', icon: '📦', value: netState ? fmt(pooledTons, 1) : '–', unit: 'ตัน', label: `ส่งเข้ากอง ${POOL_SEASON_YEAR}` },
        ].map((kpi) => (
          <View key={kpi.key} style={d.kpi}>
            <Text style={d.kpiIcon}>{kpi.icon}</Text>
            <Text style={d.kpiNum}>
              {kpi.value}
              <Text style={d.kpiUnit}> {kpi.unit}</Text>
            </Text>
            <Text style={d.kpiLabel}>{kpi.label}</Text>
          </View>
        ))}
      </View>

      <View style={d.grid}>
        {/* สถานะสมาชิก */}
        <Card title="🪪 สถานะสมาชิกในกลุ่ม" tag={loaded?.db ? null : 'ข้อมูลตัวอย่าง'}>
          <View style={d.donutRow}>
            <Donut
              parts={statusParts}
              track={c.track}
              centerTop={group ? fmt(group.memberCount) : '–'}
              centerBottom="สมาชิก"
            />
            <Legend items={statusParts.map((part) => ({ ...part, value: `${part.value} ราย` }))} />
          </View>
          <Text style={d.note}>ขายเป็นอินทรีย์ได้เฉพาะสถานะ O ที่หน่วยรับรอง (CB) อนุมัติแล้ว</Text>
        </Card>

        {/* กองกลาง */}
        <Card title="🌾 กองผลผลิตรวมของกลุ่ม" tag={`ปี ${POOL_SEASON_YEAR}`}>
          {pools.map(({ pool, summary }) => {
            const doneTons = summary.totalKg / 1000;
            return (
              <View key={pool.key} style={d.poolBlock}>
                <View style={d.poolHead}>
                  <Text style={d.poolName}>{pool.icon} {pool.crop}</Text>
                  <Text style={d.poolPct}>{Math.round(summary.progressPct)}%</Text>
                </View>
                <SegmentBar
                  max={pool.targetTons * 1000}
                  track={c.track}
                  segments={[
                    { key: 'o', value: summary.organicKg, color: c.organic },
                    { key: 'x', value: summary.otherKg, color: c.general },
                  ]}
                />
                <Text style={d.poolSub}>
                  {fmt(doneTons, 1)} / {fmt(pool.targetTons)} ตัน · อินทรีย์ {fmt(summary.organicKg / 1000, 1)} ตัน
                </Text>
              </View>
            );
          })}
          <Legend
            items={[
              { key: 'o', label: 'อินทรีย์ (O)', color: c.organic },
              { key: 'x', label: 'ปรับเปลี่ยน/ทั่วไป', color: c.general },
              { key: 't', label: 'ยังไม่ถึงเป้า', color: c.track },
            ]}
          />
        </Card>

        {/* ปฏิทินการผลิต */}
        <Card title="🗓️ รอบการผลิตของกลุ่ม" tag="ข้อมูลสาธิต">
          <View style={d.stepper}>
            <View style={[d.stepLine, { backgroundColor: c.track }]} />
            <View style={[d.stepLine, d.stepLineDone, { backgroundColor: c.bar, width: `${(CURRENT_STAGE / (STAGES.length - 1)) * 100 * 0.75}%` }]} />
            {STAGES.map((stage, index) => {
              const done = index < CURRENT_STAGE;
              const current = index === CURRENT_STAGE;
              return (
                <View key={stage} style={d.step}>
                  <View
                    style={[
                      d.stepDot,
                      { backgroundColor: done || current ? c.bar : c.surface, borderColor: done || current ? c.bar : c.track },
                      current && d.stepDotCurrent,
                    ]}
                  >
                    <Text style={[d.stepDotText, { color: done || current ? c.surface : c.muted }]}>{done ? '✓' : index + 1}</Text>
                  </View>
                  <Text style={[d.stepLabel, current && d.stepLabelCurrent]}>{stage}</Text>
                </View>
              );
            })}
          </View>
          <Text style={d.note}>ตอนนี้อยู่ช่วง: บำรุงต้นข้าว (ขั้นที่ {CURRENT_STAGE + 1} จาก {STAGES.length})</Text>
        </Card>

        {/* การบันทึกและต้นทุน */}
        <Card title="📝 การบันทึกและต้นทุน" tag="ข้อมูลสาธิต">
          <View style={d.donutRow}>
            <Donut
              parts={[
                { key: 'done', value: DEMO_RECORDED.done, color: c.bar },
                { key: 'left', value: DEMO_RECORDED.total - DEMO_RECORDED.done, color: c.track },
              ]}
              track={c.track}
              size={116}
              stroke={14}
              centerTop={`${recordedPct}%`}
              centerBottom="บันทึกแล้ว"
            />
            <View style={{ flex: 1, minWidth: 140 }}>
              <Text style={d.bigNum}>
                {DEMO_RECORDED.done}
                <Text style={d.kpiUnit}> / {DEMO_RECORDED.total} ราย</Text>
              </Text>
              <Text style={d.legendText}>สมาชิกที่บันทึกข้อมูลแล้ว</Text>
              <View style={d.divider} />
              <Text style={d.bigNum}>
                {fmt(DEMO_COST_PER_RAI)}
                <Text style={d.kpiUnit}> บาท/ไร่</Text>
              </Text>
              <Text style={d.legendText}>ต้นทุนเฉลี่ยต่อไร่</Text>
            </View>
          </View>
        </Card>

        {/* ราคา */}
        <Card title="💰 ราคาข้าวเปลือกหอมมะลิ" tag={livePrice ? 'กรมการค้าภายใน' : 'ข้อมูลสาธิต'}>
          {livePrice ? (
            (() => {
              const lo = Number(livePrice.minimum);
              const hi = Number(livePrice.maximum);
              const avg = livePrice.average === null || livePrice.average === undefined ? (lo + hi) / 2 : Number(livePrice.average);
              const pos = hi > lo ? ((avg - lo) / (hi - lo)) * 100 : 50;
              return (
                <View>
                  <Text style={d.bigNum}>
                    {fmt(avg)}
                    <Text style={d.kpiUnit}> {livePrice.unit}</Text>
                  </Text>
                  <Text style={d.legendText}>ราคาเฉลี่ย · {livePrice.sellType} · {livePrice.date}</Text>
                  <View style={[d.rangeTrack, { backgroundColor: c.track }]}>
                    <View style={[d.rangeFill, { backgroundColor: c.bar }]} />
                    <View style={[d.rangeMark, { left: `${pos}%` }]}>
                      <Svg width={18} height={18}>
                        <Circle cx={9} cy={9} r={8} fill={c.ink} stroke={c.surface} strokeWidth={2} />
                      </Svg>
                    </View>
                  </View>
                  <View style={d.rangeLabels}>
                    <Text style={d.legendText}>ต่ำสุด {fmt(lo)}</Text>
                    <Text style={d.legendText}>สูงสุด {fmt(hi)}</Text>
                  </View>
                  <Text style={d.note}>ราคาขายส่งกรุงเทพฯ ไม่ใช่ราคารับซื้อหน้าแปลง</Text>
                </View>
              );
            })()
          ) : (
            <View>
              {DEMO_PRICES.map((price) => (
                <View key={price.label} style={d.poolBlock}>
                  <View style={d.poolHead}>
                    <Text style={d.poolName}>{price.label}</Text>
                    <Text style={d.poolPct}>{fmt(price.value)}</Text>
                  </View>
                  <SegmentBar max={DEMO_PRICES[0].value} track={c.track} segments={[{ key: 'p', value: price.value, color: c.bar }]} />
                </View>
              ))}
              <Text style={d.note}>บาท/ตัน · ยังไม่ได้เชื่อมต่อข้อมูลจริง</Text>
            </View>
          )}
          {onAskAI ? (
            <TouchableOpacity style={d.askBtn} onPress={onAskAI}>
              <Text style={d.askText}>🤖 ถาม AI วิธีลดความชื้นข้าว</Text>
            </TouchableOpacity>
          ) : null}
        </Card>

        {/* อากาศ 3 วัน: แท่งช่วงอุณหภูมิ (ต่ำสุด–สูงสุด) บนสเกลเดียวกัน + โอกาสฝน */}
        <Card title="⛅ อากาศ 3 วัน" tag={liveForecasts.length ? 'กรมอุตุนิยมวิทยา' : 'ข้อมูลสาธิต'}>
          <View style={d.weatherRow}>
            {forecasts.map((item) => {
              const h = 96;
              const y = (t) => h - ((t - tMin) / (tMax - tMin)) * h;
              const hasTemp = Number.isFinite(item.max) && Number.isFinite(item.min);
              return (
                <View key={item.date} style={d.weatherCol}>
                  <Text style={d.weatherVal}>{hasTemp ? `${item.max}°` : '–'}</Text>
                  <Svg width={28} height={h}>
                    <Line x1={14} x2={14} y1={0} y2={h} stroke={c.track} strokeWidth={2} />
                    {hasTemp && (
                      <Rect x={7} y={y(item.max)} width={14} height={Math.max(y(item.min) - y(item.max), 4)} rx={4} fill={c.bar} />
                    )}
                  </Svg>
                  <Text style={d.weatherMin}>{hasTemp ? `${item.min}°` : ''}</Text>
                  <Text style={d.weatherDay}>{item.date}</Text>
                  <View style={d.rainTrack}>
                    <SegmentBar max={100} track={c.track} height={6} segments={[{ key: 'r', value: item.rain || 0, color: c.conversion }]} />
                  </View>
                  <Text style={d.weatherMin}>💧 {item.rain === null || item.rain === undefined ? '–' : `${item.rain}%`}</Text>
                </View>
              );
            })}
          </View>
          <Text style={d.note}>แท่งเขียว = ช่วงอุณหภูมิต่ำสุด–สูงสุดของวัน · แถบฟ้า = โอกาสฝน</Text>
        </Card>

        {/* ประกาศ */}
        <Card title="📣 ประกาศจากกลุ่ม" tag="ข้อมูลสาธิต">
          <View style={d.announce}>
            <Text style={d.announceDate}>17 พ.ย. 2569 · ประธานกลุ่ม</Text>
            <Text style={d.announceTitle}>นัดสมาชิกนำตัวอย่างข้าวมาตรวจความชื้น</Text>
            <Text style={d.legendText}>วันศุกร์ 09.00 น. ณ ศาลากลุ่ม ก่อนวางแผนจำหน่ายผลผลิต</Text>
          </View>
        </Card>
      </View>
    </View>
  );
}

const d = StyleSheet.create({
  kpiRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  kpi: {
    flex: 1,
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderBottomRightRadius: 22,
    borderBottomLeftRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  kpiIcon: { fontSize: 20 },
  kpiNum: { fontSize: 22, fontWeight: '800', color: '#0e3b2c', marginTop: 2 },
  kpiUnit: { fontSize: 12, fontWeight: '600', color: '#5f6f66' },
  kpiLabel: { fontSize: 11, color: '#5f6f66', marginTop: 2, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  card: {
    flexGrow: 1,
    flexBasis: 300,
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderBottomRightRadius: 26,
    borderBottomLeftRadius: 10,
    padding: 14,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 },
  cardTitle: { fontSize: 15, fontWeight: '800', color: '#0e3b2c', flexShrink: 1 },
  tag: { fontSize: 10, color: '#1d6b4e', backgroundColor: '#d2f3e2', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, overflow: 'hidden' },
  donutRow: { flexDirection: 'row', alignItems: 'center', gap: 16, flexWrap: 'wrap' },
  donutCenter: { alignItems: 'center', justifyContent: 'center' },
  donutNum: { fontSize: 24, fontWeight: '800', color: '#0e3b2c' },
  donutSub: { fontSize: 11, color: '#5f6f66' },
  legend: { gap: 6, flexShrink: 1, marginTop: 4 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  legendText: { fontSize: 12, color: '#5f6f66' },
  legendValue: { fontWeight: '800', color: '#0e3b2c' },
  note: { fontSize: 11, color: '#5f6f66', marginTop: 10 },
  poolBlock: { marginBottom: 10 },
  poolHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 5 },
  poolName: { fontSize: 13, fontWeight: '700', color: '#0e3b2c', flexShrink: 1 },
  poolPct: { fontSize: 15, fontWeight: '800', color: '#0e3b2c' },
  poolSub: { fontSize: 11, color: '#5f6f66', marginTop: 4 },
  stepper: { flexDirection: 'row', justifyContent: 'space-between', position: 'relative', paddingTop: 2 },
  stepLine: { position: 'absolute', top: 17, left: '12.5%', right: '12.5%', height: 4, borderRadius: 2 },
  stepLineDone: { right: undefined },
  step: { flex: 1, alignItems: 'center' },
  stepDot: {
    width: 32,
    height: 32,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderBottomRightRadius: 16,
    borderBottomLeftRadius: 16,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDotCurrent: { transform: [{ scale: 1.15 }] },
  stepDotText: { fontSize: 13, fontWeight: '800' },
  stepLabel: { fontSize: 12, color: '#5f6f66', marginTop: 6 },
  stepLabelCurrent: { fontWeight: '800', color: '#0e3b2c' },
  bigNum: { fontSize: 22, fontWeight: '800', color: '#0e3b2c' },
  divider: { height: 1, backgroundColor: '#e6efe9', marginVertical: 8 },
  rangeTrack: { height: 10, borderRadius: 4, marginTop: 14, justifyContent: 'center' },
  rangeFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: 4, opacity: 0.35 },
  rangeMark: { position: 'absolute', width: 18, height: 18, marginLeft: -9 },
  rangeLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  askBtn: { alignSelf: 'flex-start', marginTop: 12, backgroundColor: '#d2f3e2', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  askText: { fontSize: 13, fontWeight: '700', color: '#0e3b2c' },
  weatherRow: { flexDirection: 'row', justifyContent: 'space-around' },
  weatherCol: { alignItems: 'center', minWidth: 70 },
  weatherVal: { fontSize: 14, fontWeight: '800', color: '#0e3b2c', marginBottom: 4 },
  weatherMin: { fontSize: 12, color: '#5f6f66', marginTop: 4 },
  weatherDay: { fontSize: 12, fontWeight: '700', color: '#0e3b2c', marginTop: 6 },
  rainTrack: { width: 56, marginTop: 6 },
  announce: { backgroundColor: '#f6fbf3', borderLeftWidth: 4, borderLeftColor: '#36d695', borderRadius: 12, padding: 12 },
  announceDate: { fontSize: 11, color: '#5f6f66' },
  announceTitle: { fontSize: 14, fontWeight: '800', color: '#0e3b2c', marginTop: 2, marginBottom: 2 },
});
