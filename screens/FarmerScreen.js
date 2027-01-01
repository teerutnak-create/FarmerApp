import { useFeedbackFeature, withFeedback } from '../components/FeedbackPrompt';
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
import { GRADIENTS, Gradient } from '../components/ui/Decor';
import SearchResults from '../components/ui/SearchResults';
import TabHeader from '../components/ui/TabHeader';
import Svg, { Path } from 'react-native-svg';
import { useThemeMode } from '../components/ui/theme';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fetchLiveMoistureStatus } from '../utils/notify';
import { s } from '../styles';
import DailyLogScreen from './DailyLogScreen';
import DailyLogChatScreen from './DailyLogChatScreen';
import PhotoScreen from './PhotoScreen';
import GapRiskScreen from './GapRiskScreen';
import SupplyWithdrawalScreen from './SupplyWithdrawalScreen';
import { analyzeGapRisk } from '../lib/gapRiskAnalysis';
import { isActiveMember } from '../services/groupMemberService';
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
import TutorialOverlay from '../components/TutorialOverlay';
import { Dimensions } from 'react-native';
import GroupDashboard from '../components/dashboard/GroupDashboard';
import { shouldRemindForDate } from '../lib/dailyLogReminderLogic';
import { USERS as DEFAULT_USERS } from '../data/users';
import ReadAloudLabel from '../components/ReadAloudLabel';
import FloatingAssistantButton from '../components/FloatingAssistantButton';
import TestCheatButton from '../components/TestCheatButton';
import ReceiptsView from '../components/receipts/ReceiptsView';
import { SHOW_TEST_TOOLS } from '../services/testResetService';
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

// ชื่อหัวจอของแต่ละแท็บ
const MORE_FOCUS_TITLES = {
  moisture: 'วัดความชื้นดิน',
  videos: 'วิดีโอสอนใช้งาน',
  annual: 'แผนรายปี',
  community: 'ภาพรวมกลุ่ม',
};
const FARMER_TAB_TITLES = {
  network: 'เครือข่าย',
  notifications: 'ศูนย์การแจ้งเตือน',
  news: 'ราคาและข่าวสาร',
  settings: 'บัญชีและตั้งค่า',
  chat: 'ห้องปรึกษา AI เกษตร',
  more: 'เมนูเพิ่มเติม',
};

// ลำดับการสอนใช้แอปแบบกดตาม · tab = ตำแหน่งปุ่มในแถบเมนูล่าง
const TOUR_STEPS = [
  { key: 'form', title: '📝 บันทึกงานวันนี้', text: 'กดปุ่มนี้เมื่อต้องการจดงานในแปลง', after: 'หน้านี้ใช้บันทึกงาน เช่น ใส่ปุ๋ย ให้น้ำ ปลูก และแนบรูปใบเสร็จ ตอนนี้ยังไม่ต้องกรอก' },
  { key: 'plot', title: '🗺️ ข้อมูลแปลง', text: 'กดเพื่อดูแปลงของคุณ', after: 'หน้านี้รวมข้อมูลแปลงนาของคุณ' },
  { key: 'yield', title: '📦 สรุปผลผลิต', text: 'กดเพื่อดูผลผลิต', after: 'หน้านี้สรุปผลผลิตของคุณ' },
  { key: 'history', title: '📋 ประวัติการบันทึก', text: 'กดเพื่อดูสิ่งที่เคยบันทึก', after: 'กดรายการเพื่อดูรายละเอียดและรูป หรือแก้ไขได้' },
  { key: 'chat', title: '🤖 ปรึกษา AI', text: 'กดปุ่มหุ่นยนต์เพื่อถาม AI', after: 'พิมพ์หรือกดไมค์เพื่อถาม และกด 📷 แนบรูปพืชเพื่อถามเรื่องโรค' },
  { key: 'notifications', tab: 2, title: '🔔 แจ้งเตือน', text: 'กดเพื่อดูการแจ้งเตือน', after: 'ข่าวสารและงานที่ต้องทำจะแสดงที่นี่' },
  { key: 'settings', tab: 4, title: '⚙️ บัญชี', text: 'กดเพื่อตั้งค่า', after: 'ปรับขนาดตัวอักษร ธีม และออกจากระบบได้ที่นี่' },
];

