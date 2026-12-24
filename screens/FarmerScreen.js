import React, { useState, useEffect, useRef } from 'react';
import {
  Alert,
  StatusBar,
  StyleSheet,
  Modal,
  Platform,
} from 'react-native';
import { ScrollView, View, SafeAreaView } from '../components/ui/Primitives';
import { TouchableOpacity } from '../components/ui/Touch';
import { Text, TextInput } from '../components/ui/Typography';
import { CardShine, GRADIENTS, Gradient } from '../components/ui/Decor';
import Sprout from '../components/ui/Sprout';
import SearchResults from '../components/ui/SearchResults';
import Svg, { Circle } from 'react-native-svg';
import { toggleThemeMode, useThemeMode } from '../components/ui/theme';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fetchLiveMoistureStatus } from '../utils/notify';
import { s } from '../styles';
import DailyLogScreen from './DailyLogScreen';
import PhotoScreen from './PhotoScreen';
import PlotInfoScreen from './PlotInfoScreen';
import YieldScreen from './YieldScreen';
import RiskLogScreen from './RiskLogScreen';
import AssistantScreen from './AssistantScreen';
import FarmerNetworkScreen from './FarmerNetworkScreen';
import FarmerHistoryScreen from './FarmerHistoryScreen';
import { formatPlace } from '../data/farmerNetwork';
import { findFarmer, findMyApplication, findMyJoinRequest, isGroupMember, loadNetworkState } from '../services/farmerNetworkService';
import { APPLICANT_STATUS, StepTracker } from '../components/network/MembershipViews';

import { MEMBER_STATUS } from '../data/icsRules';

// สถานะของเกษตรกรในตาราง AFL (คณะกรรมการพิจารณาสถานะกำหนด) สำหรับหน้าแรก · ไม่ใช่ใบรับรอง
const icsHomeLabel = (farmer, app) => {
  if (!farmer?.memberCode && app && app.current !== 'member') {
    const info = APPLICANT_STATUS[app.current];
    if (app.current === 'rejected') {
      return { icon: '✗', value: 'ไม่ผ่าน', profile: `ผู้สมัคร ${app.memberCode} · ${info.text}${app.rejectedReason ? ` · ${app.rejectedReason}` : ''}`, color: '#b91c1c' };
    }
    return { icon: '📋', value: `ขั้น ${app.current}/5`, profile: `ผู้สมัคร ${app.memberCode} · ${info.short} · ${info.text}`, color: '#b45309' };
  }
  if (!farmer?.memberCode) {
    return { icon: '📝', value: 'ยังไม่เป็นสมาชิก', profile: 'ยังไม่เป็นสมาชิก · ยื่นใบสมัครกับเจ้าหน้าที่ ICS ของกลุ่ม', color: '#52645a' };
  }
  const ics = farmer.ics;
  const icsText = ics ? ` · ตรวจภายในล่าสุดผ่าน ${ics.passed}/${ics.total} ข้อ` : ' · รอตรวจภายในประจำปี';
  const fix = ics?.followUp ? ` · ต้องแก้ไข: ${ics.followUp}` : '';
  if (!farmer.status) {
    return { icon: '📋', value: 'รอพิจารณา', profile: `${farmer.memberCode} · รอคณะกรรมการพิจารณาสถานะ${icsText}`, color: '#52645a' };
  }
  const info = MEMBER_STATUS[farmer.status];
  if (farmer.status === 'O') {
    return { icon: '✅', value: 'อินทรีย์ (O)', profile: `${farmer.memberCode} · ${info.label} ขายเป็นอินทรีย์ได้${icsText}${fix}`, color: '#15693a' };
  }
  return {
    icon: ics?.followUp ? '⚠️' : '⏳',
    value: `ปรับเปลี่ยน ${info.short}`,
    profile: `${farmer.memberCode} · ${info.label} ยังขายเป็นอินทรีย์ไม่ได้${icsText}${fix}`,
    color: ics?.followUp ? '#b91c1c' : '#b45309',
  };
};
import { SharedBottomNav, SharedTabContent } from './SharedBottomTabs';
import OfficialMarketWeatherCards from '../components/OfficialMarketWeatherCards';
import { shouldRemindForDate } from '../lib/dailyLogReminderLogic';
import { USERS as DEFAULT_USERS } from '../data/users';
import ReadAloudLabel from '../components/ReadAloudLabel';
import FloatingAssistantButton from '../components/FloatingAssistantButton';
import useOfficialDashboardData from '../hooks/useOfficialDashboardData';

const HARVEST = 'เกี่ยวข้าวเสร็จแล้ว';
const DRY_HOURS = 24;
const SESSION_KEYS = ['user', 'token', 'session', 'currentUser'];

const pad = (n) => String(n).padStart(2, '0');
const formatTime = (ms) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  return (
    pad(Math.floor(total / 3600)) +
    ':' +
    pad(Math.floor((total % 3600) / 60)) +
    ':' +
    pad(total % 60)
  );
};

const calculateAge = (dobString, defaultAge) => {
  if (defaultAge) return defaultAge;
  if (!dobString) return null;
  const parts = dobString.split('/');
  if (parts.length !== 3) return null;

  const day = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10) - 1;
  const yearBE = parseInt(parts[2], 10);
  const yearAD = yearBE - 543;

  const birthDate = new Date(yearAD, month, day);
  const today = new Date();

  let age = today.getFullYear() - birthDate.getFullYear();
  const monthDiff = today.getMonth() - birthDate.getMonth();

  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
    age--;
  }
  return age > 0 ? age : 0;
};

// สีของปุ่มบริการ [สีปุ่ม, สีขอบล่าง]
const TILE_COLORS = {
  photo: ['#2f6fd6', '#214f9c'],
  news: ['#7a4fd0', '#5836a0'],
  plot: ['#c2570c', '#93410a'],
  yield: ['#946a08', '#6d4e06'],
};

