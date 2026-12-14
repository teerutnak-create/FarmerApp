import React from 'react';
import { StyleSheet } from 'react-native';
import { View } from './ui/Primitives';
import { Text } from './ui/Typography';
import { TouchableOpacity } from './ui/Touch';
import useOfficialDashboardData from '../hooks/useOfficialDashboardData';

const demoPrices = [
  { label: 'ข้าวเปลือกแห้ง (ชื้นไม่เกิน 15%)', value: '15,200 บาท/ตัน' },
  { label: 'ข้าวเปลือกเกี่ยวสด (ชื้น 25%)', value: '12,800 บาท/ตัน' },
];

const formatDate = (value) => {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(value || ''));
  if (!match) return value || 'ไม่ระบุวันที่';
  return new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1]))
    .toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });
};

const formatUpdateTime = (value) => {
  const normalized = String(value || '').replace(' ', 'T');
  const date = new Date(`${normalized}+07:00`);
  return Number.isNaN(date.getTime())
    ? 'ไม่ระบุเวลา'
    : date.toLocaleString('th-TH', {
        timeZone: 'Asia/Bangkok',
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
};

const formatPrice = (value) => Number(value).toLocaleString('th-TH', {
  maximumFractionDigits: 2,
});

const unavailableMessage = (status) => (
  status === 'browser-restricted'
    ? 'เว็บเบราว์เซอร์ดึง API ทางการโดยตรงไม่ได้ จึงแสดงข้อมูลสาธิต'
    : 'ยังเชื่อมต่อหรือไม่พบข้อมูลราคาจริง จึงแสดงข้อมูลสาธิต'
);

export default function OfficialMarketWeatherCards({ onAskAI }) {
  const dashboardData = useOfficialDashboardData();
  const livePrices = dashboardData?.priceStatus === 'live' ? dashboardData.prices : [];
  const liveWeather = dashboardData?.weatherStatus === 'live' ? dashboardData.weather : null;
  const forecasts = liveWeather?.forecasts || [];

  return (
    <>
      <View style={styles.card}>
        <Text style={styles.title}>
          {livePrices.length
            ? '💰 ราคาขายส่งข้าวเปลือกหอมมะลิ • กรมการค้าภายใน'
            : '💰 ราคาข้าวเปลือกหอมมะลิ • ข้อมูลสาธิต'}
        </Text>
        {livePrices.length ? (
          livePrices.map((price) => (
            <View key={`${price.name}-${price.date}`} style={styles.priceBox}>
              <Text style={styles.label}>{price.name}</Text>
              <Text style={styles.value}>
                {price.average === null || price.average === undefined
                  ? `${formatPrice(price.minimum)}–${formatPrice(price.maximum)} ${price.unit}`
                  : `เฉลี่ย ${formatPrice(price.average)} ${price.unit}`}
              </Text>
              <Text style={styles.meta}>
                {price.average === null || price.average === undefined
                  ? ''
                  : `ช่วง ${formatPrice(price.minimum)}–${formatPrice(price.maximum)} ${price.unit} • `}
                {price.sellType} • วันที่ {price.date}
              </Text>
            </View>
          ))
        ) : (
          <>
            {demoPrices.map((price) => (
              <View key={price.label} style={styles.priceBox}>
                <Text style={styles.label}>{price.label}</Text>
                <Text style={styles.value}>{price.value}</Text>
              </View>
            ))}
            <Text style={styles.demoNote}>
              {dashboardData ? unavailableMessage(dashboardData.priceStatus) : 'กำลังเชื่อมต่อข้อมูลจริง'}
            </Text>
          </>
        )}
        {livePrices.length > 0 && (
          <Text style={styles.source}>
            ที่มา: เว็บไซต์กรมการค้าภายใน • ราคาขายส่งกรุงเทพฯ ไม่ใช่ราคารับซื้อหน้าแปลง
          </Text>
        )}
        {onAskAI ? (
          <TouchableOpacity style={styles.aiButton} onPress={onAskAI} accessibilityRole="button">
            <Text style={styles.aiButtonText}>🤖 ถาม AI วิธีลดความชื้นข้าว</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.title}>
          🌤️ พยากรณ์อากาศ • {liveWeather ? `จ.${liveWeather.province}` : 'ต.ผักไหม • ข้อมูลสาธิต'}
        </Text>
        {liveWeather ? (
          <>
            {forecasts.slice(0, 3).map((forecast) => (
              <View key={forecast.date} style={styles.forecastRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>
                    {formatDate(forecast.date)} • {forecast.summary || 'พยากรณ์อากาศ'}
                  </Text>
                  <Text style={styles.meta}>
                    สูงสุด {forecast.maximumTemperature}°C / ต่ำสุด {forecast.minimumTemperature}°C
                    {forecast.rainProbability === null ? '' : ` • โอกาสฝน ${forecast.rainProbability}%`}
                  </Text>
                </View>
              </View>
            ))}
            <Text style={styles.source}>
              ที่มา: กรมอุตุนิยมวิทยา • อัปเดต {formatUpdateTime(liveWeather.updatedAt)}
            </Text>
          </>
        ) : (
          <>
            <View style={styles.weatherSummary}>
              <Text style={styles.demoTemperature}>☀️ 29°C</Text>
              <Text style={styles.label}>เหมาะแก่การตากข้าว</Text>
            </View>
            {[
              ['พฤ. 19 พ.ย.', '31° / 22°', 'ฝน 10%'],
              ['ศ. 20 พ.ย.', '30° / 22°', 'ฝน 35%'],
              ['ส. 21 พ.ย.', '29° / 21°', 'ฝน 60%'],
            ].map(([day, temperature, rain]) => (
              <View key={day} style={styles.forecastRow}>
                <Text style={[styles.label, { flex: 1 }]}>{day}</Text>
                <Text style={styles.meta}>{temperature} • {rain}</Text>
              </View>
            ))}
            <Text style={styles.demoNote}>
              {dashboardData ? unavailableMessage(dashboardData.weatherStatus) : 'กำลังเชื่อมต่อข้อมูลจริง'}
            </Text>
          </>
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 22,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#dcebdf',
    borderBottomWidth: 3,
    borderBottomColor: '#c6dfcc',
    boxShadow: '0 8px 20px rgba(34, 94, 52, 0.10)',
  },
  title: { fontSize: 14, fontWeight: '700', color: '#1d2a22', marginBottom: 10 },
  priceBox: { backgroundColor: '#f3f9f1', borderRadius: 16, padding: 12, marginTop: 6, borderLeftWidth: 4, borderLeftColor: '#2e7d32' },
  label: { fontSize: 12, color: '#4b5563' },
  value: { fontSize: 17, fontWeight: '700', color: '#166534', marginTop: 3 },
  meta: { fontSize: 10, color: '#6b7280', marginTop: 3 },
  source: { fontSize: 10, color: '#52645a', marginTop: 8 },
  demoNote: { fontSize: 10, color: '#92400e', marginTop: 8 },
  aiButton: {
    alignSelf: 'flex-start',
    marginTop: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: '#e8f5e9',
  },
  aiButtonText: { color: '#1d2a22', fontSize: 12, fontWeight: '700' },
  weatherSummary: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#f8fafc',
    borderRadius: 12,
    padding: 10,
    marginBottom: 6,
  },
  demoTemperature: { fontSize: 22, fontWeight: '700', color: '#1b5e20' },
  forecastRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
});
