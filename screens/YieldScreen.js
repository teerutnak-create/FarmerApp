import { useState } from 'react';
import {
  Alert,
  StyleSheet,
  StatusBar,
} from 'react-native';
import { View, ScrollView, SafeAreaView } from '../components/ui/Primitives';
import { TouchableOpacity } from '../components/ui/Touch';
import { Text } from '../components/ui/Typography';
import VoiceTextInput from './VoiceTextInput';
import ReadAloudLabel from '../components/ReadAloudLabel';
import { notify } from '../utils/notify';
import { hasSelectionOrVoice } from '../utils/hasSelectionOrVoice';
import { PLOTS } from '../data/options';
import { CROPS, SEED_SOURCES, RICE_TARGET } from '../data/profile';

export default function YieldScreen({ user, onSave, onClose, initialData = null }) {
  const [plot, setPlot] = useState(initialData?.plot ?? null);
  const [crop, setCrop] = useState(initialData?.crop ?? null);
  const [seed, setSeed] = useState(initialData?.seedSource ?? null);
  const [kg, setKg] = useState(Number.isFinite(Number(initialData?.kgPerRai)) ? Number(initialData.kgPerRai) : 400);
  const [voiceNotes, setVoiceNotes] = useState(initialData?.voiceNotes && typeof initialData.voiceNotes === 'object' ? initialData.voiceNotes : {});
  const [activeVoiceField, setActiveVoiceField] = useState(null);

  const updateVoiceNote = (fieldKey, text) =>
    setVoiceNotes((notes) => ({ ...notes, [fieldKey]: text }));

  const handleVoiceListeningChange = (fieldKey, isListening) =>
    setActiveVoiceField((active) =>
      isListening ? fieldKey : active === fieldKey ? null : active
    );

  const renderVoiceInput = (fieldKey) => (
    <VoiceTextInput
      value={voiceNotes[fieldKey] || ''}
      onChangeText={(text) => updateVoiceNote(fieldKey, text)}
      fieldKey={fieldKey}
      disabled={activeVoiceField !== null && activeVoiceField !== fieldKey}
      onListeningChange={handleVoiceListeningChange}
    />
  );

  const save = () => {
    if (!hasSelectionOrVoice(plot, voiceNotes.plot)) {
      return Alert.alert('ข้อมูลไม่ครบถ้วน', 'กรุณาเลือกแปลงนาหรือบันทึกข้อความเสียง');
    }
    if (!hasSelectionOrVoice(crop, voiceNotes.crop)) {
      return Alert.alert('ข้อมูลไม่ครบถ้วน', 'กรุณาเลือกชนิดพืชหรือบันทึกข้อความเสียง');
    }
    if (!hasSelectionOrVoice(seed, voiceNotes.seed)) {
      return Alert.alert('ข้อมูลไม่ครบถ้วน', 'กรุณาเลือกแหล่งเมล็ดพันธุ์หรือบันทึกข้อความเสียง');
    }

    const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const userId = user?.id ? user.id.toUpperCase() : 'USER';
    const savedPlot = plot || voiceNotes.plot.trim();
    const savedCrop = crop || voiceNotes.crop.trim();
    const savedSeed = seed || voiceNotes.seed.trim();
    const plotIndex = PLOTS.indexOf(savedPlot);
    const plotCode = plotIndex >= 0 ? plotIndex + 1 : 'VOICE';
    const lot = initialData?.lot || ('LOT-' + userId + '-' + date + '-' + plotCode);

    onSave('ผลผลิต', {
      plot: savedPlot,
      crop: savedCrop,
      seedSource: savedSeed,
      kgPerRai: kg,
      voiceNotes,
      lot,
      summary: `ผลผลิต ${savedCrop} · ${savedPlot} · ${kg} กก./ไร่ · ${lot}`,
    });

    notify(initialData ? 'แก้ไขสำเร็จ! ✅' : 'บันทึกสำเร็จ! ✅', `เลขล็อตสินค้าของท่านคือ:\n${lot}`, onClose);
  };

  const isFormComplete =
    hasSelectionOrVoice(plot, voiceNotes.plot) &&
    hasSelectionOrVoice(crop, voiceNotes.crop) &&
    hasSelectionOrVoice(seed, voiceNotes.seed);

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />

      {/* Header Bar */}
      <View style={styles.topBar}>
        <TouchableOpacity onPress={onClose} style={styles.backBtn} activeOpacity={0.7}>
          <Text style={styles.backBtnText}>← ย้อนกลับ</Text>
        </TouchableOpacity>
        <Text style={styles.topTitle}>
          {initialData ? 'แก้ไขผลผลิตข้าว' : 'บันทึกผลผลิตข้าว'}
        </Text>
        <View style={{ width: 60 }} />
      </View>

      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        
        {/* ข้อ 1: แปลงนา */}
        <View style={styles.card}>
          <ReadAloudLabel
            text="เลือกแปลงนา เพื่อระบุแปลงที่ต้องการบันทึกผลผลิต"
            textStyle={[styles.cardTitle, { marginBottom: 0 }]}
            containerStyle={styles.cardTitleRow}
          >
            1. เลือกแปลงนา
          </ReadAloudLabel>
          <View style={styles.chipGroup}>
            {PLOTS.map((p) => {
              const isSelected = plot === p;
              return (
                <TouchableOpacity
                  key={p}
                  style={[styles.chip, isSelected && styles.chipActive]}
                  onPress={() => setPlot(isSelected ? null : p)}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.chipText, isSelected && styles.chipTextActive]}>
                    {p}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {renderVoiceInput('plot')}
        </View>

        {/* ข้อ 2: ชนิดพืช */}
        <View style={styles.card}>
          <ReadAloudLabel
            text="ชนิดพืชหรือพันธุ์ข้าว เลือกพืชที่ปลูกและต้องการบันทึกผลผลิต"
            textStyle={[styles.cardTitle, { marginBottom: 0 }]}
            containerStyle={styles.cardTitleRow}
          >
            2. ชนิดพืช / พันธุ์ข้าว
          </ReadAloudLabel>
          <View style={styles.chipGroup}>
            {CROPS.map((c) => {
              const isSelected = crop === c;
              return (
                <TouchableOpacity
                  key={c}
                  style={[styles.chip, isSelected && styles.chipActive]}
                  onPress={() => setCrop(isSelected ? null : c)}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.chipText, isSelected && styles.chipTextActive]}>
                    {c}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {renderVoiceInput('crop')}
        </View>

        {/* ข้อ 3: เมล็ดพันธุ์ */}
        <View style={styles.card}>
          <ReadAloudLabel
            text="แหล่งที่มาเมล็ดพันธุ์ เลือกแหล่งที่ได้มาของเมล็ดพันธุ์ที่ใช้ปลูก"
            textStyle={[styles.cardTitle, { marginBottom: 0 }]}
            containerStyle={styles.cardTitleRow}
          >
            3. แหล่งที่มาเมล็ดพันธุ์
          </ReadAloudLabel>
          <View style={styles.chipGroup}>
            {SEED_SOURCES.map((x) => {
              const isSelected = seed === x;
              return (
                <TouchableOpacity
                  key={x}
                  style={[styles.chip, isSelected && styles.chipActive]}
                  onPress={() => setSeed(isSelected ? null : x)}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.chipText, isSelected && styles.chipTextActive]}>
                    {x}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {renderVoiceInput('seed')}
        </View>

        {/* ข้อ 4: จำนวนผลผลิต */}
        <View style={styles.card}>
          <ReadAloudLabel
            text="ผลผลิตที่ได้ ระบุปริมาณผลผลิตเป็นกิโลกรัมต่อไร่ โดยใช้ปุ่มบวกหรือลบเพื่อปรับจำนวน"
            textStyle={[styles.cardTitle, { marginBottom: 0 }]}
            containerStyle={styles.cardTitleRow}
          >
            4. ผลผลิตที่ได้ (กิโลกรัมต่อไร่)
          </ReadAloudLabel>
          <View style={styles.stepperContainer}>
            <TouchableOpacity
              style={styles.stepBtn}
              onPress={() => setKg(Math.max(10, kg - 10))}
              activeOpacity={0.7}
            >
              <Text style={styles.stepBtnText}>− 10</Text>
            </TouchableOpacity>

            <View style={styles.stepperValueBox}>
              <Text style={styles.stepperNumber}>{kg}</Text>
              <Text style={styles.stepperUnit}>กก. / ไร่</Text>
            </View>

            <TouchableOpacity
              style={styles.stepBtn}
              onPress={() => setKg(kg + 10)}
              activeOpacity={0.7}
            >
              <Text style={styles.stepBtnText}>+ 10</Text>
            </TouchableOpacity>
          </View>

          {crop === 'ข้าวหอมมะลิ' && (
            <View style={styles.hintBadge}>
              <Text style={styles.hintText}>
                💡 เป้าหมายมาตรฐาน: {RICE_TARGET.min}–{RICE_TARGET.max} กก./ไร่
              </Text>
            </View>
          )}
          {renderVoiceInput('yield')}
        </View>

        {/* ปุ่มบันทึกใหญ่พิเศษ */}
        <TouchableOpacity 
          style={[styles.saveBigBtn, !isFormComplete && styles.saveBigBtnDisabled]}
          onPress={save}
          disabled={!isFormComplete}
          activeOpacity={0.8}
        >
          <Text style={styles.saveBigBtnText}>
            {initialData ? '💾 บันทึกการแก้ไข' : '💾 บันทึกผลผลิตประจำวัน'}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#f5f8f4', // สีเขียวอ่อนมินิมอลสบายตา
  },
  topBar: {
    boxShadow: '0 6px 18px rgba(34, 94, 52, 0.10)',
    borderBottomRightRadius: 24,
    borderBottomLeftRadius: 24,
    height: 56,
    backgroundColor: '#ffffff',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#dcfce7',
  },
  backBtn: {
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  backBtnText: {
    color: '#15693a',
    fontWeight: '600',
    fontSize: 16,
  },
  topTitle: {
    color: '#1d2a22',
    fontWeight: 'bold',
    fontSize: 18,
  },
  container: {
    padding: 16,
    paddingBottom: 40,
    gap: 16,
  },
  card: {
    boxShadow: '0 6px 18px rgba(34, 94, 52, 0.10)',
    backgroundColor: '#ffffff',
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
    borderColor: '#e3ebe4',
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1d2a22',
    marginBottom: 12,
  },
  cardTitleRow: {
    marginBottom: 12,
  },
  chipGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: '#f0fdf4',
    borderWidth: 1,
    borderColor: '#bbf7d0',
  },
  chipActive: {
    backgroundColor: '#1f8a4c',
    borderColor: '#16a34a',
  },
  chipText: {
    fontSize: 14,
    color: '#15693a',
    fontWeight: '500',
  },
  chipTextActive: {
    color: '#ffffff',
    fontWeight: 'bold',
  },

  // Stepper ปุ่มบวกลบ
  stepperContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#f6fcf1',
    padding: 12,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#e3ebe4',
  },
  stepBtn: {
    borderBottomColor: '#1f7a41',
    borderBottomWidth: 4,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: '#1f8a4c',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnText: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  stepperValueBox: {
    alignItems: 'center',
  },
  stepperNumber: {
    fontSize: 30,
    fontWeight: 'bold',
    color: '#1d2a22',
  },
  stepperUnit: {
    fontSize: 13,
    color: '#16a34a',
    fontWeight: '600',
  },
  hintBadge: {
    marginTop: 12,
    backgroundColor: '#dcfce7',
    padding: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  hintText: {
    color: '#15693a',
    fontSize: 13,
    fontWeight: '500',
  },

  // ปุ่มบันทึกใหญ่
  saveBigBtn: {
    borderBottomColor: 'rgba(0,0,0,0.2)',
    borderBottomWidth: 5,
    backgroundColor: '#1f8a4c',
    paddingVertical: 16,
    borderRadius: 999,
    alignItems: 'center',
    shadowColor: '#16a34a',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 3,
  },
  saveBigBtnDisabled: {
    backgroundColor: '#cbd5e1',
    shadowOpacity: 0,
    elevation: 0,
  },
  saveBigBtnText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: 'bold',
  },
});