export default function FarmerScreen({ user, logs, reminderStatus, onLog, onUpdateLog, onDeleteLog, onLogout }) {
  const myLogs = (logs || []).filter((log) => !log.farmerId || log.farmerId === user?.id);
  const [editingLog, setEditingLog] = useState(null);
  // ที่ตั้งแปลงและสถานะของเกษตรกรคนนี้ (ไม่ผูกกับ ต.ผักไหม — ขึ้นกับแปลงของแต่ละคน)
  const [recordMode, setRecordMode] = useState('daily');
  const [bottomTab, setBottomTab] = useState('home');
  // ข้อมูลสมาชิก/ใบสมัครจากระบบเครือข่าย (ผู้สมัครเห็นความคืบหน้าของตัวเอง)
  const [netState, setNetState] = useState(null);
  useEffect(() => {
    let active = true;
    loadNetworkState().then((loaded) => { if (active) setNetState(loaded); }).catch(() => {});
    return () => { active = false; };
  }, [user?.id, bottomTab]);
  const farmProfile = findFarmer(netState, user?.id);
  const myApplication = findMyApplication(netState, user?.id);
  const myJoinRequest = findMyJoinRequest(netState, user?.id);
  const noGroupYet = user?.role !== 'officer' && Boolean(netState) && !isGroupMember(netState, user?.id) && !myApplication;
  const farmIcs = noGroupYet
    ? (myJoinRequest?.status === 'pending'
      ? { icon: '📨', value: 'ส่งคำขอแล้ว', profile: 'ส่งคำขอเข้าร่วมกลุ่มแล้ว · รอเจ้าหน้าที่ติดต่อกลับเพื่อรับใบสมัคร', color: '#b45309' }
      : { icon: '🤝', value: 'ยังไม่มีกลุ่ม', profile: 'ยังไม่ได้อยู่ในกลุ่มวิสาหกิจชุมชน · ส่งคำขอเข้าร่วมกลุ่มได้ที่แท็บเครือข่าย', color: '#52645a' })
    : icsHomeLabel(farmProfile, myApplication);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showDailyTutorials, setShowDailyTutorials] = useState(false);
  // หน้าหลักแสดงเฉพาะเมนูหลัก ส่วนบริการประจำวัน แผนรายปี และภาพรวมกลุ่ม อยู่ในหน้า "เมนูเพิ่มเติม"
  const [showMore, setShowMore] = useState(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const videoList = [
    { id: 1, title: 'สอนบันทึกกิจกรรมประจำวัน', duration: '02:15 นาที', icon: '📝', desc: 'กรอกข้อมูลการใส่ปุ๋ย ให้น้ำ และการดูแลพืช' },
    { id: 2, title: 'สอนถ่ายรูปแปลงนา + GPS', duration: '01:45 นาที', icon: '📷', desc: 'เปิดกล้องถ่ายภาพแปลงนาพร้อมปักพิกัดอัตโนมัติ' },
    { id: 3, title: 'สอนวัดและบันทึกความชื้น', duration: '01:30 นาที', icon: '💧', desc: 'ใช้งานเครื่องวัดความชื้นและกรอกค่าลงระบบ' },
    { id: 4, title: 'สอนวางแผนปลูกและสรุปรายปี', duration: '03:10 นาที', icon: '🌾', desc: 'ใช้ปฏิทินวางแผนพืชด้วยเสียงและสรุปผลผลิต' },
  ];
  const [activeVideo, setActiveVideo] = useState(videoList[0]);

  const [selectedMonth, setSelectedMonth] = useState('พฤศจิกายน');
  const [cropName, setCropName] = useState('');
  const [isListening, setIsListening] = useState(false);
  const speechRecognitionRef = useRef(null);
  const nativeVoiceRef = useRef(null);
  const [cropPlans, setCropPlans] = useState([
    { id: '1', month: 'พฤศจิกายน', crop: 'ข้าวหอมมะลิ 105 (ข้าวนาปี)' },
    { id: '2', month: 'มกราคม', crop: 'ถั่วพร้า / ปุ๋ยพืชสดปรับปรุงดิน' },
  ]);

  const monthsList = [
    'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
    'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
  ];

  const [moisture, setMoisture] = useState('');
  const [isLiveMoisture, setIsLiveMoisture] = useState(true);
  const [sensorConnected, setSensorConnected] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const dashboardData = useOfficialDashboardData();
  const liveWeather = dashboardData?.weatherStatus === 'live' ? dashboardData.weather : null;
  const livePrices = dashboardData?.priceStatus === 'live' ? dashboardData.prices : [];
  const todayForecast = liveWeather?.forecasts?.[0] || null;
  const weatherRain = todayForecast?.rainProbability;
  const weatherSub =
    todayForecast
      ? `อากาศวันนี้ · ฝน ${weatherRain ?? 0}%`
      : 'กำลังดึงข้อมูลอากาศจริง';
  const liveRicePrice = livePrices.find((price) =>
    /ข้าวเปลือกหอมมะลิ/.test(String(price.name))
  ) || livePrices[0];
  const ricePriceValue = liveRicePrice
    ? liveRicePrice.average !== null && liveRicePrice.average !== undefined
      ? liveRicePrice.average
      : Math.round((liveRicePrice.minimum + liveRicePrice.maximum) / 2)
    : null;
  const reminderNow = new Date(now);
  const unreadReminderCount =
    reminderNow.getHours() >= 17 && shouldRemindForDate(logs, reminderNow) ? 1 : 0;
  const [page, setPage] = useState('home');
  const themeMode = useThemeMode();

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!isLiveMoisture || page !== 'home') return undefined;

    let active = true;
    let timeout;
    const poll = async () => {
      try {
        const sensorStatus = await fetchLiveMoistureStatus();
        if (!active) return;
        setSensorConnected(sensorStatus.connected);
        setMoisture(sensorStatus.value || '');
      } catch (error) {
        console.error('Polling live sensor failed:', error);
        if (active) {
          setSensorConnected(false);
          setMoisture('');
        }
      } finally {
        if (active) timeout = setTimeout(poll, 10000);
      }
    };

    poll();
    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [isLiveMoisture, page]);

  useEffect(() => {
    return () => {
      if (speechRecognitionRef.current) {
        const recognition = speechRecognitionRef.current;
        recognition.onresult = null;
        recognition.onerror = null;
        recognition.onend = null;
        try { recognition.abort(); } catch (e) {}
        speechRecognitionRef.current = null;
      }
      if (nativeVoiceRef.current) {
        nativeVoiceRef.current.destroy().catch(() => {});
        nativeVoiceRef.current = null;
      }
    };
  }, []);

  // 🟢 ฟังก์ชันย้อนกลับไปหน้าหลัก (บริการประจำวัน) สำหรับทุกปุ่ม
  const goHomeDaily = () => {
    setEditingLog(null);
    setPage('home');
    setShowMore(false);
    setRecordMode('daily');
    setBottomTab('home');
    setShowProfileModal(false);
  };

  const closeSubForm = () => {
    if (editingLog) {
      setEditingLog(null);
      setPage('history');
      return;
    }
    goHomeDaily();
  };

  const handleSaveSubForm = (type, data) => {
    if (editingLog && onUpdateLog) {
      onUpdateLog(editingLog.id, { ...data, type });
      return;
    }
    if (onLog) onLog(type, data);
  };

  const handleEditHistoryLog = (log, kind) => {
    setEditingLog(log);
    if (kind === 'daily') setPage('form');
    else if (kind === 'photo') setPage('photo');
    else if (kind === 'plot') setPage('plot');
    else if (kind === 'yield') setPage('yield');
    else if (kind === 'risk') setPage('risk');
  };

  const openAssistantChat = () => {
    setPage('home');
    setBottomTab('chat');
    setShowProfileModal(false);
  };

  const handleLogout = async () => {
    try {
      await AsyncStorage.multiRemove(SESSION_KEYS);
    } catch (e) {
      console.warn('clear session failed', e);
    }
    setShowProfileModal(false);
    setRecordMode('daily');
    setPage('home');
    if (onLogout) onLogout();
  };

  // 🟢 แถบปุ่มย้อนกลับด้านบนสำหรับหน้าย่อย
  const renderSubPageWithBack = (title, content, onBack = goHomeDaily) => (
    <SafeAreaView style={f.safeArea}>
      <StatusBar barStyle="dark-content" />
      <View style={f.subPageBackBar}>
        <TouchableOpacity style={f.subPageBackBtn} onPress={onBack}>
          <Text style={f.subPageBackBtnText}>{onBack === goHomeDaily ? '❮ ย้อนกลับหน้าหลัก' : '❮ กลับประวัติ'}</Text>
        </TouchableOpacity>
        <Text style={f.subPageBackTitle} numberOfLines={1}>{title}</Text>
      </View>
      <View style={{ flex: 1 }}>{content}</View>
    </SafeAreaView>
  );

  if (page === 'history') {
    return renderSubPageWithBack(
      '📋 ประวัติการบันทึกของฉัน',
      <FarmerHistoryScreen
        logs={myLogs}
        onEdit={handleEditHistoryLog}
        onUpdate={onUpdateLog}
        onDelete={onDeleteLog}
      />
    );
  }
  if (page === 'form') {
    return renderSubPageWithBack(
      editingLog ? '✏️ แก้ไขกิจกรรมประจำวัน' : '📝 บันทึกกิจกรรมวันนี้',
      <DailyLogScreen
        initialData={editingLog}
        onSave={handleSaveSubForm}
        onClose={closeSubForm}
      />,
      closeSubForm
    );
  }
  if (page === 'photo') {
    return renderSubPageWithBack(
      editingLog ? '✏️ แก้ไขรูปแปลง + GPS' : '📷 ถ่ายรูปแปลง + GPS',
      <PhotoScreen
        initialData={editingLog}
        onSave={handleSaveSubForm}
        onClose={closeSubForm}
      />,
      closeSubForm
    );
  }
  if (page === 'plot') {
    return renderSubPageWithBack(
      editingLog ? '✏️ แก้ไขข้อมูลแปลง' : '🗺️ ข้อมูลแปลง',
      <PlotInfoScreen
        initialData={editingLog}
        onSave={handleSaveSubForm}
        onClose={closeSubForm}
      />,
      closeSubForm
    );
  }
  if (page === 'yield') {
    return renderSubPageWithBack(
      editingLog ? '✏️ แก้ไขผลผลิต' : '📦 สรุปผลผลิต',
      <YieldScreen
        user={user}
        initialData={editingLog}
        onSave={handleSaveSubForm}
        onClose={closeSubForm}
      />,
      closeSubForm
    );
  }
  if (page === 'risk') {
    return renderSubPageWithBack(
      editingLog ? '✏️ แก้ไขความเสี่ยง/สิ่งแวดล้อม' : '⚠️ ความเสี่ยง & สิ่งแวดล้อม',
      <RiskLogScreen initialData={editingLog} onSave={handleSaveSubForm} onClose={closeSubForm} />,
      closeSubForm
    );
  }
  if (page === 'assistant') {
    return renderSubPageWithBack(
      '🤖 ผู้ช่วยเกษตร AI',
      <AssistantScreen user={user} logs={logs} moisture={moisture} onClose={goHomeDaily} />
    );
  }

  const handleSelectVideo = (video) => {
    setActiveVideo(video);
    setIsPlaying(true);
  };

  const saveMoisture = () => {
    const v = parseFloat(moisture);
    if (isNaN(v)) return;
    onLog('วัดความชื้น', { moisture: v, category: 'SENSOR' });
    Alert.alert('บันทึกแล้ว ✅', 'ความชื้น ' + v + '%');
  };

  const handleVoiceRecordAnnual = async () => {
    if (isListening) return;
    setIsListening(true);

    if (Platform.OS === 'web') {
      const SpeechRecognition =
        typeof window !== 'undefined' &&
        (window.SpeechRecognition || window.webkitSpeechRecognition);

      if (!SpeechRecognition) {
        setIsListening(false);
        Alert.alert('ไม่รองรับ', 'เบราว์เซอร์นี้ไม่รองรับการรู้จำเสียง แนะนำให้ใช้ Google Chrome');
        return;
      }

      const recognition = new SpeechRecognition();
      recognition.lang = 'th-TH';
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.onresult = (event) => {
        let transcript = '';
        for (let i = 0; i < event.results.length; i += 1) {
          transcript += `${event.results[i][0].transcript} `;
        }
        if (transcript.trim()) setCropName(transcript.trim());
      };
      recognition.onerror = (event) => {
        setIsListening(false);
        if (event.error !== 'aborted') {
          Alert.alert('จับเสียงไม่สำเร็จ', 'กรุณาอนุญาตไมโครโฟนแล้วลองอีกครั้ง');
        }
      };
      recognition.onend = () => {
        speechRecognitionRef.current = null;
        setIsListening(false);
      };
      speechRecognitionRef.current = recognition;
      try {
        recognition.start();
      } catch (error) {
        speechRecognitionRef.current = null;
        setIsListening(false);
      }
      return;
    }

    try {
      const Voice = require('@react-native-voice/voice').default;
      nativeVoiceRef.current = Voice;
      Voice.onSpeechResults = (e) => { if (e.value?.[0]) setCropName(e.value[0].trim()); };
      Voice.onSpeechPartialResults = (e) => { if (e.value?.[0]) setCropName(e.value[0].trim()); };
      Voice.onSpeechEnd = () => setIsListening(false);
      Voice.onSpeechError = () => setIsListening(false);
      const available = await Voice.isAvailable();
      if (!available) { setIsListening(false); return; }
      await Voice.start('th-TH');
    } catch (error) {
      setIsListening(false);
    }
  };

  const handleAddCropPlan = () => {
    if (!cropName.trim()) {
      Alert.alert('แจ้งเตือน', 'กรุณาระบุชื่อพืชที่จะปลูกหรือกดปุ่มพูดด้วยเสียง');
      return;
    }
    const newPlan = { id: Date.now().toString(), month: selectedMonth, crop: cropName.trim() };
    setCropPlans([...cropPlans, newPlan]);
    onLog('วางแผนการปลูกพืช', { month: selectedMonth, crop: cropName.trim() });
    setCropName('');
    Alert.alert('บันทึกแผนงานสำเร็จ ✅', `เพิ่มแผนปลูก "${newPlan.crop}" ในเดือน ${selectedMonth}`);
  };

  const handleDeletePlan = (id) => {
    setCropPlans(cropPlans.filter((item) => item.id !== id));
  };

  const lastHarvest = logs?.find((l) => l.type === HARVEST);
  let timerBox = null;
  if (lastHarvest) {
    const left = new Date(lastHarvest.time).getTime() + DRY_HOURS * 3600 * 1000 - now;
    timerBox =
      left > 0 ? (
        <View style={[f.timerBox, { backgroundColor: '#fef3c7', borderColor: '#fde047' }]}>
          <Text style={f.timerLabel}>⏳ เหลือเวลาลดความชื้น</Text>
          <Text style={f.timerNum}>{formatTime(left)}</Text>
        </View>
      ) : (
        <View style={[f.timerBox, { backgroundColor: '#fee2e2', borderColor: '#fca5a5' }]}>
          <Text style={f.timerLabel}>⏰ ครบเวลาแล้ว</Text>
          <Text style={f.timerHint}>กรุณาวัดความชื้นและบันทึก</Text>
        </View>
      );
  }

  const defaultUserInfo = DEFAULT_USERS.find((u) => u.id === user?.id || u.login === user?.login);
  const displayDob = user?.dob || defaultUserInfo?.dob;
  const rawAge = user?.age || defaultUserInfo?.age;
  const displayAge = calculateAge(displayDob, rawAge);

  const filteredVideos = videoList.filter(
    (v) =>
      !searchQuery.trim() ||
      v.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      v.desc.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // เมนูไอคอน 4 คอลัมน์ (8 ปุ่ม)
  const quickMenuItems = [
    { key: 'form', icon: '📝', label: 'บันทึกวันนี้', bg: '#e8f5e9', onPress: () => setPage('form') },
    { key: 'photo', icon: '📷', label: 'ถ่ายรูป GPS', bg: '#e0f2f1', onPress: () => setPage('photo') },
    { key: 'news', icon: '📈', label: 'ราคา/ข่าว', bg: '#f1f8e9', onPress: () => { setPage('home'); setBottomTab('news'); } },
    { key: 'plot', icon: '🗺️', label: 'ข้อมูลแปลง', bg: '#e8f5e9', onPress: () => setPage('plot') },
    { key: 'yield', icon: '📦', label: 'สรุปผลผลิต', bg: '#fffde7', onPress: () => setPage('yield') },
    { key: 'risk', icon: '⚠️', label: 'ความเสี่ยง', bg: '#fffde7', onPress: () => setPage('risk') },
    { key: 'annual', icon: '🗓️', label: 'แผนรายปี', bg: '#e8f5e9', onPress: () => { setPage('home'); setBottomTab('home'); setRecordMode('annual'); setShowMore(true); } },
    { key: 'community', icon: '📊', label: 'แดชบอร์ดรวมของกลุ่ม', bg: '#e0f2f1', onPress: () => { setPage('home'); setBottomTab('home'); setRecordMode('community'); setShowMore(true); } },
    { key: 'network', icon: '🤝', label: 'เครือข่ายเกษตรกร', bg: '#e8f5e9', onPress: () => { setPage('home'); setBottomTab('network'); } },
    { key: 'profile', icon: '👤', label: 'โปรไฟล์ฉัน', bg: '#f1f8e9', onPress: () => setShowProfileModal(true) },
  ];

  const searchItems = [
    ...quickMenuItems.map((it) => ({ ...it, keywords: it.key === 'risk' ? 'ความเสี่ยง สิ่งแวดล้อม ปนเปื้อน เผา น้ำท่วม ศัตรูพืช โรค' : it.key === 'form' ? 'บันทึก กิจกรรม รายวัน ปุ๋ย น้ำ' : it.key === 'plot' ? 'แปลง ที่ดิน ไร่ แผนที่' : it.key === 'yield' ? 'ผลผลิต เก็บเกี่ยว ข้าว' : it.key === 'photo' ? 'กล้อง รูป ภาพ gps พิกัด' : it.key === 'news' ? 'ราคา ข่าว ตลาด อากาศ' : it.key === 'annual' ? 'ปฏิทิน แผน ปี' : it.key === 'community' ? 'กลุ่ม แดชบอร์ด ชุมชน' : it.key === 'network' ? 'สมาชิก คำขอเข้ากลุ่ม เข้าร่วมกลุ่ม ใบสมัคร เครือข่าย วิสาหกิจ ics อินทรีย์ ล็อต' : 'โปรไฟล์ บัญชี' })),
    { key: 'history', icon: '📋', label: 'ประวัติการบันทึกของฉัน', keywords: 'ย้อนหลัง ประวัติ แก้ไข ลบ รายการ', onPress: () => setPage('history') },
    { key: 'assistant', icon: '🤖', label: 'ผู้ช่วย AI', keywords: 'ถาม แชท ช่วย ai', onPress: () => setPage('assistant') },
    { key: 'moisture', icon: '💧', label: 'วัดความชื้นดิน', keywords: 'ความชื้น เซนเซอร์ น้ำ', onPress: () => { setPage('home'); setRecordMode('daily'); setBottomTab('home'); setShowMore(true); } },
    { key: 'tab-chat', icon: '💬', label: 'แชท/ปรึกษา (ผู้ช่วย AI)', keywords: 'คุย เจ้าหน้าที่ ai ถาม', onPress: () => { setPage('home'); setBottomTab('chat'); } },
    { key: 'tab-noti', icon: '🔔', label: 'แจ้งเตือน', keywords: 'เตือน ข่าวสาร', onPress: () => { setPage('home'); setBottomTab('notifications'); } },
    { key: 'tab-acc', icon: '⚙️', label: 'บัญชี / ตั้งค่า', keywords: 'ธีม ตัวอักษร ออกจากระบบ ตั้งค่า', onPress: () => { setPage('home'); setBottomTab('settings'); } },
    ...videoList.map((v) => ({ key: `vid-${v.id}`, icon: v.icon, label: v.title, hint: v.desc, keywords: 'วิดีโอ สอน คู่มือ', onPress: () => { goHomeDaily(); setShowMore(true); setShowDailyTutorials(true); handleSelectVideo(v); } })),
  ];

  return (
    <SafeAreaView style={f.safeArea}>
      <StatusBar barStyle="dark-content" />

      {/* 🟢 ส่วนหัว: คำทักทาย ธีม แจ้งเตือน โปรไฟล์ และช่องค้นหา */}
      <View style={[h.header, themeMode === 'dark' && h.headerDark]}>
        <TouchableOpacity style={{ flex: 1, minWidth: 0 }} onPress={goHomeDaily} accessibilityLabel="กลับหน้าหลัก">
          <Text style={h.hello} numberOfLines={1}>สวัสดีครับ</Text>
          <Text style={h.name} numberOfLines={1}>คุณ{user?.name || 'เกษตรกร'}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={h.iconBtn}
          onPress={toggleThemeMode}
          accessibilityLabel={themeMode === 'dark' ? 'เปลี่ยนเป็นธีมสว่าง' : 'เปลี่ยนเป็นธีมมืด'}
        >
          <Text style={h.iconText}>{themeMode === 'dark' ? '☀️' : '🌙'}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={h.iconBtn}
          onPress={() => { setPage('home'); setShowMore(false); setBottomTab('notifications'); }}
          accessibilityLabel="แจ้งเตือน"
        >
          <Text style={h.iconText}>🔔</Text>
          {unreadReminderCount > 0 && <View style={h.bellDot} />}
        </TouchableOpacity>
        <TouchableOpacity style={h.avatar} onPress={() => setShowProfileModal(true)} accessibilityLabel="โปรไฟล์ของฉัน">
          <Text style={h.avatarText}>{(user?.name || '').replace(/^(คุณ|นางสาว|นาย|นาง|ลุง|ป้า|ยาย|ตา)/, '').charAt(0) || 'ก'}</Text>
        </TouchableOpacity>
      </View>
      <View style={h.searchPill}>
        <Text style={h.searchIcon}>🔍</Text>
        <TextInput
          style={h.searchInput}
          placeholder="ค้นหาเมนู คู่มือ หรือบริการ..."
          placeholderTextColor="#8a978e"
          value={searchQuery}
          onChangeText={setSearchQuery}
        />
      </View>

      <SearchResults query={searchQuery} items={searchItems} onPick={() => setSearchQuery('')} />

      {/* เนื้อหาหลัก */}
      {bottomTab === 'network' ? (
        <FarmerNetworkScreen user={user} />
      ) : bottomTab !== 'home' ? (
        <SharedTabContent
          activeTab={bottomTab}
          user={user}
          role="farmer"
          logs={logs}
          reminderStatus={reminderStatus}
          onLogout={handleLogout}
          onOpenProfile={() => setShowProfileModal(true)}
        />
      ) : (
        <ScrollView contentContainerStyle={f.scrollContent} showsVerticalScrollIndicator={false}>
          {!showMore && (
          <>
          {timerBox}

          {/* 🟢 การ์ดหลัก: อากาศ ความชื้นดิน ราคาข้าว */}
          <View style={h.hero}>
            <Gradient colors={GRADIENTS.farmer} />
            <CardShine radius={26} />
            <View style={h.heroTop}>
              <View style={{ flex: 1 }}>
                <Text style={h.heroLabel}>
                  📍 {farmProfile?.place ? formatPlace(farmProfile.place, { short: true }) : `จ.${liveWeather?.province || 'ศรีสะเกษ'}`}
                </Text>
                <Text style={h.heroTemp}>
                  {todayForecast?.maximumTemperature !== null && todayForecast?.maximumTemperature !== undefined
                    ? `${todayForecast.maximumTemperature}°C`
                    : '--°C'}
                </Text>
                <Text style={h.heroSub}>{weatherSub}</Text>
              </View>
              <Text style={h.heroIcon}>🌤️</Text>
            </View>
            <View style={h.heroStats}>
              <View style={h.heroStat}>
                <Svg width={46} height={46} viewBox="0 0 132 132">
                  <Circle cx="66" cy="66" r="52" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="16" />
                  <Circle
                    cx="66"
                    cy="66"
                    r="52"
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="16"
                    strokeLinecap="round"
                    strokeDasharray={`${(Math.min(100, Math.max(0, parseFloat(moisture) || 0)) / 100) * 326.7} 326.7`}
                    transform="rotate(-90 66 66)"
                  />
                </Svg>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={h.heroStatLabel} numberOfLines={1}>ความชื้นดิน</Text>
                  <Text
                    style={[h.heroStatValue, !moisture || (isLiveMoisture && !sensorConnected) ? h.heroStatValueText : null]}
                    numberOfLines={2}
                  >
                    {isLiveMoisture
                      ? sensorConnected && moisture
                        ? `${moisture}%`
                        : 'รอเซนเซอร์'
                      : moisture
                        ? `${moisture}%`
                        : 'กรอกเอง'}
                  </Text>
                  <Text style={h.heroStatHint} numberOfLines={1}>
                    {isLiveMoisture
                      ? sensorConnected
                        ? 'อ่านสดจากเซนเซอร์'
                        : 'ยังไม่ได้เชื่อมต่อเซนเซอร์'
                      : 'กรอกเอง'}
                  </Text>
                </View>
              </View>
              <View style={h.heroStat}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={h.heroStatLabel} numberOfLines={1}>ข้าวหอมมะลิ/ตัน</Text>
                  <Text style={h.heroStatValue}>
                    {ricePriceValue !== null
                      ? Number(ricePriceValue).toLocaleString('th-TH')
                      : 'รอข้อมูลจริง'}
                  </Text>
                  <Text style={h.heroStatHint}>
                    {liveRicePrice ? 'บาท/100 กก. • ราคาขายส่ง' : 'จากกรมการค้าภายใน'}
                  </Text>
                </View>
              </View>
            </View>
          </View>

          {/* 🟢 เมนูลัด: ไอคอนวงกลม */}
          <View style={h.quickRow}>
            {[
              ...quickMenuItems.filter((item) => TILE_COLORS[item.key]),
              { key: 'more', icon: '🗓️', label: 'แผน/กลุ่ม', onPress: () => { setRecordMode('daily'); setShowMore(true); } },
            ].map((item) => (
              <TouchableOpacity key={item.key} style={h.quickItem} onPress={item.onPress}>
                <View style={h.quickCircle}>
                  <Text style={{ fontSize: 26 }}>{item.icon}</Text>
                </View>
                <Text style={h.quickLabel} numberOfLines={2}>{item.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* 🟢 แบนเนอร์หลัก: บันทึกวันนี้ */}
          {quickMenuItems.filter((item) => item.key === 'form').map((item) => (
            <TouchableOpacity key={item.key} style={h.banner} onPress={item.onPress} accessibilityLabel="บันทึกวันนี้">
              <Gradient colors={GRADIENTS.button} />
              <CardShine radius={24} dots={false} />
              <View style={{ flex: 1 }}>
                <Text style={h.bannerTitle}>บันทึกงานวันนี้</Text>
                <Text style={h.bannerSub}>จดงานในแปลง ใส่ปุ๋ย ให้น้ำ ได้ในไม่กี่แตะ</Text>
                <View style={h.bannerBtn}>
                  <Text style={h.bannerBtnText}>เริ่มบันทึก →</Text>
                </View>
              </View>
              <Sprout size={92} />
            </TouchableOpacity>
          ))}

          {noGroupYet && (
            <TouchableOpacity style={h.applicantCard} onPress={() => setBottomTab('network')}>
              <Text style={h.applicantTitle}>
                {myJoinRequest?.status === 'pending' ? '📨 ส่งคำขอเข้าร่วมกลุ่มแล้ว' : '🤝 คุณยังไม่ได้อยู่ในกลุ่มวิสาหกิจชุมชน'}
              </Text>
              <Text style={h.applicantNote}>
                {myJoinRequest?.status === 'pending'
                  ? 'รอเจ้าหน้าที่ของกลุ่มติดต่อกลับเพื่อรับใบสมัคร · แตะเพื่อดูคำขอ'
                  : myJoinRequest?.status === 'declined'
                    ? `คำขอก่อนหน้ายังไม่ได้รับ (${myJoinRequest.reason}) · แตะเพื่อส่งคำขอใหม่`
                    : 'ส่งคำขอเข้าร่วมกลุ่มในพื้นที่ของคุณ แล้วเจ้าหน้าที่จะติดต่อกลับ · แตะเพื่อส่งคำขอ'}
              </Text>
            </TouchableOpacity>
          )}

          {myApplication && myApplication.current !== 'member' && (
            <View style={h.applicantCard}>
              <Text style={h.applicantTitle}>📋 ใบสมัครของคุณ · {myApplication.memberCode}</Text>
              <Text style={h.applicantStatus}>สถานะ: {APPLICANT_STATUS[myApplication.current]?.short}</Text>
              <StepTracker app={myApplication} />
              <Text style={h.applicantNote}>ดูรายละเอียดได้ที่แท็บเครือข่าย → ใบสมัคร · รหัสนี้จะเป็นรหัสสมาชิกเมื่อได้รับอนุมัติ</Text>
            </View>
          )}

          {/* 🟢 ภาพรวมของฉัน */}
          <View style={h.sectionRow}>
            <Text style={h.sectionTitle}>ภาพรวมของฉัน</Text>
            <TouchableOpacity onPress={() => setPage('plot')}>
              <Text style={h.sectionLink}>ข้อมูลแปลง →</Text>
            </TouchableOpacity>
          </View>
          <View style={h.statRow}>
            {[
              { icon: farmIcs.icon, value: farmIcs.value, label: myApplication && !farmProfile?.memberCode ? 'สถานะใบสมัคร' : 'สถานะสมาชิก' },
              {
                icon: '🗺️',
                value: farmProfile ? `${farmProfile.plots} แปลง` : 'ยังไม่ระบุ',
                label: farmProfile ? `พื้นที่ ${farmProfile.rai} ไร่` : 'ข้อมูลแปลง',
              },
              { icon: '📝', value: `${myLogs.length}`, label: 'รายการที่บันทึก', onPress: () => setPage('history') },
            ].map((item) =>
              item.onPress ? (
                <TouchableOpacity
                  key={item.label}
                  style={h.statCard}
                  onPress={item.onPress}
                  accessibilityRole="button"
                  accessibilityLabel="ดูหรือแก้ไขรายการที่บันทึกย้อนหลัง"
                >
                  <Text style={{ fontSize: 22 }}>{item.icon}</Text>
                  <Text style={h.statValue} numberOfLines={1}>{item.value}</Text>
                  <Text style={h.statLabel} numberOfLines={1}>{item.label} ›</Text>
                </TouchableOpacity>
              ) : (
                <View key={item.label} style={h.statCard}>
                  <Text style={{ fontSize: 22 }}>{item.icon}</Text>
                  <Text style={h.statValue} numberOfLines={1}>{item.value}</Text>
                  <Text style={h.statLabel} numberOfLines={1}>{item.label}</Text>
                </View>
              )
            )}
          </View>

          {/* 🟢 เข้าหน้าเมนูเพิ่มเติม */}
          <TouchableOpacity style={h.listRow} onPress={() => { setRecordMode('daily'); setShowMore(true); }}>
            <View style={h.listIcon}><Text style={{ fontSize: 22 }}>🗓️</Text></View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={h.listTitle} numberOfLines={1}>แผนรายปี · ภาพรวมกลุ่ม</Text>
              <Text style={h.listSub} numberOfLines={1}>วัดความชื้น · คลิปสอนใช้งาน · เมนูเพิ่มเติม</Text>
            </View>
            <Text style={h.chevron}>›</Text>
          </TouchableOpacity>
          </>
          )}

          {showMore && (
          <>
          <View style={f.moreHeader}>
            <TouchableOpacity style={f.inlineBackBtn} onPress={goHomeDaily}>
              <Text style={f.inlineBackBtnText}>❮ หน้าหลัก</Text>
            </TouchableOpacity>
            <Text style={f.moreTitle}>เมนูเพิ่มเติม</Text>
          </View>
          <View style={f.moreTabs}>
            {[
              { key: 'daily', label: 'บริการประจำวัน' },
              { key: 'annual', label: 'แผนรายปี' },
              { key: 'community', label: 'ภาพรวมกลุ่ม' },
            ].map((item) => (
              <TouchableOpacity
                key={item.key}
                style={[f.moreTab, recordMode === item.key && f.moreTabActive]}
                onPress={() => setRecordMode(item.key)}
              >
                <Text style={[f.moreTabText, recordMode === item.key && f.moreTabTextActive]} numberOfLines={1}>{item.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* เนื้อหาตามแท็บที่เลือก */}
          {recordMode === 'daily' && (
            <>
              {/* การ์ดวัดความชื้น Real-time */}
              <View style={f.card}>
                <View style={f.cardHeaderRow}>
                  <ReadAloudLabel
                    text="วัดและบันทึกความชื้นดิน ใช้ค่าจากเซนเซอร์หรือกรอกค่าที่วัดได้ แล้วกดบันทึก"
                    textStyle={[f.cardTitle, { marginBottom: 0 }]}
                    containerStyle={{ flexGrow: 1, flexShrink: 1, minWidth: 210, marginBottom: 8 }}
                  >
                    💧 วัดและบันทึกความชื้นดิน
                  </ReadAloudLabel>
                  <TouchableOpacity
                    style={f.liveBadge}
                    onPress={() => setIsLiveMoisture(!isLiveMoisture)}
                  >
                    <View style={[
                      f.liveDot,
                      { backgroundColor: isLiveMoisture
                        ? sensorConnected ? '#22c55e' : '#f59e0b'
                        : '#ef4444'
                      },
                    ]} />
                    <Text style={f.liveBadgeText}>
                      {isLiveMoisture
                        ? sensorConnected ? 'เชื่อมต่อเซนเซอร์แล้ว' : 'รอการเชื่อมต่อ'
                        : 'พิมพ์เอง'}
                    </Text>
                  </TouchableOpacity>
                </View>

                <ReadAloudLabel
                  text="ค่าความชื้นจากเซนเซอร์ปัจจุบัน กรอกหรืออ่านค่าเป็นเปอร์เซ็นต์"
                  textStyle={[f.inputCaption, { marginBottom: 0 }]}
                  containerStyle={{ marginBottom: 6 }}
                >
                  ค่าความชื้นจากเซนเซอร์ปัจจุบัน (%)
                </ReadAloudLabel>
                <View style={f.moistureRow}>
                  <TextInput
                    style={[f.customInput, { flex: 1, fontWeight: 'bold', color: '#1d2a22', fontSize: 16 }]}
                    value={moisture}
                    onChangeText={(val) => {
                      setMoisture(val);
                      setIsLiveMoisture(false);
                    }}
                    keyboardType="numeric"
                    placeholder={isLiveMoisture ? 'รอการเชื่อมต่อเซนเซอร์' : 'กรอกค่าความชื้น'}
                    placeholderTextColor="#9ca3af"
                  />
                  <TouchableOpacity style={f.saveMoistureBtn} onPress={saveMoisture}>
                    <Text style={f.saveMoistureText}>💾 บันทึก</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* วิดีโอคู่มือการใช้งาน */}
              <View style={f.card}>
                <Text style={f.cardTitle}>🎥 การสอนบันทึกกิจกรรมประจำวัน</Text>

                <View style={f.videoPlayerBox}>

                  <Gradient colors={GRADIENTS.farmer} />
                  <Text style={{ fontSize: 32 }}>🎬</Text>
                  <Text style={f.videoPlayingTitle}>{activeVideo.title}</Text>
                  <Text style={f.videoPlayingSub}>⏱️ {activeVideo.duration} • {activeVideo.desc}</Text>
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                    <TouchableOpacity style={f.playBtn} onPress={() => setIsPlaying(!isPlaying)}>
                      <Text style={f.playBtnText}>{isPlaying ? '⏸️ หยุดเล่น' : '▶️ เล่นวิดีโอ'}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={f.playBtn}
                      onPress={() => setShowDailyTutorials((visible) => !visible)}
                    >
                      <Text style={f.playBtnText}>
                        {showDailyTutorials ? '▲ ซ่อนบทเรียนย่อย' : '▼ ดู 4 บทเรียนย่อย'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
                <Text style={f.videoContactInfo}>
                  ติดต่อ (ตัวอย่างสมมติ โทรไม่ได้): เจ้าหน้าที่เกษตร 08X-XXX-1003 • ผู้ดูแลแอป 08X-XXX-1004
                </Text>

                {(showDailyTutorials || searchQuery.trim()) && (
                  <View style={f.videoGrid}>
                    {filteredVideos.map((item) => {
                      const isSelected = activeVideo.id === item.id;
                      return (
                        <TouchableOpacity
                          key={item.id}
                          style={[f.videoMiniCard, isSelected && f.videoMiniCardActive]}
                          onPress={() => handleSelectVideo(item)}
                        >
                          <View style={f.videoMiniTop}>
                            <Text style={{ fontSize: 22 }}>{item.icon}</Text>
                            <Text style={f.videoMiniDur}>{item.duration}</Text>
                          </View>
                          <Text style={f.videoMiniTitle} numberOfLines={2}>{item.title}</Text>
                          <Text style={f.videoMiniDesc} numberOfLines={2}>{item.desc}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
              </View>
            </>
          )}

          {recordMode === 'annual' && (
            <>
              <View style={f.card}>
                <ReadAloudLabel
                  text="วางแผนการปลูกพืชประจำปี ใช้เลือกเดือนและระบุชื่อพืชเพื่อเพิ่มแผนลงปฏิทิน"
                  textStyle={[f.cardTitle, { marginBottom: 0 }]}
                  containerStyle={{ marginBottom: 8 }}
                >
                  🌱 วางแผนการปลูกพืชประจำปี
                </ReadAloudLabel>
                <ReadAloudLabel
                  text="เลือกเดือนที่จะปลูก เพื่อกำหนดช่วงเวลาของแผนการปลูก"
                  textStyle={[f.inputCaption, { marginBottom: 0 }]}
                  containerStyle={{ marginBottom: 6 }}
                >
                  1. เลือกเดือนที่จะปลูก
                </ReadAloudLabel>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {monthsList.map((m) => (
                      <TouchableOpacity
                        key={m}
                        style={[f.monthChip, selectedMonth === m && f.monthChipActive]}
                        onPress={() => setSelectedMonth(m)}
                      >
                        <Text style={[f.monthChipText, selectedMonth === m && { color: '#fff' }]}>{m}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </ScrollView>

                <ReadAloudLabel
                  text="ระบุชื่อพืชที่จะปลูก พิมพ์ชื่อหรือกดปุ่มพูดเพื่อป้อนชื่อพืช"
                  textStyle={[f.inputCaption, { marginBottom: 0 }]}
                  containerStyle={{ marginBottom: 6 }}
                >
                  2. ระบุชื่อพืชที่จะปลูก
                </ReadAloudLabel>
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                  <TextInput
                    style={[f.customInput, { flex: 1 }]}
                    placeholder="พิมพ์ชื่อพืช เช่น ข้าวหอมมะลิ..."
                    value={cropName}
                    onChangeText={setCropName}
                    placeholderTextColor="#9ca3af"
                  />
                  <TouchableOpacity
                    style={[f.voiceBtn, isListening && { backgroundColor: '#dc2626' }]}
                    onPress={handleVoiceRecordAnnual}
                    disabled={isListening}
                  >
                    <Text style={f.voiceBtnText}>{isListening ? '🎙️ ฟังอยู่' : '🎙️ พูด'}</Text>
                  </TouchableOpacity>
                </View>

                <TouchableOpacity style={f.primaryFullBtn} onPress={handleAddCropPlan}>
                  <Text style={f.primaryFullBtnText}>➕ บันทึกแผนการปลูกลงปฏิทิน</Text>
                </TouchableOpacity>
              </View>

              <View style={f.card}>
                <Text style={f.cardTitle}>📅 ปฏิทินแผนงานในปีนี้</Text>
                {cropPlans.length === 0 ? (
                  <Text style={f.emptyText}>ยังไม่มีรายการแผนการปลูก</Text>
                ) : (
                  <View style={{ gap: 8 }}>
                    {cropPlans.map((plan) => (
                      <View key={plan.id} style={f.planCardItem}>
                        <View style={f.planMonthBadge}>
                          <Text style={f.planMonthText}>{plan.month}</Text>
                        </View>
                        <View style={{ flex: 1, marginLeft: 10 }}>
                          <Text style={f.planCropName}>🌱 {plan.crop}</Text>
                          <Text style={f.planStatusText}>สถานะ: วางแผนแล้ว</Text>
                        </View>
                        <TouchableOpacity onPress={() => handleDeletePlan(plan.id)}>
                          <Text style={{ fontSize: 16 }}>🗑️</Text>
                        </TouchableOpacity>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            </>
          )}

          {recordMode === 'community' && (
            <>
              <View style={f.card}>
                <Text style={f.cardTitle}>📊 แดชบอร์ดรวมของกลุ่ม ต.ผักไหม • ข้อมูลสาธิต</Text>
                <View style={f.communityGrid}>
                  <View style={f.communityStatBox}>
                    <Text style={f.communityStatIcon}>🌾</Text>
                    <Text style={f.communityStatNum}>125 ไร่</Text>
                    <Text style={f.communityStatLabel}>พื้นที่ปลูกรวม</Text>
                  </View>
                  <View style={f.communityStatBox}>
                    <Text style={f.communityStatIcon}>👨‍🌾</Text>
                    <Text style={f.communityStatNum}>24 ราย</Text>
                    <Text style={f.communityStatLabel}>สมาชิกกลุ่ม</Text>
                  </View>
                  <View style={f.communityStatBox}>
                    <Text style={f.communityStatIcon}>📦</Text>
                    <Text style={f.communityStatNum}>68 ตัน</Text>
                    <Text style={f.communityStatLabel}>คาดการณ์ผลผลิต</Text>
                  </View>
                </View>
              </View>

              <OfficialMarketWeatherCards onAskAI={() => setPage('assistant')} />

              <View style={f.card}>
                <Text style={f.cardTitle}>🗓️ ปฏิทินรอบการผลิตของกลุ่ม • ข้อมูลสาธิต</Text>
                <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
                  {['เตรียมดิน', 'หว่าน', 'บำรุง', 'เก็บเกี่ยว'].map((stage, index) => (
                    <View
                      key={stage}
                      style={{
                        flex: 1,
                        alignItems: 'center',
                        paddingVertical: 8,
                        borderRadius: 10,
                        borderWidth: 1,
                        backgroundColor: index === 2 ? '#2e7d32' : index < 2 ? '#e8f5e9' : '#f9fafb',
                        borderColor: index === 2 ? '#2e7d32' : index < 2 ? '#c8e6c9' : '#e5e7eb',
                      }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: 'bold', color: index === 2 ? '#fff' : index < 2 ? '#2e7d32' : '#6b7280' }}>
                        {index < 2 ? '✓' : index + 1}
                      </Text>
                      <Text style={{ fontSize: 10, marginTop: 2, fontWeight: index === 2 ? 'bold' : '500', color: index === 2 ? '#fff' : '#4b5563' }}>
                        {stage}
                      </Text>
                    </View>
                  ))}
                </View>
                <Text style={{ fontSize: 11, fontWeight: 'bold', color: '#15693a', marginTop: 8 }}>
                  ช่วงปัจจุบัน: บำรุงต้นข้าว
                </Text>
              </View>

              <View style={f.card}>
                <Text style={f.cardTitle}>📊 ภาพรวมการบันทึกและต้นทุน • ข้อมูลสาธิต</Text>
                <View style={f.communityGrid}>
                  <View style={f.communityStatBox}>
                    <Text style={f.communityStatIcon}>📝</Text>
                    <Text style={f.communityStatNum}>18/24 ราย</Text>
                    <Text style={f.communityStatLabel}>สมาชิกบันทึกข้อมูลแล้ว</Text>
                  </View>
                  <View style={[f.communityStatBox, { backgroundColor: '#fffde7', borderColor: '#dce775' }]}>
                    <Text style={f.communityStatIcon}>💵</Text>
                    <Text style={f.communityStatNum}>1,250 บาท/ไร่</Text>
                    <Text style={f.communityStatLabel}>ต้นทุนเฉลี่ยต่อไร่</Text>
                  </View>
                </View>
              </View>

              <View style={f.card}>
                <Text style={f.cardTitle}>📣 ประกาศจากกลุ่ม • ข้อมูลสาธิต</Text>
                <View style={f.announcementCard}>
                  <Text style={f.announcementMeta}>ข้อมูลสาธิต • ประธานกลุ่ม • 17 พ.ย. 2569</Text>
                  <Text style={f.announcementTitle}>นัดสมาชิกนำตัวอย่างข้าวมาตรวจความชื้น</Text>
                  <Text style={f.announcementText}>วันศุกร์ เวลา 09.00 น. ณ ศาลากลุ่ม ก่อนวางแผนจำหน่ายผลผลิต</Text>
                </View>
              </View>
            </>
          )}
          </>
          )}
        </ScrollView>
      )}

      {/* 🟢 Bottom Navigation Bar (กดหน้าหลักจะกลับมาหน้ารูปที่ 2 อัตโนมัติ) */}
      <SharedBottomNav
        activeTab={bottomTab}
        onSelectTab={(tab) => {
          setBottomTab(tab);
          if (tab === 'home') {
            setRecordMode('daily');
            setShowMore(false);
          }
        }}
        unreadCount={unreadReminderCount}
      />

      {bottomTab !== 'chat' && (
        <FloatingAssistantButton onPress={openAssistantChat} />
      )}

      {/* Modal Profile */}
      <Modal visible={showProfileModal} animationType="fade" transparent>
        <View style={f.modalOverlay}>
          <View style={f.modalCard}>
            <View style={f.modalAvatarCircle}>
              <Text style={f.modalAvatarText}>{user?.name ? user.name.charAt(0) : 'ก'}</Text>
            </View>
            <Text style={f.modalFarmerName}>{user?.name}</Text>
            <Text style={f.modalFarmerId}>รหัสสมาชิก: {user?.id}</Text>
            <View style={f.modalDivider} />

            <View style={f.infoRow}>
              <Text style={f.infoLabel}>🎂 วัน/เดือน/ปีเกิด:</Text>
              <Text style={f.infoValue}>{displayDob || 'ยังไม่ได้ระบุ'}</Text>
            </View>
            <View style={f.infoRow}>
              <Text style={f.infoLabel}>👤 อายุ:</Text>
              <Text style={f.infoValue}>{displayAge !== null ? `${displayAge} ปี` : 'ยังไม่ได้ระบุ'}</Text>
            </View>
            <View style={f.infoRow}>
              <Text style={f.infoLabel}>🏞️ แปลงที่ครอบครอง:</Text>
              <Text style={f.infoValue}>{farmProfile ? `${farmProfile.plots} แปลง (${farmProfile.rai} ไร่)` : 'ยังไม่ระบุ'}</Text>
            </View>
            <View style={f.infoRow}>
              <Text style={f.infoLabel}>📍 ที่ตั้งแปลงหลัก:</Text>
              <Text style={f.infoValue}>{farmProfile?.place ? formatPlace(farmProfile.place) : 'ยังไม่ระบุ (ถ่ายรูปแปลงเพื่อบันทึก GPS)'}</Text>
            </View>
            <View style={f.infoRow}>
              <Text style={f.infoLabel}>🌿 สถานะสมาชิก (AFL):</Text>
              <Text style={[f.infoValue, { color: farmIcs.color }]}>{farmIcs.profile}</Text>
            </View>

            <TouchableOpacity style={f.closeModalBtn} onPress={goHomeDaily}>
              <Text style={f.closeModalText}>❮ ย้อนกลับหน้าหลัก</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const f = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#f5f8f4' },

  // แถบปุ่มย้อนกลับสำหรับหน้าย่อยทั้ง 5 หน้า
  subPageBackBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f5f8f4',
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
  },
  subPageBackBtn: {
    backgroundColor: '#ffffff',
    borderWidth: 1.5,
    borderColor: '#e3ebe4',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    boxShadow: '0 3px 0 #e3ebe4',
  },
  subPageBackBtnText: {
    color: '#1d2a22',
    fontSize: 13,
    fontWeight: '700',
  },
  subPageBackTitle: {
    flex: 1,
    color: '#1d2a22',
    fontSize: 15,
    fontWeight: '800',
  },

  // ปุ่มย้อนกลับในหน้าหลักเมื่อสลับไปแผนรายปี หรือ แดชบอร์ดรวมของกลุ่ม
  inlineBackBtn: {
    alignSelf: 'flex-start',
    backgroundColor: '#e8f5e9',
    borderWidth: 1,
    borderColor: '#81c784',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  inlineBackBtnText: {
    color: '#1d2a22',
    fontSize: 12,
    fontWeight: 'bold',
  },

  // Top Header Bar
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f5f8f4',
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 6,
    gap: 8,
  },
  logoBadge: {
    width: 44,
    height: 44,
    borderRadius: 15,
    backgroundColor: '#1f8a4c',
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 3,
    borderBottomColor: '#15693a',
  },
  logoEmoji: { fontSize: 20 },
  searchPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderWidth: 1.5,
    borderColor: '#e3ebe4',
    borderRadius: 22,
    paddingHorizontal: 12,
    height: 44,
  },
  searchIcon: { fontSize: 14, marginRight: 6 },
  searchInput: { flex: 1, fontSize: 13, color: '#1d2a22', outlineStyle: 'none' },
  headerIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 15,
    backgroundColor: '#ffffff',
    borderWidth: 1.5,
    borderColor: '#e3ebe4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerIconText: { fontSize: 16 },

  scrollContent: { padding: 14, paddingBottom: 28, gap: 12 },

  // Hero Banner
  heroBanner: {
    boxShadow: '0 8px 20px rgba(30, 110, 60, 0.22)',
    overflow: 'hidden',
    backgroundColor: '#388e3c',
    borderRadius: 26,
    padding: 18,
  },
  heroTopRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
  heroTag: { backgroundColor: 'rgba(255,255,255,0.22)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  heroTagRight: { backgroundColor: 'rgba(15,75,40,0.45)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  heroTagText: { color: '#ffffff', fontSize: 11, fontWeight: 'bold' },
  heroBody: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  heroGreeting: { color: '#ffffff', fontSize: 18, fontWeight: 'bold' },
  heroSub: { color: '#e8f5e9', fontSize: 12, marginTop: 3 },
  heroAvatar: {
    borderColor: '#d9f5c4',
    borderWidth: 3,
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#ffffff',
    justifyContent: 'center',
    alignItems: 'center',
  },
  heroAvatarText: { color: '#15693a', fontSize: 20, fontWeight: 'bold' },
  heroStatsRow: { flexDirection: 'row', gap: 8 },
  heroStatPill: {
    borderColor: 'rgba(255,255,255,0.35)',
    borderWidth: 1,
    flexGrow: 1,
    backgroundColor: 'rgba(255,255,255,0.24)',
    borderRadius: 16,
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  heroStatLabel: { color: '#e8f5e9', fontSize: 10 },
  heroStatVal: { color: '#ffffff', fontSize: 12, fontWeight: 'bold', marginTop: 2 },

  // 4-Column Icon Grid
  greetRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  greetAvatar: { width: 50, height: 50, borderRadius: 17, backgroundColor: '#1f8a4c', alignItems: 'center', justifyContent: 'center', borderBottomWidth: 3, borderBottomColor: '#15693a', borderWidth: 1.5, borderTopColor: 'rgba(255,255,255,0.45)', borderLeftColor: 'rgba(255,255,255,0.45)', borderRightColor: 'rgba(255,255,255,0.45)', boxShadow: '0 0 0 3px rgba(31, 138, 76, 0.18), 0 0 14px rgba(31, 138, 76, 0.45)' },
  greetAvatarText: { color: '#ffffff', fontSize: 22, fontWeight: '800' },
  greetSub: { fontSize: 12, lineHeight: 18, color: '#4d5a52' },
  greetName: { fontSize: 20, lineHeight: 30, paddingBottom: 2, fontWeight: '800', color: '#1d2a22', marginTop: 1 },
  gapChip: { backgroundColor: '#e3f4e6', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  gapChipText: { color: '#15693a', fontSize: 12, fontWeight: '700' },
  kpiRow: { flexDirection: 'row', gap: 10 },
  ringCard: { flex: 1.1, backgroundColor: '#ffffff', borderRadius: 26, borderWidth: 1.5, borderColor: '#e3ebe4', padding: 12, alignItems: 'center', gap: 6, boxShadow: '0 4px 14px rgba(29, 42, 34, 0.06)' },
  ringBox: { width: 112, height: 112, alignItems: 'center', justifyContent: 'center' },
  ringCenter: { position: 'absolute', alignItems: 'center', justifyContent: 'center', flexDirection: 'row' },
  ringValue: { fontSize: 30, fontWeight: '800', color: '#1d2a22' },
  ringUnit: { fontSize: 15, fontWeight: '700', color: '#4d5a52', marginLeft: 2, marginTop: 8 },
  ringChip: { backgroundColor: '#e3f4e6', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999 },
  ringChipText: { color: '#15693a', fontSize: 11, fontWeight: '700' },
  kpiCol: { flex: 1, gap: 10 },
  kpiCard: { flex: 1, backgroundColor: '#ffffff', borderRadius: 22, borderWidth: 1.5, borderColor: '#e3ebe4', paddingHorizontal: 14, paddingVertical: 10, justifyContent: 'center', boxShadow: '0 4px 14px rgba(29, 42, 34, 0.06)' },
  kpiLabel: { fontSize: 12, color: '#4d5a52', fontWeight: '600' },
  kpiLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  kpiValue: { fontSize: 24, fontWeight: '800', color: '#1d2a22' },
  kpiIcon: { fontSize: 22 },
  kpiHint: { fontSize: 11, color: '#4d5a52' },
  statChipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  statChip: { backgroundColor: '#ffffff', borderWidth: 1.5, borderColor: '#e3ebe4', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  statChipText: { fontSize: 12, color: '#1d2a22', fontWeight: '600' },
  heroBtn: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: '#1f8a4c', borderRadius: 28, paddingHorizontal: 18, paddingVertical: 16, borderBottomWidth: 5, borderBottomColor: '#15693a', boxShadow: '0 8px 20px rgba(31, 138, 76, 0.28)' },
  heroBtnIcon: { width: 62, height: 62, borderRadius: 20, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  heroBtnTitle: { color: '#ffffff', fontSize: 24, fontWeight: '800' },
  heroBtnSub: { color: '#ffffff', fontSize: 13, marginTop: 2, opacity: 0.95 },
  heroBtnChevron: { color: '#ffffff', fontSize: 36, fontWeight: '700', marginRight: 2 },
  tileGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { width: '48.5%', minHeight: 96, borderRadius: 24, padding: 12, justifyContent: 'space-between', borderBottomWidth: 4 },
  tileIcon: { width: 42, height: 42, borderRadius: 14, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  tileLabel: { color: '#ffffff', fontSize: 16, fontWeight: '700', marginTop: 8 },
  moreSub: { fontSize: 12, color: '#5f6f66', marginTop: 2 },
  moreHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  moreTitle: { fontSize: 18, fontWeight: '800', color: '#1d2a22' },
  moreTabs: { flexDirection: 'row', backgroundColor: '#eaf2ea', borderRadius: 16, padding: 4, gap: 4 },
  moreTab: { flex: 1, paddingVertical: 10, borderRadius: 12, alignItems: 'center' },
  moreTabActive: { backgroundColor: '#1f8a4c' },
  moreTabText: { fontSize: 14, fontWeight: '700', color: '#4b5b52' },
  moreTabTextActive: { color: '#ffffff' },
  wideRow: { flexDirection: 'row', gap: 10 },
  wideTile: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#ffffff', borderRadius: 20, borderWidth: 1.5, borderColor: '#e3ebe4', paddingHorizontal: 14, paddingVertical: 14, minHeight: 60 },
  wideTileActive: { borderColor: '#1f8a4c', borderWidth: 2.5 },
  wideLabel: { flex: 1, fontSize: 14, fontWeight: '700', color: '#1d2a22' },

  gridCard: {
    boxShadow: '0 6px 18px rgba(34, 94, 52, 0.10)',
    borderColor: '#e3ebe4',
    borderWidth: 1,
    backgroundColor: '#ffffff',
    borderRadius: 26,
    paddingVertical: 14,
    paddingHorizontal: 8,
  },
  iconGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  iconGridItem: { width: '25%', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 4 },
  iconCircle: {
    boxShadow: '0 4px 10px rgba(34, 94, 52, 0.16)',
    borderColor: '#ffffff',
    borderWidth: 2,
    width: 60,
    height: 60,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 6,
  },
  iconCircleActive: {
    borderWidth: 2,
    borderColor: '#2e7d32',
  },
  iconEmoji: { fontSize: 28},
  iconLabel: { fontSize: 11, color: '#374151', fontWeight: '600', textAlign: 'center' },

  // Section Divider
  sectionDividerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 2 },
  dividerLine: { borderRadius: 1, flex: 1, height: 2, backgroundColor: '#d5ebc6' },
  sectionDividerText: { overflow: 'hidden', borderRadius: 999, paddingVertical: 5, paddingHorizontal: 14, backgroundColor: '#e2f4d3', fontSize: 13, fontWeight: 'bold', color: '#15693a' },

  // Cards
  card: {
    boxShadow: '0 6px 18px rgba(34, 94, 52, 0.10)',
    borderColor: '#e3ebe4',
    borderWidth: 1,
    backgroundColor: '#ffffff',
    borderRadius: 22,
    padding: 16,
  },
  cardHeaderRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', columnGap: 8, marginBottom: 8 },
  cardTitle: { fontSize: 15, fontWeight: 'bold', color: '#1d2a22', marginBottom: 8 },
  inputCaption: { fontSize: 12, color: '#4b5563', fontWeight: '600', marginBottom: 6 },

  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f0fdf4',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#bbf7d0',
  },
  liveDot: { width: 8, height: 8, borderRadius: 4, marginRight: 6 },
  liveBadgeText: { fontSize: 11, color: '#15693a', fontWeight: 'bold' },

  moistureRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  customInput: {
    minWidth: 0,
    borderColor: '#c8e6c9',
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 12,
    height: 44,
    backgroundColor: '#fbfef8',
    fontSize: 13,
  },
  saveMoistureBtn: {
    borderBottomColor: '#1f7a41',
    borderBottomWidth: 4,
    backgroundColor: '#1f8a4c',
    height: 44,
    paddingHorizontal: 18,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  saveMoistureText: { color: '#ffffff', fontWeight: 'bold', fontSize: 13 },

  // Videos
  videoPlayerBox: {
    overflow: 'hidden',
    backgroundColor: '#1f8a4c',
    borderRadius: 20,
    padding: 16,
    alignItems: 'center',
    marginBottom: 12,
  },
  videoPlayingTitle: { color: '#ffffff', fontSize: 14, fontWeight: 'bold', textAlign: 'center', marginTop: 6 },
  videoPlayingSub: { color: '#e8f5e9', fontSize: 11, textAlign: 'center', marginTop: 4 },
  playBtn: { backgroundColor: '#ffffff', paddingVertical: 7, paddingHorizontal: 18, borderRadius: 20, marginTop: 10 },
  playBtnText: { color: '#15693a', fontWeight: 'bold', fontSize: 12 },
  videoContactInfo: { color: '#6b7280', fontSize: 10, textAlign: 'center', marginBottom: 10 },

  videoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  videoMiniCard: {
    width: '48.5%',
    backgroundColor: '#fbfef8',
    borderRadius: 18,
    padding: 10,
    borderWidth: 1,
    borderColor: '#e3ebe4',
  },
  videoMiniCardActive: { backgroundColor: '#e8f5e9', borderColor: '#4caf50', borderWidth: 1.5 },
  videoMiniTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  videoMiniDur: { fontSize: 10, color: '#15693a', fontWeight: 'bold', backgroundColor: '#e8f5e9', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8 },
  videoMiniTitle: { fontSize: 12, fontWeight: 'bold', color: '#1f2937' },
  videoMiniDesc: { fontSize: 10, color: '#6b7280', marginTop: 3 },

  // Annual
  monthChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: '#e8f5e9', borderWidth: 1, borderColor: '#c8e6c9' },
  monthChipActive: { backgroundColor: '#1f8a4c', borderColor: '#2e7d32' },
  monthChipText: { fontSize: 12, color: '#15693a', fontWeight: '600' },
  voiceBtn: { borderBottomColor: '#1f7a41', borderBottomWidth: 4, backgroundColor: '#1f8a4c', paddingHorizontal: 14, height: 44, borderRadius: 16, justifyContent: 'center', alignItems: 'center' },
  voiceBtnText: { color: '#ffffff', fontSize: 12, fontWeight: 'bold' },
  primaryFullBtn: { borderBottomColor: '#1f7a41', borderBottomWidth: 4, backgroundColor: '#1f8a4c', paddingVertical: 12, borderRadius: 999, alignItems: 'center', marginTop: 12 },
  primaryFullBtnText: { color: '#ffffff', fontWeight: 'bold', fontSize: 14 },
  planCardItem: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#f9fbe7', padding: 10, borderRadius: 18, borderWidth: 1, borderColor: '#dce775' },
  planMonthBadge: { backgroundColor: '#1f8a4c', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  planMonthText: { color: '#ffffff', fontSize: 11, fontWeight: 'bold' },
  planCropName: { fontSize: 13, fontWeight: 'bold', color: '#1d2a22' },
  planStatusText: { fontSize: 10, color: '#6b7280', marginTop: 2 },
  emptyText: { fontSize: 12, color: '#9ca3af', textAlign: 'center', marginVertical: 12 },

  // Community
  communityGrid: { flexDirection: 'row', gap: 8 },
  communityStatBox: { flex: 1, backgroundColor: '#f1f8e9', padding: 10, borderRadius: 18, alignItems: 'center', borderWidth: 1, borderColor: '#c8e6c9' },
  communityStatIcon: { fontSize: 22, marginBottom: 4 },
  communityStatNum: { fontSize: 14, fontWeight: 'bold', color: '#1d2a22' },
  communityStatLabel: { fontSize: 10, color: '#4b5563', marginTop: 2, textAlign: 'center' },
  priceRow: { gap: 8 },
  priceCard: { backgroundColor: '#f9fbe7', padding: 12, borderRadius: 16, borderLeftWidth: 4, borderLeftColor: '#2e7d32' },
  priceLabel: { fontSize: 12, color: '#4b5563' },
  priceValue: { fontSize: 18, fontWeight: 'bold', color: '#1d2a22', marginTop: 2 },
  priceUnit: { fontSize: 12, fontWeight: 'normal', color: '#6b7280' },
  aiPriceButton: { backgroundColor: '#e8f5e9', borderColor: '#a5d6a7', borderWidth: 1, borderRadius: 10, paddingVertical: 10, alignItems: 'center', marginTop: 10 },
  aiPriceButtonText: { color: '#1d2a22', fontSize: 12, fontWeight: 'bold' },
  weatherSummary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#f9fbe7', borderRadius: 18, padding: 12 },
  weatherCaption: { fontSize: 11, color: '#6b7280' },
  weatherTemperature: { fontSize: 22, fontWeight: 'bold', color: '#1d2a22', marginTop: 2 },
  weatherAdvice: { backgroundColor: '#e8f5e9', borderRadius: 10, padding: 10 },
  weatherAdviceTitle: { fontSize: 10, color: '#15693a', fontWeight: 'bold' },
  weatherAdviceText: { fontSize: 12, color: '#1d2a22', fontWeight: 'bold', marginTop: 2 },
  forecastRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  forecastDay: { flex: 1, alignItems: 'center', backgroundColor: '#f9fafb', borderRadius: 18, paddingVertical: 8, borderWidth: 1, borderColor: '#e5e7eb' },
  forecastDayTitle: { fontSize: 10, color: '#374151', fontWeight: 'bold' },
  forecastTemperature: { fontSize: 11, color: '#1d2a22', fontWeight: 'bold', marginTop: 4 },
  forecastRain: { fontSize: 10, color: '#0284c7', marginTop: 2 },
  announcementCard: { backgroundColor: '#f9fbe7', borderRadius: 16, padding: 12, borderLeftWidth: 4, borderLeftColor: '#7cb342' },
  announcementMeta: { fontSize: 10, color: '#6b7280' },
  announcementTitle: { fontSize: 13, color: '#1d2a22', fontWeight: 'bold', marginTop: 4 },
  announcementText: { fontSize: 12, color: '#4b5563', marginTop: 3, lineHeight: 18 },

  // Timer
  timerBox: { padding: 12, borderRadius: 18, borderWidth: 1, alignItems: 'center' },
  timerLabel: { fontSize: 12, fontWeight: 'bold', color: '#854d0e' },
  timerNum: { fontSize: 18, fontWeight: 'bold', color: '#a16207', marginTop: 2 },
  timerHint: { fontSize: 11, color: '#991b1b', marginTop: 2 },

  // Bottom Navigation Bar
  bottomNav: {
    flexDirection: 'row',
    backgroundColor: '#ffffff',
    borderTopWidth: 1,
    borderTopColor: '#e5e7eb',
    paddingVertical: 8,
    paddingHorizontal: 6,
  },
  bottomNavItem: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  bottomNavIcon: { fontSize: 20, opacity: 0.55 },
  bottomNavActive: { opacity: 1 },
  bottomNavText: { fontSize: 10, color: '#6b7280', marginTop: 2, fontWeight: '600' },
  bottomNavTextActive: { color: '#15693a', fontWeight: 'bold' },

  // Modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  modalCard: { boxShadow: '0 18px 44px rgba(10, 50, 25, 0.28)', width: '90%', maxWidth: 420, backgroundColor: '#ffffff', borderRadius: 28, padding: 20, alignItems: 'center',},
  modalAvatarCircle: { borderColor: '#d9f5c4', borderWidth: 4, width: 64, height: 64, borderRadius: 32, backgroundColor: '#1f8a4c', justifyContent: 'center', alignItems: 'center', marginBottom: 8 },
  modalAvatarText: { color: '#ffffff', fontSize: 28, fontWeight: 'bold' },
  modalFarmerName: { fontSize: 18, fontWeight: 'bold', color: '#1d2a22' },
  modalFarmerId: { fontSize: 12, color: '#6b7280', marginTop: 2 },
  modalDivider: { width: '100%', height: 1, backgroundColor: '#e5e7eb', marginVertical: 14 },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', width: '100%', paddingVertical: 6 },
  infoLabel: { fontSize: 13, color: '#4b5563' },
  infoValue: { fontSize: 13, color: '#111827', fontWeight: 'bold' },
  closeModalBtn: { borderBottomColor: '#1f7a41', borderBottomWidth: 4, backgroundColor: '#1f8a4c', width: '100%', paddingVertical: 11, borderRadius: 999, alignItems: 'center', marginTop: 18 },
  closeModalText: { color: '#ffffff', fontWeight: 'bold', fontSize: 14 },
});

// สไตล์หน้าหลักแบบใหม่: พื้นขาวสะอาด การ์ดมุมมน เงาอ่อน สีเขียวเป็นหลัก
const h = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 18, marginBottom: 10, backgroundColor: '#54ffb1', borderBottomLeftRadius: 32, borderBottomRightRadius: 32 },
  // ธีมมืด: หัวจอสีเขียวเข้ม ไม่ให้แถบสีสว่างจ้าตา
  headerDark: { backgroundColor: '#0e3b2c', borderBottomWidth: 2, borderBottomColor: '#36d695' },
  hello: { fontSize: 14, color: '#5f6f66' },
  name: { fontSize: 22, fontWeight: '800', color: '#1d2a22' },
  iconBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center', boxShadow: '0 2px 8px rgba(20,60,35,0.08)' },
  iconText: { fontSize: 20 },
  bellDot: { position: 'absolute', top: 9, right: 10, width: 9, height: 9, borderRadius: 5, backgroundColor: '#ef4444' },
  avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: '#0e3b2c', alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: '#ffffff' },
  avatarText: { color: '#ffffff', fontSize: 19, fontWeight: '800' },
  searchPill: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 18, marginBottom: 6, backgroundColor: '#ffffff', borderRadius: 18, paddingHorizontal: 14, height: 48, boxShadow: '0 2px 10px rgba(20,60,35,0.06)' },
  searchIcon: { fontSize: 16, marginRight: 8 },
  searchInput: { flex: 1, fontSize: 15, color: '#1d2a22', paddingVertical: 0 },
  hero: { borderRadius: 26, padding: 18, overflow: 'hidden', gap: 14, borderWidth: 2, borderColor: '#23804a', boxShadow: '0 4px 0 rgba(22,96,52,0.55), 0 14px 28px rgba(31,138,76,0.28)' },
  heroTop: { flexDirection: 'row', alignItems: 'center' },
  heroLabel: { color: '#eafff0', fontSize: 13, fontWeight: '600' },
  heroTemp: { color: '#ffffff', fontSize: 44, fontWeight: '800', lineHeight: 54 },
  heroSub: { color: '#eafff0', fontSize: 13 },
  heroIcon: { fontSize: 64 },
  heroStats: { flexDirection: 'row', gap: 10 },
  heroStat: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: 18, padding: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.32)', boxShadow: '0 4px 12px rgba(10,60,30,0.12)' },
  heroStatLabel: { color: '#eafff0', fontSize: 12, fontWeight: '600' },
  heroStatValue: { color: '#ffffff', fontSize: 20, fontWeight: '800' },
  heroStatValueText: { fontSize: 16 },
  heroStatHint: { color: '#eafff0', fontSize: 11 },
  quickRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 4 },
  quickItem: { flex: 1, alignItems: 'center', gap: 6 },
  quickCircle: { width: 58, height: 58, borderRadius: 29, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#cfe6d4', boxShadow: '0 3px 0 rgba(31,138,76,0.18), 0 8px 16px rgba(20,60,35,0.10)' },
  quickLabel: { fontSize: 12.5, fontWeight: '700', color: '#2c3a31', textAlign: 'center' },
  banner: { flexDirection: 'row', alignItems: 'center', borderRadius: 24, paddingLeft: 18, paddingRight: 8, paddingVertical: 16, overflow: 'hidden', borderWidth: 2, borderColor: '#1b6e3d', boxShadow: '0 4px 0 rgba(20,90,48,0.55), 0 14px 26px rgba(35,134,74,0.26)' },
  bannerTitle: { color: '#ffffff', fontSize: 22, fontWeight: '800' },
  bannerSub: { color: '#eafff0', fontSize: 13, marginTop: 2 },
  bannerBtn: { alignSelf: 'flex-start', backgroundColor: '#ffffff', borderRadius: 16, paddingHorizontal: 16, paddingVertical: 8, marginTop: 12, boxShadow: '0 3px 0 rgba(10,70,35,0.35)' },
  bannerBtnText: { color: '#1f8a4c', fontSize: 15, fontWeight: '800' },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 },
  sectionTitle: { fontSize: 18, fontWeight: '800', color: '#1d2a22' },
  sectionLink: { fontSize: 14, fontWeight: '700', color: '#1f8a4c' },
  applicantCard: { backgroundColor: '#fff7ed', borderRadius: 20, padding: 14, gap: 6, borderWidth: 1.5, borderColor: '#fed7aa', marginBottom: 14 },
  applicantTitle: { fontSize: 16, fontWeight: '800', color: '#7c2d12' },
  applicantStatus: { fontSize: 15, fontWeight: '700', color: '#9a3412' },
  applicantNote: { fontSize: 12, color: '#7a5b14', lineHeight: 18 },
  statRow: { flexDirection: 'row', gap: 10 },
  statCard: { flex: 1, backgroundColor: '#ffffff', borderRadius: 20, paddingVertical: 14, paddingHorizontal: 8, alignItems: 'center', gap: 2, borderWidth: 1, borderColor: '#dcebdf', borderBottomWidth: 3, borderBottomColor: '#c6dfcc', boxShadow: '0 8px 18px rgba(20,60,35,0.08)' },
  statValue: { fontSize: 18, fontWeight: '800', color: '#1d2a22', marginTop: 4 },
  statLabel: { fontSize: 12, color: '#5f6f66' },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#ffffff', borderRadius: 20, padding: 14, borderWidth: 1, borderColor: '#dcebdf', borderBottomWidth: 3, borderBottomColor: '#c6dfcc', boxShadow: '0 8px 18px rgba(20,60,35,0.08)' },
  listIcon: { width: 46, height: 46, borderRadius: 16, backgroundColor: '#e8f5e9', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#c9e5cf' },
  listTitle: { fontSize: 16, fontWeight: '800', color: '#1d2a22' },
  listSub: { fontSize: 12.5, color: '#5f6f66', marginTop: 2 },
  chevron: { fontSize: 24, color: '#9aa8a0', fontWeight: '700' },
});