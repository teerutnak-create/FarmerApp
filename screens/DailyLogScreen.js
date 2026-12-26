import React, { useState, useEffect } from 'react';
import {
  Image,
  StyleSheet,
  Alert,
  Platform,
  Modal,
} from 'react-native';
import { View, ScrollView, SafeAreaView, Switch } from '../components/ui/Primitives';
import { TouchableOpacity } from '../components/ui/Touch';
import { FONT, Text, TextInput } from '../components/ui/Typography';
import * as ImagePicker from 'expo-image-picker';
import AsyncStorage from '@react-native-async-storage/async-storage';
import ReadAloudLabel from '../components/ReadAloudLabel';
import { hasSelectionOrVoice } from '../utils/hasSelectionOrVoice';
import { themeStyle, useBrandRole, useThemeMode } from '../components/ui/theme';
import { pickPhoto } from '../lib/pickPhoto';
import { addExternalReceipt, voidExternalReceipt } from '../services/receiptService';
import { describeInput } from '../lib/logDetails';

const LAST_WATER_LEVEL_KEY = 'daily_log_last_water_level_v1';
const INPUT_SOURCES = ['ทำเอง', 'ธนาคารปุ๋ยหมัก', 'กลุ่ม/สหกรณ์', 'ซื้อ'];
const QUANTITY_PRESETS = ['5 กก.', '25 กก.', '50 กก.', '10 ลิตร'];
const SEED_TREATMENT_OPTIONS = ['ไม่คลุก', 'คลุกยา'];
const GMO_OPTIONS = ['ไม่ใช่ GMO', 'ไม่แน่ใจ'];
const MACHINERY_OPTIONS = ['ไม่ใช้', 'รถไถ', 'รถดำนา/หยอด', 'เครื่องพ่น', 'โดรน', 'รถเกี่ยว'];

