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
import { RULES_NUMBERS } from '../data/icsRules';
import {
  SOILS,
  CHEM_HISTORY,
  FACILITIES,
  STANDARDS,
} from '../data/profile';

export default function PlotInfoScreen({ onSave, onClose, initialData = null }) {
  const [plot, setPlot] = useState(initialData?.plot ?? null);
  const [rai, setRai] = useState(Number.isFinite(Number(initialData?.rai)) ? Number(initialData.rai) : 5);
  const [soil, setSoil] = useState(initialData?.soil ?? null);
  const [chem, setChem] = useState(initialData?.chem ?? null);
  const [facilities, setFacilities] = useState(Array.isArray(initialData?.facilities) ? initialData.facilities : []);
  const [standards, setStandards] = useState(Array.isArray(initialData?.standards) ? initialData.standards : []);
  const [voiceNotes, setVoiceNotes] = useState(initialData?.voiceNotes && typeof initialData.voiceNotes === 'object' ? initialData.voiceNotes : {});
  const [activeVoiceField, setActiveVoiceField] = useState(null);

  const toggle = (list, setList, x) =>
    setList(list.includes(x) ? list.filter((i) => i !== x) : [...list, x]);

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
    if (!hasSelectionOrVoice(soil, voiceNotes.soil)) {
      return Alert.alert('ข้อมูลไม่ครบถ้วน', 'กรุณาเลือกชนิดดินหรือบันทึกข้อความเสียง');
    }
    if (!hasSelectionOrVoice(chem, voiceNotes.chemical)) {
      return Alert.alert('ข้อมูลไม่ครบถ้วน', 'กรุณาเลือกประวัติการใช้สารเคมีหรือบันทึกข้อความเสียง');
    }
    if (!hasSelectionOrVoice(facilities, voiceNotes.facilities)) {
      return Alert.alert('ข้อมูลไม่ครบถ้วน', 'กรุณาเลือกสิ่งที่มีในแปลงหรือบันทึกข้อความเสียง');
    }
    if (!hasSelectionOrVoice(standards, voiceNotes.standards)) {
      return Alert.alert('ข้อมูลไม่ครบถ้วน', 'กรุณาเลือกแนวทางการผลิตหรือบันทึกข้อความเสียง');
    }

    const savedPlot = plot || voiceNotes.plot.trim();
    const extra = {
      plot: savedPlot,
      rai,
      soil: soil || voiceNotes.soil.trim(),
      chem: chem || voiceNotes.chemical.trim(),
      facilities,
      standards,
      voiceNotes,
    };
    extra.summary =
      'ข้อมูลแปลง · ' + savedPlot + ' · ' + rai + ' ไร่' +
      (standards.length > 0 ? ' · ' + standards.join(', ') : '');

    onSave('ข้อมูลแปลง', extra);

    notify(initialData ? 'แก้ไขสำเร็จ! ✅' : 'บันทึกสำเร็จ! ✅', extra.summary, onClose);
  };

  const isFormComplete =
    hasSelectionOrVoice(plot, voiceNotes.plot) &&
    hasSelectionOrVoice(soil, voiceNotes.soil) &&
    hasSelectionOrVoice(chem, voiceNotes.chemical) &&
    hasSelectionOrVoice(facilities, voiceNotes.facilities) &&
    hasSelectionOrVoice(standards, voiceNotes.standards);

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />

      {/* แถบส่วนหัว */}
      <View style={styles.topBar}>
        <TouchableOpacity onPress={onClose} style={styles.backBtn} activeOpacity={0.7}>
          <Text style={styles.backBtnText}>← ย้อนกลับ</Text>
        </TouchableOpacity>
        <Text style={styles.topTitle}>
          {initialData ? 'แก้ไขข้อมูลแปลงนา' : 'บันทึกข้อมูลแปลงนา'}
        </Text>
        <View style={{ width: 60 }} />
      </View>

      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        
        {/* ข้อ 1: เลือกแปลงนา */}
        <View style={styles.card}>
          <ReadAloudLabel
            text="เลือกแปลงนาของท่าน เพื่อระบุแปลงที่ต้องการบันทึกข้อมูล"
            textStyle={[styles.cardTitle, { marginBottom: 0 }]}
            containerStyle={styles.cardTitleRow}
          >
            1. เลือกแปลงนาของท่าน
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

        {/* ข้อ 2: ขนาดแปลงนา */}
        <View style={styles.card}>
          <ReadAloudLabel
            text="ขนาดแปลงนา ระบุพื้นที่ของแปลงเป็นหน่วยไร่"
            textStyle={[styles.cardTitle, { marginBottom: 0 }]}
            containerStyle={styles.cardTitleRow}
          >
            2. ขนาดแปลงนา (ไร่)
          </ReadAloudLabel>
          <View style={styles.stepperContainer}>
            <TouchableOpacity
              style={styles.stepBtn}
              onPress={() => setRai(Math.max(0.5, rai - 0.5))}
              activeOpacity={0.7}
            >
              <Text style={styles.stepBtnText}>−</Text>
            </TouchableOpacity>

            <View style={styles.stepperValueBox}>
              <Text style={styles.stepperNumber}>{rai}</Text>
              <Text style={styles.stepperUnit}>ไร่</Text>
            </View>

            <TouchableOpacity
              style={styles.stepBtn}
              onPress={() => setRai(rai + 0.5)}
              activeOpacity={0.7}
            >
              <Text style={styles.stepBtnText}>+</Text>
            </TouchableOpacity>
          </View>
          {rai >= RULES_NUMBERS.smallholderMaxRai && (
            <Text style={styles.raiWarn}>
              ⚠️ พื้นที่ {rai} ไร่ เกินเกณฑ์เกษตรกรรายย่อยของกลุ่ม (น้อยกว่า {RULES_NUMBERS.smallholderMaxRai} ไร่) · เจ้าหน้าที่จะพิจารณาเป็นกรณีไปตอนสมัครเข้ากลุ่ม
            </Text>
          )}
          {renderVoiceInput('area')}
        </View>

        {/* ข้อ 3: ชนิดดิน */}
        <View style={styles.card}>
          <ReadAloudLabel
            text="ชนิดดินในแปลง เลือกประเภทดินที่พบในแปลงนา"
            textStyle={[styles.cardTitle, { marginBottom: 0 }]}
            containerStyle={styles.cardTitleRow}
          >
            3. ชนิดดินในแปลง
          </ReadAloudLabel>
          <View style={styles.chipGroup}>
            {SOILS.map((x) => {
              const isSelected = soil === x;
              return (
                <TouchableOpacity
                  key={x}
                  style={[styles.chip, isSelected && styles.chipActive]}
                  onPress={() => setSoil(isSelected ? null : x)}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.chipText, isSelected && styles.chipTextActive]}>
                    {x}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {renderVoiceInput('soil')}
        </View>

        {/* ข้อ 4: ประวัติสารเคมี */}
        <View style={styles.card}>
          <ReadAloudLabel
            text="ประวัติการใช้สารเคมี เลือกข้อมูลการใช้สารเคมีในแปลง"
            textStyle={[styles.cardTitle, { marginBottom: 0 }]}
            containerStyle={styles.cardTitleRow}
          >
            4. ประวัติการใช้สารเคมี
          </ReadAloudLabel>
          <View style={styles.chipGroup}>
            {CHEM_HISTORY.map((x) => {
              const isSelected = chem === x;
              return (
                <TouchableOpacity
                  key={x}
                  style={[styles.chip, isSelected && styles.chipActive]}
                  onPress={() => setChem(isSelected ? null : x)}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.chipText, isSelected && styles.chipTextActive]}>
                    {x}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {renderVoiceInput('chemical')}
        </View>

        {/* ข้อ 5: สิ่งที่มีในแปลง */}
        <View style={styles.card}>
          <ReadAloudLabel
            text="สิ่งที่มีในแปลง เลือกสิ่งอำนวยความสะดวกหรือทรัพยากรที่มีได้หลายข้อ"
            textStyle={[styles.cardTitle, { marginBottom: 0 }]}
            containerStyle={styles.cardTitleRow}
          >
            5. สิ่งที่มีในแปลง (เลือกได้หลายข้อ)
          </ReadAloudLabel>
          <View style={styles.chipGroup}>
            {FACILITIES.map((x) => {
              const isSelected = facilities.includes(x);
              return (
                <TouchableOpacity
                  key={x}
                  style={[styles.chip, isSelected && styles.chipActive]}
                  onPress={() => toggle(facilities, setFacilities, x)}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.chipText, isSelected && styles.chipTextActive]}>
                    {isSelected ? '✓ ' : ''}{x}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {renderVoiceInput('facilities')}
        </View>

        {/* ข้อ 6: แนวทางการผลิต (ไม่ใช่ใบรับรอง — ใบรับรองออกโดยหน่วยรับรองภายนอก) */}
        <View style={styles.card}>
          <ReadAloudLabel
            text="แนวทางการผลิตที่ทำอยู่ เลือกได้หลายข้อ"
            textStyle={[styles.cardTitle, { marginBottom: 0 }]}
            containerStyle={styles.cardTitleRow}
          >
            6. แนวทางการผลิตที่ทำอยู่ (เลือกได้หลายข้อ)
          </ReadAloudLabel>
          <View style={styles.chipGroup}>
            {STANDARDS.map((x) => {
              const isSelected = standards.includes(x);
              return (
                <TouchableOpacity
                  key={x}
                  style={[styles.chip, isSelected && styles.chipActive]}
                  onPress={() => toggle(standards, setStandards, x)}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.chipText, isSelected && styles.chipTextActive]}>
                    {isSelected ? '✓ ' : ''}{x}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {renderVoiceInput('standards')}

          <Text style={styles.icsHint}>
            ข้อมูลนี้ช่วยให้เจ้าหน้าที่ ICS เตรียมลงตรวจ · ผลว่าเป็นอินทรีย์หรือไม่ ตัดสินโดยการตรวจของ ICS และหน่วยรับรอง (CB)
          </Text>
        </View>

        {/* ปุ่มบันทึกข้อมูล */}
        <TouchableOpacity
          style={[styles.saveBigBtn, !isFormComplete && styles.saveBigBtnDisabled]}
          onPress={save}
          disabled={!isFormComplete}
          activeOpacity={0.8}
        >
          <Text style={styles.saveBigBtnText}>
            {initialData ? '💾 บันทึกการแก้ไข' : '💾 บันทึกข้อมูลแปลงนา'}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#f5f8f4', // สีเขียวอ่อนมินิมอล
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

  // Stepper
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
    fontSize: 20,
    fontWeight: 'bold',
  },
  stepperValueBox: {
    alignItems: 'center',
  },
  stepperNumber: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#1d2a22',
  },
  stepperUnit: {
    fontSize: 13,
    color: '#16a34a',
    fontWeight: '600',
  },
  raiWarn: { fontSize: 13, color: '#b45309', fontWeight: '600', marginTop: 8, lineHeight: 20 },
  icsHint: {
    fontSize: 14,
    color: '#52645a',
    marginTop: 10,
    lineHeight: 21,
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