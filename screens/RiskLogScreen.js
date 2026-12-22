import React, { useState, useEffect } from 'react';
import { Alert, Image, StyleSheet } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { SafeAreaView, ScrollView, View } from '../components/ui/Primitives';
import { TouchableOpacity } from '../components/ui/Touch';
import { Text, TextInput } from '../components/ui/Typography';
import { PLOTS, RISK_LEVELS, RISK_TYPES } from '../data/options';
import { notify } from '../utils/notify';

export default function RiskLogScreen({ onSave, onClose, initialData = null }) {
  const [plot, setPlot] = useState(initialData?.plot || PLOTS[0]);
  const [riskType, setRiskType] = useState(initialData?.riskType || RISK_TYPES[0]);
  const [level, setLevel] = useState(initialData?.level || 'ปานกลาง');
  const [actionPlan, setActionPlan] = useState(initialData?.actionPlan || '');
  const [photoUri, setPhotoUri] = useState(initialData?.photoUri || null);

  useEffect(() => {
    if (!initialData) return;
    if (initialData.plot) setPlot(initialData.plot);
    if (initialData.riskType) setRiskType(initialData.riskType);
    if (initialData.level) setLevel(initialData.level);
    if (initialData.actionPlan) setActionPlan(initialData.actionPlan);
    if (initialData.photoUri) setPhotoUri(initialData.photoUri);
  }, [initialData]);

  const pickPhoto = async () => {
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('ต้องอนุญาตใช้กล้อง', 'กรุณาอนุญาตให้แอปใช้กล้องแล้วลองอีกครั้ง');
        return;
      }
      const res = await ImagePicker.launchCameraAsync({ quality: 0.5 });
      if (!res.canceled && res.assets?.[0]?.uri) setPhotoUri(res.assets[0].uri);
    } catch (e) {
      Alert.alert('ถ่ายรูปไม่สำเร็จ', 'กรุณาลองใหม่อีกครั้ง');
    }
  };

  const handleSave = () => {
    const data = {
      plot,
      riskType,
      level,
      actionPlan: actionPlan.trim(),
      photoUri,
      category: 'RISK',
      summary: `ความเสี่ยง (${level}): ${riskType} · ${plot}`,
    };
    if (onSave) onSave('ความเสี่ยงและสิ่งแวดล้อม', data);
    notify(initialData ? 'แก้ไขสำเร็จ! ✅' : 'บันทึกสำเร็จ! ✅', data.summary, () => {
      if (onClose) onClose();
    });
  };

  return (
    <SafeAreaView style={s.safe}>
      <ScrollView contentContainerStyle={s.content}>
        <View style={s.card}>
          <Text style={s.title}>⚠️ แปลงที่พบความเสี่ยง</Text>
          <View style={s.chips}>
            {PLOTS.map((p) => (
              <TouchableOpacity key={p} style={[s.chip, plot === p && s.chipActive]} onPress={() => setPlot(p)}>
                <Text style={[s.chipText, plot === p && s.chipTextActive]}>{p}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={s.card}>
          <Text style={s.title}>ประเภทความเสี่ยง / สิ่งแวดล้อม</Text>
          <View style={s.chips}>
            {RISK_TYPES.map((t) => (
              <TouchableOpacity key={t} style={[s.chip, riskType === t && s.chipActive]} onPress={() => setRiskType(t)}>
                <Text style={[s.chipText, riskType === t && s.chipTextActive]}>{t}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={[s.title, { marginTop: 12 }]}>ระดับความเสี่ยง</Text>
          <View style={s.chips}>
            {RISK_LEVELS.map((lv) => (
              <TouchableOpacity key={lv} style={[s.chip, level === lv && s.chipActive]} onPress={() => setLevel(lv)}>
                <Text style={[s.chipText, level === lv && s.chipTextActive]}>{lv}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={s.card}>
          <Text style={s.title}>แนวทางจัดการ / ป้องกัน</Text>
          <TextInput
            style={s.input}
            multiline
            placeholder="เช่น ทำแนวกันชน ล้างเครื่องพ่นก่อนเข้าแปลง..."
            value={actionPlan}
            onChangeText={setActionPlan}
          />
          <TouchableOpacity style={s.photoBtn} onPress={pickPhoto}>
            <Text style={s.photoBtnText}>{photoUri ? '📷 ถ่ายรูปใหม่' : '📷 ถ่ายรูปประกอบ'}</Text>
          </TouchableOpacity>
          {photoUri ? <Image source={{ uri: photoUri }} style={s.preview} /> : null}
        </View>

        <TouchableOpacity style={s.saveBtn} onPress={handleSave}>
          <Text style={s.saveText}>{initialData ? '💾 บันทึกการแก้ไข' : '💾 บันทึกความเสี่ยง'}</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f5f8f4' },
  content: { padding: 14, gap: 12, paddingBottom: 32 },
  card: { backgroundColor: '#fff', borderRadius: 20, padding: 14, borderWidth: 1, borderColor: '#e3ebe4' },
  title: { fontSize: 15, fontWeight: '700', color: '#1d2a22', marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: '#f3f4f6', borderWidth: 1, borderColor: '#d1d5db' },
  chipActive: { backgroundColor: '#dcfce7', borderColor: '#16a34a' },
  chipText: { fontSize: 13, color: '#374151', fontWeight: '600' },
  chipTextActive: { color: '#15693a', fontWeight: '700' },
  input: { borderWidth: 1, borderColor: '#cfe6d4', borderRadius: 14, padding: 10, minHeight: 72, backgroundColor: '#fbfef8', textAlignVertical: 'top' },
  photoBtn: { marginTop: 10, alignSelf: 'flex-start', backgroundColor: '#1b5e20', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999 },
  photoBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  preview: { width: '100%', height: 180, borderRadius: 14, marginTop: 10 },
  saveBtn: { backgroundColor: '#16a34a', paddingVertical: 15, borderRadius: 999, alignItems: 'center' },
  saveText: { color: '#fff', fontSize: 16, fontWeight: '800' },
});