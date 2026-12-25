import React, { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { ScrollView, View } from '../components/ui/Primitives';
import { TouchableOpacity } from '../components/ui/Touch';
import { Text } from '../components/ui/Typography';
import { analyzeGapRisk } from '../lib/gapRiskAnalysis';

const THEME = {
  high: { bg: '#fef2f2', border: '#fca5a5', text: '#b91c1c', badge: '#dc2626', icon: '🚨' },
  medium: { bg: '#fffbeb', border: '#fcd34d', text: '#b45309', badge: '#d97706', icon: '⚠️' },
  low: { bg: '#f0fdf4', border: '#86efac', text: '#15803d', badge: '#16a34a', icon: '✅' },
};

export default function GapRiskScreen({ logs = [], onNavigate }) {
  const result = useMemo(() => analyzeGapRisk(logs), [logs]);
  const palette = THEME[result.level];

  return (
    <ScrollView style={s.container} contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
      <View style={[s.heroCard, { backgroundColor: palette.bg, borderColor: palette.border }]}>
        <View style={s.heroTop}>
          <Text style={s.heroIcon}>{palette.icon}</Text>
          <View style={{ flex: 1 }}>
            <Text style={[s.heroLabel, { color: palette.text }]}>
              ผลการวิเคราะห์มาตรฐาน GAP
            </Text>
            <Text style={[s.heroLevel, { color: palette.text }]}>
              {result.levelLabel} ({result.score}/100)
            </Text>
          </View>
        </View>

        <View style={s.meterTrack}>
          <View style={[s.meterFill, { width: `${result.score}%`, backgroundColor: palette.badge }]} />
        </View>

        {result.shouldAlert ? (
          <View style={s.alertBox}>
            <Text style={s.alertTitle}>แจ้งเตือนสำคัญ: เสี่ยงไม่ผ่านมาตรฐาน GAP</Text>
            <Text style={s.alertText}>
              กรุณาเร่งแก้ไขรายการด้านล่างตามลำดับ และหากไม่แน่ใจสามารถติดต่อเจ้าหน้าที่กลุ่มเพื่อขอคำแนะนำได้ทันที
            </Text>
          </View>
        ) : result.level === 'medium' ? (
          <Text style={[s.heroSub, { color: palette.text }]}>
            มีบางจุดที่ควรปรับปรุงเพิ่มเติมเพื่อให้พร้อมรับการตรวจประเมิน GAP/ICS
          </Text>
        ) : (
          <Text style={[s.heroSub, { color: palette.text }]}>
            พฤติกรรมการบันทึกข้อมูลของคุณอยู่ในเกณฑ์ดีมาก รักษาความสม่ำเสมอต่อไปนะครับ
          </Text>
        )}
      </View>

      <View style={s.statRow}>
        <StatBox label="กิจกรรม" value={result.summary.dailyCount} />
        <StatBox label="ความชื้น" value={result.summary.sensorCount} />
        <StatBox label="ข้อมูลแปลง" value={result.summary.plotCount} />
        <StatBox label="ผลผลิต" value={result.summary.yieldCount} />
      </View>

      <Text style={s.sectionTitle}>
        {result.issues.length > 0
          ? `จุดเสี่ยงที่พบและแนวทางแก้ไข (${result.issues.length} ข้อ)`
          : 'ไม่พบจุดเสี่ยงสำคัญ'}
      </Text>

      {result.issues.length === 0 ? (
        <View style={s.okCard}>
          <Text style={s.okTitle}>🎉 ข้อมูลครบถ้วนพร้อมตรวจประเมิน</Text>
          <Text style={s.okSub}>บันทึกกิจกรรม ใบเสร็จ แปลงนา และความชื้นได้ครบตามเกณฑ์เบื้องต้นแล้ว</Text>
        </View>
      ) : (
        result.issues.map((issue) => {
          const itemTheme = THEME[issue.severity] || THEME.medium;
          return (
            <View key={issue.key} style={s.issueCard}>
              <View style={s.issueHeader}>
                <Text style={s.issueTitle} numberOfLines={2}>{issue.title}</Text>
                <Text style={[s.pointPill, { backgroundColor: itemTheme.bg, color: itemTheme.text }]}>
                  +{issue.points} คะแนนเสี่ยง
                </Text>
              </View>
              <Text style={s.issueReason}>สาเหตุ: {issue.reason}</Text>
              <View style={s.fixBox}>
                <Text style={s.fixTitle}>แนวทางแก้ไข</Text>
                <Text style={s.fixText}>{issue.fix}</Text>
              </View>
            </View>
          );
        })
      )}

      {onNavigate && (
        <View style={s.btnRow}>
          <TouchableOpacity style={s.primaryBtn} onPress={() => onNavigate('form')}>
            <Text style={s.primaryBtnText}>📝 ไปบันทึกกิจกรรม</Text>
          </TouchableOpacity>
          <TouchableOpacity style={s.secondaryBtn} onPress={() => onNavigate('history')}>
            <Text style={s.secondaryBtnText}>📜 ดูประวัติย้อนหลัง</Text>
          </TouchableOpacity>
        </View>
      )}
    </ScrollView>
  );
}

const StatBox = ({ label, value }) => (
  <View style={s.statBox}>
    <Text style={s.statNum}>{value}</Text>
    <Text style={s.statLabel}>{label}</Text>
  </View>
);

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f5f8f4' },
  body: { padding: 16, gap: 12, paddingBottom: 32 },
  heroCard: { borderRadius: 20, padding: 16, borderWidth: 1.5, gap: 10 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroIcon: { fontSize: 32 },
  heroLabel: { fontSize: 12.5, fontWeight: '700' },
  heroLevel: { fontSize: 20, fontWeight: '800', marginTop: 2 },
  heroSub: { fontSize: 13, lineHeight: 19 },
  meterTrack: { height: 10, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.08)', overflow: 'hidden' },
  meterFill: { height: '100%', borderRadius: 999 },
  alertBox: { backgroundColor: '#fee2e2', borderRadius: 12, padding: 10, borderWidth: 1, borderColor: '#f87171', gap: 3 },
  alertTitle: { fontSize: 13, fontWeight: '800', color: '#991b1b' },
  alertText: { fontSize: 12, color: '#7f1d1d', lineHeight: 17 },
  statRow: { flexDirection: 'row', gap: 8 },
  statBox: { flex: 1, backgroundColor: '#ffffff', borderRadius: 14, paddingVertical: 10, alignItems: 'center', borderWidth: 1, borderColor: '#dcebdf' },
  statNum: { fontSize: 18, fontWeight: '800', color: '#15693a' },
  statLabel: { fontSize: 11, color: '#5f6f66', marginTop: 1 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: '#1d2a22', marginTop: 2 },
  okCard: { backgroundColor: '#f0fdf4', borderRadius: 16, padding: 18, borderWidth: 1, borderColor: '#86efac', alignItems: 'center', gap: 4 },
  okTitle: { fontSize: 15, fontWeight: '700', color: '#15803d' },
  okSub: { fontSize: 12.5, color: '#166534', textAlign: 'center' },
  issueCard: { backgroundColor: '#ffffff', borderRadius: 16, padding: 14, borderWidth: 1, borderColor: '#dcebdf', gap: 8 },
  issueHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  issueTitle: { fontSize: 14, fontWeight: '700', color: '#1d2a22', flex: 1 },
  pointPill: { fontSize: 10.5, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  issueReason: { fontSize: 12.5, color: '#475569', lineHeight: 18 },
  fixBox: { backgroundColor: '#f0fdf4', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: '#bbf7d0', gap: 2 },
  fixTitle: { fontSize: 11.5, fontWeight: '800', color: '#15803d' },
  fixText: { fontSize: 12.5, color: '#14532d', lineHeight: 18 },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  primaryBtn: { flex: 1, backgroundColor: '#1f8a4c', borderRadius: 999, paddingVertical: 12, alignItems: 'center' },
  primaryBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 13.5 },
  secondaryBtn: { flex: 1, backgroundColor: '#e8f5e9', borderRadius: 999, paddingVertical: 12, alignItems: 'center', borderWidth: 1, borderColor: '#a5d6a7' },
  secondaryBtnText: { color: '#15693a', fontWeight: '700', fontSize: 13.5 },
});
