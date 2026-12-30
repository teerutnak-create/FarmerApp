import React, { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  View,
  StyleSheet,
  ScrollView,
  SafeAreaView,
  StatusBar,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { TouchableOpacity } from '../components/ui/Touch';
import { FONT, Text, TextInput } from '../components/ui/Typography';
import DateTimePickerModal from 'react-native-modal-datetime-picker';
import { signIn, signUp } from '../services/accountService';
import {
  GlowCard,
  IntroTitle,
  PLANT,
  REVEAL_AT,
  REVEAL_DURATION,
  RicePlant,
  SceneBackground,
  ShineButton,
} from '../components/IntroScene';

const HERO_TOP = 12;

// เล่นอินโทรเต็มครั้งเดียวต่อการเปิดแอป (ออกจากระบบแล้วกลับมาจะไม่เล่นซ้ำ)
let introAlreadyPlayed = false;

// หมายเหตุใต้ฟอร์มสมัคร ตามบทบาทที่เลือก
const SIGN_UP_NOTE = {
  farmer: '🌾 กำลังสมัครบัญชีเกษตรกร',
  officer: 'เจ้าหน้าที่ ICS: ตรวจแปลงและดูแลบันทึกของเกษตรกร',
  committee: 'กรรมการวิสาหกิจ: ดูแลการเบิก คลัง และยอดค้าง · สมัครแล้วต้องรอกรรมการคนเดิมอนุมัติก่อนใช้งาน',
};

export default function LoginScreen({ onLogin }) {
  // โหมดหน้าจอ: 'signin' หรือ 'signup'
  const [isSignUp, setIsSignUp] = useState(false);

  // ข้อมูลสำหรับ Sign In
  const [login, setLogin] = useState('');
  const [pin, setPin] = useState('');

  // ข้อมูลสำหรับ Sign Up
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [dob, setDob] = useState(''); // เก็บวันที่ในรูปแบบข้อความ (เช่น 15/08/2535)
  const [isDatePickerVisible, setDatePickerVisibility] = useState(false); // ควบคุมเปิด/ปิด Modal ปฏิทิน
  const [newPin, setNewPin] = useState('');

  const [error, setError] = useState('');

  // ===== อินโทรก่อนเข้าฟอร์ม =====
  const { width, height } = useWindowDimensions();
  const [introDone, setIntroDone] = useState(() => introAlreadyPlayed);
  const [reveal] = useState(() => new Animated.Value(introAlreadyPlayed ? REVEAL_DURATION : 0));

  // ขนาดต้นข้าว: ใหญ่กลางจอตอนอินโทร แล้วย่อขึ้นไปเป็นส่วนหัวของฟอร์ม
  const plantScale = Math.min((height * 0.68) / PLANT.height, width / (PLANT.width + 20), 1.3);
  // ส่วนใต้ต้นข้าว (ชื่อแอป + การ์ด) สูงราว 625px จึงให้ต้นข้าวใช้พื้นที่ที่เหลือ
  const heroHeight = Math.min(240, Math.max(130, height - 625));

  useEffect(() => {
    if (introDone) {
      introAlreadyPlayed = true;
      reveal.setValue(REVEAL_DURATION);
      return undefined;
    }

    // ผู้ใช้ที่ตั้งค่าลดการเคลื่อนไหวจะข้ามอินโทร
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduceMotion) => {
        if (reduceMotion) setIntroDone(true);
      })
      .catch((motionError) => console.warn('Unable to read reduce motion setting:', motionError));

    const animation = Animated.sequence([
      Animated.delay(REVEAL_AT * 1000),
      Animated.timing(reveal, {
        toValue: REVEAL_DURATION,
        duration: REVEAL_DURATION * 1000,
        easing: Easing.linear,
        useNativeDriver: Platform.OS !== 'web',
      }),
    ]);
    animation.start(({ finished }) => {
      if (finished) setIntroDone(true);
    });
    return () => animation.stop();
  }, [introDone, reveal]);

  const lift = (outputRange) =>
    reveal.interpolate({
      inputRange: [0, 1.3],
      outputRange,
      easing: Easing.inOut(Easing.cubic),
      extrapolate: 'clamp',
    });
  const cardStyle = {
    opacity: reveal.interpolate({ inputRange: [2, 2.5], outputRange: [0, 1], extrapolate: 'clamp' }),
    transform: [
      {
        translateY: reveal.interpolate({
          inputRange: [2, 3],
          outputRange: [height * 0.6, 0],
          easing: Easing.out(Easing.cubic),
          extrapolate: 'clamp',
        }),
      },
    ],
    pointerEvents: introDone ? 'auto' : 'none',
  };

  // ฟังก์ชันสำหรับการเลือกวันที่จากปฏิทิน
  const showDatePicker = () => {
    setDatePickerVisibility(true);
  };

  const hideDatePicker = () => {
    setDatePickerVisibility(false);
  };

  const handleConfirmDate = (date) => {
    // แปลงวันที่ที่เลือกให้อยู่ในรูปแบบ DD/MM/YYYY (พ.ศ.)
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear() + 543; // แปลง ค.ศ. เป็น พ.ศ.
    setDob(`${day}/${month}/${year}`);
    hideDatePicker();
  };

  const normalizeWebDob = (value) => {
    const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value.trim());
    if (!match) return null;

    const first = Number(match[1]);
    const second = Number(match[2]);
    const yearBE = Number(match[3]);
    const year = yearBE - 543;
    if (year < 1) return null;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const toStoredDob = (day, month) => {
      const birthDate = new Date(year, month - 1, day);
      if (
        birthDate.getFullYear() !== year ||
        birthDate.getMonth() !== month - 1 ||
        birthDate.getDate() !== day ||
        birthDate > today
      ) {
        return null;
      }

      return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${yearBE}`;
    };

    return toStoredDob(first, second) || toStoredDob(second, first);
  };

  const getWebDateValue = () => {
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dob);
    if (!match) return '';

    const [, day, month, yearBE] = match;
    return `${Number(yearBE) - 543}-${month}-${day}`;
  };

  const getMaxWebDate = () => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  };

  const handleWebDateChange = (event) => {
    const value = event.target.value;
    if (!value) {
      setDob('');
      return;
    }

    const [year, month, day] = value.split('-');
    setDob(`${day}/${month}/${Number(year) + 543}`);
  };

  const [signUpRole, setSignUpRole] = useState('farmer');
  const [farmerCode, setFarmerCode] = useState('');

  // จัดการการ Sign In
  const handleSignIn = async () => {
    if (!login.trim() || !pin) {
      setError('กรุณากรอกข้อมูลให้ครบถ้วน');
      return;
    }

    try {
      const user = await signIn(login, pin);
      setError('');
      onLogin(user);
    } catch (authError) {
      setError(authError.message || 'เข้าสู่ระบบไม่สำเร็จ กรุณาลองอีกครั้ง');
    }
  };

  // จัดการการ Sign Up
  const handleSignUp = async () => {
    if (!name.trim() || !phone.trim() || !dob || !newPin) {
      setError('กรุณากรอกข้อมูลให้ครบทุกช่อง');
      return;
    }

    let normalizedDob = dob;
    if (Platform.OS === 'web') {
      normalizedDob = normalizeWebDob(dob);
      if (!normalizedDob) {
        setError('กรุณากรอกวันเกิดเป็น วัน/เดือน/ปี หรือ เดือน/วัน/ปี พ.ศ. และห้ามเป็นวันที่ในอนาคต');
        return;
      }
    }

    if (newPin.length < 6) {
      setError('รหัสผ่านต้องมีอย่างน้อย 6 หลัก');
      return;
    }

    try {
      const user = await signUp({
        role: signUpRole,
        farmerCode,
        name: name.trim(),
        phone: phone.trim(),
        dob: normalizedDob,
        password: newPin,
      });
      setError('');
      onLogin(user);
    } catch (authError) {
      setError(authError.message || 'สมัครสมาชิกไม่สำเร็จ กรุณาลองอีกครั้ง');
    }
  };

  const toggleMode = () => {
    setIsSignUp(!isSignUp);
    setError('');
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#a9ddf0" />
      <SceneBackground finished={introDone} ground={height / 2 + 180 * plantScale} />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        scrollEnabled={introDone}
      >
        <View style={styles.column}>
          {/* ต้นข้าว */}
          <View style={[styles.hero, { height: heroHeight }]}>
            <Animated.View
              style={{
                position: 'absolute',
                left: '50%',
                marginLeft: -280 * plantScale,
                top: heroHeight / 2 - 370 * plantScale,
                transformOrigin: `${280 * plantScale}px ${370 * plantScale}px`,
                transform: [
                  { translateY: lift([height / 2 - (HERO_TOP + heroHeight / 2), 0]) },
                  { scale: lift([1, heroHeight / (PLANT.height * plantScale)]) },
                ],
              }}
            >
              <RicePlant scale={plantScale} finished={introDone} />
            </Animated.View>
          </View>

          <IntroTitle reveal={reveal} />

          <Animated.View style={[styles.cardWrap, cardStyle]}>
            <GlowCard>
              {!isSignUp ? (
                /* ==================== หน้า SIGN IN ==================== */
                <View style={styles.formContainer}>
                  <Text style={styles.inputLabel}>เบอร์โทร / รหัสเจ้าหน้าที่</Text>
                  <TextInput
                    style={styles.input}
                    value={login}
                    onChangeText={setLogin}
                    autoCapitalize="none"
                    placeholder="08X-XXX-XXXX"
                    placeholderTextColor="#5b6f60"
                  />

                  <Text style={styles.inputLabel}>รหัสผ่าน</Text>
                  <TextInput
                    style={styles.input}
                    value={pin}
                    onChangeText={setPin}
                    secureTextEntry
                    keyboardType="number-pad"
                    placeholder="••••"
                    placeholderTextColor="#5b6f60"
                  />

                  {error !== '' && <Text style={styles.errorText}>{error}</Text>}

                  <ShineButton label="เข้าสู่ระบบ" onPress={handleSignIn} />

                  {/* ส่วนสลับไปหน้า Sign Up */}
                  <View style={styles.switchContainer}>
                    <Text style={styles.switchText}>ยังไม่มีบัญชี?</Text>
                    <TouchableOpacity style={styles.signUpButton} onPress={toggleMode}>
                      <Text style={styles.signUpButtonText}>สมัครสมาชิก</Text>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.hintBox}>
                    <Text style={styles.hintTitle}>🌾 บัญชีทดลองระบบ</Text>
                    <Text style={styles.hintText}>เกษตรกร: 0811111111 / 1234</Text>
                    <Text style={styles.hintText}>ICS + กรรมการวิสาหกิจ: officer01 / 9999</Text>
                    <Text style={styles.hintText}>ICS อย่างเดียว: officer02 / 9999</Text>
                    <Text style={styles.hintText}>กรรมการวิสาหกิจอย่างเดียว: committee01 / 9999</Text>
                  </View>
                </View>
              ) : (
                /* ==================== หน้า SIGN UP ==================== */ 
                <View style={styles.formContainer}>
                  <View style={styles.roleRow}>
                    {[['farmer', '🌾 เกษตรกร'], ['officer', 'เจ้าหน้าที่ ICS'], ['committee', 'กรรมการวิสาหกิจ']].map(([key, label]) => (
                      <TouchableOpacity
                        key={key}
                        style={[styles.roleChip, signUpRole === key && styles.roleChipActive]}
                        onPress={() => { setSignUpRole(key); setError(''); }}
                        accessibilityRole="button"
                        accessibilityState={{ selected: signUpRole === key }}
                      >
                        <Text style={[styles.roleChipText, signUpRole === key && styles.roleChipTextActive]}>{label}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  <Text style={styles.inputLabel}>ชื่อ-นามสกุล</Text>
                  <TextInput
                    style={styles.input}
                    value={name}
                    onChangeText={setName}
                    placeholder="ชื่อ-นามสกุล"
                    placeholderTextColor="#5b6f60"
                  />

                  <Text style={styles.inputLabel}>เบอร์โทรศัพท์</Text>
                  <TextInput
                    style={styles.input}
                    value={phone}
                    onChangeText={setPhone}
                    keyboardType="phone-pad"
                    autoCapitalize="none"
                    placeholder="เบอร์โทรศัพท์"
                    placeholderTextColor="#5b6f60"
                  />

                  {signUpRole === 'farmer' && (
                    <>
                      <Text style={styles.inputLabel}>รหัสเกษตรกร (ถ้ามี)</Text>
                      <TextInput
                        style={styles.input}
                        value={farmerCode}
                        onChangeText={setFarmerCode}
                        autoCapitalize="characters"
                        placeholder="รหัสที่ได้รับจากกลุ่ม"
                        placeholderTextColor="#5b6f60"
                      />
                    </>
                  )}

                  {/* ปุ่มกดเลือกวัน/เดือน/ปีเกิด แบบปฏิทิน */}
                  <Text style={styles.inputLabel}>วัน/เดือน/ปีเกิด</Text>
                  {Platform.OS === 'web' ? (
                    React.createElement('input', {
                      type: 'date',
                      value: getWebDateValue(),
                      max: getMaxWebDate(),
                      onChange: handleWebDateChange,
                      'aria-label': 'วันเดือนปีเกิด',
                      style: {
                        width: '100%',
                        height: 52,
                        boxSizing: 'border-box',
                        backgroundColor: '#ffffff',
                        borderRadius: 16,
                        padding: '0 20px',
                        fontFamily: FONT.semiBold,
                        fontSize: 17,
                        color: '#17301f',
                        marginBottom: 14,
                        border: '1.5px solid #8fa58d',
                      },
                    })
                  ) : (
                    <TouchableOpacity style={styles.datePickerInput} onPress={showDatePicker}>
                      <Text style={[styles.datePickerText, !dob && { color: '#5b6f60' }]}>
                        {dob ? `📅 ${dob}` : '📅 กดเพื่อเลือกวันเดือนปีเกิด'}
                      </Text>
                    </TouchableOpacity>
                  )}

                  {/* Modal ปฏิทินเลือกวันที่ */}
                  {Platform.OS !== 'web' && (
                    <DateTimePickerModal
                      isVisible={isDatePickerVisible}
                      mode="date"
                      onConfirm={handleConfirmDate}
                      onCancel={hideDatePicker}
                      confirmTextIOS="ตกลง"
                      cancelTextIOS="ยกเลิก"
                      maximumDate={new Date()} // ป้องกันเลือกวันที่ในอนาคต
                    />
                  )}

                  <Text style={styles.inputLabel}>รหัสผ่าน</Text>
                  <TextInput
                    style={styles.input}
                    value={newPin}
                    onChangeText={setNewPin}
                    secureTextEntry
                    keyboardType="number-pad"
                    placeholder="รหัสผ่านอย่างน้อย 6 หลัก"
                    placeholderTextColor="#5b6f60"
                  />

                  <View style={styles.roleNote}>
                    <Text style={styles.roleNoteText}>
                      {SIGN_UP_NOTE[signUpRole]}
                    </Text>
                  </View>

                  {error !== '' && <Text style={styles.errorText}>{error}</Text>}

                  <ShineButton label="สมัครสมาชิก" onPress={handleSignUp} />

                  {/* ส่วนสลับกลับไปหน้า Sign In */}
                  <View style={styles.switchContainer}>
                    <Text style={styles.switchText}>มีบัญชีอยู่แล้ว?</Text>
                    <TouchableOpacity style={styles.signUpButton} onPress={toggleMode}>
                      <Text style={styles.signUpButtonText}>เข้าสู่ระบบ</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </GlowCard>
          </Animated.View>
        </View>
      </ScrollView>

      {!introDone && (
        <TouchableOpacity
          style={styles.skipButton}
          onPress={() => setIntroDone(true)}
          accessibilityRole="button"
        >
          <Text style={styles.skipText}>ข้าม</Text>
        </TouchableOpacity>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#a9ddf0',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: HERO_TOP,
    paddingBottom: 24,
    paddingHorizontal: 18,
  },
  column: {
    width: '100%',
    maxWidth: 400,
    alignItems: 'center',
  },
  hero: {
    alignSelf: 'stretch',
    pointerEvents: 'none',
  },
  cardWrap: {
    alignSelf: 'stretch',
  },
  skipButton: {
    position: 'absolute',
    top: Platform.OS === 'android' ? 40 : 16,
    right: 16,
    minWidth: 72,
    height: 48,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#17693a',
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipText: {
    color: '#17301f',
    fontSize: 15,
    fontWeight: '600',
  },
  // --- Form & Inputs ---
  formContainer: {
    width: '100%',
    alignItems: 'center',
  },
  inputLabel: {
    color: '#17301f',
    fontSize: 14,
    fontWeight: '600',
    alignSelf: 'flex-start',
    marginBottom: 6,
    marginLeft: 10,
  },
  input: {
    width: '100%',
    height: 52,
    backgroundColor: '#ffffff',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#8fa58d',
    paddingHorizontal: 20,
    fontSize: 17,
    color: '#17301f',
    marginBottom: 14,
  },
  datePickerInput: {
    width: '100%',
    height: 52,
    backgroundColor: '#ffffff',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#8fa58d',
    paddingHorizontal: 20,
    justifyContent: 'center',
    marginBottom: 14,
  },
  datePickerText: {
    fontSize: 16,
    color: '#17301f',
  },
  // --- หมายเหตุประเภทบัญชี ---
  roleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, width: '100%', marginBottom: 14 },
  roleChip: { flexGrow: 1, alignItems: 'center', paddingVertical: 10, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1.5, borderColor: '#8fa58d' },
  roleChipActive: { backgroundColor: '#17693a', borderColor: '#17693a' },
  roleChipText: { fontSize: 15, color: '#17301f' },
  roleChipTextActive: { color: '#ffffff', fontWeight: 'bold' },
  roleNote: {
    width: '100%',
    backgroundColor: '#fbf8ec',
    borderRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#e3ddc4',
  },
  roleNoteText: {
    color: '#17693a',
    fontSize: 14,
    textAlign: 'center',
  },
  // --- สลับหน้า ---
  switchContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
  switchText: {
    color: '#4d5e50',
    fontSize: 14,
  },
  signUpButton: {
    paddingVertical: 10,
    paddingHorizontal: 6,
  },
  signUpButtonText: {
    color: '#17693a',
    fontSize: 15,
    fontWeight: 'bold',
    textDecorationLine: 'underline',
  },
  errorText: {
    color: '#b42318',
    fontSize: 14,
    marginBottom: 10,
    textAlign: 'center',
    fontWeight: '600',
  },
  // --- Hint Box ---
  hintBox: {
    marginTop: 8,
    padding: 10,
    backgroundColor: '#fbf8ec',
    borderRadius: 14,
    width: '100%',
    alignItems: 'center',
  },
  hintTitle: {
    color: '#17301f',
    fontSize: 14,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  hintText: {
    color: '#4d5e50',
    fontSize: 14,
  },
});
