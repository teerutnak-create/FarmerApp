// กรรมการวิสาหกิจมอบ/ถอนบทบาทให้เจ้าหน้าที่ในกลุ่ม และอนุมัติคนที่สมัครเป็นกรรมการ
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Platform, StyleSheet } from 'react-native';
import { ActivityIndicator, ScrollView, View } from '../ui/Primitives';
import { TouchableOpacity } from '../ui/Touch';
import { Text } from '../ui/Typography';
import { ROLE_LABEL, roleKey } from '../../lib/roles';
import { listStaff, setStaffRole } from '../../services/staffRoleService';
import { notify } from '../../utils/notify';

const MODES = [
  { key: 'ics', label: 'ICS อย่างเดียว', result: 'ตรวจแปลงอย่างเดียว ไม่เห็นระบบเบิก' },
  { key: 'committee', label: 'กรรมการอย่างเดียว', result: 'ดูแลระบบเบิก ไม่เห็นงานตรวจแปลง' },
  { key: 'both', label: 'ควบทั้งสอง', result: 'สลับบทบาทได้ในบัญชีเดียว' },
];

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

export default function StaffRolesView({ user, onPendingCount }) {
  const [staff, setStaff] = useState(null);
  const [errorText, setErrorText] = useState('');
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(
    () =>
      listStaff(user)
        .then((list) => {
          setStaff(list);
          setErrorText('');
          onPendingCount?.(list.filter((s) => roleKey(s) === 'pending').length);
        })
        .catch((error) => setErrorText(error?.message || 'โหลดรายชื่อเจ้าหน้าที่ไม่สำเร็จ')),
    [user, onPendingCount]
  );

  useEffect(() => {
    load();
  }, [load]);

  const change = (person, mode, message) =>
    confirmAction(mode === 'reject' ? `ไม่รับคำขอของคุณ${person.name}` : `เปลี่ยนบทบาทคุณ${person.name}`, message, async () => {
      setBusyId(person.id);
      try {
        await setStaffRole(user, person.id, mode);
        await load();
      } catch (error) {
        notify('เปลี่ยนบทบาทไม่สำเร็จ', error?.message || 'กรุณาลองใหม่อีกครั้ง');
      } finally {
        setBusyId(null);
      }
    });

  if (errorText) {
    return (
      <View style={st.box}>
        <Text style={st.error}>{errorText}</Text>
        <TouchableOpacity style={st.retry} onPress={load}><Text style={st.retryText}>ลองใหม่</Text></TouchableOpacity>
      </View>
    );
  }
  if (!staff) return <View style={st.box}><ActivityIndicator size="small" color="#1d6b4e" /></View>;

  return (
    <ScrollView contentContainerStyle={st.list} showsVerticalScrollIndicator={false}>
      <Text style={st.hint}>
        กรรมการวิสาหกิจดูแลการเบิก คลัง และยอดค้างของกลุ่ม · คนที่ควบสองบทบาทจะมีปุ่มสลับในบัญชีเดียว
      </Text>
      {staff.map((person) => {
        const key = roleKey(person);
        const me = person.id === user?.id;
        const pending = key === 'pending';
        return (
          <View key={person.id} style={[st.card, pending && st.cardPending]}>
            <View style={st.row}>
              <Text style={st.name}>{person.name}{me ? ' (คุณ)' : ''}</Text>
              <Text style={[st.pill, pending && st.pillPending]}>{ROLE_LABEL[key]}</Text>
            </View>
            {!!(person.phone || person.login) && <Text style={st.sub}>{person.phone || person.login}</Text>}
            {me ? (
              <Text style={st.sub}>เปลี่ยนบทบาทของตัวเองไม่ได้ ให้กรรมการคนอื่นเปลี่ยนให้</Text>
            ) : busyId === person.id ? (
              <ActivityIndicator size="small" color="#1d6b4e" />
            ) : (
              <View style={st.options}>
                {MODES.map((m) => {
                  const on = key === m.key;
                  return (
                    <TouchableOpacity
                      key={m.key}
                      style={[st.option, on && st.optionOn]}
                      disabled={on}
                      onPress={() => change(person, m.key, `${ROLE_LABEL[m.key]}: ${m.result}`)}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={`ให้คุณ${person.name}เป็น ${m.label}`}
                    >
                      <Text style={[st.optionText, on && st.optionTextOn]}>{m.label}</Text>
                    </TouchableOpacity>
                  );
                })}
                {pending && (
                  <TouchableOpacity
                    style={[st.option, st.reject]}
                    onPress={() => change(person, 'reject', 'บัญชีนี้จะกลับเป็นบัญชีเกษตรกร')}
                    accessibilityLabel={`ไม่รับคำขอของคุณ${person.name}`}
                  >
                    <Text style={[st.optionText, st.rejectText]}>ไม่รับคำขอ</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
          </View>
        );
      })}
    </ScrollView>
  );
}

const st = StyleSheet.create({
  list: { padding: 16, gap: 10, paddingBottom: 32 },
  hint: { fontSize: 13, color: '#1d6b4e' },
  box: { padding: 24, gap: 12, alignItems: 'center' },
  error: { fontSize: 14, color: '#b91c1c', textAlign: 'center' },
  retry: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 20, borderRadius: 999, backgroundColor: '#0e3b2c' },
  retryText: { color: '#ffffff', fontWeight: '700' },
  card: { backgroundColor: '#ffffff', borderRadius: 20, padding: 14, gap: 8 },
  cardPending: { borderWidth: 2, borderColor: '#36d695' },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  name: { flexGrow: 1, fontSize: 16, fontWeight: '700', color: '#0e3b2c' },
  sub: { fontSize: 13, color: '#1d6b4e' },
  pill: { fontSize: 12, fontWeight: '700', color: '#0e3b2c', backgroundColor: '#d2f3e2', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden' },
  pillPending: { backgroundColor: '#fee2e2', color: '#b91c1c' },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 999, borderWidth: 1.5, borderColor: '#bff3d9' },
  optionOn: { backgroundColor: '#0e3b2c', borderColor: '#0e3b2c' },
  optionText: { fontSize: 13, fontWeight: '700', color: '#0e3b2c' },
  optionTextOn: { color: '#ffffff' },
  reject: { borderColor: '#fca5a5' },
  rejectText: { color: '#b91c1c' },
});