function FarmerScreen({ user, logs, reminderStatus, onLog, onUpdateLog, onDeleteLog, onLogout, onRefresh }) {
  const myLogs = (logs || []).filter((log) => !log.farmerId || log.farmerId === user?.id);
  const [editingLog, setEditingLog] = useState(null);
  const [logFormMode, setLogFormMode] = useState(false); // บันทึกใหม่: แชทเป็นค่าเริ่มต้น กดเปลี่ยนเป็นฟอร์มได้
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
  // ระบบเบิกสินค้าใช้ได้เฉพาะสมาชิกวิสาหกิจ (บัญชีจริงเช็กจากตาราง group_members)
  const [supplyMember, setSupplyMember] = useState(false);
  useEffect(() => {
    let active = true;
    isActiveMember(user, netState).then((v) => { if (active) setSupplyMember(v); }).catch(() => {});
    return () => { active = false; };
  }, [user, netState]);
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
  // หน้าเมนูเพิ่มเติมเปิดทีละหมวด ไม่ปนกัน: 'moisture' | 'videos' | 'annual' | 'community'
  const [moreFocus, setMoreFocus] = useState(null);
  const openMore = (focus) => {
    setMoreFocus(focus);
    setRecordMode(focus === 'annual' || focus === 'community' ? focus : 'daily');
    setShowMore(true);
  };
  // หน้าหลักแสดงเฉพาะเมนูหลัก ส่วนบริการประจำวัน แผนรายปี และภาพรวมกลุ่ม อยู่ในหน้า "เมนูเพิ่มเติม"
  const [showMore, setShowMore] = useState(false);

  // สอนใช้แอป: tour = { i, opened } · rect: undefined = กำลังวัดตำแหน่ง, null = วัดไม่ได้
  const [tour, setTour] = useState(null);
  const [tourRect, setTourRect] = useState(undefined);
  const tourRefs = useRef({});
  const tourScrollRef = useRef(null);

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
    setLogFormMode(false);
    setMoreFocus(null);
    setPage('home');
    setShowMore(false);
    setRecordMode('daily');
    setBottomTab('home');
    setShowProfileModal(false);
  };

  const closeSubForm = () => {
    setLogFormMode(false);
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

  const tourStep = tour ? TOUR_STEPS[tour.i] : null;
  useFeedbackFeature(tour ? undefined : page !== 'home' ? page : bottomTab !== 'home' ? bottomTab : null);

  useEffect(() => {
    if (!tour || tour.opened) return undefined;
    const { key, tab } = TOUR_STEPS[tour.i];
    const target = tab !== undefined || key === 'chat' ? 'nav' : key;
    const timers = [];
    const later = (fn, ms) => timers.push(setTimeout(fn, ms));
    const measure = (scrolled) => {
      const node = tourRefs.current[target];
      if (!node?.measureInWindow) return setTourRect(null);
      node.measureInWindow((x, y, width, height) => {
        if (!width || !height) return setTourRect(null);
        if (tab !== undefined) {
          const item = (width - 12) / 5;
          return setTourRect({ x: x + 6 + tab * item, y: y + 8, width: item, height: height - 18 });
        }
        // ปุ่มหุ่นยนต์ลอยอยู่มุมขวาล่าง: ห่างขอบขวา 16 ขอบล่าง 88 ขนาด 48
        if (key === 'chat') return setTourRect({ x: x + width - 64, y: y + height - 136, width: 48, height: 48 });
        const limit = Dimensions.get('window').height;
        if (!scrolled && y + height > limit - 220) {
          tourScrollRef.current?.scrollTo({ y: y - limit * 0.3, animated: false });
          return later(() => measure(true), 250);
        }
        return setTourRect({ x, y, width, height });
      });
    };
    setTourRect(undefined);
    tourScrollRef.current?.scrollTo({ y: 0, animated: false });
    later(() => measure(false), 450);
    return () => timers.forEach(clearTimeout);
  }, [tour]);

  const startTour = () => {
    goHomeDaily();
    setTour({ i: 0, opened: false });
  };
  const endTour = () => {
    setTour(null);
    goHomeDaily();
  };
  // บัญชีที่เพิ่งสมัคร: เปิดการสอนเองครั้งเดียว
  useEffect(() => {
    if (!user?.id) return undefined;
    let active = true;
    const key = `tutorial_pending_${user.id}`;
    AsyncStorage.getItem(key)
      .then((pending) => {
        if (!active || !pending) return;
        startTour();
        AsyncStorage.removeItem(key).catch(() => {});
      })
      .catch(() => {});
    return () => { active = false; };
  }, [user?.id]);
  const openTourTarget = () => {
    const { key } = tourStep;
    if (key === 'chat') openAssistantChat();
    else if (tourStep.tab !== undefined) setBottomTab(key);
    else setPage(key);
    setTour({ i: tour.i, opened: true });
  };
  const nextTourStep = () => {
    if (tour.i + 1 >= TOUR_STEPS.length) return endTour();
    goHomeDaily();
    return setTour({ i: tour.i + 1, opened: false });
  };

  const tourOverlay = tour ? (
    <TutorialOverlay
      visible={tour.opened || tourRect !== undefined}
      title={tourStep.title}
      text={tour.opened ? tourStep.after : tourStep.text}
      rect={tour.opened ? null : tourRect}
      index={tour.i}
      total={TOUR_STEPS.length}
      nextLabel={tour.i + 1 === TOUR_STEPS.length ? 'เสร็จสิ้น' : 'ต่อไป'}
      onPressTarget={openTourTarget}
      onNext={nextTourStep}
      onSkip={endTour}
    />
  ) : null;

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
      {tourOverlay}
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
  if (page === 'form' && !editingLog && !logFormMode) {
    return renderSubPageWithBack(
      '💬 บันทึกกิจกรรมวันนี้',
      <DailyLogChatScreen
        user={user}
        supplyMember={supplyMember}
        onSave={handleSaveSubForm}
        onClose={closeSubForm}
        onUseForm={() => setLogFormMode(true)}
      />
    );
  }
  if (page === 'form') {
    return renderSubPageWithBack(
      editingLog ? '✏️ แก้ไขกิจกรรมประจำวัน' : '📝 บันทึกกิจกรรมวันนี้',
      <DailyLogScreen
        initialData={editingLog}
        user={user}
        onSave={handleSaveSubForm}
        onClose={closeSubForm}
      />,
      closeSubForm
    );
  }
  // ไม่ใช่สมาชิก = เข้าระบบเบิกไม่ได้เลย (ไม่แสดงหน้าใด ๆ ของระบบเบิก)
  if (page === 'receipts') {
    return renderSubPageWithBack(
      '🧾 ใบเสร็จของฉัน',
      <View style={{ flex: 1, padding: 16 }}>
        <ReceiptsView actor={user} farmerId={user?.id} farmerName={user?.name} groupName={user?.groupName || user?.group_name} includeWithdrawals={supplyMember} />
      </View>
    );
  }
  if (page === 'withdrawals' && supplyMember) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: '#f5f8f4' }}>
        <SupplyWithdrawalScreen
          user={user}
          role="farmer"
          onClose={() => setPage('home')}
        />
      </SafeAreaView>
    );
  }
  if (page === 'gapRisk') {
    return renderSubPageWithBack(
      '🛡️ วิเคราะห์ความเสี่ยง GAP',
      <GapRiskScreen logs={logs} onNavigate={(next) => setPage(next)} />,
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

  // รายการเมนูทั้งหมด (ใช้ในค้นหา) · หน้าหลักแสดงเป็นไอคอน 3 × 2 · การประเมินความเสี่ยงย้ายไปเป็นหมวด ค. ในหน้าตรวจของเจ้าหน้าที่แล้ว
  // (หน้า RiskLogScreen ยังเปิดได้จากประวัติ เพื่อแก้บันทึกความเสี่ยงเก่า)
  const gapRisk = analyzeGapRisk(logs);
  const quickMenuItems = [
    { key: 'form', icon: '📝', label: 'บันทึกวันนี้', bg: '#e8f5e9', onPress: () => setPage('form') },
    { key: 'gapRisk', icon: '🛡️', label: 'เสี่ยง GAP', bg: gapRisk.shouldAlert ? '#fee2e2' : '#e0f2f1', onPress: () => setPage('gapRisk') },
    { key: 'news', icon: '📈', label: 'ราคา/ข่าว', bg: '#f1f8e9', onPress: () => { setPage('home'); setBottomTab('news'); } },
    { key: 'plot', icon: '🗺️', label: 'ข้อมูลแปลง', bg: '#e8f5e9', onPress: () => setPage('plot') },
    { key: 'yield', icon: '📦', label: 'สรุปผลผลิต', bg: '#fffde7', onPress: () => setPage('yield') },
    { key: 'annual', icon: '🗓️', label: 'แผนรายปี', bg: '#e8f5e9', onPress: () => { setPage('home'); setBottomTab('home'); openMore('annual'); } },
    { key: 'community', icon: '📊', label: 'แดชบอร์ดรวมของกลุ่ม', bg: '#e0f2f1', onPress: () => { setPage('home'); setBottomTab('home'); openMore('community'); } },
    { key: 'network', icon: '🤝', label: 'เครือข่ายเกษตรกร', bg: '#e8f5e9', onPress: () => { setPage('home'); setBottomTab('network'); } },
    { key: 'profile', icon: '👤', label: 'โปรไฟล์ฉัน', bg: '#f1f8e9', onPress: () => setShowProfileModal(true) },
  ];

  const searchItems = [
    ...quickMenuItems.map((it) => ({ ...it, keywords: it.key === 'form' ? 'บันทึก กิจกรรม รายวัน ปุ๋ย น้ำ' : it.key === 'plot' ? 'แปลง ที่ดิน ไร่ แผนที่' : it.key === 'yield' ? 'ผลผลิต เก็บเกี่ยว ข้าว' : it.key === 'gapRisk' ? 'gap ความเสี่ยง มาตรฐาน แจ้งเตือน วิเคราะห์ แก้ไข' : it.key === 'news' ? 'ราคา ข่าว ตลาด อากาศ' : it.key === 'annual' ? 'ปฏิทิน แผน ปี' : it.key === 'community' ? 'กลุ่ม แดชบอร์ด ชุมชน' : it.key === 'network' ? 'สมาชิก คำขอเข้ากลุ่ม เข้าร่วมกลุ่ม ใบสมัคร เครือข่าย วิสาหกิจ ics อินทรีย์ ล็อต' : 'โปรไฟล์ บัญชี' })),
    { key: 'history', icon: '📋', label: 'ประวัติการบันทึกของฉัน', keywords: 'ย้อนหลัง ประวัติ แก้ไข ลบ รายการ', onPress: () => setPage('history') },
    { key: 'receipts', icon: '🧾', label: 'ใบเสร็จของฉัน', keywords: supplyMember ? 'ใบเสร็จ สลิป เบิก ซื้อ หลักฐาน' : 'ใบเสร็จ ซื้อ หลักฐาน', onPress: () => setPage('receipts') },
    { key: 'tour', icon: '🎓', label: 'สอนใช้แอป', keywords: 'สอนใช้ วิธีใช้ ช่วยเหลือ เริ่มต้น', onPress: startTour },
    { key: 'assistant', icon: '🤖', label: 'ผู้ช่วย AI', keywords: 'ถาม แชท ช่วย ai', onPress: () => setPage('assistant') },
    { key: 'moisture', icon: '💧', label: 'วัดความชื้นดิน', keywords: 'ความชื้น เซนเซอร์ น้ำ', onPress: () => { setPage('home'); setBottomTab('home'); openMore('moisture'); } },
    { key: 'tab-chat', icon: '💬', label: 'แชท/ปรึกษา (ผู้ช่วย AI)', keywords: 'คุย เจ้าหน้าที่ ai ถาม', onPress: () => { setPage('home'); setBottomTab('chat'); } },
    { key: 'tab-noti', icon: '🔔', label: 'แจ้งเตือน', keywords: 'เตือน ข่าวสาร', onPress: () => { setPage('home'); setBottomTab('notifications'); } },
    { key: 'tab-acc', icon: '⚙️', label: 'บัญชี / ตั้งค่า', keywords: 'ธีม ตัวอักษร ออกจากระบบ ตั้งค่า', onPress: () => { setPage('home'); setBottomTab('settings'); } },
    ...videoList.map((v) => ({ key: `vid-${v.id}`, icon: v.icon, label: v.title, hint: v.desc, keywords: 'วิดีโอ สอน คู่มือ', onPress: () => { goHomeDaily(); openMore('videos'); setShowDailyTutorials(true); handleSelectVideo(v); } })),
  ];

  // ค่าที่ใช้ในหน้าหลักตามดีไซน์
  const isHomeScreen = bottomTab === 'home' && !showMore;
  const homePlace = farmProfile?.place ? formatPlace(farmProfile.place, { short: true }) : `จ.${liveWeather?.province || 'ศรีสะเกษ'}`;
  const homeTemp = todayForecast?.maximumTemperature !== null && todayForecast?.maximumTemperature !== undefined
    ? `${todayForecast.maximumTemperature}°C`
    : '--°C';
  const homeMetaLine = todayForecast ? `${homePlace} · ${homeTemp} · ฝน ${weatherRain ?? 0}%` : `${homePlace} · กำลังดึงข้อมูลอากาศ`;
  const homeMemberLine = farmProfile
    ? `สมาชิก ${farmProfile.memberCode || '-'} · ${farmProfile.plots} แปลง ${farmProfile.rai} ไร่`
    : myApplication
      ? `ผู้สมัคร ${myApplication.memberCode}`
      : 'สถานะในกลุ่ม';
  const tileOf = (key, extra = {}) => ({ ...quickMenuItems.find((item) => item.key === key), ...extra });
  const homeTiles = [
    // เครือข่าย และ ราคา/ข่าว อยู่ในแถบเมนูด้านล่างแล้ว จึงไม่ซ้ำที่นี่ · สีเลื่อนทแยงให้แต่ละคอลัมน์ไม่ซ้ำกัน
    tileOf('gapRisk', { color: gapRisk.shouldAlert ? '#fee2e2' : '#bff3d9' }),
    tileOf('plot', { color: '#f2d58f' }),
    tileOf('yield', { color: '#efb8a0' }),
    tileOf('annual', { color: '#efb8a0' }),
    tileOf('community', { color: '#bff3d9', label: 'แดชบอร์ดกลุ่ม' }),
    { key: 'history', icon: '📋', label: 'ประวัติ', color: '#f2d58f', onPress: () => setPage('history') },
  ];

  return (
    <SafeAreaView style={f.safeArea}>
      <StatusBar barStyle="dark-content" />

      {/* 🟢 ส่วนหัว: หน้าหลักเป็นหัวคลื่นสีมิ้นต์ตามดีไซน์ แท็บอื่นเป็นหัวแบบย่อ */}
      {isHomeScreen ? (
        <View style={hm.top}>
          <Svg style={hm.wave} width="100%" height="100%" viewBox="0 0 390 250" preserveAspectRatio="none" pointerEvents="none">
            <Path d="M0 0 H390 V204 C330 250 250 190 180 226 C110 258 50 236 0 248 Z" fill={themeMode === 'dark' ? '#0e3b2c' : '#54ffb1'} />
          </Svg>
          <View style={hm.topRow}>
            <TouchableOpacity style={{ flex: 1, minWidth: 0 }} onPress={goHomeDaily} accessibilityLabel="กลับหน้าหลัก">
              <Text style={hm.meta} numberOfLines={1}>{homeMetaLine}</Text>
              <Text style={hm.hello}>สวัสดีครับ</Text>
              <Text style={hm.name} numberOfLines={1}>คุณ{user?.name || 'เกษตรกร'}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={hm.roundBtn}
              onPress={() => { setPage('home'); setShowMore(false); setBottomTab('notifications'); }}
              accessibilityLabel={unreadReminderCount > 0 ? `แจ้งเตือน ${unreadReminderCount} รายการ` : 'แจ้งเตือน'}
            >
              <Text style={h.iconText}>🔔</Text>
              {unreadReminderCount > 0 && (
                <View style={hm.badge}><Text style={hm.badgeText}>{unreadReminderCount}</Text></View>
              )}
            </TouchableOpacity>
            <TouchableOpacity style={h.avatar} onPress={() => setShowProfileModal(true)} accessibilityLabel="โปรไฟล์ของฉัน">
              <Text style={h.avatarText}>{(user?.name || '').replace(/^(คุณ|นางสาว|นาย|นาง|ลุง|ป้า|ยาย|ตา)/, '').charAt(0) || 'ก'}</Text>
            </TouchableOpacity>
          </View>
          <View style={hm.search}>
            <Text style={h.searchIcon}>🔍</Text>
            <TextInput
              style={h.searchInput}
              placeholder="ค้นหาเมนู เช่น ปุ๋ย ผลผลิต ราคา"
              placeholderTextColor="#456e5e"
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
          </View>
        </View>
      ) : (
      <>
      <TabHeader
        title={showMore && bottomTab === 'home' && moreFocus ? MORE_FOCUS_TITLES[moreFocus] : FARMER_TAB_TITLES[showMore && bottomTab === 'home' ? 'more' : bottomTab] || 'แปลงใจ'}
        subtitle={`คุณ${user?.name || 'เกษตรกร'}`}
        right={(
          <>
            <TouchableOpacity
              style={hm.roundBtn}
              onPress={() => { setPage('home'); setShowMore(false); setBottomTab('notifications'); }}
              accessibilityLabel="แจ้งเตือน"
            >
              <Text style={h.iconText}>🔔</Text>
              {unreadReminderCount > 0 && <View style={h.bellDot} />}
            </TouchableOpacity>
            <TouchableOpacity style={h.avatar} onPress={() => setShowProfileModal(true)} accessibilityLabel="โปรไฟล์ของฉัน">
              <Text style={h.avatarText}>{(user?.name || '').replace(/^(คุณ|นางสาว|นาย|นาง|ลุง|ป้า|ยาย|ตา)/, '').charAt(0) || 'ก'}</Text>
            </TouchableOpacity>
          </>
        )}
      />
      </>
      )}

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
        <ScrollView ref={tourScrollRef} contentContainerStyle={f.scrollContent} showsVerticalScrollIndicator={false}>
          {!showMore && (
          <>
          {timerBox}

          {/* 🟢 การ์ดคู่: ราคาข้าว + ความชื้นดิน */}
          <View style={hm.pairRow}>
            <TouchableOpacity style={hm.priceCard} onPress={() => setBottomTab('news')} accessibilityLabel="ดูราคาและข่าว">
              <Text style={hm.cardLabel} numberOfLines={1}>ข้าวหอมมะลิ/ตัน</Text>
              <Text style={hm.cardValue} numberOfLines={1}>
                {ricePriceValue !== null ? Number(ricePriceValue).toLocaleString('th-TH') : 'รอข้อมูล'}
              </Text>
              <Text style={hm.cardHint} numberOfLines={1}>{liveRicePrice ? 'บาท/100 กก. • ขายส่ง' : 'กรมการค้าภายใน'}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={hm.moistCard}
              onPress={() => openMore('moisture')}
              accessibilityLabel="วัดความชื้นดิน"
            >
              <Text style={[hm.cardLabel, hm.onDeep]} numberOfLines={1}>ความชื้นดิน</Text>
              <Text style={[hm.cardValue, hm.onDeep]} numberOfLines={1}>
                {isLiveMoisture
                  ? sensorConnected && moisture ? `${moisture}%` : 'รอเซนเซอร์'
                  : moisture ? `${moisture}%` : 'กรอกเอง'}
              </Text>
              <Text style={[hm.cardHint, hm.onDeep]} numberOfLines={1}>
                {isLiveMoisture ? (sensorConnected ? 'อ่านสดจากเซนเซอร์' : 'ยังไม่เชื่อมต่อ') : 'กรอกเอง'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* 🟢 สถานะสมาชิก */}
          <TouchableOpacity style={hm.memberCard} onPress={() => setBottomTab('network')} accessibilityLabel="ดูสถานะในเครือข่าย">
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={hm.cardHint} numberOfLines={1}>{homeMemberLine}</Text>
              <Text style={hm.memberStatus} numberOfLines={1}>{farmIcs.icon} {farmIcs.value}</Text>
            </View>
            <View style={hm.chip}><Text style={hm.chipText}>เครือข่าย ›</Text></View>
          </TouchableOpacity>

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

          {/* 🟢 ปุ่มหลัก: บันทึกงานวันนี้ */}
          <TouchableOpacity ref={(node) => { tourRefs.current.form = node; }} style={hm.cta} onPress={() => setPage('form')} accessibilityLabel="บันทึกงานวันนี้">
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={hm.ctaTitle}>บันทึกงานวันนี้</Text>
              <Text style={hm.ctaSub} numberOfLines={2}>จดงานในแปลง ใส่ปุ๋ย ให้น้ำ ได้ในไม่กี่แตะ</Text>
            </View>
            <View style={hm.ctaArrow}><Text style={hm.ctaArrowText}>→</Text></View>
          </TouchableOpacity>

          {/* 🟢 เมนูไอคอน 3 × 2 */}
          <View style={hm.grid}>
            {homeTiles.map((tile) => (
              <TouchableOpacity key={tile.key} ref={(node) => { tourRefs.current[tile.key] = node; }} style={hm.tile} onPress={tile.onPress} accessibilityLabel={tile.label}>
                <View style={[hm.tileIcon, { backgroundColor: tile.color }]}>
                  <Text style={{ fontSize: 24 }}>{tile.icon}</Text>
                </View>
                <Text style={hm.tileLabel} numberOfLines={2}>{tile.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {gapRisk.shouldAlert && (
            <TouchableOpacity
              style={[hm.videoBtn, { backgroundColor: '#fef2f2', borderColor: '#fca5a5', borderWidth: 1.5, marginBottom: 10 }]}
              onPress={() => setPage('gapRisk')}
              accessibilityLabel="แจ้งเตือนความเสี่ยง GAP สูง"
            >
              <View style={[hm.videoIcon, { backgroundColor: '#fee2e2' }]}><Text style={{ fontSize: 22 }}>🚨</Text></View>
              <View style={{ flex: 1 }}>
                <Text style={[hm.videoTitle, { color: '#991b1b' }]}>แจ้งเตือน: เสี่ยงไม่ผ่าน GAP ({gapRisk.score}/100)</Text>
                <Text style={[hm.videoSub, { color: '#b91c1c' }]}>แตะเพื่อดูสาเหตุและแนวทางแก้ไขทันที</Text>
              </View>
              <Text style={[hm.videoArrow, { color: '#b91c1c' }]}>›</Text>
            </TouchableOpacity>
          )}
          {supplyMember && (
          <TouchableOpacity
            style={[hm.videoBtn, { marginBottom: 10 }]}
            onPress={() => setPage('withdrawals')}
            accessibilityLabel="เบิกสินค้าจากวิสาหกิจ"
          >
            <View style={[hm.videoIcon, { backgroundColor: '#e8f5e9' }]}><Text style={{ fontSize: 22 }}>🧾</Text></View>
            <View style={{ flex: 1 }}>
              <Text style={hm.videoTitle}>เบิกสินค้าจากวิสาหกิจ</Text>
              <Text style={hm.videoSub}>ดูของในคลัง · ขอเบิก · สลิปและยอดค้างของฉัน</Text>
            </View>
            <Text style={hm.videoArrow}>›</Text>
          </TouchableOpacity>
          )}
          <TouchableOpacity
            style={[hm.videoBtn, { marginBottom: 10 }]}
            onPress={() => setPage('receipts')}
            accessibilityLabel="ใบเสร็จของฉัน"
          >
            <View style={[hm.videoIcon, { backgroundColor: '#fff7e6' }]}><Text style={{ fontSize: 22 }}>🧾</Text></View>
            <View style={{ flex: 1 }}>
              <Text style={hm.videoTitle}>ใบเสร็จของฉัน</Text>
              <Text style={hm.videoSub}>{supplyMember ? 'ใบเสร็จการเบิก · รูปใบเสร็จที่ซื้อจากข้างนอก' : 'รูปใบเสร็จของที่ซื้อจากข้างนอก'}</Text>
            </View>
            <Text style={hm.videoArrow}>›</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={hm.videoBtn}
            onPress={() => openMore('videos')}
            accessibilityLabel="วิดีโอสอนใช้งาน"
          >
            <View style={hm.videoIcon}><Text style={{ fontSize: 22 }}>🎬</Text></View>
            <View style={{ flex: 1 }}>
              <Text style={hm.videoTitle}>วิดีโอสอนใช้งาน</Text>
              <Text style={hm.videoSub}>ดูวิธีบันทึกงานในแปลงทีละขั้น</Text>
            </View>
            <Text style={hm.videoArrow}>›</Text>
          </TouchableOpacity>
          </>
          )}

          {showMore && (
          <>
          <View style={f.moreHeader}>
            <TouchableOpacity style={f.inlineBackBtn} onPress={goHomeDaily}>
              <Text style={f.inlineBackBtnText}>❮ หน้าหลัก</Text>
            </TouchableOpacity>
            {!moreFocus && <Text style={f.moreTitle}>เมนูเพิ่มเติม</Text>}
          </View>
          {/* เปิดเป็นหมวดเดียว (ความชื้น/วิดีโอ/แผนรายปี/ภาพรวมกลุ่ม) จะไม่แสดงแท็บสลับหมวด */}
          {!moreFocus && (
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
          )}

          {/* เนื้อหาตามแท็บที่เลือก */}
          {recordMode === 'daily' && (
            <>
              {/* การ์ดวัดความชื้น Real-time */}
              {(!moreFocus || moreFocus === 'moisture') && (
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
              )}

              {/* วิดีโอคู่มือการใช้งาน */}
              {(!moreFocus || moreFocus === 'videos') && (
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
              )}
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
            <GroupDashboard netState={netState} onAskAI={() => setPage('assistant')} />
          )}
          </>
          )}
        </ScrollView>
      )}

      {/* 🟢 Bottom Navigation Bar (กดหน้าหลักจะกลับมาหน้ารูปที่ 2 อัตโนมัติ) */}
      <View collapsable={false} ref={(node) => { tourRefs.current.nav = node; }}>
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
      </View>

      {bottomTab !== 'chat' && (
        <FloatingAssistantButton key={tour ? 'tour' : 'normal'} onPress={openAssistantChat} />
      )}
      {tourOverlay}

      {SHOW_TEST_TOOLS && isHomeScreen && user?.role !== 'officer' && (
        <TestCheatButton
          user={user}
          onDone={async () => {
            setNetState(await loadNetworkState());
            if (onRefresh) onRefresh();
          }}
        />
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

// มุมแต่ละด้าน (กำหนดเองเพื่อคงรูปทรงตามดีไซน์)
const corners = (tl, tr, br, bl) => ({
  borderTopLeftRadius: tl, borderTopRightRadius: tr, borderBottomRightRadius: br, borderBottomLeftRadius: bl,
});

// หน้าหลักเกษตรกรตามดีไซน์ (หัวคลื่นมิ้นต์ การ์ดคู่ ปุ่มบันทึกสีเข้ม เมนู 4 × 2)
const hm = StyleSheet.create({
  top: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 44, position: 'relative', overflow: 'hidden' },
  wave: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  topRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  meta: { fontSize: 13, color: '#0e3b2c' },
  hello: { fontSize: 26, fontWeight: '700', color: '#0e3b2c', lineHeight: 34, marginTop: 4 },
  name: { fontSize: 26, fontWeight: '700', color: '#0e3b2c', lineHeight: 34 },
  roundBtn: { width: 46, height: 46, borderRadius: 23, backgroundColor: '#f1fff7', alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: -3, right: -3, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: '#0e3b2c', alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#f1fff7', fontSize: 11, fontWeight: '700' },
  search: { flexDirection: 'row', alignItems: 'center', marginTop: 14, backgroundColor: '#f1fff7', borderRadius: 999, paddingHorizontal: 16, height: 48 },

  pairRow: { flexDirection: 'row', gap: 10 },
  priceCard: { flex: 1, backgroundColor: '#ffffff', ...corners(30, 30, 30, 10), paddingVertical: 12, paddingHorizontal: 14 },
  moistCard: { flex: 1, backgroundColor: '#1d6b4e', ...corners(30, 30, 10, 30), paddingVertical: 12, paddingHorizontal: 14 },
  cardLabel: { fontSize: 12, color: '#0e3b2c' },
  cardValue: { fontSize: 22, fontWeight: '700', color: '#0e3b2c', marginTop: 2 },
  cardHint: { fontSize: 12, color: '#456e5e' },
  onDeep: { color: '#f1fff7' },

  memberCard: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#ffffff', ...corners(24, 24, 24, 24), paddingVertical: 12, paddingHorizontal: 16 },
  memberStatus: { fontSize: 16, fontWeight: '700', color: '#0e3b2c', marginTop: 2 },
  chip: { backgroundColor: '#d2f3e2', borderRadius: 999, paddingVertical: 5, paddingHorizontal: 12 },
  chipText: { fontSize: 12, color: '#0e3b2c', fontWeight: '600' },

  cta: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#0e3b2c', ...corners(30, 30, 30, 30), paddingVertical: 16, paddingHorizontal: 20 },
  ctaTitle: { fontSize: 19, fontWeight: '700', color: '#f1fff7' },
  ctaSub: { fontSize: 13, color: '#f1fff7', opacity: 0.85, marginTop: 2 },
  ctaArrow: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#54ffb1', alignItems: 'center', justifyContent: 'center' },
  ctaArrowText: { fontSize: 20, fontWeight: '700', color: '#0e3b2c' },

  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 10 },
  tile: { width: '33.333%', alignItems: 'center', paddingHorizontal: 5 },
  tileIcon: { alignSelf: 'stretch', height: 52, ...corners(20, 20, 20, 20), alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  tileLabel: { fontSize: 12, color: '#0e3b2c', textAlign: 'center' },

  videoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#ffffff',
    ...corners(24, 24, 24, 24),
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: '#d2f3e2',
    marginBottom: 72, // เว้นที่ให้ปุ่มผู้ช่วย AI ลอยไม่ทับลูกศร
  },
  videoIcon: { width: 46, height: 46, ...corners(16, 16, 16, 16), backgroundColor: '#d2f3e2', alignItems: 'center', justifyContent: 'center' },
  videoTitle: { fontSize: 17, fontWeight: '800', color: '#0e3b2c' },
  videoSub: { fontSize: 12, color: '#1d6b4e', marginTop: 2 },
  videoArrow: { fontSize: 26, color: '#0e3b2c', fontWeight: '700' },
});

// สไตล์หน้าหลักแบบใหม่: พื้นขาวสะอาด การ์ดมุมมน เงาอ่อน สีเขียวเป็นหลัก
const h = StyleSheet.create({
  // ธีมมืด: หัวจอสีเขียวเข้ม ไม่ให้แถบสีสว่างจ้าตา
  iconText: { fontSize: 20 },
  bellDot: { position: 'absolute', top: 9, right: 10, width: 9, height: 9, borderRadius: 5, backgroundColor: '#ef4444' },
  avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: '#0e3b2c', alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: '#ffffff' },
  avatarText: { color: '#ffffff', fontSize: 19, fontWeight: '800' },
  searchIcon: { fontSize: 16, marginRight: 8 },
  searchInput: { flex: 1, fontSize: 15, color: '#1d2a22', paddingVertical: 0 },
  applicantCard: { backgroundColor: '#fff7ed', borderRadius: 20, padding: 14, gap: 6, borderWidth: 1.5, borderColor: '#fed7aa', marginBottom: 14 },
  applicantTitle: { fontSize: 16, fontWeight: '800', color: '#7c2d12' },
  applicantStatus: { fontSize: 15, fontWeight: '700', color: '#9a3412' },
  applicantNote: { fontSize: 12, color: '#7a5b14', lineHeight: 18 },
});

export default withFeedback(FarmerScreen, 'farmer');