export default function DailyLogScreen({ onSave, onClose, isOfficer = false, targetFarmer = null, initialData = null, user = null }) {
  const themeMode = useThemeMode();
  const brandRole = useBrandRole();
  // 🟢 ธีมสีสลับตาม Role
  const cardStyle = [styles.card, isOfficer && styles.cardOfficer];
  const themeBg = isOfficer ? '#f0f9ff' : '#f5f8f4';
  const themePrimary = isOfficer ? '#0284c7' : '#1b5e20';
  const themeSecondary = isOfficer ? '#0ea5e9' : '#16a34a';
  const themeLight = isOfficer ? '#e0f2fe' : '#e8f5e9';
  const themeBorder = isOfficer ? '#bae6fd' : '#c8e6c9';
  const themeActiveBg = isOfficer ? '#e0f2fe' : '#dcfce7';
  const themeActiveBorder = isOfficer ? '#0284c7' : '#16a34a';

  // 1. ระบบเลือก วัน / เดือน / ปี (พ.ศ.) 
  const today = new Date();
  const [day, setDay] = useState(today.getDate().toString());
  const [month, setMonth] = useState((today.getMonth() + 1).toString());
  const [year, setYear] = useState((today.getFullYear() + 543).toString());

  const [activePickerModal, setActivePickerModal] = useState(null); 

  const monthsList = [
    { id: '1', name: 'มกราคม' }, { id: '2', name: 'กุมภาพันธ์' }, { id: '3', name: 'มีนาคม' },
    { id: '4', name: 'เมษายน' }, { id: '5', name: 'พฤษภาคม' }, { id: '6', name: 'มิถุนายน' },
    { id: '7', name: 'กรกฎาคม' }, { id: '8', name: 'สิงหาคม' }, { id: '9', name: 'กันยายน' },
    { id: '10', name: 'ตุลาคม' }, { id: '11', name: 'พฤศจิกายน' }, { id: '12', name: 'ธันวาคม' },
  ];

  const daysList = Array.from({ length: 31 }, (_, i) => (i + 1).toString());
  const yearsList = [
    (today.getFullYear() + 543).toString(),
    (today.getFullYear() + 543 - 1).toString(),
    (today.getFullYear() + 543 - 2).toString(),
  ];

  // 2. กิจกรรมในแปลง
  const [selectedPlot, setSelectedPlot] = useState('');
  const [selectedActivity, setSelectedActivity] = useState('');
  const [activityNote, setActivityNote] = useState('');

  // 3. ปัจจัยการผลิตที่ใช้
  const [inputType, setInputType] = useState('');
  const [inputQuantity, setInputQuantity] = useState('');
  const [inputNote, setInputNote] = useState('');
  const [inputNotDone, setInputNotDone] = useState(false);
  const [inputSource, setInputSource] = useState('');
  const [receiptNo, setReceiptNo] = useState('');
  // รูปใบเสร็จของที่ซื้อจากข้างนอก (ปุ๋ย/ปัจจัย และวัตถุดิบน้ำหมัก/สารชีวภัณฑ์)
  const [inputReceipts, setInputReceipts] = useState([]);
  const [selfMadeReceipts, setSelfMadeReceipts] = useState([]);
  // id ในทะเบียนใบเสร็จ (เรียงตรงกับรูป) · null = ยังไม่ได้ลงทะเบียน
  const [inputReceiptIds, setInputReceiptIds] = useState([]);
  const [selfMadeReceiptIds, setSelfMadeReceiptIds] = useState([]);
  const [uploadingReceipt, setUploadingReceipt] = useState(null);
  const [seedTreatment, setSeedTreatment] = useState('');
  const [gmoStatus, setGmoStatus] = useState('');

  // 4. น้ำหมัก/สารทำเอง & ขออนุมัติ
  const [selfMadeFormula, setSelfMadeFormula] = useState('');
  const [requestIcsApproval, setRequestIcsApproval] = useState(false);
  const [selfMadeNote, setSelfMadeNote] = useState('');
  const [selfMadeNotDone, setSelfMadeNotDone] = useState(false);
  const [selfMadeRatio, setSelfMadeRatio] = useState('');

  // 5. การจัดการน้ำ
  const [waterSource, setWaterSource] = useState('');
  const [waterLevel, setWaterLevel] = useState('');
  const [waterNote, setWaterNote] = useState('');
  const [waterNotDone, setWaterNotDone] = useState(false);

  // 6. แรงงาน
  const [workerType, setWorkerType] = useState('');
  const [workerNote, setWorkerNote] = useState('');
  const [workerNotDone, setWorkerNotDone] = useState(false);
  const [machineryType, setMachineryType] = useState('');
  const [cleanedBeforeUse, setCleanedBeforeUse] = useState(false);


  const [additionalActivity, setAdditionalActivity] = useState('');
  const [additionalActivityPhotos, setAdditionalActivityPhotos] = useState([]);
  const [inputPhotos, setInputPhotos] = useState([]);
  const [selfMadePhotos, setSelfMadePhotos] = useState([]);
  const [waterPhotos, setWaterPhotos] = useState([]);
  const [workerPhotos, setWorkerPhotos] = useState([]);
  // ช่อง "อื่นๆ" ที่ผู้ใช้กำลังพิมพ์หรือพูดอยู่
  const [customFields, setCustomFields] = useState({});

  // 7. ความชื้น
  const [moistureValue, setMoistureValue] = useState('');
  const [moisturePhotos, setMoisturePhotos] = useState([]);

  useEffect(() => {
    if (initialData) {
      if (initialData.date) {
        const parts = initialData.date.split('/');
        if (parts.length === 3) {
          setDay(parseInt(parts[0], 10).toString());
          setMonth(parseInt(parts[1], 10).toString());
          setYear(parts[2]);
        }
      }
      if (initialData.plot) setSelectedPlot(initialData.plot);
      if (initialData.activity) setSelectedActivity(initialData.activity);
      if (initialData.activityNote) setActivityNote(initialData.activityNote);

      if (initialData.input) {
        if (initialData.input.type) setInputType(initialData.input.type);
        if (initialData.input.quantity) setInputQuantity(initialData.input.quantity);
        if (initialData.input.note) setInputNote(initialData.input.note);
        if (initialData.input.notDone !== undefined) setInputNotDone(initialData.input.notDone);
      }

      if (initialData.selfMade) {
        if (initialData.selfMade.formula) setSelfMadeFormula(initialData.selfMade.formula);
        if (initialData.selfMade.icsRequested !== undefined) setRequestIcsApproval(initialData.selfMade.icsRequested);
        if (initialData.selfMade.note) setSelfMadeNote(initialData.selfMade.note);
        if (initialData.selfMade.notDone !== undefined) setSelfMadeNotDone(initialData.selfMade.notDone);
      }

      if (initialData.water) {
        if (initialData.water.source) setWaterSource(initialData.water.source);
        if (initialData.water.level) setWaterLevel(initialData.water.level);
        if (initialData.water.note) setWaterNote(initialData.water.note);
        if (initialData.water.notDone !== undefined) setWaterNotDone(initialData.water.notDone);
      }

      if (initialData.worker) setWorkerType(initialData.worker);
      if (initialData.workerNote) setWorkerNote(initialData.workerNote);
      if (initialData.workerNotDone !== undefined) setWorkerNotDone(initialData.workerNotDone);
      if (initialData.input?.source) setInputSource(initialData.input.source);
      if (initialData.input?.receiptNo) setReceiptNo(initialData.input.receiptNo);
      setInputReceipts(initialData.input?.receiptPhotos || []);
      setSelfMadeReceipts(initialData.selfMade?.receiptPhotos || []);
      setInputReceiptIds(initialData.input?.receiptIds || []);
      setSelfMadeReceiptIds(initialData.selfMade?.receiptIds || []);
      if (initialData.input?.seedTreatment) setSeedTreatment(initialData.input.seedTreatment);
      if (initialData.input?.gmoStatus) setGmoStatus(initialData.input.gmoStatus);
      if (initialData.selfMade?.ratio) setSelfMadeRatio(initialData.selfMade.ratio);
      if (initialData.machinery) setMachineryType(initialData.machinery);
      setCleanedBeforeUse(Boolean(initialData.cleanedBeforeUse));

      // รองรับรูปเดี่ยวแบบเดิม และรูปจากอัลบั้มประจำวันที่เคยบันทึกไว้
      const loadPhotos = (list, tag, single) => {
        if (Array.isArray(list)) return list;
        const tagged = (initialData.photos || []).filter((photo) => photo.tag === tag).map((photo) => photo.uri);
        if (tagged.length) return tagged;
        return single ? [single] : [];
      };
      setInputPhotos(loadPhotos(initialData.input?.photoUris, 'ใบเสร็จ', initialData.input?.photoUri));
      setSelfMadePhotos(loadPhotos(initialData.selfMade?.photoUris, 'น้ำหมัก', initialData.selfMade?.photoUri));
      setWaterPhotos(loadPhotos(initialData.water?.photoUris, 'แปลง', initialData.water?.photoUri));
      setWorkerPhotos(loadPhotos(initialData.workerPhotoUris, 'เครื่องจักร', initialData.workerPhotoUri));
      if (initialData.additionalActivity) setAdditionalActivity(initialData.additionalActivity);
      setAdditionalActivityPhotos(initialData.additionalActivityPhotoUris
        || [initialData.additionalActivityPhotoUri].filter(Boolean));
      if (initialData.moisture !== undefined) setMoistureValue(initialData.moisture.toString());
      setMoisturePhotos(initialData.moisturePhotoUris || [initialData.moisturePhotoUri].filter(Boolean));
    }
  }, [initialData]);

  useEffect(() => {
    if (initialData) return;
    AsyncStorage.getItem(LAST_WATER_LEVEL_KEY)
      .then((saved) => {
        if (saved) setWaterLevel((current) => current || saved);
      })
      .catch(() => {});
  }, [initialData]);

  const showAlert = (title, message, callback) => {
    if (Platform.OS === 'web') {
      window.alert(`${title}\n${message}`);
      if (callback) callback();
    } else {
      Alert.alert(title, message, [{ text: 'ตกลง', onPress: callback }]);
    }
  };

  const takePhoto = async (setPhotos) => {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        showAlert('ต้องอนุญาตใช้กล้อง', 'กรุณาอนุญาตให้แอปใช้กล้องแล้วลองอีกครั้ง');
        return;
      }

      const result = await ImagePicker.launchCameraAsync({ quality: 0.5 });
      if (!result.canceled && result.assets?.[0]?.uri) {
        setPhotos((list) => [...list, result.assets[0].uri]);
      }
    } catch (error) {
      console.error('Capturing daily log photo failed:', error);
      showAlert('ถ่ายรูปไม่สำเร็จ', 'กรุณาลองถ่ายรูปอีกครั้ง');
    }
  };

  const renderPhotoField = (photos, setPhotos, sectionName) => (
    <View style={styles.photoField}>
      <Text style={styles.photoFieldLabel}>รูปประกอบหัวข้อนี้ (ไม่บังคับ)</Text>
      <TouchableOpacity
        style={[styles.photoButton, { backgroundColor: themePrimary }]}
        onPress={() => takePhoto(setPhotos)}
        accessibilityRole="button"
        accessibilityLabel={`ถ่ายรูปประกอบ${sectionName}`}
        activeOpacity={0.8}
      >
        <Text style={styles.photoButtonText}>
          {photos.length ? '📷 ถ่ายรูปเพิ่ม' : '📷 ถ่ายรูปประกอบ'}
        </Text>
      </TouchableOpacity>
      {photos.map((uri, index) => (
        <View key={`${uri}-${index}`} style={styles.photoPreviewContainer}>
          <Image source={{ uri }} style={styles.photoPreview} accessibilityLabel={`รูปประกอบ${sectionName}`} />
          <TouchableOpacity
            onPress={() => setPhotos((list) => list.filter((_, i) => i !== index))}
            accessibilityRole="button"
            accessibilityLabel={`ลบรูปประกอบ${sectionName}`}
            hitSlop={8}
          >
            <Text style={styles.removePhotoText}>ลบรูป</Text>
          </TouchableOpacity>
        </View>
      ))}
    </View>
  );

  // 🧾 ช่องแนบรูปใบเสร็จ: ถ่ายใหม่หรือเลือกรูปที่มีในเครื่อง
  // แนบแล้วลงทะเบียนใบเสร็จทันที (เรียงตามเวลาอัปโหลด) · ลบรูป = ยกเลิกใบเสร็จนั้น แต่ยังเก็บไว้ให้ตรวจย้อนหลัง
  const receiptFarmerId = isOfficer ? targetFarmer?.id : user?.id;
  const receiptState = {
    input: [inputReceipts, setInputReceipts, inputReceiptIds, setInputReceiptIds],
    selfMade: [selfMadeReceipts, setSelfMadeReceipts, selfMadeReceiptIds, setSelfMadeReceiptIds],
  };

  const addReceipt = async (section, camera) => {
    const [, setPhotos, , setIds] = receiptState[section];
    let picked;
    try {
      picked = await pickPhoto({ camera });
    } catch (error) {
      showAlert('เปิดรูปไม่ได้', error?.message || 'กรุณาตรวจสอบสิทธิ์กล้องหรือคลังภาพ');
      return;
    }
    if (!picked?.uri) return;
    setUploadingReceipt(section);
    let id = null;
    try {
      id = await addExternalReceipt(user, {
        farmerId: receiptFarmerId,
        image: picked.uri,
        section,
        receiptNo: section === 'input' ? receiptNo : '',
      });
    } catch (error) {
      showAlert('ยังไม่ได้ลงทะเบียนใบเสร็จ', `${error?.message || 'บันทึกไม่สำเร็จ'}\nรูปยังแนบอยู่ในบันทึกนี้`);
    } finally {
      setUploadingReceipt(null);
    }
    setPhotos((list) => [...list, picked.uri]);
    setIds((list) => [...list, id]);
  };

  const removeReceipt = (section, index) => {
    const [, setPhotos, ids, setIds] = receiptState[section];
    const id = ids[index];
    setPhotos((list) => list.filter((_, i) => i !== index));
    setIds((list) => list.filter((_, i) => i !== index));
    if (id) {
      voidExternalReceipt(user, { id, farmerId: receiptFarmerId, reason: 'ลบรูปออกจากบันทึกประจำวัน' })
        .catch((error) => showAlert('ยกเลิกใบเสร็จไม่สำเร็จ', error?.message || 'กรุณาลองใหม่'));
    }
  };

  const renderReceiptField = (section, sectionName) => {
    const receipts = receiptState[section][0];
    return (
    <View style={[styles.receiptBox, { borderColor: themeBorder }]}>
      <Text style={[styles.receiptTitle, { color: themePrimary }]}>🧾 รูปใบเสร็จ (กรณีซื้อจากข้างนอก)</Text>
      <Text style={styles.receiptHint}>แนบแล้วเก็บเข้าทะเบียนใบเสร็จทันที ดูย้อนหลังได้ที่ "ใบเสร็จของฉัน"</Text>
      <View style={styles.receiptRow}>
        <TouchableOpacity
          style={[styles.receiptBtn, { borderColor: themePrimary }]}
          onPress={() => addReceipt(section, true)}
          disabled={uploadingReceipt === section}
          accessibilityRole="button"
          accessibilityLabel={`ถ่ายรูปใบเสร็จ${sectionName}`}
        >
          <Text style={[styles.receiptBtnText, { color: themePrimary }]}>📷 ถ่ายรูปใบเสร็จ</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.receiptBtn, { borderColor: themePrimary }]}
          onPress={() => addReceipt(section, false)}
          disabled={uploadingReceipt === section}
          accessibilityRole="button"
          accessibilityLabel={`เลือกรูปใบเสร็จ${sectionName}`}
        >
          <Text style={[styles.receiptBtnText, { color: themePrimary }]}>🖼️ เลือกจากเครื่อง</Text>
        </TouchableOpacity>
      </View>
      {uploadingReceipt === section && <Text style={styles.receiptHint}>กำลังลงทะเบียนใบเสร็จ...</Text>}
      {receipts.length > 0 && (
        <View style={styles.receiptThumbs}>
          {receipts.map((uri, index) => (
            <View key={`${String(uri).slice(-24)}-${index}`} style={styles.receiptThumbWrap}>
              <Image source={{ uri }} style={styles.receiptThumb} accessibilityLabel={`ใบเสร็จ${sectionName} ${index + 1}`} />
              <TouchableOpacity
                onPress={() => removeReceipt(section, index)}
                accessibilityRole="button"
                accessibilityLabel={`ลบใบเสร็จ${sectionName} ${index + 1}`}
                hitSlop={8}
              >
                <Text style={styles.removePhotoText}>ลบรูป</Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>
      )}
    </View>
    );
  };

  // 🎙️ สถานะการฟังเสียง (เก็บชื่อหมวดที่กำลังฟังอยู่)
  const [listeningSection, setListeningSection] = useState(null);
  const recognitionRef = React.useRef(null);
  const nativeVoiceRef = React.useRef(null);
  const nativeVoiceBaseRef = React.useRef('');

  useEffect(() => () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch (error) {
        console.error('Stopping web speech recognition during cleanup failed:', error);
      }
      recognitionRef.current = null;
    }
    if (nativeVoiceRef.current) {
      nativeVoiceRef.current.destroy().catch((error) => {
        console.error('Cleaning up voice recognition failed:', error);
      });
      nativeVoiceRef.current = null;
    }
  }, []);

  const handleSpeechToText = async (currentText, setTextFunc, sectionName, replaceText = false) => {
    if (listeningSection) {
      if (Platform.OS === 'web' && recognitionRef.current) {
        recognitionRef.current.stop();
      } else if (nativeVoiceRef.current) {
        nativeVoiceRef.current.stop().catch((error) => {
          console.error('Stopping voice recognition failed:', error);
          showAlert('หยุดฟังไม่สำเร็จ', 'กรุณาลองอีกครั้ง');
        });
      }
      return;
    }

    if (Platform.OS === 'web') {
      if (typeof window === 'undefined') return;
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) {
        showAlert('ไม่รองรับ', 'เบราว์เซอร์นี้ไม่รองรับการพูดเพื่อพิมพ์ แนะนำให้ใช้ Google Chrome');
        return;
      }

      const rec = new SR();
      rec.lang = 'th-TH';
      rec.interimResults = replaceText;
      rec.continuous = false;

      rec.onstart = () => setListeningSection(sectionName);
      rec.onresult = (e) => {
        const text = e.results[0][0].transcript;
        if (replaceText) {
          setTextFunc(text);
        } else {
          setTextFunc((prev) => (prev ? `${prev} ${text}` : text));
        }
      };
      rec.onerror = (e) => {
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
          showAlert('ไม่ได้รับอนุญาตใช้ไมโครโฟน', 'กรุณาอนุญาตการใช้ไมค์ในเบราว์เซอร์แล้วลองใหม่');
        }
      };
      rec.onend = () => {
        recognitionRef.current = null;
        setListeningSection(null);
      };

      recognitionRef.current = rec;
      try {
        rec.start();
      } catch (err) {
        recognitionRef.current = null;
        setListeningSection(null);
        console.error('Starting web speech recognition failed:', err);
        showAlert('เริ่มฟังเสียงไม่สำเร็จ', 'กรุณาลองอีกครั้ง');
      }
      return;
    }

    try {
      const Voice = require('@react-native-voice/voice').default;
      nativeVoiceRef.current = Voice;
      const available = await Voice.isAvailable();
      if (!available) {
        showAlert('ไม่รองรับการรู้จำเสียง', 'กรุณาตรวจสอบบริการแปลงเสียงเป็นข้อความในอุปกรณ์');
        return;
      }

      nativeVoiceBaseRef.current = String(currentText || '').trim();
      const applyTranscript = (event) => {
        const transcript = event.value?.[0]?.trim();
        if (transcript) {
          const base = nativeVoiceBaseRef.current;
          setTextFunc(replaceText || !base ? transcript : `${base} ${transcript}`);
        }
      };
      Voice.onSpeechResults = (event) => {
        applyTranscript(event);
      };
      Voice.onSpeechPartialResults = (event) => {
        applyTranscript(event);
      };
      Voice.onSpeechEnd = () => setListeningSection(null);
      Voice.onSpeechError = (event) => {
        setListeningSection(null);
        console.error('Voice recognition failed:', event.error);
        showAlert('จับเสียงไม่สำเร็จ', 'กรุณาอนุญาตใช้ไมโครโฟนแล้วลองอีกครั้ง');
      };

      setListeningSection(sectionName);
      await Voice.start('th-TH');
    } catch (error) {
      setListeningSection(null);
      console.error('Starting voice recognition failed:', error);
      showAlert('เริ่มฟังเสียงไม่สำเร็จ', 'กรุณาตรวจสอบสิทธิ์ไมโครโฟนแล้วลองอีกครั้ง');
    }
  };

  const renderSpeechBox = (value, onChangeText, onSpeak, sectionName, placeholder) => (
    <View style={[styles.speechInputContainer, { borderColor: themeBorder }]}>
      <TextInput
        style={styles.speechInput}
        placeholder={placeholder}
        value={value}
        onChangeText={onChangeText}
        accessibilityLabel={sectionName}
        multiline
      />
      <TouchableOpacity style={[styles.micBtn, { backgroundColor: themePrimary }]} onPress={onSpeak}>
        <Text style={styles.micBtnText}>{listeningSection === sectionName ? '🔴 กำลังฟัง... (กดเพื่อหยุด)' : '🎙️ พูดเพื่อพิมพ์'}</Text>
      </TouchableOpacity>
    </View>
  );

  const renderOtherField = (key, options, value, setValue, sectionName) => {
    const shown = customFields[key] || !options.includes(value) ? value : '';
    const change = (text) => {
      setCustomFields((fields) => ({ ...fields, [key]: true }));
      setValue(text);
    };
    return (
      <>
        <Text style={[styles.subLabel, styles.labelRow, { color: themePrimary }]}>อื่นๆ:</Text>
        {renderSpeechBox(shown, change, () => handleSpeechToText(shown, change, sectionName, true), sectionName, 'พิมพ์อื่นๆ หรือกดไมค์เพื่อพูด...')}
      </>
    );
  };

  const handlePlotVoice = () =>
    handleSpeechToText(selectedPlot, setSelectedPlot, 'เลือกแปลง', true);

  // 🟢 ฟังก์ชันบันทึกข้อมูล พร้อมแสดงป๊อปอัปแจ้งเตือนและเด้งกลับหน้าหลักทันทีเมื่อกด OK
  const handleSave = () => {
    const missingFields = [];
    if (!hasSelectionOrVoice(selectedPlot, '')) missingFields.push('แปลงนา');
    if (!hasSelectionOrVoice(selectedActivity, activityNote)) missingFields.push('กิจกรรมประจำวัน');
    if (
      !inputNotDone &&
      (!hasSelectionOrVoice(inputType, inputNote) ||
        !hasSelectionOrVoice(inputQuantity, inputNote))
    ) {
      missingFields.push('ปุ๋ยและปัจจัยที่ใช้');
    }
    if (!selfMadeNotDone && !hasSelectionOrVoice(selfMadeFormula, selfMadeNote)) {
      missingFields.push('น้ำหมักหรือสารทำเอง');
    }
    if (
      !waterNotDone &&
      (!hasSelectionOrVoice(waterSource, waterNote) ||
        (waterSource === 'บ่อน้ำประจำแปลง' && !hasSelectionOrVoice(waterLevel, waterNote)))
    ) {
      missingFields.push('การจัดการน้ำ');
    }
    if (!workerNotDone && !hasSelectionOrVoice(workerType, workerNote)) {
      missingFields.push('ผู้ปฏิบัติงานและเครื่องจักร');
    }
    if (missingFields.length > 0) {
      showAlert(
        'ข้อมูลไม่ครบถ้วน',
        `กรุณาเลือกข้อมูลหรือบันทึกข้อความเสียงในหัวข้อ: ${missingFields.join(', ')}`
      );
      return;
    }

    const enteredDay = Number(day);
    const enteredMonth = Number(month);
    const enteredYear = Number(year);
    const calendarYear = enteredYear >= 2400 ? enteredYear - 543 : enteredYear;
    const selectedDate = new Date(calendarYear, enteredMonth - 1, enteredDay);
    if (
      !Number.isInteger(enteredDay) ||
      !Number.isInteger(enteredMonth) ||
      !Number.isInteger(enteredYear) ||
      selectedDate.getFullYear() !== calendarYear ||
      selectedDate.getMonth() !== enteredMonth - 1 ||
      selectedDate.getDate() !== enteredDay
    ) {
      showAlert('วันที่ไม่ถูกต้อง', 'กรุณาเลือกวันที่มีอยู่จริงในปฏิทิน');
      return;
    }

    const formattedDate = `${day.padStart(2, '0')}/${month.padStart(2, '0')}/${year}`;
    const logData = {
      date: formattedDate,
      plot: selectedPlot,
      activity: selectedActivity,
      activityNote,
      input: {
        type: inputType,
        source: inputSource,
        receiptNo: receiptNo.trim(),
        receiptPhotos: inputReceipts,
        receiptIds: inputReceiptIds,
        seedTreatment: inputType === 'เมล็ดพันธุ์' ? seedTreatment : '',
        gmoStatus: inputType === 'เมล็ดพันธุ์' ? gmoStatus : '',
        quantity: inputQuantity,
        note: inputNote,
        notDone: inputNotDone,
        photoUri: inputPhotos[0],
        photoUris: inputPhotos,
      },
      selfMade: {
        formula: selfMadeFormula,
        ratio: selfMadeRatio.trim(),
        icsRequested: requestIcsApproval,
        receiptPhotos: selfMadeReceipts,
        receiptIds: selfMadeReceiptIds,
        note: selfMadeNote,
        notDone: selfMadeNotDone,
        photoUri: selfMadePhotos[0],
        photoUris: selfMadePhotos,
      },
      water: {
        source: waterSource,
        level: waterLevel,
        note: waterNote,
        notDone: waterNotDone,
        photoUri: waterPhotos[0],
        photoUris: waterPhotos,
      },
      worker: workerType,
      workerNote,
      workerNotDone,
      machinery: workerNotDone ? '' : machineryType,
      cleanedBeforeUse: workerNotDone ? false : cleanedBeforeUse,
      workerPhotoUri: workerPhotos[0],
      workerPhotoUris: workerPhotos,
      photos: undefined,
      additionalActivity,
      additionalActivityPhotoUri: additionalActivityPhotos[0],
      additionalActivityPhotoUris: additionalActivityPhotos,
      moisture: moistureValue ? parseFloat(moistureValue) : undefined,
      moisturePhotoUri: moisturePhotos[0],
      moisturePhotoUris: moisturePhotos,
      category: 'ACTIVITY',
      timestamp: new Date().toISOString(),
    };

    // บันทึกที่มาจากแชท: เก็บรายการกิจกรรม/ปัจจัยหลายรายการไว้ · รายการปัจจัยแรกใช้ค่าที่แก้ในฟอร์ม
    if (Array.isArray(initialData?.activities) || Array.isArray(initialData?.inputs)) {
      const chatInputs = Array.isArray(initialData.inputs) ? initialData.inputs : [];
      const firstEdited = inputNotDone ? null : {
        ...(chatInputs[0] || {}),
        ...logData.input,
        amount: chatInputs[0] && logData.input.quantity === initialData.input?.quantity ? chatInputs[0].amount : null,
        unit: chatInputs[0] && logData.input.quantity === initialData.input?.quantity ? chatInputs[0].unit : '',
      };
      logData.activities = (initialData.activities || []).filter((act) => selectedActivity.split(', ').includes(act.name));
      logData.inputs = [firstEdited, ...chatInputs.slice(1)].filter(Boolean);
      logData.recordedVia = initialData.recordedVia || 'chat';
      if (initialData.input?.withdrawalReceiptId && logData.input.receiptNo === initialData.input.receiptNo) {
        logData.input.withdrawalReceiptId = initialData.input.withdrawalReceiptId;
      }
    }

    // จำระดับน้ำล่าสุดไว้ใช้ครั้งถัดไป
    if (!waterNotDone && waterLevel) {
      AsyncStorage.setItem(LAST_WATER_LEVEL_KEY, waterLevel).catch(() => {});
    }

    // 1. เซฟข้อมูลลงระบบ
    if (onSave) {
      onSave(initialData ? initialData.type : 'บันทึกกิจกรรมประจำวัน', logData);
    }

    // 2. 🟢 แสดง Pop-up แจ้งเตือน + พอกด OK แล้วจะเรียก onClose() เด้งกลับหน้าหลักทันที!
    showAlert('บันทึกสำเร็จ ✅', `บันทึกข้อมูลวันที่ ${formattedDate} เรียบร้อยแล้ว`, () => {
      if (onClose) onClose();
    });
  };

  // ช่องเลือกวันที่บนเว็บ: แคปซูล และเปลี่ยนสีตามธีม (สว่าง/มืด, เขียว/ฟ้า)
  const webSelectStyle = themeStyle({
    fontFamily: FONT.semiBold,
    width: '100%', padding: '10px 4px 10px 10px', borderRadius: '999px',
    borderWidth: '2px', borderStyle: 'solid', borderColor: themePrimary,
    fontSize: '15px', fontWeight: 'bold', backgroundColor: '#ffffff', color: themePrimary,
    boxSizing: 'border-box', outline: 'none', cursor: 'pointer',
  }, themeMode === 'dark', brandRole);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: themeBg }]}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        
        {/* หัวข้อด้านบน */}
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={[styles.backBtn, { backgroundColor: themeLight }]}>
            <Text style={[styles.backText, { color: themePrimary }]}>◀ ย้อนกลับ</Text>
          </TouchableOpacity>
          <View style={styles.headerTextBox}>
            <Text style={[styles.headerTitle, { color: themePrimary }]}>
              {initialData ? '✏️ แก้ไขบันทึกกิจกรรม' : isOfficer ? '📝 ฟอร์มเจ้าหน้าที่ (บันทึกแทน)' : '📝 บันทึกกิจกรรมแปลง'}
            </Text>
            {isOfficer && targetFarmer && (
              <Text style={{ fontSize: 11, color: '#475569', marginTop: 2 }}>
                กำลังบันทึกข้อมูลให้: คุณ{targetFarmer.name}
              </Text>
            )}
          </View>
        </View>

        {/* 1. เลือก วัน / เดือน / ปี (พ.ศ.) */}
        <View style={cardStyle}>
          <ReadAloudLabel
            text="วันที่และกิจกรรมในแปลง ใช้บันทึกวันที่ทำกิจกรรม แปลงที่ทำ และกิจกรรมที่ดำเนินการ"
            color={themePrimary}
            textStyle={[styles.sectionTitle, { color: themePrimary }]}
            containerStyle={styles.sectionTitleRow}
          >
            📅 1. เลือกวันที่ และ กิจกรรมในแปลง
          </ReadAloudLabel>
          
          <ReadAloudLabel
            text="วันที่บันทึกกิจกรรม ใช้ระบุวัน เดือน และปีพุทธศักราชที่ทำกิจกรรมในแปลง"
            color={themePrimary}
            textStyle={styles.label}
            containerStyle={styles.labelRow}
          >
            วันที่บันทึกกิจกรรม (วัน / เดือน / ปี พ.ศ.):
          </ReadAloudLabel>
          <View style={styles.dateSelectorRow}>
            <View style={styles.selectBoxContainer}>
              <Text style={styles.selectBoxLabel}>วัน</Text>
              {Platform.OS === 'web' ? (
                <select value={day} onChange={(e) => setDay(e.target.value)} style={webSelectStyle}>
                  {daysList.map((d) => (<option key={d} value={d}>{d}</option>))}
                </select>
              ) : (
                <TouchableOpacity style={[styles.mobileSelectBtn, { borderColor: themePrimary }]} onPress={() => setActivePickerModal('day')}>
                  <Text style={[styles.mobileSelectText, { color: themePrimary }]}>{day}</Text>
                </TouchableOpacity>
              )}
            </View>

            <View style={[styles.selectBoxContainer, { flex: 2 }]}>
              <Text style={styles.selectBoxLabel}>เดือน</Text>
              {Platform.OS === 'web' ? (
                <select value={month} onChange={(e) => setMonth(e.target.value)} style={webSelectStyle}>
                  {monthsList.map((m) => (<option key={m.id} value={m.id}>{m.name}</option>))}
                </select>
              ) : (
                <TouchableOpacity style={[styles.mobileSelectBtn, { borderColor: themePrimary }]} onPress={() => setActivePickerModal('month')}>
                  <Text style={[styles.mobileSelectText, { color: themePrimary }]}>
                    {monthsList.find((item) => item.id === month)?.name || month}
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            <View style={styles.selectBoxContainer}>
              <Text style={styles.selectBoxLabel}>ปี พ.ศ.</Text>
              {Platform.OS === 'web' ? (
                <select value={year} onChange={(e) => setYear(e.target.value)} style={webSelectStyle}>
                  {yearsList.map((y) => (<option key={y} value={y}>{y}</option>))}
                </select>
              ) : (
                <TouchableOpacity style={[styles.mobileSelectBtn, { borderColor: themePrimary }]} onPress={() => setActivePickerModal('year')}>
                  <Text style={[styles.mobileSelectText, { color: themePrimary }]}>{year}</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          <ReadAloudLabel
            text="เลือกแปลงที่ทำกิจกรรม เพื่อระบุว่าข้อมูลนี้เป็นของแปลงใด"
            color={themePrimary}
            textStyle={styles.label}
            containerStyle={styles.labelRow}
          >
            เลือกแปลงของคุณ:
          </ReadAloudLabel>
          <View style={styles.chipGroup}>
            {['แปลงหลัก', 'แปลงที่ 2', 'แปลงผักไหม', 'แปลงอื่น', 'แปลงไม่ขอรับรอง'].map((p) => (
              <TouchableOpacity
                key={p}
                style={[styles.bigChip, selectedPlot === p && { backgroundColor: themeActiveBg, borderColor: themeActiveBorder }]}
                onPress={() => setSelectedPlot((current) => current === p ? '' : p)}
              >
                <Text style={[styles.bigChipText, selectedPlot === p && { color: themeActiveBorder, fontWeight: 'bold' }]}>
                  {selectedPlot === p ? `✓ ${p}` : p}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <View style={[styles.plotVoiceContainer, { borderColor: themeBorder }]}>
            <TextInput
              style={styles.plotVoiceInput}
              placeholder="พิมพ์ชื่อแปลง หรือกดพูดเพื่อเลือกแปลง"
              placeholderTextColor="#9ca3af"
              value={selectedPlot}
              onChangeText={setSelectedPlot}
              accessibilityLabel="ชื่อแปลงนา"
            />
            <TouchableOpacity
              style={[styles.micBtn, { backgroundColor: themePrimary }]}
              onPress={handlePlotVoice}
              accessibilityRole="button"
              accessibilityLabel={listeningSection === 'เลือกแปลง' ? 'หยุดฟังชื่อแปลง' : 'พูดชื่อแปลง'}
              activeOpacity={0.8}
            >
              <Text style={styles.micBtnText}>
                {listeningSection === 'เลือกแปลง' ? '🔴 กำลังฟัง... (กดเพื่อหยุด)' : '🎙️ พูดชื่อแปลง'}
              </Text>
            </TouchableOpacity>
          </View>

          <ReadAloudLabel
            text="เลือกกิจกรรมที่ทำในแปลงวันนี้ เช่น เตรียมดิน ปลูก ใส่ปุ๋ย กำจัดวัชพืช หรือให้น้ำ"
            color={themePrimary}
            textStyle={styles.label}
            containerStyle={styles.labelRow}
          >
            วันนี้ทำอะไรในแปลง:
          </ReadAloudLabel>
          <View style={styles.chipGroup}>
            {['เตรียมดิน', 'ปลูก', 'ใส่ปุ๋ย', 'กำจัดวัชพืช', 'ให้น้ำ'].map((act) => (
              <TouchableOpacity
                key={act}
                style={[styles.bigChip, selectedActivity === act && { backgroundColor: themeActiveBg, borderColor: themeActiveBorder }]}
                onPress={() => setSelectedActivity((current) => current === act ? '' : act)}
              >
                <Text style={[styles.bigChipText, selectedActivity === act && { color: themeActiveBorder, fontWeight: 'bold' }]}>
                  {selectedActivity === act ? `✓ ${act}` : act}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <ReadAloudLabel
            text="รายละเอียดกิจกรรมเพิ่มเติม ใช้บันทึกข้อมูลที่ต้องการอธิบายเพิ่มจากกิจกรรมที่เลือก"
            color={themePrimary}
            textStyle={[styles.subLabel, { color: themePrimary }]}
            containerStyle={styles.labelRow}
          >
            รายละเอียดกิจกรรมเพิ่มเติม:
          </ReadAloudLabel>
          <View style={[styles.speechInputContainer, { borderColor: themeBorder }]}>
            <TextInput
              style={styles.speechInput}
              placeholder="พิมพ์เพิ่มเติม หรือกดไมค์เพื่อพูด..."
              value={activityNote}
              onChangeText={setActivityNote}
              multiline
            />
            <TouchableOpacity style={[styles.micBtn, { backgroundColor: themePrimary }]} onPress={() => handleSpeechToText(activityNote, setActivityNote, 'กิจกรรม')}>
              <Text style={styles.micBtnText}>{listeningSection === 'กิจกรรม' ? '🔴 กำลังฟัง... (กดเพื่อหยุด)' : '🎙️ พูดเพื่อพิมพ์'}</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* 2. ปัจจัยการผลิตที่ใช้ */}
        <View style={cardStyle}>
          <ReadAloudLabel
            text="ปุ๋ยและปัจจัยที่ใช้ ใช้บันทึกชนิดและปริมาณของปุ๋ย เมล็ดพันธุ์ หรือวัสดุที่ใช้ในการเพาะปลูก"
            color={themePrimary}
            textStyle={[styles.sectionTitle, { color: themePrimary }]}
            containerStyle={styles.sectionTitleRow}
          >
            📦 2. ปุ๋ยและปัจจัยที่ใช้
          </ReadAloudLabel>
          {Array.isArray(initialData?.inputs) && initialData.inputs.length > 1 ? (
            <View style={styles.chatExtraBox}>
              <Text style={styles.chatExtraTitle}>รายการจากแชท (ช่องด้านล่างแก้ได้เฉพาะรายการแรก)</Text>
              {initialData.inputs.map((inp, idx) => (
                <Text key={`chat-input-${idx}`} style={styles.chatExtraLine}>{idx + 1}. {describeInput(inp)}{inp.receiptNo ? ` · ใบเสร็จ ${inp.receiptNo}` : ''}</Text>
              ))}
            </View>
          ) : null}
          <TouchableOpacity
            style={[
              styles.bigChip,
              inputNotDone && { backgroundColor: '#fff7ed', borderColor: '#f97316' },
            ]}
            onPress={() => setInputNotDone((notDone) => !notDone)}
          >
            <Text style={[styles.bigChipText, inputNotDone && { color: '#c2410c', fontWeight: 'bold' }]}>
              {inputNotDone ? '✓ วันนี้ไม่ได้ทำกิจกรรมนี้' : 'วันนี้ไม่ได้ทำกิจกรรมนี้'}
            </Text>
          </TouchableOpacity>

          {!inputNotDone && (
            <>
          <ReadAloudLabel
            text="ชนิดที่ใช้ เลือกปุ๋ยหรือปัจจัยการผลิตที่ใช้ในแปลง"
            color={themePrimary}
            textStyle={styles.label}
            containerStyle={styles.labelRow}
          >
            ชนิดที่ใช้:
          </ReadAloudLabel>
          <View style={styles.chipGroup}>
            {['ปุ๋ยหมัก', 'แหนแดง', 'ปุ๋ยคอก', 'เมล็ดพันธุ์'].map((t) => (
              <TouchableOpacity
                key={t}
                style={[styles.bigChip, inputType === t && { backgroundColor: themeActiveBg, borderColor: themeActiveBorder }]}
                onPress={() => { setCustomFields((fields) => ({ ...fields, input: false })); setInputType((current) => current === t ? '' : t); }}
              >
                <Text style={[styles.bigChipText, inputType === t && { color: themeActiveBorder, fontWeight: 'bold' }]}>
                  {inputType === t ? `✓ ${t}` : t}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          {renderOtherField('input', ['ปุ๋ยหมัก', 'แหนแดง', 'ปุ๋ยคอก', 'เมล็ดพันธุ์'], inputType, setInputType, 'ชนิดปัจจัยอื่นๆ')}

          <Text style={[styles.label, styles.labelRow]}>แหล่งที่มา/ผู้ขาย:</Text>
          <View style={styles.chipGroup}>
            {INPUT_SOURCES.map((o) => (
              <TouchableOpacity
                key={o}
                style={[styles.bigChip, inputSource === o && { backgroundColor: themeActiveBg, borderColor: themeActiveBorder }]}
                onPress={() => setInputSource((current) => current === o ? '' : o)}
              >
                <Text style={[styles.bigChipText, inputSource === o && { color: themeActiveBorder, fontWeight: 'bold' }]}>
                  {inputSource === o ? `✓ ${o}` : o}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <TextInput
            style={[styles.textField, { borderColor: themeBorder }]}
            placeholder="เลขที่ใบเสร็จ (ถ้ามี)"
            value={receiptNo}
            onChangeText={setReceiptNo}
          />
          {renderReceiptField('input', 'ปุ๋ยและปัจจัย')}
          {renderPhotoField(inputPhotos, setInputPhotos, 'แหล่งที่มาและใบเสร็จ')}
          {inputType === 'เมล็ดพันธุ์' && (
            <>
          <Text style={[styles.label, styles.labelRow]}>การคลุกยาเมล็ดพันธุ์:</Text>
          <View style={styles.chipGroup}>
            {SEED_TREATMENT_OPTIONS.map((o) => (
              <TouchableOpacity
                key={o}
                style={[styles.bigChip, seedTreatment === o && { backgroundColor: themeActiveBg, borderColor: themeActiveBorder }]}
                onPress={() => setSeedTreatment((current) => current === o ? '' : o)}
              >
                <Text style={[styles.bigChipText, seedTreatment === o && { color: themeActiveBorder, fontWeight: 'bold' }]}>
                  {seedTreatment === o ? `✓ ${o}` : o}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={[styles.label, styles.labelRow]}>สถานะ GMO:</Text>
          <View style={styles.chipGroup}>
            {GMO_OPTIONS.map((o) => (
              <TouchableOpacity
                key={o}
                style={[styles.bigChip, gmoStatus === o && { backgroundColor: themeActiveBg, borderColor: themeActiveBorder }]}
                onPress={() => setGmoStatus((current) => current === o ? '' : o)}
              >
                <Text style={[styles.bigChipText, gmoStatus === o && { color: themeActiveBorder, fontWeight: 'bold' }]}>
                  {gmoStatus === o ? `✓ ${o}` : o}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
            </>
          )}

          <ReadAloudLabel
            text="ปริมาณที่ใช้ เลือกจำนวนหรือปริมาณปัจจัยการผลิตที่ใช้"
            color={themePrimary}
            textStyle={styles.label}
            containerStyle={styles.labelRow}
          >
            ปริมาณที่ใช้:
          </ReadAloudLabel>
          <View style={styles.chipGroup}>
            {['1 ถุง/กระสอบ', '2-3 กระสอบ', '5 กระสอบขึ้นไป', '10-20 ลิตร', ...QUANTITY_PRESETS].map((q) => (
              <TouchableOpacity
                key={q}
                style={[styles.bigChip, inputQuantity === q && { backgroundColor: themeActiveBg, borderColor: themeActiveBorder }]}
                onPress={() => setInputQuantity((current) => current === q ? '' : q)}
              >
                <Text style={[styles.bigChipText, inputQuantity === q && { color: themeActiveBorder, fontWeight: 'bold' }]}>
                  {inputQuantity === q ? `✓ ${q}` : q}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <ReadAloudLabel
            text="รายละเอียดปุ๋ยหรือปัจจัยเพิ่มเติม ใช้ระบุข้อมูลเพิ่มเติมของสิ่งที่นำมาใช้"
            color={themePrimary}
            textStyle={[styles.subLabel, { color: themePrimary }]}
            containerStyle={styles.labelRow}
          >
            รายละเอียดปุ๋ย/ปัจจัยเพิ่มเติม:
          </ReadAloudLabel>
          <View style={[styles.speechInputContainer, { borderColor: themeBorder }]}>
            <TextInput
              style={styles.speechInput}
              placeholder="พิมพ์เพิ่มเติม หรือกดไมค์เพื่อพูด..."
              value={inputNote}
              onChangeText={setInputNote}
              multiline
            />
            <TouchableOpacity style={[styles.micBtn, { backgroundColor: themePrimary }]} onPress={() => handleSpeechToText(inputNote, setInputNote, 'ปัจจัยการผลิต')}>
              <Text style={styles.micBtnText}>{listeningSection === 'ปัจจัยการผลิต' ? '🔴 กำลังฟัง... (กดเพื่อหยุด)' : '🎙️ พูดเพื่อพิมพ์'}</Text>
            </TouchableOpacity>
          </View>
            </>
          )}
        </View>

        {/* 3. น้ำหมัก/สารทำเอง & สิทธิ์การขออนุญาต */}
        <View style={cardStyle}>
          <ReadAloudLabel
            text="น้ำหมักหรือสารทำเอง ใช้บันทึกสูตรที่ใช้และรายละเอียดของสารที่ทำขึ้นเอง"
            color={themePrimary}
            textStyle={[styles.sectionTitle, { color: themePrimary }]}
            containerStyle={styles.sectionTitleRow}
          >
            🧪 3. น้ำหมัก / สารทำเอง
          </ReadAloudLabel>
          <TouchableOpacity
            style={[
              styles.bigChip,
              selfMadeNotDone && { backgroundColor: '#fff7ed', borderColor: '#f97316' },
            ]}
            onPress={() => setSelfMadeNotDone((notDone) => !notDone)}
          >
            <Text style={[styles.bigChipText, selfMadeNotDone && { color: '#c2410c', fontWeight: 'bold' }]}>
              {selfMadeNotDone ? '✓ วันนี้ไม่ได้ทำกิจกรรมนี้' : 'วันนี้ไม่ได้ทำกิจกรรมนี้'}
            </Text>
          </TouchableOpacity>
          {!selfMadeNotDone && (
            <>
          <ReadAloudLabel
            text="สูตรน้ำหมักที่ใช้ เลือกสูตรน้ำหมักหรือสารทำเองที่ใช้ในแปลง"
            color={themePrimary}
            textStyle={styles.label}
            containerStyle={styles.labelRow}
          >
            สูตรน้ำหมักที่ใช้:
          </ReadAloudLabel>
          <View style={styles.chipGroup}>
            {['น้ำหมักชีวภาพ', 'น้ำหมักมูลสุกร', 'น้ำหมักเปลือกสับปะรด', 'ฮอร์โมนไข่'].map((f) => (
              <TouchableOpacity
                key={f}
                style={[styles.bigChip, selfMadeFormula === f && { backgroundColor: themeActiveBg, borderColor: themeActiveBorder }]}
                onPress={() => { setCustomFields((fields) => ({ ...fields, formula: false })); setSelfMadeFormula((current) => current === f ? '' : f); }}
              >
                <Text style={[styles.bigChipText, selfMadeFormula === f && { color: themeActiveBorder, fontWeight: 'bold' }]}>
                  {selfMadeFormula === f ? `✓ ${f}` : f}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          {renderOtherField('formula', ['น้ำหมักชีวภาพ', 'น้ำหมักมูลสุกร', 'น้ำหมักเปลือกสับปะรด', 'ฮอร์โมนไข่'], selfMadeFormula, setSelfMadeFormula, 'สูตรน้ำหมักอื่นๆ')}

          <Text style={[styles.label, styles.labelRow]}>วัตถุดิบ/สัดส่วน (ย่อ):</Text>
          {renderSpeechBox(selfMadeRatio, setSelfMadeRatio, () => handleSpeechToText(selfMadeRatio, setSelfMadeRatio, 'วัตถุดิบและสัดส่วน'), 'วัตถุดิบและสัดส่วน', 'เช่น ปลา 3 : กากน้ำตาล 1')}
          {renderReceiptField('selfMade', 'วัตถุดิบน้ำหมักและสารชีวภัณฑ์')}

          <View style={styles.switchRow}>
            <ReadAloudLabel
              text="แจ้งขออนุญาตระบบไอซีเอส เปิดใช้เมื่อต้องการส่งคำขออนุมัติสำหรับสูตรน้ำหมักหรือสารทำเอง"
              color={themePrimary}
              textStyle={[styles.switchLabel, { color: themePrimary }]}
              containerStyle={styles.switchLabelRow}
            >
              แจ้งขออนุญาตระบบ ICS
            </ReadAloudLabel>
            <Switch
              value={requestIcsApproval}
              onValueChange={setRequestIcsApproval}
              trackColor={{ true: themeSecondary }}
            />
          </View>

          <ReadAloudLabel
            text="รายละเอียดสูตรน้ำหมักเพิ่มเติม ใช้บันทึกส่วนผสมหรือข้อมูลอื่นของสูตร"
            color={themePrimary}
            textStyle={[styles.subLabel, { color: themePrimary }]}
            containerStyle={styles.labelRow}
          >
            รายละเอียดสูตรน้ำหมักเพิ่มเติม:
          </ReadAloudLabel>
          <View style={[styles.speechInputContainer, { borderColor: themeBorder }]}>
            <TextInput
              style={styles.speechInput}
              placeholder="พิมพ์เพิ่มเติม หรือกดไมค์เพื่อพูด..."
              value={selfMadeNote}
              onChangeText={setSelfMadeNote}
              multiline
            />
            <TouchableOpacity style={[styles.micBtn, { backgroundColor: themePrimary }]} onPress={() => handleSpeechToText(selfMadeNote, setSelfMadeNote, 'น้ำหมักสารทำเอง')}>
              <Text style={styles.micBtnText}>{listeningSection === 'น้ำหมักสารทำเอง' ? '🔴 กำลังฟัง... (กดเพื่อหยุด)' : '🎙️ พูดเพื่อพิมพ์'}</Text>
            </TouchableOpacity>
          </View>
            </>
          )}
          {renderPhotoField(selfMadePhotos, setSelfMadePhotos, 'น้ำหมักหรือสารทำเอง')}
        </View>

        {/* 4. แหล่งน้ำ */}
        <View style={cardStyle}>
          <ReadAloudLabel
            text="การจัดการน้ำ ใช้บันทึกแหล่งน้ำ ระดับน้ำ และรายละเอียดการจัดการน้ำในแปลง"
            color={themePrimary}
            textStyle={[styles.sectionTitle, { color: themePrimary }]}
            containerStyle={styles.sectionTitleRow}
          >
            💧 4. การจัดการน้ำ
          </ReadAloudLabel>
          <TouchableOpacity
            style={[
              styles.bigChip,
              waterNotDone && { backgroundColor: '#fff7ed', borderColor: '#f97316' },
            ]}
            onPress={() => setWaterNotDone((notDone) => !notDone)}
          >
            <Text style={[styles.bigChipText, waterNotDone && { color: '#c2410c', fontWeight: 'bold' }]}>
              {waterNotDone ? '✓ วันนี้ไม่ได้ทำกิจกรรมนี้' : 'วันนี้ไม่ได้ทำกิจกรรมนี้'}
            </Text>
          </TouchableOpacity>

          {!waterNotDone && (
            <>
          <ReadAloudLabel
            text="แหล่งน้ำที่ใช้ เลือกแหล่งน้ำที่นำมาใช้ในแปลง"
            color={themePrimary}
            textStyle={styles.label}
            containerStyle={styles.labelRow}
          >
            แหล่งน้ำที่ใช้:
          </ReadAloudLabel>
          <View style={styles.chipGroup}>
            {['บ่อน้ำประจำแปลง', 'ธนาคารน้ำใต้ดิน', 'ระบบโซลาร์เซลล์', 'น้ำชลประทาน'].map((w) => (
              <TouchableOpacity
                key={w}
                style={[styles.bigChip, waterSource === w && { backgroundColor: themeActiveBg, borderColor: themeActiveBorder }]}
                onPress={() => { setCustomFields((fields) => ({ ...fields, water: false })); setWaterSource((current) => current === w ? '' : w); }}
              >
                <Text style={[styles.bigChipText, waterSource === w && { color: themeActiveBorder, fontWeight: 'bold' }]}>
                  {waterSource === w ? `✓ ${w}` : w}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          {renderOtherField('water', ['บ่อน้ำประจำแปลง', 'ธนาคารน้ำใต้ดิน', 'ระบบโซลาร์เซลล์', 'น้ำชลประทาน'], waterSource, setWaterSource, 'แหล่งน้ำอื่นๆ')}

          <ReadAloudLabel
            text="ระดับน้ำในบ่อ เลือกระดับน้ำปัจจุบัน เช่น ปกติ น้ำลดลง หรือแห้งขอด"
            color={themePrimary}
            textStyle={styles.label}
            containerStyle={styles.labelRow}
          >
            ระดับน้ำในบ่อ:
          </ReadAloudLabel>
          <View style={styles.chipGroup}>
            {['ปกติ', 'น้ำลดลง', 'แห้งขอด'].map((l) => (
              <TouchableOpacity
                key={l}
                style={[styles.bigChip, waterLevel === l && { backgroundColor: themeActiveBg, borderColor: themeActiveBorder }]}
                onPress={() => setWaterLevel((current) => current === l ? '' : l)}
              >
                <Text style={[styles.bigChipText, waterLevel === l && { color: themeActiveBorder, fontWeight: 'bold' }]}>
                  {waterLevel === l ? `✓ ${l}` : l}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <ReadAloudLabel
            text="รายละเอียดเรื่องน้ำเพิ่มเติม ใช้บันทึกข้อมูลการจัดการน้ำที่ต้องการอธิบายเพิ่ม"
            color={themePrimary}
            textStyle={[styles.subLabel, { color: themePrimary }]}
            containerStyle={styles.labelRow}
          >
            รายละเอียดเรื่องน้ำเพิ่มเติม:
          </ReadAloudLabel>
          <View style={[styles.speechInputContainer, { borderColor: themeBorder }]}>
            <TextInput
              style={styles.speechInput}
              placeholder="พิมพ์เพิ่มเติม หรือกดไมค์เพื่อพูด..."
              value={waterNote}
              onChangeText={setWaterNote}
              multiline
            />
            <TouchableOpacity style={[styles.micBtn, { backgroundColor: themePrimary }]} onPress={() => handleSpeechToText(waterNote, setWaterNote, 'การจัดการน้ำ')}>
              <Text style={styles.micBtnText}>{listeningSection === 'การจัดการน้ำ' ? '🔴 กำลังฟัง... (กดเพื่อหยุด)' : '🎙️ พูดเพื่อพิมพ์'}</Text>
            </TouchableOpacity>
          </View>
            </>
          )}
          {renderPhotoField(waterPhotos, setWaterPhotos, 'การจัดการน้ำ')}
        </View>

        {/* 5. แรงงาน */}
        <View style={cardStyle}>
          <ReadAloudLabel
            text="ผู้ปฏิบัติงานและเครื่องจักร ใช้บันทึกผู้ทำกิจกรรมและรายละเอียดแรงงานหรือเครื่องจักรที่ใช้"
            color={themePrimary}
            textStyle={[styles.sectionTitle, { color: themePrimary }]}
            containerStyle={styles.sectionTitleRow}
          >
            👨‍🌾 5. ผู้ปฏิบัติงาน & เครื่องจักร
          </ReadAloudLabel>
          <TouchableOpacity
            style={[
              styles.bigChip,
              workerNotDone && { backgroundColor: '#fff7ed', borderColor: '#f97316' },
            ]}
            onPress={() => setWorkerNotDone((notDone) => !notDone)}
          >
            <Text style={[styles.bigChipText, workerNotDone && { color: '#c2410c', fontWeight: 'bold' }]}>
              {workerNotDone ? '✓ วันนี้ไม่ได้ทำกิจกรรมนี้' : 'วันนี้ไม่ได้ทำกิจกรรมนี้'}
            </Text>
          </TouchableOpacity>
          {!workerNotDone && (
            <>
          <ReadAloudLabel
            text="ประเภทผู้ปฏิบัติงาน เลือกว่าเป็นแรงงานในครัวเรือน การจ้างแรงงาน หรือกลุ่มวานแรง"
            color={themePrimary}
            textStyle={styles.label}
            containerStyle={styles.labelRow}
          >
            ประเภทผู้ปฏิบัติงาน:
          </ReadAloudLabel>
          <View style={styles.chipGroup}>
            {['ทำเองในครัวเรือน', 'จ้างแรงงาน', 'กลุ่มวานแรง'].map((wrk) => (
              <TouchableOpacity
                key={wrk}
                style={[styles.bigChip, workerType === wrk && { backgroundColor: themeActiveBg, borderColor: themeActiveBorder }]}
                onPress={() => { setCustomFields((fields) => ({ ...fields, worker: false })); setWorkerType((current) => current === wrk ? '' : wrk); }}
              >
                <Text style={[styles.bigChipText, workerType === wrk && { color: themeActiveBorder, fontWeight: 'bold' }]}>
                  {workerType === wrk ? `✓ ${wrk}` : wrk}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          {renderOtherField('worker', ['ทำเองในครัวเรือน', 'จ้างแรงงาน', 'กลุ่มวานแรง'], workerType, setWorkerType, 'ผู้ปฏิบัติงานอื่นๆ')}

          <Text style={[styles.label, styles.labelRow]}>เครื่องจักรที่ใช้:</Text>
          <View style={styles.chipGroup}>
            {MACHINERY_OPTIONS.map((o) => (
              <TouchableOpacity
                key={o}
                style={[styles.bigChip, machineryType === o && { backgroundColor: themeActiveBg, borderColor: themeActiveBorder }]}
                onPress={() => { setCustomFields((fields) => ({ ...fields, machinery: false })); setMachineryType((current) => current === o ? '' : o); }}
              >
                <Text style={[styles.bigChipText, machineryType === o && { color: themeActiveBorder, fontWeight: 'bold' }]}>
                  {machineryType === o ? `✓ ${o}` : o}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          {renderOtherField('machinery', MACHINERY_OPTIONS, machineryType, setMachineryType, 'เครื่องจักรอื่นๆ')}
          <View style={styles.switchRow}>
            <Text style={[styles.switchLabel, styles.switchLabelRow]}>ล้างทำความสะอาดก่อนใช้</Text>
            <Switch value={cleanedBeforeUse} onValueChange={setCleanedBeforeUse} trackColor={{ true: themeSecondary }} />
          </View>

          <ReadAloudLabel
            text="รายละเอียดผู้ปฏิบัติงานเพิ่มเติม ใช้ระบุจำนวนแรงงานหรือรายละเอียดอื่นเกี่ยวกับผู้ทำกิจกรรม"
            color={themePrimary}
            textStyle={[styles.subLabel, { color: themePrimary }]}
            containerStyle={styles.labelRow}
          >
            รายละเอียดผู้ปฏิบัติงานเพิ่มเติม:
          </ReadAloudLabel>
          <View style={[styles.speechInputContainer, { borderColor: themeBorder }]}>
            <TextInput
              style={styles.speechInput}
              placeholder="พิมพ์เพิ่มเติม หรือกดไมค์เพื่อพูด..."
              value={workerNote}
              onChangeText={setWorkerNote}
              multiline
            />
            <TouchableOpacity style={[styles.micBtn, { backgroundColor: themePrimary }]} onPress={() => handleSpeechToText(workerNote, setWorkerNote, 'แรงงานเครื่องจักร')}>
              <Text style={styles.micBtnText}>{listeningSection === 'แรงงานเครื่องจักร' ? '🔴 กำลังฟัง... (กดเพื่อหยุด)' : '🎙️ พูดเพื่อพิมพ์'}</Text>
            </TouchableOpacity>
          </View>
            </>
          )}
          {renderPhotoField(workerPhotos, setWorkerPhotos, 'ผู้ปฏิบัติงานและเครื่องจักร')}
        </View>

        {/* 6. กิจกรรมเพิ่มเติม */}
        <View style={cardStyle}>
          <ReadAloudLabel
            text="กิจกรรมที่ทำเพิ่มเติม ใช้ระบุกิจกรรมอื่นที่ไม่ได้อยู่ในรายการกิจกรรมข้างต้น"
            color={themePrimary}
            textStyle={[styles.sectionTitle, { color: themePrimary }]}
            containerStyle={styles.sectionTitleRow}
          >
            🌱 6. กิจกรรมที่ทำเพิ่มเติมนอกเหนือจากกิจกรรมข้างต้น
          </ReadAloudLabel>
          <View style={[styles.speechInputContainer, { borderColor: themeBorder }]}>
            <TextInput
              style={styles.speechInput}
              placeholder="ระบุกิจกรรมเพิ่มเติม (ถ้ามี)"
              value={additionalActivity}
              onChangeText={setAdditionalActivity}
              multiline
            />
            <TouchableOpacity style={[styles.micBtn, { backgroundColor: themePrimary }]} onPress={() => handleSpeechToText(additionalActivity, setAdditionalActivity, 'กิจกรรมเพิ่มเติม')}>
              <Text style={styles.micBtnText}>{listeningSection === 'กิจกรรมเพิ่มเติม' ? '🔴 กำลังฟัง... (กดเพื่อหยุด)' : '🎙️ พูดเพื่อพิมพ์'}</Text>
            </TouchableOpacity>
          </View>
          {renderPhotoField(additionalActivityPhotos, setAdditionalActivityPhotos, 'กิจกรรมเพิ่มเติม')}
        </View>

        {/* 7. ความชื้น */}
        {isOfficer && (
          <View style={[styles.card, { borderColor: themeBorder, borderWidth: 2 }]}>
            <ReadAloudLabel
              text="ค่าความชื้น กรอกเปอร์เซ็นต์ความชื้นของข้าวเปลือกเพื่อบันทึกค่าที่วัดได้"
              color={themePrimary}
              textStyle={[styles.sectionTitle, { color: themePrimary }]}
              containerStyle={styles.sectionTitleRow}
            >
              💧 7. ระบุค่าความชื้น
            </ReadAloudLabel>
            <Text style={{ fontSize: 11, color: '#64748b', marginBottom: 8 }}>
              หากกรอกความชื้นด้วย ระบบจะปลดล็อกสถานะ "วัดความชื้น" ให้เกษตรกรทันที
            </Text>
            <TextInput
              style={[styles.speechInput, { borderColor: themePrimary, fontWeight: 'bold' }]}
              placeholder="ระบุค่าความชื้น (%) เช่น 14.5"
              keyboardType="numeric"
              value={moistureValue}
              onChangeText={setMoistureValue}
            />
            {renderPhotoField(moisturePhotos, setMoisturePhotos, 'ค่าความชื้น')}
          </View>
        )}

        {/* ปุ่มบันทึก */}
        <TouchableOpacity style={[styles.saveBtnLarge, { backgroundColor: themeSecondary }]} onPress={handleSave}>
          <Text style={styles.saveBtnTextLarge}>
            {initialData ? '💾 บันทึกการแก้ไข' : '💾 กดเพื่อบันทึกข้อมูล'}
          </Text>
        </TouchableOpacity>

      </ScrollView>

      {/* MODAL เลือกวัน/เดือน/ปี */}
      <Modal visible={activePickerModal !== null} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={[styles.modalTitle, { color: themePrimary }]}>
              {activePickerModal === 'day' && 'เลือกวัน'}
              {activePickerModal === 'month' && 'เลือกเดือน'}
              {activePickerModal === 'year' && 'เลือกปี พ.ศ.'}
            </Text>

            <ScrollView style={{ maxHeight: 250, marginVertical: 10 }}>
              {activePickerModal === 'day' &&
                daysList.map((d) => (
                  <TouchableOpacity
                    key={d}
                    style={[styles.pickerItem, day === d && { backgroundColor: themeActiveBg }]}
                    onPress={() => {
                      setDay(d);
                      setActivePickerModal(null);
                    }}
                  >
                    <Text style={[styles.pickerItemText, day === d && { color: themePrimary, fontWeight: 'bold' }]}>
                      วันที่ {d}
                    </Text>
                  </TouchableOpacity>
                ))}

              {activePickerModal === 'month' &&
                monthsList.map((m) => (
                  <TouchableOpacity
                    key={m.id}
                    style={[styles.pickerItem, month === m.id && { backgroundColor: themeActiveBg }]}
                    onPress={() => {
                      setMonth(m.id);
                      setActivePickerModal(null);
                    }}
                  >
                    <Text style={[styles.pickerItemText, month === m.id && { color: themePrimary, fontWeight: 'bold' }]}>
                      {m.name}
                    </Text>
                  </TouchableOpacity>
                ))}

              {activePickerModal === 'year' &&
                yearsList.map((y) => (
                  <TouchableOpacity
                    key={y}
                    style={[styles.pickerItem, year === y && { backgroundColor: themeActiveBg }]}
                    onPress={() => {
                      setYear(y);
                      setActivePickerModal(null);
                    }}
                  >
                    <Text style={[styles.pickerItemText, year === y && { color: themePrimary, fontWeight: 'bold' }]}>
                      พ.ศ. {y}
                    </Text>
                  </TouchableOpacity>
                ))}
            </ScrollView>

            <TouchableOpacity
              style={styles.modalCloseBtn}
              onPress={() => setActivePickerModal(null)}
            >
              <Text style={styles.modalCloseText}>ปิด</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  receiptBox: { borderWidth: 1, borderRadius: 14, padding: 12, marginTop: 10, marginBottom: 6, backgroundColor: '#ffffff' },
  receiptTitle: { fontSize: 15, fontWeight: '800', marginBottom: 2 },
  receiptHint: { fontSize: 12.5, color: '#6b7280', marginBottom: 8 },
  receiptRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  receiptBtn: { borderWidth: 1.5, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14, backgroundColor: '#ffffff' },
  receiptBtnText: { fontWeight: '700', fontSize: 14 },
  receiptThumbs: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 },
  receiptThumbWrap: { alignItems: 'center' },
  receiptThumb: { width: 84, height: 84, borderRadius: 10, backgroundColor: '#f3f4f6' },
  container: { flex: 1, backgroundColor: '#f5f8f4' },
  content: { padding: 14, gap: 14, paddingBottom: 40 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  backBtn: { backgroundColor: '#e8f5e9', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, marginRight: 10 },
  backText: { color: '#15693a', fontWeight: 'bold', fontSize: 14 },
  headerTitle: { fontSize: 18, fontWeight: 'bold', color: '#1d2a22' },

  card: { boxShadow: '0 6px 18px rgba(34, 94, 52, 0.10)', borderColor: '#e3ebe4', borderWidth: 1, backgroundColor: '#ffffff', borderRadius: 22, padding: 16,},
  cardOfficer: { borderColor: '#dbeafa', boxShadow: '0 6px 18px rgba(30, 80, 140, 0.10)' },
  headerTextBox: { flex: 1 },
  sectionTitle: { fontSize: 16, fontWeight: 'bold', color: '#1d2a22' },
  chatExtraBox: { backgroundColor: '#f1f8f4', borderRadius: 10, padding: 10, marginBottom: 10, borderWidth: 1, borderColor: '#d2e6da' },
  chatExtraTitle: { fontSize: 13, fontWeight: 'bold', color: '#2e5d45', marginBottom: 4 },
  chatExtraLine: { fontSize: 14, color: '#1d2a22', marginTop: 2 },
  sectionTitleRow: { marginBottom: 10 },
  label: { fontSize: 14, fontWeight: 'bold', color: '#374151' },
  labelRow: { marginTop: 10, marginBottom: 6 },
  subLabel: { fontSize: 12, fontWeight: 'bold', color: '#1d2a22' },

  dateSelectorRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  selectBoxContainer: { flex: 1 },
  selectBoxLabel: { fontSize: 10, fontWeight: 'bold', color: '#6b7280', marginBottom: 2 },
  mobileSelectBtn: {
    backgroundColor: '#ffffff',
    borderWidth: 2,
    borderColor: '#2e7d32',
    borderRadius: 14,
    padding: 10,
    alignItems: 'center',
  },
  mobileSelectText: { fontSize: 14, fontWeight: 'bold', color: '#1d2a22' },

  chipGroup: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 6 },
  bigChip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: '#f3f4f6',
    borderWidth: 1.5,
    borderColor: '#d1d5db',
  },
  bigChipActive: { backgroundColor: '#dcfce7', borderColor: '#16a34a' },
  bigChipText: { fontSize: 13, color: '#374151', fontWeight: '600' },
  bigChipTextActive: { color: '#15693a', fontWeight: 'bold' },

  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#f3f4f6',
  },
  switchLabel: { fontSize: 14, fontWeight: 'bold', color: '#1d2a22' },
  switchLabelRow: { flex: 1 },

  plotVoiceContainer: {
    marginTop: 8,
    gap: 6,
    backgroundColor: '#fafafa',
    padding: 8,
    borderRadius: 16,
    borderWidth: 1,
  },
  plotVoiceInput: {
    minHeight: 40,
    fontSize: 14,
    color: '#1f2937',
  },
  speechInputContainer: {
    gap: 6,
    backgroundColor: '#fafafa',
    padding: 8,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e5e7eb',
  },
  speechInput: {
    fontSize: 13,
    color: '#1f2937',
    minHeight: 40,
    textAlignVertical: 'top',
  },
  textField: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: '#1f2937',
    backgroundColor: '#fafafa',
  },
  photoField: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    gap: 8,
  },
  photoFieldLabel: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#475569',
  },
  photoButton: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 999,
  },
  photoButtonText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: 'bold',
  },
  photoPreviewContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  photoPreview: {
    width: 140,
    height: 105,
    borderRadius: 16,
    backgroundColor: '#f1f5f9',
  },
  removePhotoText: {
    color: '#dc2626',
    fontSize: 13,
    fontWeight: 'bold',
  },
  micBtn: {
    backgroundColor: '#1f8a4c',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 999,
    alignSelf: 'flex-start',
  },
  micBtnText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: 'bold',
  },

  saveBtnLarge: {
    borderBottomColor: 'rgba(0,0,0,0.22)',
    borderBottomWidth: 5,
    backgroundColor: '#1f8a4c',
    paddingVertical: 18,
    borderRadius: 999,
    alignItems: 'center',
    marginTop: 8,
  },
  saveBtnTextLarge: { color: '#ffffff', fontWeight: 'bold', fontSize: 18 },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  modalCard: { width: '85%', backgroundColor: '#ffffff', borderRadius: 26, padding: 16 },
  modalTitle: { fontSize: 16, fontWeight: 'bold', color: '#1d2a22', textAlign: 'center' },
  pickerItem: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#f1f5f9', alignItems: 'center' },
  pickerItemActive: { backgroundColor: '#dcfce7', borderRadius: 8 },
  pickerItemText: { fontSize: 14, color: '#334155' },
  pickerItemTextActive: { color: '#15693a', fontWeight: 'bold' },
  modalCloseBtn: { marginTop: 10, backgroundColor: '#94a3b8', paddingVertical: 10, borderRadius: 999, alignItems: 'center' },
  modalCloseText: { color: '#ffffff', fontWeight: 'bold', fontSize: 13 },
});