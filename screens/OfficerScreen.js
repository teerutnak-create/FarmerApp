import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Alert,
  Image,
  StyleSheet,
  StatusBar,
  Modal,
  Platform,
  Linking,
  Dimensions,
} from 'react-native';
import TutorialOverlay from '../components/TutorialOverlay';
import { View, ScrollView, SafeAreaView, Switch } from '../components/ui/Primitives';
import { TouchableOpacity } from '../components/ui/Touch';
import { Text, TextInput } from '../components/ui/Typography';
import { GRADIENTS, Gradient } from '../components/ui/Decor';
import Svg, { Path } from 'react-native-svg';
import TabHeader from '../components/ui/TabHeader';
import { toggleThemeMode, useThemeMode } from '../components/ui/theme';
import SearchResults from '../components/ui/SearchResults';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { USERS } from '../data/users';
import { AUDIT_EVIDENCE, ICS_RULES, MEMBER_STATUS, STORAGE_CHECKS } from '../data/icsRules';
import { EvidenceSlot, RiskAssessment, riskProblem, riskSummary } from '../components/audit/AuditParts';
import { pickPhoto } from '../lib/pickPhoto';
import { buildAfl, findFarmer, loadNetworkState, massBalance } from '../services/farmerNetworkService';
import * as ImagePicker from 'expo-image-picker';
import DailyLogScreen from './DailyLogScreen';
import FarmerNetworkScreen from './FarmerNetworkScreen';
import OfficerFarmerHistoryScreen from './OfficerFarmerHistoryScreen';
import SupplyWithdrawalScreen from './SupplyWithdrawalScreen';
import { countPendingSupplyRequests, subscribeSupplyChanges } from '../services/supplyWithdrawalService';
import OfficerPlotMap from '../components/officer/OfficerPlotMap';
import { SharedBottomNav, SharedTabContent } from './SharedBottomTabs';
import FloatingAssistantButton from '../components/FloatingAssistantButton';
import { buildOfficerMapContext } from '../lib/officerMapContext';
import { exportOfficerReport } from '../lib/reportPdf';
import {
  FARMER_LOCATIONS_KEY,
  FARMER_VISITS_KEY,
  hasValidGpsCoordinates,
} from '../utils/farmerMapData';
import { hasSelectionOrVoice } from '../utils/hasSelectionOrVoice';
import {
  createFarmerFollowUp,
  listFarmerFollowUpState,
  updateFarmerFollowUp,
} from '../services/farmerFollowUpService';
import {
  formatIsoDateForThaiInput,
  getDaysSinceLastActivity,
  getDaysUntilFollowUp,
  getLastActivityDate,
  parseActivityLogDate,
  parseThaiDateInput,
  wasFollowUpCheckedRecently,
} from '../lib/farmerFollowUpLogic';

const USERS_KEY = 'registered_users';
const INACTIVITY_THRESHOLD_DAYS = 7;

const FALLBACK_WEB_URL = 'https://farmerapp-ashy.vercel.app'; // ลิงก์ Vercel จริงสำหรับเทสบนมือถือ

const TESTER_FARMER = {
  id: 'FRM-TESTER-01',
  name: 'ป้าเทสเตอร์',
  login: '089-999-1010',
  dob: '15/05/2508',
  age: 61,
  role: 'farmer',
};
const DEMO_FARMER_IDS = new Set([
  ...USERS.filter((candidate) => candidate.role === 'farmer').map((farmer) => farmer.id),
  TESTER_FARMER.id,
]);

const isDemoFarmer = (farmer) => Boolean(farmer?.isDemo || DEMO_FARMER_IDS.has(farmer?.id));

// 🟢 เกณฑ์ตรวจภายใน (ICS) 10 ข้อ และผลตรวจตัวอย่างของเกษตรกรแต่ละราย (ข้อมูลจำลองให้เห็นสถานะที่ต่างกัน)
// ผลในหน้านี้คือผลตรวจภายในของกลุ่ม ใช้เตรียมข้อมูลส่งต่อหน่วยรับรองภายนอก (CB) ไม่ใช่ใบรับรอง
const ICS_TEMPLATE = ICS_RULES;
// ผลการตรวจที่บันทึกไว้ (ทั้งที่ยังไม่ผ่านและที่ออกเลขล็อตแล้ว) แยกตามเกษตรกร · เก็บในเครื่องนี้
const AUDIT_RECORDS_KEY = 'officer_audit_records_v1';

const ICS_MOCK_RESULTS = {
  // ผ่านครบ 10 ข้อ
  f001: { inspectedAt: '2026-11-28', passed: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], notes: {} },
  f002: { inspectedAt: '2026-11-25', passed: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], notes: {} },
  // ขาด 1 ข้อ
  f003: {
    inspectedAt: '2026-12-02',
    passed: [2, 3, 4, 5, 6, 7, 8, 9, 10],
    notes: { 1: 'พบขวดสารเคมีเก็บใต้ถุนบ้านรวมกับกระสอบเมล็ดพันธุ์ ต้องนำออกจากพื้นที่ นัดตรวจซ้ำ' },
  },
  // ตรวจไปบางส่วน
  'FRM-TESTER-01': {
    inspectedAt: '2026-12-09',
    passed: [1, 2, 3, 6, 7],
    notes: {
      4: 'ทำน้ำหมักสูตรเองแต่ยังไม่ได้แจ้ง ICS ให้ส่งสูตรมาขออนุญาตก่อนใช้',
      5: 'ยังไม่มีแนวกันชนด้านทิศเหนือที่ติดแปลงข้าวโพดของเพื่อนบ้าน',
      8: 'ยังไม่ได้แจ้งแปลงที่ 2 นัดลงดูอีกครั้ง',
      9: 'ยังไม่ได้ลงตรวจโรงเก็บ นัดตรวจช่วงเก็บเกี่ยว',
      10: 'สมุดบันทึกขาดช่วงเดือน ต.ค.',
    },
  },
};

// 🟢 บันทึกตัวอย่างของเกษตรกรทดลอง ให้สถานะความครบถ้วนต่างกัน
// ลุงสมหมาย: ครบทั้งกิจกรรมและความชื้น | ป้าสมศรี: มีกิจกรรมแต่ยังไม่วัดความชื้น | ลุงบุญมี: ยังไม่ได้บันทึก
const SAMPLE_FARMER_LOGS = [
  { id: 'sample-f001-03', farmerId: 'f001', category: 'SENSOR', type: 'วัดความชื้น', time: '2026-12-11T01:30:00.000Z', plot: 'แปลง 1 (ข้าวหอมมะลิ 105)', moisture: 14.8, summary: 'วัดความชื้นเมล็ดหลังตาก 2 แดด (14.8%)', isSample: true },
  { id: 'sample-f001-02', farmerId: 'f001', category: 'ACTIVITY', type: 'บันทึกกิจกรรมประจำวัน', time: '2026-12-09T00:45:00.000Z', plot: 'แปลง 1 (ข้าวหอมมะลิ 105)', activity: 'เก็บเกี่ยวด้วยรถเกี่ยวนวดข้าว', activityNote: 'ทำความสะอาดรถเกี่ยวก่อนลงแปลง กันข้าวพันธุ์อื่นปน', input: { notDone: true }, selfMade: { notDone: true }, water: { source: 'ระบายน้ำออกแล้ว' }, worker: 'จ้างรถเกี่ยว + แรงงานในครัวเรือน (2 คน)', summary: 'เก็บเกี่ยวข้าวหอมมะลิ 105', isSample: true },
  { id: 'sample-f001-01', farmerId: 'f001', category: 'ACTIVITY', type: 'บันทึกกิจกรรมประจำวัน', time: '2026-12-02T01:00:00.000Z', plot: 'แปลง 1 (ข้าวหอมมะลิ 105)', activity: 'ตัดข้าวปนก่อนเกี่ยว', activityNote: 'เดินตัดข้าวเมล็ดแดงและข้าวพันธุ์ปนทั่วแปลง', input: { notDone: true }, selfMade: { notDone: true }, water: { source: 'น้ำในแปลงแห้ง' }, worker: 'แรงงานในครัวเรือน (2 คน)', summary: 'ตัดข้าวปน', isSample: true },
  { id: 'sample-f002-02', farmerId: 'f002', category: 'ACTIVITY', type: 'บันทึกกิจกรรมประจำวัน', time: '2026-12-10T23:50:00.000Z', plot: 'แปลง 2 (ถั่วเหลือง)', activity: 'ให้น้ำถั่วเหลืองระยะออกดอก', activityNote: 'ปล่อยน้ำเข้าร่องแปลงจากสระ', input: { notDone: true }, selfMade: { notDone: true }, water: { source: 'สระน้ำในไร่นา' }, worker: 'แรงงานในครัวเรือน (1 คน)', summary: 'ให้น้ำถั่วเหลือง', isSample: true },
  { id: 'sample-f002-01', farmerId: 'f002', category: 'ACTIVITY', type: 'บันทึกกิจกรรมประจำวัน', time: '2026-12-05T00:20:00.000Z', plot: 'แปลง 1 (ข้าวหอมมะลิ 105)', activity: 'ตากข้าวบนลานตากปูผ้าใบ', activityNote: 'กลับข้าววันละ 3 รอบ ยังไม่ได้วัดความชื้น', input: { notDone: true }, selfMade: { notDone: true }, water: { notDone: true }, worker: 'แรงงานในครัวเรือน (2 คน)', summary: 'ตากข้าวบนลานตาก', isSample: true },
];

const buildGapItems = (farmerId) => {
  const mock = ICS_MOCK_RESULTS[farmerId];
  return ICS_TEMPLATE.map((item) => ({
    ...item,
    checked: Boolean(mock?.passed.includes(item.id)),
    note: mock ? mock.notes[item.id] || '' : 'ยังไม่ได้ลงตรวจ',
  }));
};

const summarizeGap = (items, farmerId) => {
  const passed = items.filter((item) => item.checked).length;
  const total = items.length;
  const inspectedAt = ICS_MOCK_RESULTS[farmerId]?.inspectedAt || null;
  if (passed === total) return { passed, total, inspectedAt, label: `ICS ผ่าน ${passed}/${total}`, tone: 'ok' };
  if (passed === 0) return { passed, total, inspectedAt, label: 'ยังไม่ตรวจ ICS', tone: 'none' };
  if (total - passed === 1) return { passed, total, inspectedAt, label: 'ICS ขาด 1 ข้อ', tone: 'warn' };
  return { passed, total, inspectedAt, label: `ICS ตรวจแล้ว ${passed}/${total}`, tone: 'warn' };
};

// สถานะในตาราง AFL (คณะกรรมการพิจารณาสถานะกำหนด) สำหรับแสดงในหน้าลงตรวจ · ขายเป็นอินทรีย์ได้เฉพาะ O
const statusText = (member) => {
  if (!member?.memberCode) return 'ยังไม่เป็นสมาชิกกลุ่ม · ต้องผ่านการสมัคร 5 ขั้นก่อน';
  if (!member.status) return `${member.memberCode} · รอคณะกรรมการพิจารณาสถานะ · ขายเป็นอินทรีย์ไม่ได้`;
  const info = MEMBER_STATUS[member.status];
  return member.status === 'O'
    ? `${member.memberCode} · ${info.label} · ขายเป็นอินทรีย์ได้`
    : `${member.memberCode} · ${info.label} · ยังขายเป็นอินทรีย์ไม่ได้`;
};

const TESTER_10_DAYS_LOGS = [
  { id: 'tester-log-10', farmerId: 'FRM-TESTER-01', category: 'ACTIVITY', type: 'บันทึกกิจกรรมประจำวัน', date: '20/11/2569', time: '2026-11-20T08:30:00.000Z', plot: 'แปลง A1 (ข้าวหอมมะลิ 105)', activity: 'ตรวจเช็กความชื้นก่อนเก็บเกี่ยว', activityNote: 'เมล็ดข้าวสุกเหลืองสม่ำเสมอเกิน 85% พร้อมเก็บเกี่ยว', input: { notDone: true }, selfMade: { notDone: true }, water: { source: 'ระบายน้ำออกแห้งสนิทแล้ว' }, worker: 'แรงงานในครัวเรือน (2 คน)', moisture: 14.5, summary: 'ตรวจเช็กความชื้นก่อนเก็บเกี่ยว (14.5%)' },
  { id: 'tester-log-09', farmerId: 'FRM-TESTER-01', category: 'ACTIVITY', type: 'บันทึกกิจกรรมประจำวัน', date: '19/11/2569', time: '2026-11-19T08:15:00.000Z', plot: 'แปลง A1 (ข้าวหอมมะลิ 105)', activity: 'ตรวจแปลงและสุ่มตรวจโรคพืชด้วย AI', activityNote: 'ไม่พบอาการโรคไหม้และใบจุด ต้นข้าวสมบูรณ์', input: { notDone: true }, selfMade: { notDone: true }, water: { source: 'แปลงแห้งพร้อมเกี่ยว' }, worker: 'แรงงานในครัวเรือน (1 คน)', moisture: 15.2, summary: 'สุ่มตรวจโรคพืชด้วย AI ไม่พบโรค' },
  { id: 'tester-log-08', farmerId: 'FRM-TESTER-01', category: 'ACTIVITY', type: 'บันทึกกิจกรรมประจำวัน', date: '18/11/2569', time: '2026-11-18T09:00:00.000Z', plot: 'แปลง A1 (ข้าวหอมมะลิ 105)', activity: 'จัดเตรียมลานตากและกระสอบสะอาด', activityNote: 'ทำความสะอาดผ้าใบและภาชนะบรรจุ แยกจากผลผลิตทั่วไปตามกฎ ICS ข้อ 9', input: { notDone: true }, selfMade: { notDone: true }, water: { notDone: true }, worker: 'แรงงานในครัวเรือน (2 คน)', moisture: 16.0, summary: 'ทำความสะอาดลานตากและภาชนะบรรจุ' },
  { id: 'tester-log-07', farmerId: 'FRM-TESTER-01', category: 'ACTIVITY', type: 'บันทึกกิจกรรมประจำวัน', date: '17/11/2569', time: '2026-11-17T07:45:00.000Z', plot: 'แปลง A1 (ข้าวหอมมะลิ 105)', activity: 'ระบายน้ำออกจากแปลงก่อนเกี่ยว', activityNote: 'เปิดคันนาระบายน้ำออกเพื่อให้พื้นดินแห้ง', input: { notDone: true }, selfMade: { notDone: true }, water: { source: 'ระบายน้ำลงคลองไส้ไก่' }, worker: 'แรงงานในครัวเรือน (1 คน)', moisture: 22.4, summary: 'ระบายน้ำออกจากแปลงก่อนเก็บเกี่ยว' },
  { id: 'tester-log-06', farmerId: 'FRM-TESTER-01', category: 'ACTIVITY', type: 'บันทึกกิจกรรมประจำวัน', date: '16/11/2569', time: '2026-11-16T08:00:00.000Z', plot: 'แปลง A1 (ข้าวหอมมะลิ 105)', activity: 'ถอนวัชพืชและข้าวปนรอบคันนา', activityNote: 'กำจัดหญ้าข้าวนกและตัดข้าวพันธุ์ปน', input: { notDone: true }, selfMade: { notDone: true }, water: { source: 'น้ำในแปลงระดับต่ำ' }, worker: 'แรงงานในครัวเรือน (3 คน)', moisture: 48.0, summary: 'ถอนวัชพืชและข้าวพันธุ์ปน' },
  { id: 'tester-log-05', farmerId: 'FRM-TESTER-01', category: 'ACTIVITY', type: 'บันทึกกิจกรรมประจำวัน', date: '15/11/2569', time: '2026-11-15T07:30:00.000Z', plot: 'แปลง A1 (ข้าวหอมมะลิ 105)', activity: 'ฉีดพ่นน้ำหมักชีวภาพบำรุงรวง', activityNote: 'ฉีดพ่นช่วงเช้าตอนแดดอ่อน ช่วยให้เมล็ดเต่ง', input: { notDone: true }, selfMade: { formula: 'น้ำหมักหน่อกล้วย + ฮอร์โมนไข่' }, water: { source: 'สระน้ำในไร่นา' }, worker: 'แรงงานในครัวเรือน (1 คน)', moisture: 62.5, summary: 'ฉีดพ่นน้ำหมักชีวภาพบำรุงรวง' },
  { id: 'tester-log-04', farmerId: 'FRM-TESTER-01', category: 'ACTIVITY', type: 'บันทึกกิจกรรมประจำวัน', date: '14/11/2569', time: '2026-11-14T08:20:00.000Z', plot: 'แปลง A1 (ข้าวหอมมะลิ 105)', activity: 'สำรวจแมลงศัตรูพืช 5 จุดทั่วแปลง', activityNote: 'ไม่พบการระบาดของเพลี้ยกระโดดสีน้ำตาล', input: { notDone: true }, selfMade: { notDone: true }, water: { source: 'น้ำขังระดับปกติ 5 ซม.' }, worker: 'แรงงานในครัวเรือน (1 คน)', moisture: 65.0, summary: 'สำรวจแมลงศัตรูพืช ไม่พบการระบาด' },
  { id: 'tester-log-03', farmerId: 'FRM-TESTER-01', category: 'ACTIVITY', type: 'บันทึกกิจกรรมประจำวัน', date: '13/11/2569', time: '2026-11-13T09:10:00.000Z', plot: 'แปลง A1 (ข้าวหอมมะลิ 105)', activity: 'ตรวจเช็กความสะอาดแหล่งน้ำและโรงเก็บ', activityNote: 'แหล่งน้ำสะอาด ไม่มีสารปนเปื้อน', input: { notDone: true }, selfMade: { notDone: true }, water: { source: 'คลองชลประทาน ต.ผักไหม' }, worker: 'แรงงานในครัวเรือน (1 คน)', moisture: 67.8, summary: 'ตรวจเช็กความสะอาดแหล่งน้ำ' },
  { id: 'tester-log-02', farmerId: 'FRM-TESTER-01', category: 'ACTIVITY', type: 'บันทึกกิจกรรมประจำวัน', date: '12/11/2569', time: '2026-11-12T08:00:00.000Z', plot: 'แปลง A1 (ข้าวหอมมะลิ 105)', activity: 'ใส่ปุ๋ยอินทรีย์เสริมระยะข้าวตั้งท้อง', activityNote: 'หว่านปุ๋ยอินทรีย์อัดเม็ดบริเวณที่ต้นข้าวสีอ่อน', input: { type: 'ปุ๋ยอินทรีย์อัดเม็ด', quantity: '15 กก./ไร่' }, selfMade: { notDone: true }, water: { source: 'น้ำขังระดับปกติ 5 ซม.' }, worker: 'แรงงานในครัวเรือน (2 คน)', moisture: 69.2, summary: 'ใส่ปุ๋ยอินทรีย์อัดเม็ด 15 กก./ไร่' },
  { id: 'tester-log-01', farmerId: 'FRM-TESTER-01', category: 'ACTIVITY', type: 'บันทึกกิจกรรมประจำวัน', date: '11/11/2569', time: '2026-11-11T08:00:00.000Z', plot: 'แปลง A1 (ข้าวหอมมะลิ 105)', activity: 'วัดความชื้นดินและบันทึกสภาพอากาศ', activityNote: 'อากาศแจ่มใส ความชื้นดินเหมาะสม', input: { notDone: true }, selfMade: { notDone: true }, water: { source: 'สระน้ำในไร่นา' }, worker: 'แรงงานในครัวเรือน (1 คน)', moisture: 70.1, summary: 'วัดความชื้นดิน (70.1%)' },
];

const SAMPLE_MAP_FARMERS = [
  {
    farmer: { id: 'sample-sommai', name: 'ลุงสมหมาย', isSample: true },
    location: { lat: 14.874314, lng: 103.839757 },
  },
  {
    farmer: { id: 'sample-somsri', name: 'ป้าสมศรี', isSample: true },
    location: { lat: 14.876, lng: 103.842 },
  },
  {
    farmer: { id: 'sample-boonmee', name: 'ลุงบุญมี', isSample: true },
    location: { lat: 14.8722, lng: 103.8375 },
  },
];

const AUDIT_MODULES = [
  {
    key: 'gap',
    icon: '📋',
    title: 'ตรวจภายใน (ICS)',
    subtitle: 'ตรวจตามกฎ 10 ข้อ · ติดตามระยะปรับเปลี่ยน · ออกเลขล็อต QR ผลตรวจภายใน',
    badgeBg: '#e0f2fe',
    accent: '#0369a1',
  },
  {
    key: 'gis',
    icon: '🗺️',
    title: 'แผนที่ GIS & GPS Polygon',
    subtitle: 'ปักหมุดแปลงและวาดขอบเขตพื้นที่เพาะปลูก',
    badgeBg: '#e0f2fe',
    accent: '#0369a1',
  },
  {
    key: 'ai',
    icon: '🔬',
    title: 'สแกนโรคพืช AI Scanner',
    subtitle: 'วิเคราะห์ภาพใบ/ลำต้นและเก็บประวัติรายแปลง',
    badgeBg: '#fef3c7',
    accent: '#b45309',
  },
  {
    key: 'sensor',
    icon: '📡',
    title: 'IoT & สภาพอากาศเรียลไทม์',
    subtitle: 'ดึงอุณหภูมิ แสงแดด ฝนจริง + ความชื้นดิน',
    badgeBg: '#ede9fe',
    accent: '#6d28d9',
  },
];

function getAgeFromDob(dob) {
  if (typeof dob !== 'string') return null;
  const parts = dob.split('/').map(Number);
  if (parts.length !== 3 || parts.some((part) => !Number.isInteger(part))) return null;

  const [day, month, yearBE] = parts;
  const birthDate = new Date(yearBE - 543, month - 1, day);
  if (
    birthDate.getFullYear() !== yearBE - 543 ||
    birthDate.getMonth() !== month - 1 ||
    birthDate.getDate() !== day
  ) {
    return null;
  }

  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  if (
    today.getMonth() < birthDate.getMonth() ||
    (today.getMonth() === birthDate.getMonth() && today.getDate() < birthDate.getDate())
  ) {
    age--;
  }
  return age >= 0 ? age : null;
}

function parseStoredObject(raw, key) {
  const parsed = raw ? JSON.parse(raw) : {};
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`${key} data must be an object`);
  }
  return parsed;
}

let MapContainer, TileLayer, MarkerWeb, MarkerWebIcon, PolygonWeb, useMapEvents;
if (Platform.OS === 'web') {
  const ReactLeaflet = require('react-leaflet');
  const Leaflet = require('leaflet');
  const markerSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="42" viewBox="0 0 32 42"><path d="M16 1C7.7 1 1 7.7 1 16c0 11 15 25 15 25s15-14 15-25C31 7.7 24.3 1 16 1Z" fill="#dc2626" stroke="#fff" stroke-width="2"/><circle cx="16" cy="16" r="5" fill="#fff"/></svg>';
  MapContainer = ReactLeaflet.MapContainer;
  TileLayer = ReactLeaflet.TileLayer;
  MarkerWeb = ReactLeaflet.Marker;
  MarkerWebIcon = Leaflet.icon({
    iconUrl: `data:image/svg+xml,${encodeURIComponent(markerSvg)}`,
    iconSize: [32, 42],
    iconAnchor: [16, 42],
    popupAnchor: [0, -38],
  });
  PolygonWeb = ReactLeaflet.Polygon;
  useMapEvents = ReactLeaflet.useMapEvents;
}

let MapView, Polygon, Marker;
if (Platform.OS !== 'web') {
  const RNMaps = require('react-native-maps');
  MapView = RNMaps.default;
  Polygon = RNMaps.Polygon;
  Marker = RNMaps.Marker;
}

// ชื่อหัวจอของแต่ละแท็บ
const OFFICER_TAB_TITLES = {
  notifications: 'ศูนย์การแจ้งเตือน',
  news: 'ราคาและข่าวสาร',
  settings: 'บัญชีและตั้งค่า',
  chat: 'ผู้ช่วย AI สำหรับเจ้าหน้าที่',
};

// ลำดับการสอนใช้แอปของเจ้าหน้าที่ · tab = ตำแหน่งปุ่มในแถบเมนูล่าง · explain = อธิบายอย่างเดียว ไม่สั่งงานจริง
const TOUR_STEPS = [
  { key: 'farmers', title: '👨‍🌾 รายชื่อและตรวจแปลง', text: 'งานหลักของเจ้าหน้าที่ กดเพื่อดูรายชื่อเกษตรกร', after: 'ดูความครบถ้วนของบันทึก และลงตรวจแปลง ICS ได้จากหน้านี้' },
  { key: 'map', title: '🗺️ แผนที่', text: 'กดเพื่อดูพิกัดแปลง', after: 'แผนที่แสดงแปลงที่มีพิกัด GPS' },
  { key: 'pdf', explain: true, title: '📄 ออก PDF', text: 'ปุ่มออกรายงาน', after: 'ใช้ออกรายงานเป็น PDF (ระหว่างสอนยังไม่ออกไฟล์)' },
  { key: 'manage', explain: true, title: '⚙️ จัดการข้อมูล', text: 'ปุ่มจัดการบันทึก', after: 'ใช้แก้ไขหรือลบข้อมูล โปรดตรวจให้แน่ใจก่อนลบ' },
  { key: 'sync', explain: true, title: '🔄 ซิงก์ข้อมูล', text: 'ปุ่มอัปเดตข้อมูล', after: 'ใช้ดึงข้อมูลล่าสุด เมื่อต้องการให้หน้าจอเป็นปัจจุบัน' },
  { key: 'network', title: '🤝 เครือข่าย', text: 'กดเพื่อดูสมาชิกกลุ่ม', after: 'ดูสมาชิก คำขอเข้ากลุ่ม และข้อมูลเครือข่าย' },
  { key: 'chat', title: '🤖 ปรึกษา AI', text: 'กดปุ่มหุ่นยนต์เพื่อถาม AI', after: 'พิมพ์หรือกดไมค์เพื่อถามได้' },
  { key: 'notifications', tab: 2, title: '🔔 แจ้งเตือน', text: 'กดเพื่อดูการแจ้งเตือน', after: 'การแจ้งเตือนจะแสดงที่นี่' },
  { key: 'settings', tab: 4, title: '⚙️ บัญชี', text: 'กดเพื่อตั้งค่า', after: 'ปรับตัวอักษร ธีม และออกจากระบบได้ที่นี่ เปิดการสอนอีกครั้งได้โดยค้นหา “สอนใช้”' },
];

export default function OfficerScreen({ user, logs, allUsers, onClear, onLogout, onRefresh, onSaveLogForFarmer, onUpdateLog, onDeleteLog, onDeleteActivityField }) {
  const [currentPage, setCurrentPage] = useState('home');
  const themeMode = useThemeMode();
  const [searchQuery, setSearchQuery] = useState('');
  const [activityStatusFilter, setActivityStatusFilter] = useState('all');
  const [homeTab, setHomeTab] = useState('dash'); // 'dash' หน้าหลักแบบย่อ | 'map' แผนที่ | 'farmers' รายชื่อเกษตรกร
  const [bottomTab, setBottomTab] = useState('home');
  const [auditTab, setAuditTab] = useState(null); // null = แสดงเมนูแนวตั้ง 4 รายการก่อนเลือก
  const [aiCrop, setAiCrop] = useState(null); // null = เลือกพืช | 'rice' | 'soybean'
  const [selectedFarmer, setSelectedFarmer] = useState(null);
  const [historyFarmerId, setHistoryFarmerId] = useState(null);
  const [pendingSupply, setPendingSupply] = useState(0);
  const [registeredFarmers, setRegisteredFarmers] = useState([]);
  const [farmLocations, setFarmLocations] = useState({});
  const [fieldVisits, setFieldVisits] = useState({});
  const [farmerFollowUps, setFarmerFollowUps] = useState([]);
  const [recentlyResolvedFollowUps, setRecentlyResolvedFollowUps] = useState([]);
  const [followUpsLoading, setFollowUpsLoading] = useState(false);
  const [followUpsError, setFollowUpsError] = useState('');
  const [followUpFarmer, setFollowUpFarmer] = useState(null);
  const [editingFollowUp, setEditingFollowUp] = useState(null);
  const [followUpTitle, setFollowUpTitle] = useState('');
  const [followUpDueDate, setFollowUpDueDate] = useState('');
  const [followUpNote, setFollowUpNote] = useState('');
  const [savingFollowUp, setSavingFollowUp] = useState(false);
  const [resolvingFollowUpId, setResolvingFollowUpId] = useState(null);
  const [selectedMapFarmer, setSelectedMapFarmer] = useState(null);
  const [mapFocus, setMapFocus] = useState(null);
  const [mapFocusVersion, setMapFocusVersion] = useState(0);
  const [savingVisit, setSavingVisit] = useState(false);

  const [targetFarmerForAdd, setTargetFarmerForAdd] = useState(null);
  const [editingLogData, setEditingLogData] = useState(null);

  const [showReportModal, setShowReportModal] = useState(false);
  const [selectedLog, setSelectedLog] = useState(null);
  const [showManageModal, setShowManageModal] = useState(false);

  const refreshFarmerFollowUps = useCallback(async () => {
    if (!user?.id || user.isDemo || user.isLocal) {
      setFarmerFollowUps([]);
      setRecentlyResolvedFollowUps([]);
      setFollowUpsError('');
      setFollowUpsLoading(false);
      return;
    }

    setFollowUpsLoading(true);
    try {
      const { pending, recentlyResolved } = await listFarmerFollowUpState();
      setFarmerFollowUps(pending);
      setRecentlyResolvedFollowUps(recentlyResolved);
      setFollowUpsError('');
    } catch (error) {
      console.error('Loading farmer follow-ups failed:', error);
      setFollowUpsError(error?.message || 'โหลดรายการติดตามไม่สำเร็จ');
    } finally {
      setFollowUpsLoading(false);
    }
  }, [user?.id, user?.isDemo, user?.isLocal]);

  useEffect(() => {
    refreshFarmerFollowUps();
  }, [refreshFarmerFollowUps]);

  // จำนวนคำขอเบิกสินค้าที่รอตรวจ (โหลดใหม่ทุกครั้งที่กลับหน้าหลัก + Realtime)
  useEffect(() => {
    if (currentPage !== 'home') return undefined;
    let active = true;
    const refresh = () =>
      countPendingSupplyRequests(user)
        .then((n) => {
          if (active) setPendingSupply(n);
        })
        .catch(() => {});
    refresh();
    const unsubscribe = subscribeSupplyChanges(user, refresh);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [currentPage, user]);

  useEffect(() => {
    let isMounted = true;

    const loadRegisteredFarmers = async () => {
      try {
        const storedUsers = await AsyncStorage.getItem(USERS_KEY);
        if (!storedUsers) return;

        const parsedUsers = JSON.parse(storedUsers);
        if (!Array.isArray(parsedUsers)) {
          throw new Error('Registered users data must be an array');
        }

        const farmers = parsedUsers
          .filter(
            (registeredUser) =>
              registeredUser &&
              registeredUser.role === 'farmer' &&
              registeredUser.id &&
              typeof registeredUser.name === 'string'
          )
          .map((registeredUser) => ({
            id: registeredUser.id,
            name: registeredUser.name,
            login: registeredUser.login || '',
            dob: registeredUser.dob || '',
            age: Number.isFinite(registeredUser.age)
              ? registeredUser.age
              : getAgeFromDob(registeredUser.dob),
            role: 'farmer',
            isDemo: Boolean(registeredUser.isDemo),
            isLocal: Boolean(registeredUser.isLocal),
          }));

        if (isMounted) setRegisteredFarmers(farmers);
      } catch (error) {
        console.warn('Unable to load registered farmers:', error);
      }
    };

    loadRegisteredFarmers();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    let isMounted = true;

    const loadStoredObject = async (key, setValue) => {
      try {
        const raw = await AsyncStorage.getItem(key);
        const storedObject = parseStoredObject(raw, key);
        if (isMounted) setValue(storedObject);
      } catch (error) {
        console.warn(`Unable to load ${key}:`, error);
      }
    };

    Promise.all([
      loadStoredObject(FARMER_LOCATIONS_KEY, setFarmLocations),
      loadStoredObject(FARMER_VISITS_KEY, setFieldVisits),
      loadStoredObject(AUDIT_RECORDS_KEY, setAuditRecords),
    ]);

    return () => {
      isMounted = false;
    };
  }, []);

  const usersById = new Map();
  for (const candidate of [
    TESTER_FARMER, // 🟢 เพิ่มคุณป้าเทสเตอร์
    ...USERS,
    ...(Array.isArray(allUsers) ? allUsers : []),
    ...registeredFarmers,
  ]) {
    if (candidate && candidate.id) usersById.set(candidate.id, candidate);
  }
  const usersForDisplay = Array.from(usersById.values());

  // 🟢 รวมประวัติของป้าเทสเตอร์เข้ากับ logs ปัจจุบัน
  const effectiveLogs = [
    ...(Array.isArray(logs) ? logs : []),
    ...TESTER_10_DAYS_LOGS,
    ...SAMPLE_FARMER_LOGS,
  ];

  // States สำหรับ GIS & GPS
  const [coords, setCoords] = useState('Lat: 15.118624, Long: 104.322015');
  const [gpsConnected, setGpsConnected] = useState(false);
  const [polygonPoints, setPolygonPoints] = useState([]);

  const handleMapPress = (event) => {
    const { coordinate } = event.nativeEvent;
    setPolygonPoints((currentPoints) => [...currentPoints, coordinate]);
  };

  const clearPolygon = () => {
    setPolygonPoints([]);
  };

  // States สำหรับ AI & Sensor
  const [aiHistory, setAiHistory] = useState({});
  const [aiLoading, setAiLoading] = useState(false);
  const [btConnected, setBtConnected] = useState(false);
  const [sensorData, setSensorData] = useState({ moisture: '--', temp: '--', sunlight: '--', rain: '--' });
  const [sensorLoading, setSensorLoading] = useState(false);

  // ICS Checklist
  // ICS Checklist แยกตามเกษตรกรแต่ละราย (เริ่มจากผลตรวจตัวอย่าง แล้วเจ้าหน้าที่ปรับได้)
  const [auditRecords, setAuditRecords] = useState({});
  const latestAudit = (farmerId) => auditRecords[farmerId]?.[0] || null;
  const [gapByFarmer, setGapByFarmer] = useState({});
  // ลำดับที่ใช้: ที่กำลังแก้ในหน้าจอ → ผลที่บันทึกไว้ล่าสุด → ผลตรวจตัวอย่าง
  const gapItemsFor = (farmerId) => {
    if (gapByFarmer[farmerId]) return gapByFarmer[farmerId];
    const saved = latestAudit(farmerId);
    if (saved) return buildGapItems(farmerId).map((item) => ({ ...item, checked: (saved.gapPassed || []).includes(item.id) }));
    return buildGapItems(farmerId);
  };
  const gapItems = gapItemsFor(selectedFarmer?.id);

  const [lotId, setLotId] = useState('');

  // ข้อมูลสมาชิกจากระบบเครือข่าย (รหัสสมาชิก หมู่บ้าน สถานะ AFL) · โหลดใหม่ทุกครั้งที่เปลี่ยนรายที่ตรวจ
  const [netState, setNetState] = useState(null);
  useEffect(() => {
    let active = true;
    loadNetworkState().then((loaded) => { if (active) setNetState(loaded); }).catch(() => {});
    return () => { active = false; };
  }, [selectedFarmer?.id]);
  const memberOf = (farmerId) => findFarmer(netState, farmerId);
  const selectedMember = memberOf(selectedFarmer?.id);
  // กฎตรวจข้ามหมู่บ้าน: ห้ามตรวจแปลงในหมู่บ้านของตัวเองหรือแปลงของตัวเอง (ผลประโยชน์ทับซ้อน)
  // หน้าล็อกอินส่งมาแค่ id/ชื่อ/บทบาท จึงดึงหมู่บ้านของผู้ตรวจจากรายชื่อผู้ใช้
  const officerVillage = user?.village || USERS.find((u) => u.id === user?.id)?.village || '';
  const conflictReason = (() => {
    if (!selectedFarmer) return '';
    if (selectedFarmer.id === user?.id) return 'ห้ามตรวจแปลงของตัวเอง';
    if (officerVillage && selectedMember?.village && officerVillage === selectedMember.village) {
      return `ผู้ตรวจอยู่${officerVillage}เดียวกับเกษตรกร · ต้องให้ผู้ตรวจจากหมู่บ้านอื่นลงตรวจ`;
    }
    return '';
  })();
  // ตรวจยุ้งฉางและบ้านพัก (แยกจากการตรวจแปลง)
  const [storageByFarmer, setStorageByFarmer] = useState({});
  const storageFor = (farmerId) => storageByFarmer[farmerId] || latestAudit(farmerId)?.storage || {};
  const toggleStorage = (checkId) => {
    const farmerId = selectedFarmer?.id;
    if (!farmerId) return;
    setLotId('');
    setStorageByFarmer((current) => ({ ...current, [farmerId]: { ...storageFor(farmerId), [checkId]: !storageFor(farmerId)[checkId] } }));
  };
  const storagePassed = STORAGE_CHECKS.filter((item) => storageFor(selectedFarmer?.id)[item.id]).length;
  // ค. ประเมินความเสี่ยงและสิ่งแวดล้อม (ย้ายมาจากฝั่งเกษตรกร ให้ผู้ตรวจประเมินเองตอนลงแปลง)
  const [riskByFarmer, setRiskByFarmer] = useState({});
  const riskFor = (farmerId) => riskByFarmer[farmerId] || latestAudit(farmerId)?.risk || {};
  const riskValue = riskFor(selectedFarmer?.id);
  const setRiskEntry = (riskId, entry) => {
    const farmerId = selectedFarmer?.id;
    if (!farmerId) return;
    setLotId('');
    setRiskByFarmer((current) => ({ ...current, [farmerId]: { ...(current[farmerId] || riskFor(farmerId)), [riskId]: entry } }));
  };
  // รูปหลักฐานแนบในแต่ละข้อ (ใบเสร็จ ใบเบิกปุ๋ย/เมล็ดพันธุ์ รูปแปลง) แยกตามเกษตรกร
  const [evidenceByFarmer, setEvidenceByFarmer] = useState({});
  const evidenceFor = (key) => evidenceByFarmer[selectedFarmer?.id]?.[key] || [];
  const updateEvidence = (key, update) => {
    const farmerId = selectedFarmer?.id;
    if (!farmerId) return;
    setLotId('');
    setEvidenceByFarmer((current) => {
      const mine = current[farmerId] || {};
      return { ...current, [farmerId]: { ...mine, [key]: update(mine[key] || []) } };
    });
  };
  const addEvidence = async (key) => {
    try {
      const photo = await pickPhoto();
      if (photo) updateEvidence(key, (list) => [...list, photo]);
    } catch (error) {
      showAlert('แนบรูปไม่สำเร็จ', error?.message || 'ลองใหม่อีกครั้ง');
    }
  };
  const removeEvidence = (key, index) => updateEvidence(key, (list) => list.filter((_, i) => i !== index));
  const evidenceMissing = (key, passed) => Boolean(passed && AUDIT_EVIDENCE[key]?.required && evidenceFor(key).length === 0);
  const balanceRows = massBalance(selectedMember) || [];
  const balanceOk = balanceRows.every((row) => row.ok);

  // 🟢 ส่งออกรายงานสรุป (A4) — เว็บเปิดหน้าพิมพ์/บันทึกเป็น PDF, มือถือสร้างไฟล์ PDF แล้วแชร์
  const handleExportPDF = async () => {
    const farmers = usersForDisplay.filter((u) => u.role === 'farmer');
    try {
      await exportOfficerReport({
        officerName: user?.name || 'เจ้าหน้าที่ตรวจภายใน',
        groupName: 'กลุ่มวิสาหกิจชุมชน ต.ผักไหม อ.ห้วยทับทัน จ.ศรีสะเกษ',
        farmers,
        logs: effectiveLogs,
        gapFor: (farmerId) => ({ ...summarizeGap(gapItemsFor(farmerId), farmerId), conversion: statusText(memberOf(farmerId)) }),
        afl: netState ? buildAfl(netState) : [],
        sales: netState?.sales || [],
      });
    } catch (error) {
      Alert.alert('ออก PDF ไม่สำเร็จ', error?.message || 'ลองใหม่อีกครั้ง');
    }
  };

  const renderReportRow = (label, value, onRemoveField = null) => {
    const hasValue = value && value !== '';
    return (
      <View style={{ flexDirection: 'row', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#f1f5f9', alignItems: 'center' }}>
        <Text style={{ flex: 1, fontSize: 12, color: '#475569', fontWeight: 'bold' }}>{label}</Text>
        <View style={{ flex: 1.5, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
            <Text style={{ fontSize: 12, marginRight: 6 }}>{hasValue ? '✅' : '❌'}</Text>
            <Text style={{
              fontSize: 12,
              color: hasValue ? '#1e293b' : '#94a3b8',
              textDecorationLine: hasValue ? 'none' : 'line-through',
            }}>
              {hasValue ? value : 'ไม่ได้ระบุข้อมูล'}
            </Text>
          </View>

          {hasValue && onRemoveField && (
            <TouchableOpacity
              onPress={onRemoveField}
              style={{ backgroundColor: '#fee2e2', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, marginLeft: 4 }}
            >
              <Text style={{ fontSize: 10, color: '#b91c1c', fontWeight: 'bold' }}>🗑️ ลบกิจกรรมนี้</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  const isActivityLog = (log) =>
    log.category === 'ACTIVITY' ||
    log.type === 'บันทึกรายวัน' ||
    log.type === 'บันทึกกิจกรรมประจำวัน' ||
    Boolean(log.activity || log.water || log.fertilizer);

  const logsByFarmer = new Map();
  for (const log of effectiveLogs) {
    if (!log?.farmerId) continue;
    const farmerLogs = logsByFarmer.get(log.farmerId) || [];
    farmerLogs.push(log);
    logsByFarmer.set(log.farmerId, farmerLogs);
  }

  const getActivityLogMissingFields = (log) => {
    const missingFields = [];
    if (!hasSelectionOrVoice(log.date || log.time || log.timestamp, '')) {
      missingFields.push('วันที่ทำกิจกรรม');
    }
    if (!hasSelectionOrVoice(log.plot, '')) missingFields.push('แปลงนา');
    if (!hasSelectionOrVoice(log.activity, log.activityNote)) missingFields.push('กิจกรรมประจำวัน');
    if (
      !log.input?.notDone &&
      (!hasSelectionOrVoice(log.input?.type, log.input?.note) ||
        !hasSelectionOrVoice(log.input?.quantity, log.input?.note))
    ) {
      missingFields.push('ปุ๋ยและปัจจัยที่ใช้');
    }
    if (!log.selfMade?.notDone && !hasSelectionOrVoice(log.selfMade?.formula, log.selfMade?.note)) {
      missingFields.push('น้ำหมักหรือสารทำเอง');
    }
    if (
      !log.water?.notDone &&
      (!hasSelectionOrVoice(log.water?.source, log.water?.note) ||
        !hasSelectionOrVoice(log.water?.level, log.water?.note))
    ) {
      missingFields.push('การจัดการน้ำ');
    }
    if (!log.workerNotDone && !hasSelectionOrVoice(log.worker, log.workerNote)) {
      missingFields.push('ผู้ปฏิบัติงานและเครื่องจักร');
    }
    return missingFields;
  };

  const checkFarmerCompleteness = (farmerId) => {
    const farmerActivityLogs = (logsByFarmer.get(farmerId) || []).filter(isActivityLog);
    const missingFieldSet = new Set();
    let isComplete = farmerActivityLogs.length > 0;
    for (const log of farmerActivityLogs) {
      const logMissingFields = getActivityLogMissingFields(log);
      if (logMissingFields.length > 0) isComplete = false;
      logMissingFields.forEach((field) => missingFieldSet.add(field));
    }
    if (farmerActivityLogs.length === 0) missingFieldSet.add('ยังไม่มีบันทึกกิจกรรม');

    return {
      isComplete,
      hasActivity: farmerActivityLogs.length > 0,
      count: farmerActivityLogs.length,
      missingFields: Array.from(missingFieldSet),
    };
  };

  const farmersList = usersForDisplay.filter((u) => u.role === 'farmer');
  const activityStatusByFarmer = new Map(
    farmersList.map((farmer) => [farmer.id, checkFarmerCompleteness(farmer.id)])
  );
  const followUpsByFarmer = new Map();
  for (const followUp of farmerFollowUps) {
    const farmerFollowUpsForFarmer = followUpsByFarmer.get(followUp.farmer_id) || [];
    farmerFollowUpsForFarmer.push(followUp);
    followUpsByFarmer.set(followUp.farmer_id, farmerFollowUpsForFarmer);
  }
  const recentlyResolvedFollowUpsByFarmer = new Map();
  for (const followUp of recentlyResolvedFollowUps) {
    const resolvedForFarmer = recentlyResolvedFollowUpsByFarmer.get(followUp.farmer_id) || [];
    resolvedForFarmer.push(followUp);
    recentlyResolvedFollowUpsByFarmer.set(followUp.farmer_id, resolvedForFarmer);
  }
  const followUpStatusByFarmer = new Map(
    farmersList.map((farmer) => {
      const farmerActivityLogs = (logsByFarmer.get(farmer.id) || []).filter(isActivityLog);
      const lastActivityDate = getLastActivityDate(farmerActivityLogs);
      const daysSinceActivity = getDaysSinceLastActivity(farmerActivityLogs);
      const pendingFollowUps = followUpsByFarmer.get(farmer.id) || [];
      const canManageFollowUp =
        !isDemoFarmer(farmer) &&
        !farmer.isLocal &&
        !user?.isDemo &&
        !user?.isLocal;
      const checkedRecently = (recentlyResolvedFollowUpsByFarmer.get(farmer.id) || [])
        .some((followUp) => wasFollowUpCheckedRecently(followUp.resolved_at));
      const lastFollowUpReview = (recentlyResolvedFollowUpsByFarmer.get(farmer.id) || [])
        .reduce((latest, followUp) =>
          !latest || Date.parse(followUp.resolved_at) > Date.parse(latest.resolved_at)
            ? followUp
            : latest,
        null);
      const inactivityRequiresFollowUp =
        canManageFollowUp &&
        !checkedRecently &&
        (daysSinceActivity === null || daysSinceActivity >= INACTIVITY_THRESHOLD_DAYS);
      return [
        farmer.id,
        {
          lastActivityDate,
          daysSinceActivity,
          pendingFollowUps,
          inactivityRequiresFollowUp,
          canManageFollowUp,
          lastFollowUpReview,
          requiresFollowUp:
            canManageFollowUp &&
            (pendingFollowUps.length > 0 ||
              (!checkedRecently &&
                (!activityStatusByFarmer.get(farmer.id)?.isComplete ||
                  inactivityRequiresFollowUp))),
        },
      ];
    })
  );
  const activityStatusCounts = {
    all: farmersList.length,
    complete: Array.from(activityStatusByFarmer.values()).filter((status) => status.isComplete).length,
    incomplete: Array.from(activityStatusByFarmer.values()).filter((status) => !status.isComplete).length,
    followup: Array.from(followUpStatusByFarmer.values()).filter((status) => status.requiresFollowUp).length,
  };
  const searchTerm = searchQuery.trim().toLowerCase();
  const filteredFarmersList = farmersList.filter((farmer) => {
    const matchesSearch =
      !searchTerm ||
      (farmer.name && farmer.name.toLowerCase().includes(searchTerm)) ||
      (farmer.id && farmer.id.toLowerCase().includes(searchTerm)) ||
      (farmer.login && farmer.login.toLowerCase().includes(searchTerm));
    const status = activityStatusByFarmer.get(farmer.id);
    const matchesStatus =
      activityStatusFilter === 'all' ||
      (activityStatusFilter === 'complete' && status?.isComplete) ||
      (activityStatusFilter === 'incomplete' && !status?.isComplete) ||
      (activityStatusFilter === 'followup' && followUpStatusByFarmer.get(farmer.id)?.requiresFollowUp);
    return matchesSearch && matchesStatus;
  });

  const latestLocations = { ...farmLocations };
  for (const log of logs || []) {
    if (
      log &&
      log.farmerId &&
      (log.type === 'ถ่ายรูปแปลง' || log.photoUri) &&
      hasValidGpsCoordinates(log.lat, log.lng)
    ) {
      const capturedAt = log.photoTime || log.time;
      const previousTime = Date.parse(latestLocations[log.farmerId]?.capturedAt) || 0;
      const capturedTime = Date.parse(capturedAt) || 0;
      if (previousTime <= capturedTime) {
        latestLocations[log.farmerId] = {
          lat: log.lat,
          lng: log.lng,
          accuracy: log.accuracy,
          plot: log.plot,
          capturedAt,
        };
      }
    }
  }

  const farmersWithLocations = farmersList
    .map((farmer) => ({ farmer, location: latestLocations[farmer.id] }))
    .filter(({ location }) => location && hasValidGpsCoordinates(location.lat, location.lng));
  const mapFarmersWithLocations = [...farmersWithLocations, ...SAMPLE_MAP_FARMERS];
  const sampleFarmerIds = new Set(SAMPLE_MAP_FARMERS.map(({ farmer }) => farmer.id));
  const sampleFarmerNames = new Set(SAMPLE_MAP_FARMERS.map(({ farmer }) => farmer.name));
  const isSampleMapFarmer = (farmer) =>
    farmer.isSample || sampleFarmerIds.has(farmer.id) || sampleFarmerNames.has(farmer.name);
  const farmersWithoutLocations = farmersList.filter((farmer) => {
    if (isSampleMapFarmer(farmer)) return false;
    const location = latestLocations[farmer.id];
    return !location || !hasValidGpsCoordinates(location.lat, location.lng);
  });
  const latitudes = mapFarmersWithLocations.map(({ location }) => location.lat);
  const longitudes = mapFarmersWithLocations.map(({ location }) => location.lng);
  const minLatitude = latitudes.length ? Math.min(...latitudes) : 0;
  const maxLatitude = latitudes.length ? Math.max(...latitudes) : 0;
  const minLongitude = longitudes.length ? Math.min(...longitudes) : 0;
  const maxLongitude = longitudes.length ? Math.max(...longitudes) : 0;
  const mapCenter = {
    latitude: (minLatitude + maxLatitude) / 2,
    longitude: (minLongitude + maxLongitude) / 2,
  };
  const latitudeDelta = Math.max((maxLatitude - minLatitude) * 1.5, 0.005);
  const longitudeDelta = Math.max((maxLongitude - minLongitude) * 1.5, 0.005);
  const maxCoordinateSpan = Math.max(maxLatitude - minLatitude, maxLongitude - minLongitude, 0.001);
  const mapZoom = Math.min(18, Math.max(3, Math.floor(Math.log2(360 / maxCoordinateSpan)) - 1));
  const mapKey = `${mapFarmersWithLocations
    .map(({ farmer, location }) => `${farmer.id}:${location.lat},${location.lng}`)
    .join('|')}:${mapFocusVersion}`;
  const focusedMapCenter = mapFocus || mapCenter;
  const focusedLatitudeDelta = mapFocus ? 0.008 : latitudeDelta;
  const focusedLongitudeDelta = mapFocus ? 0.008 : longitudeDelta;
  const focusedMapZoom = mapFocus ? 16 : mapZoom;
  const selectedMapLocation = selectedMapFarmer
    ? selectedMapFarmer.isSample
      ? selectedMapFarmer.sampleLocation
      : latestLocations[selectedMapFarmer.id]
    : null;
  const selectedVisit = selectedMapFarmer ? fieldVisits[selectedMapFarmer.id] : null;
  const officerMapContext = buildOfficerMapContext({
    farmers: farmersList,
    locations: latestLocations,
    visits: fieldVisits,
    mapCenter,
  });

  const showAlert = (title, message) => {
    if (Platform.OS === 'web') {
      window.alert(`${title}\n${message}`);
    } else {
      Alert.alert(title, message);
    }
  };

  const openFollowUpForm = (farmer, followUp = null) => {
    setFollowUpFarmer(farmer);
    setEditingFollowUp(followUp);
    setFollowUpTitle(followUp?.title || '');
    setFollowUpDueDate(followUp ? formatIsoDateForThaiInput(followUp.due_date) : '');
    setFollowUpNote(followUp?.note || '');
  };

  const describeFollowUpDueDate = (dueDate) => {
    const daysUntil = getDaysUntilFollowUp(dueDate);
    if (daysUntil === null) return 'วันที่ไม่ถูกต้อง';
    if (daysUntil < 0) return `เลยกำหนด ${Math.abs(daysUntil)} วัน`;
    if (daysUntil === 0) return 'ครบกำหนดวันนี้';
    return `อีก ${daysUntil} วัน`;
  };

  const closeFollowUpForm = () => {
    if (savingFollowUp) return;
    setFollowUpFarmer(null);
    setEditingFollowUp(null);
    setFollowUpTitle('');
    setFollowUpDueDate('');
    setFollowUpNote('');
  };

  const refreshOfficerData = () => {
    if (onRefresh) onRefresh();
    refreshFarmerFollowUps();
  };

  const handleSaveFollowUp = async () => {
    if (!followUpFarmer || savingFollowUp) return;
    const title = followUpTitle.trim();
    const dueDate = parseThaiDateInput(followUpDueDate);
    if (!title) {
      showAlert('ข้อมูลไม่ครบ', 'กรุณาระบุกิจกรรมที่ต้องติดตาม');
      return;
    }
    if (!dueDate) {
      showAlert('วันที่ไม่ถูกต้อง', 'กรุณาระบุวันครบกำหนดเป็น วัน/เดือน/ปี พ.ศ.');
      return;
    }

    setSavingFollowUp(true);
    try {
      const savedFollowUp = editingFollowUp
        ? await updateFarmerFollowUp(editingFollowUp.id, {
            title,
            dueDate,
            note: followUpNote,
          })
        : await createFarmerFollowUp({
            farmerId: followUpFarmer.id,
            title,
            dueDate,
            note: followUpNote,
          });
      setFarmerFollowUps((current) =>
        [...current.filter((item) => item.id !== savedFollowUp.id), savedFollowUp]
          .sort((left, right) => left.due_date.localeCompare(right.due_date))
      );
      setFollowUpFarmer(null);
      setEditingFollowUp(null);
      setFollowUpTitle('');
      setFollowUpDueDate('');
      setFollowUpNote('');
      showAlert('บันทึกนัดติดตามแล้ว', `เพิ่มงานติดตามให้คุณ${followUpFarmer.name}เรียบร้อย`);
    } catch (error) {
      console.error('Saving farmer follow-up failed:', error);
      showAlert('บันทึกนัดไม่สำเร็จ', error?.message || 'กรุณาลองอีกครั้ง');
    } finally {
      setSavingFollowUp(false);
    }
  };

  const handleResolveFollowUp = async (followUp, status) => {
    if (resolvingFollowUpId) return;
    setResolvingFollowUpId(followUp.id);
    try {
      const updatedFollowUp = await updateFarmerFollowUp(followUp.id, { status });
      setFarmerFollowUps((current) =>
        current.filter((item) => item.id !== updatedFollowUp.id)
      );
      setRecentlyResolvedFollowUps((current) =>
        [updatedFollowUp, ...current.filter((item) => item.id !== updatedFollowUp.id)]
      );
    } catch (error) {
      console.error('Updating farmer follow-up failed:', error);
      showAlert('อัปเดตสถานะไม่สำเร็จ', error?.message || 'กรุณาลองอีกครั้ง');
    } finally {
      setResolvingFollowUpId(null);
    }
  };

  const handleSelectMapFarmer = (farmer, location) => {
    setMapFocus({ latitude: location.lat, longitude: location.lng });
    setMapFocusVersion((version) => version + 1);
    setSelectedMapFarmer(
      farmer.isSample ? { ...farmer, sampleLocation: location } : farmer
    );
  };

  const handleMarkVisited = async () => {
    if (!selectedMapFarmer || savingVisit) return;
    setSavingVisit(true);

    try {
      const rawVisits = await AsyncStorage.getItem(FARMER_VISITS_KEY);
      const storedVisits = parseStoredObject(rawVisits, FARMER_VISITS_KEY);
      const visitRecord = {
        visitedAt: new Date().toISOString(),
        visitedBy: user?.name || 'เจ้าหน้าที่',
      };
      const updatedVisits = {
        ...storedVisits,
        [selectedMapFarmer.id]: visitRecord,
      };
      await AsyncStorage.setItem(FARMER_VISITS_KEY, JSON.stringify(updatedVisits));
      setFieldVisits(updatedVisits);
      showAlert('บันทึกสถานะแล้ว', `บันทึกว่าลงพื้นที่ของคุณ${selectedMapFarmer.name}แล้ว`);
    } catch (error) {
      console.error('Saving field visit status failed:', error);
      showAlert('บันทึกไม่สำเร็จ', 'ไม่สามารถบันทึกสถานะลงพื้นที่ได้ กรุณาลองอีกครั้ง');
    } finally {
      setSavingVisit(false);
    }
  };

  const handleSelectFarmer = (farmer) => {
    setSelectedFarmer(farmer);
    setLotId(''); // เปลี่ยนเกษตรกรแล้วต้องอนุมัติล็อตใหม่
    setCurrentPage('audit');
    setAuditTab(null); // แสดงเมนูแนวตั้งให้เลือกก่อน
    setAiCrop(null);
  };

  const openAuditModule = (key) => {
    const target = selectedFarmer || farmersList[0];
    if (!target) return;
    setSelectedFarmer(target);
    setAiCrop(null);
    setAuditTab(key);
    setCurrentPage('audit');
  };

  const searchItems = [
    { key: 'tour', icon: '🎓', label: 'สอนใช้แอป', keywords: 'สอนใช้ วิธีใช้ ช่วยเหลือ เริ่มต้น', onPress: () => startTour() },
    { key: 'pdf', icon: '📄', label: 'ออก PDF', keywords: 'รายงาน พิมพ์ export', onPress: handleExportPDF },
    { key: 'manage', icon: '⚙️', label: 'จัดการข้อมูล', keywords: 'แก้ไข ลบ บันทึก', onPress: () => setShowManageModal(true) },
    { key: 'sync', icon: '🔄', label: 'ซิงก์ข้อมูล', keywords: 'รีเฟรช อัปเดต', onPress: refreshOfficerData },
    { key: 'map', icon: '🗺️', label: 'แผนที่พิกัดแปลง', keywords: 'gps หมุด พิกัด', onPress: () => { setCurrentPage('home'); setBottomTab('home'); setHomeTab('map'); } },
    ...AUDIT_MODULES.map((m) => ({ key: `audit-${m.key}`, icon: m.icon, label: m.title, hint: m.subtitle, keywords: 'ตรวจ ประเมิน แปลง', onPress: () => openAuditModule(m.key) })),
    { key: 'network', icon: '🤝', label: 'เครือข่ายและสมาชิกกลุ่ม', keywords: 'สมาชิก คำขอเข้ากลุ่ม ตรวจ ics นำออก เครือข่าย วิสาหกิจ กองกลาง ขาย', onPress: () => { setCurrentPage('home'); setBottomTab('network'); } },
    { key: 'farmers', icon: '👨‍🌾', label: 'รายชื่อเกษตรกรและการตรวจแปลง', keywords: 'รายชื่อ เกษตรกร ตรวจ ประเมิน บันทึก', onPress: () => { setCurrentPage('home'); setBottomTab('home'); setHomeTab('farmers'); } },
    { key: 'tab-chat', icon: '💬', label: 'แชท/ปรึกษา (ผู้ช่วย AI)', keywords: 'ถาม คุย ai', onPress: () => openAssistantChat() },
    { key: 'tab-noti', icon: '🔔', label: 'แจ้งเตือน', keywords: 'เตือน', onPress: () => { setCurrentPage('home'); setBottomTab('notifications'); } },
    { key: 'tab-news', icon: '📈', label: 'ราคา/ข่าว', keywords: 'ราคา ข่าว ตลาด', onPress: () => { setCurrentPage('home'); setBottomTab('news'); } },
    { key: 'tab-acc', icon: '🌙', label: 'บัญชี / ธีมมืด / ตั้งค่า', keywords: 'ธีม ตัวอักษร ออกจากระบบ', onPress: () => { setCurrentPage('home'); setBottomTab('settings'); } },
    ...farmersList.map((fm) => ({ key: `farmer-${fm.id}`, icon: '🧑‍🌾', label: fm.name || fm.id, hint: `ID: ${fm.id} · ตรวจแปลง`, keywords: `${fm.id} ${fm.login || ''} เกษตรกร`, onPress: () => handleSelectFarmer(fm) })),
  ];

  const handleOpenAddLog = (farmer) => {
    setTargetFarmerForAdd(farmer);
    setEditingLogData(null);
    setCurrentPage('officer_form');
  };

  const handleOpenEditLog = (logItem) => {
    const logOwner = farmersList.find((f) => f.id === logItem.farmerId) || { id: logItem.farmerId, name: logItem.farmerId };
    setTargetFarmerForAdd(logOwner);
    setEditingLogData(logItem);
    setShowReportModal(false);
    setShowManageModal(false);
    setCurrentPage('officer_form');
  };

  // สอนใช้แอป: tour = { i, opened } · rect: undefined = กำลังวัดตำแหน่ง, null = วัดไม่ได้
  const [tour, setTour] = useState(null);
  const [tourRect, setTourRect] = useState(undefined);
  const tourRefs = useRef({});
  const tourScrollRef = useRef(null);
  const tourStep = tour ? TOUR_STEPS[tour.i] : null;

  const goTourHome = () => {
    setCurrentPage('home');
    setBottomTab('home');
    setHomeTab('dash');
  };
  const startTour = () => {
    goTourHome();
    setTour({ i: 0, opened: false });
  };
  const endTour = () => {
    setTour(null);
    goTourHome();
  };

  // ขึ้นเองครั้งแรกที่เจ้าหน้าที่คนนี้เข้าใช้บนเครื่องนี้
  useEffect(() => {
    if (!user?.id) return undefined;
    let active = true;
    const key = `tutorial_seen_officer_${user.id}`;
    AsyncStorage.getItem(key)
      .then((seen) => {
        if (!active || seen) return;
        startTour();
        AsyncStorage.setItem(key, '1').catch(() => {});
      })
      .catch(() => {});
    return () => { active = false; };
  }, [user?.id]);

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
    later(() => measure(false), 600);
    return () => timers.forEach(clearTimeout);
  }, [tour]);

  const openTourTarget = () => {
    const { key, tab } = tourStep;
    if (key === 'chat') openAssistantChat();
    else if (key === 'farmers' || key === 'map') setHomeTab(key);
    else if (key === 'network' || tab !== undefined) setBottomTab(key);
    setTour({ i: tour.i, opened: true });
  };
  const nextTourStep = () => {
    if (tour.i + 1 >= TOUR_STEPS.length) return endTour();
    goTourHome();
    return setTour({ i: tour.i + 1, opened: false });
  };

  const openAssistantChat = () => {
    setCurrentPage('home');
    setBottomTab('chat');
  };

  const confirmDeleteLog = (logId) => {
    const doDelete = () => {
      if (onDeleteLog) onDeleteLog(logId);
      showAlert('ลบสำเร็จ 🗑️', 'ลบรายการบันทึกเรียบร้อยแล้ว');
    };

    if (Platform.OS === 'web') {
      if (window.confirm('คุณต้องการลบบันทึกรายการนี้ใช่หรือไม่?')) doDelete();
    } else {
      Alert.alert('ยืนยันการลบ', 'คุณต้องการลบบันทึกรายการนี้ใช่หรือไม่?', [
        { text: 'ยกเลิก', style: 'cancel' },
        { text: 'ลบทิ้ง', onPress: doDelete, style: 'destructive' },
      ]);
    }
  };

  const confirmDeleteActivityField = (logId, fieldKey, fieldName) => {
    if (Platform.OS === 'web') {
      if (window.confirm(`คุณต้องการลบกิจกรรม "${fieldName}" หรือไม่?`)) {
        if (onDeleteActivityField) onDeleteActivityField(logId, fieldKey);
        setShowReportModal(false);
      }
    } else {
      Alert.alert('ยืนยันการลบกิจกรรม', `คุณต้องการลบกิจกรรม "${fieldName}" หรือไม่?`, [
        { text: 'ยกเลิก', style: 'cancel' },
        { text: 'ลบกิจกรรม', onPress: () => { if (onDeleteActivityField) onDeleteActivityField(logId, fieldKey); setShowReportModal(false); }, style: 'destructive' },
      ]);
    }
  };

  const MapClickHandler = () => {
    if (Platform.OS === 'web') {
      useMapEvents({
        click(e) {
          handleMapPress({ nativeEvent: { coordinate: { latitude: e.latlng.lat, longitude: e.latlng.lng } } });
        },
      });
    }
    return null;
  };

  const toggleGap = (id) => {
    const farmerId = selectedFarmer?.id;
    if (!farmerId) return;
    setLotId('');
    setGapByFarmer((current) => ({
      ...current,
      [farmerId]: gapItemsFor(farmerId).map((item) => (item.id === id ? { ...item, checked: !item.checked } : item)),
    }));
  };

  const handleConnectBluetooth = async () => {
    setSensorLoading(true);
    try {
      const farmerLoc = selectedFarmer ? latestLocations[selectedFarmer.id] : null;
      const lat = farmerLoc?.lat || 14.8743;
      const lng = farmerLoc?.lng || 103.8397;

      const params = new URLSearchParams({
        latitude: String(lat),
        longitude: String(lng),
        current: 'temperature_2m,rain',
        hourly: 'shortwave_radiation',
        timezone: 'Asia/Bangkok',
        forecast_days: '1',
      });
      const url = `https://api.open-meteo.com/v1/forecast?${params.toString()}`;

      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();

      const current = data.current || {};
      const temp =
        current.temperature_2m !== undefined
          ? Number(current.temperature_2m).toFixed(1)
          : '--';
      const rain =
        current.rain !== undefined ? Number(current.rain).toFixed(1) : '0.0';

      const currentHour = new Date().getHours();
      const radiation = data.hourly?.shortwave_radiation?.[currentHour] ?? 0;
      const sunlight = Math.round(radiation * 120).toLocaleString();

      setBtConnected(true);
      setSensorData({
        moisture: '68.5',
        temp,
        sunlight,
        rain,
      });

      showAlert(
        'ดึงข้อมูลสำเร็จ 📡',
        `อัปเดตสภาพอากาศจริง (พิกัด ${lat.toFixed(4)}, ${lng.toFixed(4)}) เรียบร้อย`
      );
    } catch (error) {
      console.error('Weather API error:', error);
      showAlert('ดึงข้อมูลไม่สำเร็จ', `ไม่สามารถเชื่อมต่อ Weather API ได้ (${error.message})`);
    } finally {
      setSensorLoading(false);
    }
  };

  // อนุมัติล็อตเมื่อผ่าน ICS ครบทุกข้อ แล้วออกรหัสล็อตกับ QR ผลการตรวจประเมินภายใน (ICS)
  // รายการที่ยังไม่ผ่าน (ว่าง = ผ่านครบทุกส่วน ออกเลขล็อตได้)
  const auditIssues = (() => {
    if (!selectedFarmer) return [];
    const issues = [];
    if (conflictReason) issues.push(conflictReason);
    const failedRules = gapItems.filter((item) => !item.checked);
    if (failedRules.length) issues.push(`ก. ตรวจแปลงยังไม่ผ่าน ${failedRules.length} ข้อ (ข้อ ${failedRules.map((item) => item.id).join(', ')})`);
    if (storagePassed < STORAGE_CHECKS.length) issues.push(`ข. ยุ้งฉาง/บ้านพักผ่าน ${storagePassed}/${STORAGE_CHECKS.length} ข้อ`);
    const riskIssue = riskProblem(riskValue, evidenceFor);
    if (riskIssue) issues.push(`ค. ${riskIssue}`);
    if (!balanceOk) issues.push('ง. ยอดส่งขายเกินผลผลิตสูงสุดต่อไร่ (mass balance)');
    const missingProof = [
      ...gapItems.filter((item) => evidenceMissing(`rule-${item.id}`, item.checked)).map((item) => AUDIT_EVIDENCE[`rule-${item.id}`].label),
      ...STORAGE_CHECKS.filter((item) => evidenceMissing(`storage-${item.id}`, !!storageFor(selectedFarmer.id)[item.id])).map(
        (item) => AUDIT_EVIDENCE[`storage-${item.id}`].label
      ),
    ];
    if (missingProof.length) issues.push(`ยังไม่แนบหลักฐาน: ${missingProof.join(' · ')}`);
    return issues;
  })();
  const lastAudit = latestAudit(selectedFarmer?.id);

  // บันทึกผลการตรวจรอบนี้ (ใช้ทั้งตอนยังไม่ผ่าน และตอนออกเลขล็อต)
  const saveAuditRecord = async (result, lot = '') => {
    const farmerId = selectedFarmer?.id;
    if (!farmerId) return false;
    const evidence = evidenceByFarmer[farmerId] || {};
    const record = {
      id: `audit-${Date.now()}`,
      at: new Date().toISOString(),
      officerId: user?.id || '',
      officerName: user?.name || '',
      result,
      lotId: lot,
      issues: result === 'pass' ? [] : auditIssues,
      gapPassed: gapItems.filter((item) => item.checked).map((item) => item.id),
      storage: storageFor(farmerId),
      risk: riskFor(farmerId),
      // รูปยังเก็บอยู่ในหน้าจอ บันทึกไว้เฉพาะจำนวนรูปของแต่ละข้อ
      evidenceCount: Object.fromEntries(Object.entries(evidence).map(([key, list]) => [key, list.length])),
    };
    const next = { ...auditRecords, [farmerId]: [record, ...(auditRecords[farmerId] || [])].slice(0, 20) };
    setAuditRecords(next);
    try {
      await AsyncStorage.setItem(AUDIT_RECORDS_KEY, JSON.stringify(next));
      return true;
    } catch (error) {
      console.warn('Unable to save audit record:', error);
      showAlert('บันทึกไม่สำเร็จ', 'พื้นที่เก็บข้อมูลในเครื่องไม่พอ ลองใหม่อีกครั้ง');
      return false;
    }
  };

  const handleSaveAudit = async () => {
    if (conflictReason) {
      showAlert('ตรวจรายนี้ไม่ได้', `${conflictReason}\n(ระเบียบ ICS: ผู้ตรวจต้องไม่ตรวจหมู่บ้านหรือแปลงของตัวเอง)`);
      return;
    }
    if (await saveAuditRecord('fail')) {
      showAlert(
        'บันทึกผลการตรวจแล้ว',
        `ยังไม่ผ่าน ${auditIssues.length} รายการ · นัดลงตรวจซ้ำเมื่อแก้ไขแล้ว\n\n${auditIssues.map((issue) => `• ${issue}`).join('\n')}`
      );
    }
  };

  const handleSubmitAudit = async () => {
    if (auditIssues.length) {
      setLotId('');
      showAlert('ยังอนุมัติล็อตไม่ได้', auditIssues.join('\n'));
      return;
    }
    const now = new Date();
    const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    const farmerCode = String(selectedFarmer?.id || 'F000').replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase();
    const generatedLot = `PKM-${stamp}-${farmerCode}-A${Math.floor(Math.random() * 9 + 1)}`;
    setLotId(generatedLot);
    await saveAuditRecord('pass', generatedLot);
    showAlert('อนุมัติสำเร็จ ✅', `รหัสล็อตสินค้า: ${generatedLot}\n${statusText(selectedMember)}`);
  };

  const handleScanAI = async () => {
    let permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (permissionResult.granted === false) {
      showAlert('แจ้งเตือน', 'ต้องขออนุญาตเข้าถึงรูปภาพก่อนครับ');
      return;
    }

    let pickerResult = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });

    if (pickerResult.canceled) {
      return;
    }

    const realImageUri = pickerResult.assets[0].uri;
    setAiLoading(true);

    try {
      const formData = new FormData();
      if (Platform.OS === 'web') {
        const response = await fetch(realImageUri);
        const blob = await response.blob();
        formData.append('file', blob, 'upload.jpg');
      } else {
        formData.append('file', {
          uri: realImageUri,
          name: 'upload.jpg',
          type: 'image/jpeg',
        });
      }

      // ส่งชนิดพืช ('rice' หรือ 'soybean') ไปให้ app.py
      formData.append('crop', aiCrop || 'rice');

      const res = await fetch('https://576lb288-5000.asse.devtunnels.ms/predict', {
        method: 'POST',
        body: formData,
      });

      const result = await res.json();

      if (res.ok) {
        const now = new Date();
        const timeString = now.toLocaleString('th-TH');

        const newRecord = {
          id: Date.now().toString(),
          crop: aiCrop || 'rice',
          image: realImageUri,
          result: result,
          timestamp: timeString,
        };

        setAiHistory((prevHistory) => {
          const currentFarmerId = selectedFarmer.id;
          const existingHistory = prevHistory[currentFarmerId] || [];
          return {
            ...prevHistory,
            [currentFarmerId]: [newRecord, ...existingHistory],
          };
        });
      } else {
        showAlert('แจ้งเตือนจากเซิร์ฟเวอร์', result.error || 'เกิดข้อผิดพลาดในการวิเคราะห์');
      }
    } catch (error) {
      console.error(error);
      showAlert('เชื่อมต่อไม่ได้', 'กรุณาตรวจสอบลิงก์ VS Code ว่าตั้งเป็น Public หรือยัง');
    } finally {
      setAiLoading(false);
    }
  };

  if (currentPage === 'withdrawals') {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: '#eff7ff' }}>
        <SupplyWithdrawalScreen
          user={user}
          role="officer"
          farmers={farmersList}
          onClose={() => setCurrentPage('home')}
        />
      </SafeAreaView>
    );
  }

  if (currentPage === 'farmer_history') {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: '#eff7ff' }}>
        <OfficerFarmerHistoryScreen
          user={user}
          farmers={farmersList}
          logs={effectiveLogs}
          evidenceByFarmer={evidenceByFarmer}
          initialFarmerId={historyFarmerId}
          onClose={() => {
            setHistoryFarmerId(null);
            setCurrentPage('home');
          }}
        />
      </SafeAreaView>
    );
  }

  if (currentPage === 'officer_form') {
    return (
      <DailyLogScreen
        isOfficer={true}
        user={user}
        targetFarmer={targetFarmerForAdd}
        initialData={editingLogData}
        onSave={(type, data) => {
          if (editingLogData && onUpdateLog) {
            onUpdateLog(editingLogData.id, data);
            showAlert('อัปเดตสำเร็จ ✏️', `แก้ไขข้อมูลให้ คุณ${targetFarmerForAdd?.name || ''} เรียบร้อยแล้ว`);
          } else if (onSaveLogForFarmer && targetFarmerForAdd) {
            onSaveLogForFarmer(targetFarmerForAdd.id, targetFarmerForAdd.name, type, data);
            showAlert('บันทึกสำเร็จ ✅', `บันทึกข้อมูลให้ คุณ${targetFarmerForAdd.name} เรียบร้อยแล้ว`);
          }
          setEditingLogData(null);
          setCurrentPage('home');
        }}
        onClose={() => {
          setEditingLogData(null);
          setCurrentPage('home');
        }}
      />
    );
  }

  return (
    <SafeAreaView style={o.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#075985" />

      <View style={o.mainLayout}>
        {/* หน้าหลัก */}
        {currentPage === 'home' ? (
          bottomTab === 'network' ? (
            <View style={{ flex: 1 }}>
              <TabHeader title="เครือข่ายและสมาชิกกลุ่ม" subtitle={user?.name || 'เจ้าหน้าที่'} />
              <FarmerNetworkScreen user={user} />
            </View>
          ) : bottomTab !== 'home' ? (
            <View style={{ flex: 1 }}>
              <TabHeader title={OFFICER_TAB_TITLES[bottomTab] || 'แปลงใจ'} subtitle={user?.name || 'เจ้าหน้าที่'} />
              <SharedTabContent
                activeTab={bottomTab}
                user={user}
                role="officer"
                logs={logs}
                context={officerMapContext}
                onLogout={onLogout}
              />
            </View>
          ) : (
            <>
            {homeTab === 'dash' ? (
              // หน้าหลักตามดีไซน์: หัวคลื่นสีฟ้า ป้ายสถานะ คำทักทาย และช่องค้นหาเกษตรกร
              <View style={qx.top}>
                <Svg style={qx.wave} width="100%" height="100%" viewBox="0 0 390 250" preserveAspectRatio="none" pointerEvents="none">
                  <Path d="M0 0 H390 V204 C330 250 250 190 180 226 C110 258 50 236 0 248 Z" fill={themeMode === 'dark' ? '#0f3147' : '#94e4ff'} />
                </Svg>
                <View style={qx.topRow}>
                  <View style={qx.badge}><Text style={qx.badgeText}>FIELD OFFICER · ● ออนไลน์</Text></View>
                  <View style={{ flex: 1 }} />
                  <TouchableOpacity style={qx.roundBtn} onPress={() => setBottomTab('notifications')} accessibilityLabel="แจ้งเตือน">
                    <Text style={{ fontSize: 20 }}>🔔</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={q.avatar} onPress={() => setBottomTab('settings')} accessibilityLabel="บัญชีและตั้งค่า">
                    <Text style={q.avatarText}>{(user?.name || 'ส').replace(/^เจ้าหน้าที่/, '').charAt(0) || 'ส'}</Text>
                  </TouchableOpacity>
                </View>
                <Text style={qx.hello}>สวัสดีครับ</Text>
                <Text style={qx.name} numberOfLines={1}>{user?.name || 'เจ้าหน้าที่สมศรี'}</Text>
                <Text style={qx.meta} numberOfLines={2}>OFF-2026-0089 · ผู้ตรวจภายใน (ICS) · กลุ่มวิสาหกิจชุมชน ต.ผักไหม</Text>
                <View style={qx.search}>
                  <Text style={{ fontSize: 16, marginRight: 8 }}>🔍</Text>
                  <TextInput
                    style={q.searchInput}
                    placeholder="ค้นหาชื่อ รหัส หรือเบอร์เกษตรกร..."
                    placeholderTextColor="#2a6f91"
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                  />
                </View>
              </View>
            ) : (
            <>
            <View style={[q.header, themeMode === 'dark' && q.headerDark]}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={q.hello} numberOfLines={1}>สวัสดีครับ</Text>
                <Text style={q.name} numberOfLines={1}>{user?.name || 'เจ้าหน้าที่สมศรี'}</Text>
              </View>
              <TouchableOpacity
                style={q.iconBtn}
                onPress={toggleThemeMode}
                accessibilityLabel={themeMode === 'dark' ? 'เปลี่ยนเป็นธีมสว่าง' : 'เปลี่ยนเป็นธีมมืด'}
              >
                <Text style={{ fontSize: 20 }}>{themeMode === 'dark' ? '☀️' : '🌙'}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={q.iconBtn} onPress={() => setBottomTab('notifications')} accessibilityLabel="แจ้งเตือน">
                <Text style={{ fontSize: 20 }}>🔔</Text>
              </TouchableOpacity>
              <TouchableOpacity style={q.avatar} onPress={() => setBottomTab('settings')} accessibilityLabel="บัญชีและตั้งค่า">
                <Text style={q.avatarText}>{(user?.name || 'ส').replace(/^เจ้าหน้าที่/, '').charAt(0) || 'ส'}</Text>
              </TouchableOpacity>
            </View>
            <View style={q.searchPill}>
              <Text style={{ fontSize: 16, marginRight: 8 }}>🔍</Text>
              <TextInput
                style={q.searchInput}
                placeholder="ค้นหาชื่อ รหัส หรือเบอร์เกษตรกร..."
                placeholderTextColor="#7b8aa0"
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
            </View>
            </>
            )}
            <SearchResults query={searchQuery} items={searchItems} accent="#1565c0" onPick={() => setSearchQuery('')} />
            <ScrollView ref={tourScrollRef} contentContainerStyle={o.minimalScrollContent} showsVerticalScrollIndicator={false}>
              {homeTab !== 'dash' && (
                <View style={o.subHeaderRow}>
                  <TouchableOpacity style={o.auditBackPill} onPress={() => setHomeTab('dash')}>
                    <Text style={o.auditBackPillText}>❮ หน้าหลัก</Text>
                  </TouchableOpacity>
                  <Text style={o.networkTitle} numberOfLines={1}>
                    {homeTab === 'map' ? '🗺️ แผนที่พิกัดแปลง' : '👨‍🌾 รายชื่อเกษตรกร'}
                  </Text>
                </View>
              )}

              {homeTab === 'dash' && (
              <>
              {/* 🟢 งานหลักวันนี้ */}
              <TouchableOpacity ref={(node) => { tourRefs.current.farmers = node; }} style={qx.cta} onPress={() => setHomeTab('farmers')} accessibilityLabel="รายชื่อเกษตรกรและการตรวจแปลง">
                <Text style={qx.ctaKicker}>งานหลักวันนี้</Text>
                <Text style={qx.ctaTitle}>รายชื่อเกษตรกร & ตรวจแปลง</Text>
                <Text style={qx.ctaSub} numberOfLines={1}>{farmersList.length} ราย · ความครบถ้วนของบันทึก · ลงตรวจแปลง ICS</Text>
                <View style={qx.ctaBtn}><Text style={qx.ctaBtnText}>เริ่มตรวจแปลง →</Text></View>
              </TouchableOpacity>

              {/* 🟢 ตัวเลขสรุป */}
              <View style={qx.statRow}>
                {[
                  { n: farmersList.length, l: 'เกษตรกร', bg: '#ffffff' },
                  { n: logs ? logs.length : 0, l: 'บันทึกรวม', bg: '#ffffff' },
                  { n: mapFarmersWithLocations.length, l: 'พิกัด GPS', bg: '#f2d58f' },
                ].map((k) => (
                  <View key={k.l} style={[qx.stat, { backgroundColor: k.bg }]}>
                    <Text style={qx.statValue}>{k.n}</Text>
                    <Text style={qx.statLabel} numberOfLines={1}>{k.l}</Text>
                  </View>
                ))}
              </View>

              {/* 🟢 เมนูไอคอน 5 ช่อง */}
              <View style={qx.grid}>
                {[
                  { key: 'pdf', icon: '📄', label: 'ออก PDF', color: '#c4ebfa', onPress: handleExportPDF },
                  { key: 'manage', icon: '⚙️', label: 'จัดการ', color: '#d1eef9', onPress: () => setShowManageModal(true) },
                  { key: 'sync', icon: '🔄', label: 'ซิงก์', color: '#f2d58f', onPress: refreshOfficerData },
                  { key: 'map', icon: '🗺️', label: 'แผนที่', color: '#d1eef9', onPress: () => setHomeTab('map') },
                  { key: 'network', icon: '🤝', label: 'เครือข่าย', color: '#c4ebfa', onPress: () => setBottomTab('network') },
                ].map((item) => (
                  <TouchableOpacity key={item.key} ref={(node) => { tourRefs.current[item.key] = node; }} style={qx.tile} onPress={item.onPress} accessibilityLabel={item.label}>
                    <View style={[qx.tileIcon, { backgroundColor: item.color }]}>
                      <Text style={{ fontSize: 22 }}>{item.icon}</Text>
                    </View>
                    <Text style={qx.tileLabel} numberOfLines={1}>{item.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* 🟢 รายการลัด */}
              {[
                { key: 'withdrawals', title: 'ระบบเบิกสินค้า & คลัง', sub: pendingSupply > 0 ? `🔔 คำขอเบิกรอตรวจ ${pendingSupply} รายการ` : 'ตรวจคำขอ · ออกสลิป · คลังและยอดค้าง', onPress: () => setCurrentPage('withdrawals') },
                { key: 'history3y', title: 'ประวัติเกษตรกรย้อนหลัง 3 ปี', sub: 'ค้นหา · เรียงตามรหัส · แปลงนา · ใบเสร็จและรูปภาพ', onPress: () => { setHistoryFarmerId(null); setCurrentPage('farmer_history'); } },
                { key: 'map', title: 'แผนที่พิกัดแปลง', sub: `${mapFarmersWithLocations.length} จุดที่มีพิกัด GPS`, onPress: () => setHomeTab('map') },
                { key: 'network', title: 'เครือข่ายและกองกลาง', sub: 'สมาชิก · คำขอเข้ากลุ่ม · ราคาขายและแบ่งรายได้', onPress: () => setBottomTab('network') },
              ].map((item) => (
                <TouchableOpacity key={item.key} style={qx.listRow} onPress={item.onPress}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={qx.listTitle} numberOfLines={1}>{item.title}</Text>
                    <Text style={qx.listSub} numberOfLines={1}>{item.sub}</Text>
                  </View>
                  <Text style={qx.chevron}>›</Text>
                </TouchableOpacity>
              ))}
              </>
              )}

              {/* 🟢 การ์ดแผนที่พิกัดแปลง */}
              {homeTab === 'map' && (
                <OfficerPlotMap
                  farmers={farmersList}
                  legacyFarmersWithLocations={mapFarmersWithLocations}
                  fieldVisits={fieldVisits}
                />
              )}

              {/* 🟢 รายชื่อเกษตรกรแบบมินิมอล */}
              {homeTab === 'farmers' && (
                <View style={o.minimalCard}>
                  <View style={o.cardRowBetween}>
                    <View style={o.cardTitleGroup}>
                      <View style={[o.miniIconBadge, { backgroundColor: '#e0f2fe' }]}>
                        <Text style={{ fontSize: 14 }}>👨‍🌾</Text>
                      </View>
                      <View>
                        <Text style={o.minimalCardTitle}>รายชื่อเกษตรกร</Text>
                        <Text style={o.minimalCardSub}>ตรวจสอบความครบถ้วนและลงตรวจแปลง</Text>
                      </View>
                    </View>
                    <View style={o.softGreenPill}>
                      <Text style={o.softGreenPillText}>{filteredFarmersList.length} ราย</Text>
                    </View>
                  </View>

                  <View style={{ flexDirection: 'row', gap: 7, marginTop: 12, marginBottom: 4 }}>
                    {[
                      { key: 'all', label: 'ทั้งหมด', backgroundColor: '#f1f5f9', color: '#475569', borderColor: '#cbd5e1' },
                      { key: 'complete', label: 'กิจกรรมครบ', backgroundColor: '#dcfce7', color: '#15803d', borderColor: '#86efac' },
                      { key: 'incomplete', label: 'ข้อมูลไม่ครบ', backgroundColor: '#fef3c7', color: '#b45309', borderColor: '#fcd34d' },
                      { key: 'followup', label: 'ต้องติดตาม', backgroundColor: '#fee2e2', color: '#b91c1c', borderColor: '#fca5a5' },
                    ].map((option) => {
                      const selected = activityStatusFilter === option.key;
                      return (
                        <TouchableOpacity
                          key={option.key}
                          onPress={() => setActivityStatusFilter(option.key)}
                          accessibilityRole="button"
                          accessibilityState={{ selected }}
                          style={{
                            flex: 1,
                            alignItems: 'center',
                            justifyContent: 'center',
                            paddingVertical: 9,
                            paddingHorizontal: 4,
                            borderRadius: 12,
                            borderWidth: 1,
                            borderColor: selected ? option.borderColor : '#e2e8f0',
                            backgroundColor: selected ? option.backgroundColor : '#ffffff',
                          }}
                        >
                          <Text style={{ color: selected ? option.color : '#64748b', fontSize: 10, fontWeight: 'bold', textAlign: 'center' }}>
                            {option.label} ({activityStatusCounts[option.key]})
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  {followUpsLoading && (
                    <Text style={{ color: '#64748b', fontSize: 11, marginVertical: 6 }}>
                      กำลังโหลดงานติดตาม...
                    </Text>
                  )}
                  {followUpsError !== '' && (
                    <Text style={{ color: '#b91c1c', fontSize: 11, marginVertical: 6 }}>
                      โหลดงานติดตามไม่สำเร็จ: {followUpsError}
                    </Text>
                  )}

                  {filteredFarmersList.map((farmer) => {
                    const check = activityStatusByFarmer.get(farmer.id);
                    const followUpInfo = followUpStatusByFarmer.get(farmer.id);
                    const farmerLogs = logsByFarmer.get(farmer.id) || [];
                    const recentLogs = farmerLogs.slice(0, 3);

                    return (
                      <View key={farmer.id} style={o.farmerMinimalItem}>
                        <View style={o.cardRowBetween}>
                          <Text style={o.queueCode}>ID: {farmer.id}</Text>
                          <View style={[
                            o.statusChip,
                            { backgroundColor: check.isComplete ? '#dcfce7' : '#fef3c7' },
                          ]}>
                            <Text style={{
                              color: check.isComplete ? '#15803d' : '#b45309',
                              fontSize: 10,
                              fontWeight: 'bold',
                            }}>
                              {check.isComplete ? '✓ กิจกรรมครบ' : '• กิจกรรมยังไม่ครบ'}
                            </Text>
                          </View>
                        </View>

                        <Text style={o.queueName}>คุณ{farmer.name}</Text>
                        <Text style={o.queueDesc}>
                          โทร {farmer.login} · {farmer.age} ปี ({farmer.dob})
                        </Text>

                        <View style={o.checkStatusGroup}>
                          <Text style={[
                            o.checkBadge,
                            {
                              backgroundColor: check.hasActivity ? '#f0fdf4' : '#fef2f2',
                              color: check.hasActivity ? '#15803d' : '#b91c1c',
                            },
                          ]}>
                            {check.hasActivity ? `✓ กิจกรรม ${check.count} รายการ` : '✗ ยังไม่มีกิจกรรม'}
                          </Text>
                          {(() => {
                            const gap = summarizeGap(gapItemsFor(farmer.id), farmer.id);
                            const tone = {
                              ok: { bg: '#e0f2fe', fg: '#0369a1' },
                              warn: { bg: '#fff7ed', fg: '#c2410c' },
                              none: { bg: '#f1f5f9', fg: '#64748b' },
                            }[gap.tone];
                            return (
                              <Text style={[o.checkBadge, { backgroundColor: tone.bg, color: tone.fg }]}>
                                {gap.tone === 'ok' ? '✓ ' : ''}{gap.label}
                              </Text>
                            );
                          })()}
                        </View>

                        {!check.isComplete && (
                          <Text style={{ color: '#b45309', fontSize: 11, marginTop: 6 }}>
                            ต้องติดตาม: {check.missingFields.join(' · ')}
                          </Text>
                        )}

                        <View style={{ marginTop: 10, padding: 10, borderRadius: 12, backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0' }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                            <Text style={{ color: '#334155', fontSize: 11, fontWeight: 'bold', flex: 1 }}>
                              📅 ติดตามกิจกรรม
                            </Text>
                            {followUpInfo.canManageFollowUp && (
                              <TouchableOpacity
                                onPress={() => openFollowUpForm(farmer)}
                                style={{ backgroundColor: '#e0f2fe', paddingVertical: 6, paddingHorizontal: 9, borderRadius: 8 }}
                              >
                                <Text style={{ color: '#0369a1', fontSize: 10, fontWeight: 'bold' }}>+ เพิ่มนัด</Text>
                              </TouchableOpacity>
                            )}
                          </View>

                          {followUpInfo.lastActivityDate ? (
                            <Text style={{
                              color: followUpInfo.inactivityRequiresFollowUp ? '#b91c1c' : '#475569',
                              fontSize: 10,
                              marginTop: 5,
                            }}>
                              {followUpInfo.inactivityRequiresFollowUp ? '⚠️ ' : ''}
                              บันทึกล่าสุด {followUpInfo.lastActivityDate.toLocaleDateString('th-TH')}
                              {' · '}
                              {followUpInfo.daysSinceActivity} วันก่อน
                              {followUpInfo.inactivityRequiresFollowUp ? ' · ไม่มีข้อมูลเกิน 7 วัน' : ''}
                            </Text>
                          ) : (
                            <Text style={{ color: '#b91c1c', fontSize: 10, marginTop: 5 }}>
                              ⚠️ ยังไม่มีบันทึกกิจกรรม
                            </Text>
                          )}
                          {followUpInfo.lastFollowUpReview && (
                            <Text style={{ color: '#0369a1', fontSize: 10, marginTop: 4 }}>
                              เจ้าหน้าที่ติดตามล่าสุด {new Date(followUpInfo.lastFollowUpReview.resolved_at).toLocaleDateString('th-TH')}
                              {' · '}
                              {{
                                completed: 'ทำแล้ว',
                                no_activity: 'ไม่มีกิจกรรม',
                                not_done: 'ยังไม่ได้ทำ',
                              }[followUpInfo.lastFollowUpReview.status]}
                            </Text>
                          )}

                          {followUpInfo.pendingFollowUps.map((followUp) => (
                            <View
                              key={followUp.id}
                              style={{ marginTop: 8, padding: 8, borderRadius: 9, backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#dbeafe' }}
                            >
                              <Text style={{ color: '#0f172a', fontSize: 11, fontWeight: 'bold' }}>
                                {followUp.title}
                              </Text>
                              <Text style={{ color: getDaysUntilFollowUp(followUp.due_date) < 0 ? '#b91c1c' : '#475569', fontSize: 10, marginTop: 3 }}>
                                กำหนด {formatIsoDateForThaiInput(followUp.due_date)} · {describeFollowUpDueDate(followUp.due_date)}
                              </Text>
                              {followUp.note ? (
                                <Text style={{ color: '#64748b', fontSize: 10, marginTop: 3 }}>{followUp.note}</Text>
                              ) : null}
                              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 7 }}>
                                <TouchableOpacity
                                  disabled={resolvingFollowUpId === followUp.id}
                                  onPress={() => openFollowUpForm(farmer, followUp)}
                                  style={{ backgroundColor: '#e0f2fe', paddingVertical: 5, paddingHorizontal: 7, borderRadius: 7 }}
                                >
                                  <Text style={{ color: '#0369a1', fontSize: 9, fontWeight: 'bold' }}>เลื่อน/แก้ไข</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                  disabled={resolvingFollowUpId === followUp.id}
                                  onPress={() => handleResolveFollowUp(followUp, 'completed')}
                                  style={{ backgroundColor: '#dcfce7', paddingVertical: 5, paddingHorizontal: 7, borderRadius: 7 }}
                                >
                                  <Text style={{ color: '#15803d', fontSize: 9, fontWeight: 'bold' }}>ทำแล้ว</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                  disabled={resolvingFollowUpId === followUp.id}
                                  onPress={() => handleResolveFollowUp(followUp, 'no_activity')}
                                  style={{ backgroundColor: '#f1f5f9', paddingVertical: 5, paddingHorizontal: 7, borderRadius: 7 }}
                                >
                                  <Text style={{ color: '#475569', fontSize: 9, fontWeight: 'bold' }}>ไม่มีกิจกรรม</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                  disabled={resolvingFollowUpId === followUp.id}
                                  onPress={() => handleResolveFollowUp(followUp, 'not_done')}
                                  style={{ backgroundColor: '#fef3c7', paddingVertical: 5, paddingHorizontal: 7, borderRadius: 7 }}
                                >
                                  <Text style={{ color: '#b45309', fontSize: 9, fontWeight: 'bold' }}>ยังไม่ได้ทำ</Text>
                                </TouchableOpacity>
                              </View>
                            </View>
                          ))}
                        </View>

                        {recentLogs.length > 0 && (
                          <View style={{ marginTop: 8, gap: 6 }}>
                            {recentLogs.map((logItem, index) => (
                              <View
                                key={logItem.id || index}
                                style={[o.lastLogBox, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}
                              >
                                <View style={{ flex: 1, paddingRight: 6 }}>
                                  <Text style={o.lastLogTitle}>บันทึกล่าสุด ({index + 1})</Text>
                                  <Text style={o.lastLogText}>
                                    {logItem.summary || logItem.activity || (logItem.moisture !== undefined ? `วัดความชื้น (${logItem.moisture}%)` : logItem.type)}
                                  </Text>
                                </View>

                                <TouchableOpacity
                                  style={o.eyeIconBtn}
                                  onPress={() => {
                                    setSelectedLog({
                                      isCombinedView: false,
                                      farmerName: farmer.name,
                                      time: logItem.time,
                                      ...logItem,
                                      activityLog: logItem,
                                    });
                                    setShowReportModal(true);
                                  }}
                                >
                                  <Text style={{ fontSize: 13 }}>👁️</Text>
                                </TouchableOpacity>
                              </View>
                            ))}
                          </View>
                        )}

                        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                          <TouchableOpacity
                            style={[o.pillBtnOutline, { flex: 1 }]}
                            onPress={() => handleOpenAddLog(farmer)}
                          >
                            <Text style={o.pillBtnOutlineText}>✏️ กรอกฟอร์ม</Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={[o.pillBtnPrimary, { flex: 1 }]}
                            onPress={() => handleSelectFarmer(farmer)}
                          >
                            <Text style={o.pillBtnPrimaryText}>ตรวจประเมิน ➔</Text>
                          </TouchableOpacity>
                        </View>
                        <TouchableOpacity
                          style={[o.pillBtnOutline, { marginTop: 8 }]}
                          onPress={() => {
                            setHistoryFarmerId(farmer.id);
                            setCurrentPage('farmer_history');
                          }}
                        >
                          <Text style={o.pillBtnOutlineText}>📜 ดูประวัติย้อนหลัง 3 ปี (แปลง/ใบเสร็จ/รูปภาพ)</Text>
                        </TouchableOpacity>
                      </View>
                    );
                  })}
                </View>
              )}
            </ScrollView>
            </>
          )
        ) : (
          /* 🟢 หน้าลงตรวจแปลง: เมนูแนวตั้ง 4 รายการ (ICS, GIS, AI สแกน, IoT) สไตล์มินิมอลธีมสีเขียว */
          <View style={{ flex: 1, backgroundColor: '#eff7ff' }}>
            <View style={o.auditTopHeader}>
              <TouchableOpacity
                onPress={() => {
                  if (auditTab === 'ai' && aiCrop) {
                    setAiCrop(null);
                  } else if (auditTab) {
                    setAuditTab(null);
                    setAiCrop(null);
                  } else {
                    setCurrentPage('home');
                  }
                }}
                style={o.auditBackPill}
              >
                <Text style={o.auditBackPillText}>
                  {auditTab === 'ai' && aiCrop
                    ? '❮ เลือกพืช'
                    : auditTab
                      ? '❮ เลือกหมวด'
                      : '❮ หน้าหลัก'}
                </Text>
              </TouchableOpacity>

              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={o.auditHeaderTitle} numberOfLines={1}>
                  ตรวจแปลง · คุณ{selectedFarmer?.name}
                </Text>
                <Text style={o.auditHeaderSub} numberOfLines={1}>
                  ID: {selectedFarmer?.id} · โทร {selectedFarmer?.login || '-'}
                </Text>
              </View>
            </View>

            <ScrollView contentContainerStyle={o.minimalScrollContent} showsVerticalScrollIndicator={false}>
              {/* รายการแนวตั้งให้เลือก 4 หมวด */}
              {!auditTab ? (
                <View style={o.verticalMenuWrapper}>
                  <View style={o.verticalMenuBanner}>
                    <Text style={o.verticalMenuBannerTitle}>เลือกหัวข้อการตรวจประเมิน</Text>
                    <Text style={o.verticalMenuBannerSub}>
                      แตะเลือก 1 รายการด้านล่างเพื่อเปิดเครื่องมือตรวจแปลง
                    </Text>
                  </View>

                  {AUDIT_MODULES.map((mod) => (
                    <TouchableOpacity
                      key={mod.key}
                      activeOpacity={0.82}
                      style={o.verticalMenuCard}
                      onPress={() => {
                        setAuditTab(mod.key);
                        if (mod.key === 'ai') setAiCrop(null);
                      }}
                    >
                      <View style={[o.verticalMenuIconBox, { backgroundColor: mod.badgeBg }]}>
                        <Text style={{ fontSize: 22 }}>{mod.icon}</Text>
                      </View>

                      <View style={{ flex: 1, marginLeft: 12 }}>
                        <Text style={o.verticalMenuTitle}>{mod.title}</Text>
                        <Text style={o.verticalMenuDesc}>{mod.subtitle}</Text>
                      </View>

                      <View style={o.verticalChevronCircle}>
                        <Text style={{ color: mod.accent, fontWeight: 'bold', fontSize: 15 }}>›</Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : (
                /* เนื้อหาของหมวดที่เลือก */
                <View style={{ gap: 12 }}>
                  <View style={o.activeModuleStrip}>
                    <Text style={o.activeModuleStripText}>
                      หมวดที่เปิดอยู่: {AUDIT_MODULES.find((m) => m.key === auditTab)?.title}
                    </Text>
                    <TouchableOpacity
                      onPress={() => {
                        setAuditTab(null);
                        setAiCrop(null);
                      }}
                    >
                      <Text style={o.changeModuleLink}>เปลี่ยนหมวด</Text>
                    </TouchableOpacity>
                  </View>

                  {auditTab === 'gap' && (
                    <View style={o.minimalCard}>
                      <Text style={o.minimalCardTitle}>📋 ตรวจภายใน (ICS) · คุณ{selectedFarmer?.name}</Text>
                      <Text style={[o.minimalCardSub, { marginBottom: 10 }]}>
                        เปิด/ปิดสวิตช์ตามผลการตรวจจริงในแปลง
                        {(() => {
                          const gap = summarizeGap(gapItems, selectedFarmer?.id);
                          return gap.inspectedAt
                            ? ` · ตรวจล่าสุด ${new Date(gap.inspectedAt).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' })} · ผ่าน ${gap.passed}/${gap.total} ข้อ`
                            : ' · ยังไม่เคยลงตรวจ';
                        })()}
                      </Text>
                      <View style={o.convBox}>
                        <Text style={o.convText}>🪪 {statusText(selectedMember)}</Text>
                        {selectedMember?.village ? <Text style={o.convNote}>หมู่บ้านของเกษตรกร: {selectedMember.village}{officerVillage ? ` · ผู้ตรวจ: ${officerVillage}` : ''}</Text> : null}
                        <Text style={o.convNote}>ผลตรวจภายในของกลุ่ม ใช้เตรียมข้อมูลส่งหน่วยรับรอง (CB) ไม่ใช่ใบรับรอง</Text>
                      </View>
                      {conflictReason !== '' && (
                        <View style={o.conflictBox}>
                          <Text style={o.conflictTitle}>⛔ ตรวจรายนี้ไม่ได้ (ตรวจข้ามหมู่บ้าน)</Text>
                          <Text style={o.conflictText}>{conflictReason}</Text>
                        </View>
                      )}
                      <Text style={o.sectionMini}>ก. ตรวจแปลง (10 ข้อ)</Text>

                      {gapItems.map((item) => (
                        <View key={item.id} style={o.checkRow}>
                          <Switch
                            value={item.checked}
                            onValueChange={() => toggleGap(item.id)}
                            trackColor={{ true: '#0284c7', false: '#cbd5e1' }}
                            activeThumbColor="#ffffff"
                            thumbColor="#ffffff"
                          />
                          <View style={{ flex: 1, marginLeft: 10 }}>
                            <Text style={{ fontSize: 12, color: '#1e293b', fontWeight: '500' }}>
                              {item.title}
                            </Text>
                            {!item.checked && item.note !== '' && (
                              <Text style={{ fontSize: 11, color: '#c2410c', marginTop: 2 }}>
                                ⚠️ {item.note}
                              </Text>
                            )}
                            <EvidenceSlot
                              spec={AUDIT_EVIDENCE[`rule-${item.id}`]}
                              photos={evidenceFor(`rule-${item.id}`)}
                              missing={evidenceMissing(`rule-${item.id}`, item.checked)}
                              onAdd={() => addEvidence(`rule-${item.id}`)}
                              onRemove={(index) => removeEvidence(`rule-${item.id}`, index)}
                            />
                          </View>
                        </View>
                      ))}

                      <Text style={o.sectionMini}>ข. ตรวจยุ้งฉางและบ้านพัก ({storagePassed}/{STORAGE_CHECKS.length})</Text>
                      {STORAGE_CHECKS.map((item) => (
                        <View key={item.id} style={o.checkRow}>
                          <Switch
                            value={!!storageFor(selectedFarmer?.id)[item.id]}
                            onValueChange={() => toggleStorage(item.id)}
                            trackColor={{ true: '#0284c7', false: '#cbd5e1' }}
                            activeThumbColor="#ffffff"
                            thumbColor="#ffffff"
                          />
                          <View style={{ flex: 1, marginLeft: 10 }}>
                            <Text style={{ fontSize: 12, color: '#1e293b', fontWeight: '500' }}>{item.title}</Text>
                            <EvidenceSlot
                              spec={AUDIT_EVIDENCE[`storage-${item.id}`]}
                              photos={evidenceFor(`storage-${item.id}`)}
                              missing={evidenceMissing(`storage-${item.id}`, !!storageFor(selectedFarmer?.id)[item.id])}
                              onAdd={() => addEvidence(`storage-${item.id}`)}
                              onRemove={(index) => removeEvidence(`storage-${item.id}`, index)}
                            />
                          </View>
                        </View>
                      ))}

                      {(() => {
                        const sum = riskSummary(riskValue);
                        return (
                          <Text style={o.sectionMini}>
                            ค. ประเมินความเสี่ยงและสิ่งแวดล้อม ({sum.assessed}/{sum.total}{sum.found ? ` · พบ ${sum.found}` : ''})
                          </Text>
                        );
                      })()}
                      <RiskAssessment
                        value={riskValue}
                        onChange={setRiskEntry}
                        evidenceFor={evidenceFor}
                        onAddPhoto={addEvidence}
                        onRemovePhoto={removeEvidence}
                        farmerReports={effectiveLogs.filter(
                          (log) => log.farmerId === selectedFarmer?.id && (log.category === 'RISK' || log.type === 'ความเสี่ยงและสิ่งแวดล้อม')
                        )}
                      />

                      <Text style={o.sectionMini}>ง. สมดุลผลผลิต (mass balance) ปีนี้</Text>
                      {balanceRows.length === 0 && <Text style={o.convNote}>ไม่มีข้อมูลผลผลิตในระบบเครือข่าย</Text>}
                      {balanceRows.map((row) => (
                        <Text key={row.crop} style={[o.balanceLine, !row.ok && { color: '#b91c1c' }]}>
                          {row.ok ? '✓' : '⚠️'} {row.crop}: ส่งเข้ากอง {row.soldKg.toLocaleString('th-TH')} กก. / ผลิตได้สูงสุด {row.maxKg.toLocaleString('th-TH')} กก.
                        </Text>
                      ))}

                      {auditIssues.length === 0 ? (
                        <TouchableOpacity style={[o.pillBtnPrimary, { marginTop: 14, paddingVertical: 12 }]} onPress={handleSubmitAudit}>
                          <Text style={o.pillBtnPrimaryText}>ผ่านครบทุกส่วน · ออกเลขล็อต & QR ➔</Text>
                        </TouchableOpacity>
                      ) : (
                        <>
                          <View style={o.issueBox}>
                            <Text style={o.issueTitle}>ยังไม่ผ่าน {auditIssues.length} รายการ · ออกเลขล็อตไม่ได้</Text>
                            {auditIssues.map((issue) => (
                              <Text key={issue} style={o.issueLine}>• {issue}</Text>
                            ))}
                          </View>
                          <TouchableOpacity
                            style={[o.saveAuditBtn, conflictReason !== '' && { opacity: 0.5 }]}
                            onPress={handleSaveAudit}
                          >
                            <Text style={o.saveAuditText}>💾 บันทึกผลการตรวจ (ยังไม่ผ่าน)</Text>
                          </TouchableOpacity>
                        </>
                      )}
                      {lastAudit && (
                        <Text style={[o.convNote, { textAlign: 'center', marginTop: 8 }]}>
                          บันทึกล่าสุด {new Date(lastAudit.at).toLocaleString('th-TH', { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' })}
                          {' · '}
                          {lastAudit.result === 'pass' ? `ผ่าน · ล็อต ${lastAudit.lotId}` : `ยังไม่ผ่าน ${(lastAudit.issues || []).length} รายการ`}
                          {lastAudit.officerName ? ` · โดย ${lastAudit.officerName}` : ''}
                        </Text>
                      )}

                      {lotId !== '' && (() => {
                        const baseUrl =
                          Platform.OS === 'web' && typeof window !== 'undefined'
                            ? window.location.origin
                            : FALLBACK_WEB_URL;
                        const passedCount = gapItems.filter((i) => i.checked).length;
                        const farmerLogsCount = effectiveLogs.filter(
                          (l) => l.farmerId === selectedFarmer?.id
                        ).length;

                        const commonQuery = new URLSearchParams({
                          lot: lotId,
                          farmer: selectedFarmer?.name || 'ป้าเทสเตอร์',
                          farmerId: selectedFarmer?.id || 'FRM-TESTER-01',
                          passed: String(passedCount),
                          total: String(gapItems.length),
                          days: String(farmerLogsCount || 10),
                          status: selectedMember?.status || '',
                          member: selectedMember?.memberCode || '',
                        }).toString();

                        const certUrl = `${baseUrl}/api/trace?mode=cert&${commonQuery}`;
                        const logsUrl = `${baseUrl}/api/trace?mode=logs&${commonQuery}`;

                        const openTraceUrl = (url) => {
                          if (Platform.OS === 'web') {
                            window.open(url, '_blank');
                          } else {
                            Linking.openURL(url);
                          }
                        };

                        return (
                          <View style={{ marginTop: 14, gap: 12 }}>
                            <View style={o.qrBox}>
                              <Text style={{ fontWeight: 'bold', color: '#0369a1', fontSize: 13 }}>
                                🌿 QR 1: ผลตรวจภายใน (ICS)
                              </Text>
                              <Text style={{ fontSize: 11, fontWeight: '700', color: selectedMember?.status === 'O' ? '#15803d' : '#b45309', marginTop: 2 }}>
                                {selectedMember?.status === 'O' ? '🌿 ติดป้ายอินทรีย์ได้ (สถานะ O)' : '⏳ ห้ามติดป้ายอินทรีย์ · ระยะปรับเปลี่ยน/ทั่วไป'}
                              </Text>
                              <Text style={{ fontSize: 11, color: '#475569', marginTop: 2, marginBottom: 8 }}>
                                Lot ID: {lotId} · คุณ{selectedFarmer?.name}
                              </Text>
                              <Image
                                source={{
                                  uri: `https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(certUrl)}`,
                                }}
                                style={{ width: 140, height: 140, borderRadius: 10, backgroundColor: '#fff' }}
                              />
                              <Text style={{ fontSize: 10.5, color: '#9a3412', marginTop: 8, textAlign: 'center' }}>
                                ผลตรวจภายในของกลุ่ม ไม่ใช่ใบรับรองเกษตรอินทรีย์ · ใบรับรองออกโดยหน่วยรับรอง (CB)
                              </Text>
                              <TouchableOpacity
                                style={[o.pillBtnOutline, { marginTop: 10, width: '100%' }]}
                                onPress={() => openTraceUrl(certUrl)}
                              >
                                <Text style={o.pillBtnOutlineText}>👁️ เปิดดูหน้าผลการตรวจ ↗</Text>
                              </TouchableOpacity>
                            </View>

                            <View style={[o.qrBox, { backgroundColor: '#f0f9ff', borderColor: '#bae6fd' }]}>
                              <Text style={{ fontWeight: 'bold', color: '#0369a1', fontSize: 13 }}>
                                📅 QR 2: ติดตามบันทึกประจำวันย้อนหลัง
                              </Text>
                              <Text style={{ fontSize: 11, color: '#475569', marginTop: 2, marginBottom: 8 }}>
                                สแกนเพื่อเลื่อนดูรายการบันทึก {farmerLogsCount || 10} วันย้อนหลัง
                              </Text>
                              <Image
                                source={{
                                  uri: `https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(logsUrl)}`,
                                }}
                                style={{ width: 140, height: 140, borderRadius: 10, backgroundColor: '#fff' }}
                              />
                              <TouchableOpacity
                                style={[o.pillBtnOutline, { marginTop: 10, width: '100%', borderColor: '#7dd3fc' }]}
                                onPress={() => openTraceUrl(logsUrl)}
                              >
                                <Text style={[o.pillBtnOutlineText, { color: '#0369a1' }]}>
                                  👁️ เปิดดูหน้าประวัติย้อนหลัง ↗
                                </Text>
                              </TouchableOpacity>
                            </View>
                          </View>
                        );
                      })()}
                    </View>
                  )}

                  {auditTab === 'gis' && (
                    <View style={o.minimalCard}>
                      <Text style={o.minimalCardTitle}>🗺️ ปักหมุด GIS & GPS Polygon</Text>
                      <Text style={[o.minimalCardSub, { marginBottom: 10 }]}>
                        แตะบนแผนที่เพื่อปักหมุดและวาดขอบเขตแปลงเกษตรกร
                      </Text>

                      <View style={{ height: 340, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: '#e0f2fe' }}>
                        {Platform.OS === 'web' ? (
                          <div style={{ height: '100%', width: '100%' }}>
                            <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
                            <MapContainer center={[15.118624, 104.322015]} zoom={16} style={{ height: '100%', width: '100%' }}>
                              <TileLayer
                                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                              />
                              <MapClickHandler />

                              {polygonPoints.map((point, index) => (
                                <MarkerWeb
                                  key={index}
                                  position={[point.latitude, point.longitude]}
                                  icon={MarkerWebIcon}
                                />
                              ))}

                              {polygonPoints.length >= 3 && (
                                <PolygonWeb
                                  positions={polygonPoints.map((p) => [p.latitude, p.longitude])}
                                  pathOptions={{ fillColor: 'rgba(2, 132, 199, 0.35)', color: '#0369a1', weight: 3 }}
                                />
                              )}
                            </MapContainer>
                          </div>
                        ) : (
                          <MapView
                            style={{ flex: 1 }}
                            initialRegion={{
                              latitude: 15.118624,
                              longitude: 104.322015,
                              latitudeDelta: 0.005,
                              longitudeDelta: 0.005,
                            }}
                            mapType="satellite"
                            onPress={handleMapPress}
                          >
                            {polygonPoints.map((point, index) => (
                              <Marker key={index} coordinate={point} pinColor="red" />
                            ))}

                            {polygonPoints.length >= 3 && (
                              <Polygon
                                coordinates={polygonPoints}
                                fillColor="rgba(2, 132, 199, 0.35)"
                                strokeColor="#0369a1"
                                strokeWidth={3}
                              />
                            )}
                          </MapView>
                        )}
                      </View>

                      <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                        <TouchableOpacity
                          onPress={clearPolygon}
                          style={[o.pillBtnDangerSoft, { flex: 1 }]}
                        >
                          <Text style={o.pillBtnDangerSoftText}>ลบวาดใหม่</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          onPress={() => alert(`บันทึกพิกัดทั้งหมด ${polygonPoints.length} จุดสำเร็จ!`)}
                          style={[o.pillBtnPrimary, { flex: 1 }]}
                        >
                          <Text style={o.pillBtnPrimaryText}>บันทึกพื้นที่แปลง</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}

                  {auditTab === 'ai' && (
                    !aiCrop ? (
                      /* 🟢 ขั้นตอนเลือกชนิดพืช (ข้าว / ถั่วเหลือง) */
                      <View style={o.verticalMenuWrapper}>
                        <View style={o.verticalMenuBanner}>
                          <Text style={o.verticalMenuBannerTitle}>เลือกชนิดพืชที่ต้องการสแกนด้วย AI</Text>
                          <Text style={o.verticalMenuBannerSub}>
                            แตะเลือกโมเดลพืชด้านล่างเพื่อเข้าสู่หน้าสแกนโรค
                          </Text>
                        </View>

                        <TouchableOpacity
                          activeOpacity={0.82}
                          style={o.verticalMenuCard}
                          onPress={() => setAiCrop('rice')}
                        >
                          <View style={[o.verticalMenuIconBox, { backgroundColor: '#e0f2fe' }]}>
                            <Text style={{ fontSize: 24 }}>🌾</Text>
                          </View>
                          <View style={{ flex: 1, marginLeft: 12 }}>
                            <Text style={o.verticalMenuTitle}>โมเดลตรวจโรคใบข้าว (Rice AI)</Text>
                            <Text style={o.verticalMenuDesc}>
                              วิเคราะห์ 4 โรคข้าวหลัก + ใบปกติ + ประเมินสีใบแนะนำปุ๋ย (DGCI)
                            </Text>
                          </View>
                          <View style={o.verticalChevronCircle}>
                            <Text style={{ color: '#0369a1', fontWeight: 'bold', fontSize: 15 }}>›</Text>
                          </View>
                        </TouchableOpacity>

                        <TouchableOpacity
                          activeOpacity={0.82}
                          style={o.verticalMenuCard}
                          onPress={() => setAiCrop('soybean')}
                        >
                          <View style={[o.verticalMenuIconBox, { backgroundColor: '#fef3c7' }]}>
                            <Text style={{ fontSize: 24 }}>🫘</Text>
                          </View>
                          <View style={{ flex: 1, marginLeft: 12 }}>
                            <Text style={o.verticalMenuTitle}>โมเดลตรวจโรคใบถั่วเหลือง (Soybean AI)</Text>
                            <Text style={o.verticalMenuDesc}>
                              วิเคราะห์โรคราสนิม ใบจุดตากบ ใบไหม้แบคทีเรีย และขาดโพแทสเซียม
                            </Text>
                          </View>
                          <View style={o.verticalChevronCircle}>
                            <Text style={{ color: '#b45309', fontWeight: 'bold', fontSize: 15 }}>›</Text>
                          </View>
                        </TouchableOpacity>
                      </View>
                    ) : (
                      /* 🟢 หน้าสแกน AI ของพืชที่เลือก */
                      <View style={o.minimalCard}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                          <Text style={o.minimalCardTitle}>
                            {aiCrop === 'soybean'
                              ? '🫘 สแกนโรคใบถั่วเหลือง (Soybean AI)'
                              : '🌾 สแกนโรคใบข้าว (Rice AI)'}
                          </Text>
                          <TouchableOpacity onPress={() => setAiCrop(null)}>
                            <Text style={o.changeModuleLink}>เปลี่ยนพืช</Text>
                          </TouchableOpacity>
                        </View>
                        <Text style={[o.minimalCardSub, { marginBottom: 10 }]}>
                          {aiCrop === 'soybean'
                            ? 'เลือกรูปใบถั่วเหลืองเพื่อวิเคราะห์โรคและเก็บประวัติ'
                            : 'เลือกรูปใบข้าวเพื่อวิเคราะห์โรคและประเมินสีใบ'}
                        </Text>

                        <View style={o.scannerBox}>
                          <Text style={{ fontSize: 32, marginBottom: 6 }}>📷</Text>
                          <Text style={{ fontSize: 13, fontWeight: 'bold', color: '#075985' }}>
                            {aiCrop === 'soybean'
                              ? 'ถ่ายหรือเลือกรูปภาพใบถั่วเหลือง'
                              : 'ถ่ายหรือเลือกรูปภาพใบข้าวในแปลง'}
                          </Text>

                          <TouchableOpacity
                            style={[o.pillBtnPrimary, { marginTop: 12, paddingHorizontal: 20, opacity: aiLoading ? 0.7 : 1 }]}
                            onPress={handleScanAI}
                            disabled={aiLoading}
                          >
                            <Text style={o.pillBtnPrimaryText}>
                              {aiLoading ? 'กำลังวิเคราะห์ด้วย AI...' : 'เริ่มวิเคราะห์ด้วย AI'}
                            </Text>
                          </TouchableOpacity>
                        </View>

                        {(aiHistory[selectedFarmer?.id] || [])
                          .filter((item) => (item.crop || 'rice') === aiCrop)
                          .map((item) => (
                            <View key={item.id} style={[o.aiResultBox, { marginTop: 12 }]}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
                                <Image source={{ uri: item.image }} style={{ width: 56, height: 56, borderRadius: 10, marginRight: 10 }} />
                                <View>
                                  <Text style={{ fontSize: 10, color: '#64748b' }}>
                                    {item.crop === 'soybean' ? '🫘 โมเดลถั่วเหลือง' : '🌾 โมเดลข้าว'} · เวลาที่สแกน
                                  </Text>
                                  <Text style={{ fontSize: 12, fontWeight: 'bold', color: '#1e293b' }}>{item.timestamp}</Text>
                                </View>
                              </View>

                              <Text style={{ fontSize: 12, fontWeight: 'bold', color: '#0369a1' }}>
                                ✓ ผลการวิเคราะห์ AI (ความมั่นใจ {item.result.accuracy})
                              </Text>
                              <Text style={{ fontSize: 13, fontWeight: 'bold', color: '#b91c1c', marginTop: 4 }}>
                                ตรวจพบ: {item.result.disease}
                              </Text>
                              <Text style={{ fontSize: 12, color: '#334155', marginTop: 3 }}>
                                คำแนะนำ: {item.result.advice}
                              </Text>
                            </View>
                          ))}

                        {/* หมายเหตุตัวเล็กแบบไม่เด่น */}
                        <Text
                          style={{
                            fontSize: 10,
                            color: '#94a3b8',
                            textAlign: 'center',
                            marginTop: 12,
                            lineHeight: 15,
                          }}
                        >
                          * หมายเหตุ: ผลการวิเคราะห์โรคและธาตุอาหารเป็นเพียงการประเมินเบื้องต้นจากภาพถ่ายเท่านั้น โปรดตรวจสอบอาการในแปลงจริงอย่างละเอียดอีกครั้ง
                        </Text>
                      </View>
                    )
                  )}

                  {auditTab === 'sensor' && (
                    <View style={o.minimalCard}>
                      <Text style={o.minimalCardTitle}>📡 IoT & สภาพอากาศเรียลไทม์</Text>
                      <Text style={[o.minimalCardSub, { marginBottom: 10 }]}>
                        อุณหภูมิ แสงแดด และฝนดึงจาก Open-Meteo ตามพิกัดแปลง
                      </Text>

                      <View style={o.sensorPanelGreen}>

                        <Gradient colors={GRADIENTS.officer} />
                        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
                          <View style={o.sensorMetricMinimal}>
                            <Text style={o.sensorMetricLabel}>ความชื้นดิน</Text>
                            <Text style={[o.sensorMetricVal, { color: '#bae6fd' }]}>{sensorData.moisture} %</Text>
                          </View>
                          <View style={o.sensorMetricMinimal}>
                            <Text style={o.sensorMetricLabel}>อุณหภูมิ</Text>
                            <Text style={[o.sensorMetricVal, { color: '#fde68a' }]}>{sensorData.temp} °C</Text>
                          </View>
                        </View>

                        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 12 }}>
                          <View style={o.sensorMetricMinimal}>
                            <Text style={o.sensorMetricLabel}>แสงแดด</Text>
                            <Text style={[o.sensorMetricVal, { color: '#bae6fd' }]}>{sensorData.sunlight} lux</Text>
                          </View>
                          <View style={o.sensorMetricMinimal}>
                            <Text style={o.sensorMetricLabel}>ปริมาณน้ำฝน</Text>
                            <Text style={[o.sensorMetricVal, { color: '#ddd6fe' }]}>{sensorData.rain} mm</Text>
                          </View>
                        </View>

                        <TouchableOpacity
                          style={[o.pillBtnLightOnGreen, { opacity: sensorLoading ? 0.7 : 1 }]}
                          onPress={handleConnectBluetooth}
                          disabled={sensorLoading}
                        >
                          <Text style={o.pillBtnLightOnGreenText}>
                            {sensorLoading ? '⏳ กำลังดึงข้อมูลอากาศจริง...' : '🌐 ดึงข้อมูลอากาศจริง & เซนเซอร์'}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}
                </View>
              )}
            </ScrollView>
          </View>
        )}

        <Modal
          visible={Boolean(followUpFarmer)}
          animationType="slide"
          transparent
          onRequestClose={closeFollowUpForm}
        >
          <View style={o.modalOverlay}>
            <View style={[o.modalCard, { maxHeight: '85%' }]}>
              <Text style={[o.modalTitle, { fontSize: 16 }]}>
                {editingFollowUp ? 'แก้ไข/เลื่อนนัดติดตาม' : 'เพิ่มนัดติดตามกิจกรรม'}
              </Text>
              <Text style={[o.minimalCardSub, { marginTop: 4, marginBottom: 12 }]}>
                เกษตรกร: คุณ{followUpFarmer?.name}
              </Text>

              <Text style={{ color: '#334155', fontSize: 11, fontWeight: 'bold', marginBottom: 5 }}>
                กิจกรรมที่คาดว่าจะติดตาม
              </Text>
              <TextInput
                value={followUpTitle}
                onChangeText={setFollowUpTitle}
                placeholder="เช่น ตรวจแปลงหลังใส่ปุ๋ย"
                maxLength={120}
                style={{ borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 9, paddingHorizontal: 10, paddingVertical: 9, marginBottom: 12, color: '#0f172a' }}
              />

              <Text style={{ color: '#334155', fontSize: 11, fontWeight: 'bold', marginBottom: 5 }}>
                วันครบกำหนด (วัน/เดือน/ปี พ.ศ.)
              </Text>
              <TextInput
                value={followUpDueDate}
                onChangeText={setFollowUpDueDate}
                placeholder="เช่น 22/12/2569"
                style={{ borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 9, paddingHorizontal: 10, paddingVertical: 9, marginBottom: 12, color: '#0f172a' }}
              />

              <Text style={{ color: '#334155', fontSize: 11, fontWeight: 'bold', marginBottom: 5 }}>
                หมายเหตุ (ไม่บังคับ)
              </Text>
              <TextInput
                value={followUpNote}
                onChangeText={setFollowUpNote}
                placeholder="รายละเอียดเพิ่มเติม"
                multiline
                maxLength={500}
                style={{ minHeight: 70, borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 9, paddingHorizontal: 10, paddingVertical: 9, marginBottom: 14, color: '#0f172a', textAlignVertical: 'top' }}
              />

              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity
                  disabled={savingFollowUp}
                  onPress={closeFollowUpForm}
                  style={[o.pillBtnOutline, { flex: 1, opacity: savingFollowUp ? 0.6 : 1 }]}
                >
                  <Text style={o.pillBtnOutlineText}>ยกเลิก</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  disabled={savingFollowUp}
                  onPress={handleSaveFollowUp}
                  style={[o.pillBtnPrimary, { flex: 1, opacity: savingFollowUp ? 0.6 : 1 }]}
                >
                  <Text style={o.pillBtnPrimaryText}>
                    {savingFollowUp ? 'กำลังบันทึก...' : 'บันทึกนัด'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

        {/* MODAL: ศูนย์จัดการข้อมูล */}
        <Modal visible={showManageModal} animationType="slide" transparent>
          <View style={o.modalOverlay}>
            <View style={[o.modalCard, { maxHeight: '80%', padding: 0, overflow: 'hidden' }]}>
              <View style={{ backgroundColor: '#f0f9ff', padding: 15, borderBottomWidth: 1, borderBottomColor: '#e0f2fe' }}>
                <Text style={[o.modalTitle, { fontSize: 14, color: '#075985' }]}>⚙️ จัดการข้อมูล (เลือกลบหรือแก้ไขประจำวัน)</Text>
              </View>

              <ScrollView style={{ padding: 10 }}>
                {logs && logs.length > 0 ? logs.map((log) => {
                  const logOwner = farmersList.find((u) => u.id === log.farmerId);
                  const ownerName = logOwner ? logOwner.name : log.farmerId;
                  return (
                    <View key={log.id} style={{ backgroundColor: '#ffffff', padding: 12, marginBottom: 8, borderRadius: 12, borderWidth: 1, borderColor: '#e2e8f0', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <View style={{ flex: 1, paddingRight: 8 }}>
                        <Text style={{ fontWeight: 'bold', fontSize: 12, color: '#0f172a' }} numberOfLines={1}>
                          คุณ{ownerName} (ID: {log.farmerId})
                        </Text>
                        <Text style={{ fontSize: 11, color: '#475569', marginTop: 2 }} numberOfLines={1}>
                          ประเภท: {log.type} {log.activity ? `(${log.activity})` : ''}
                        </Text>
                        <Text style={{ fontSize: 10, color: '#94a3b8', marginTop: 2 }}>
                          เวลา: {new Date(log.time).toLocaleString('th-TH')}
                        </Text>
                      </View>
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        <TouchableOpacity
                          style={{ backgroundColor: '#e0f2fe', paddingVertical: 6, paddingHorizontal: 10, borderRadius: 8 }}
                          onPress={() => handleOpenEditLog(log)}
                        >
                          <Text style={{ fontSize: 12, color: '#0369a1', fontWeight: 'bold' }}>✏️ แก้ไข</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={{ backgroundColor: '#fee2e2', paddingVertical: 6, paddingHorizontal: 10, borderRadius: 8 }}
                          onPress={() => confirmDeleteLog(log.id)}
                        >
                          <Text style={{ fontSize: 12, color: '#b91c1c', fontWeight: 'bold' }}>🗑️ ลบ</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                }) : (
                  <Text style={{ textAlign: 'center', marginVertical: 20, color: '#94a3b8' }}>ยังไม่มีประวัติการบันทึกข้อมูล</Text>
                )}
              </ScrollView>

              <TouchableOpacity style={{ backgroundColor: '#0369a1', padding: 14, alignItems: 'center' }} onPress={() => setShowManageModal(false)}>
                <Text style={{ color: '#fff', fontWeight: 'bold' }}>ปิดหน้าต่าง</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* MODAL: ดูรายละเอียดและเลือกลบกิจกรรมย่อย */}
        <Modal visible={showReportModal} animationType="fade" transparent>
          <View style={o.modalOverlay}>
            <View style={[o.modalCard, { maxHeight: '85%' }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <Text style={[o.modalTitle, { fontSize: 16 }]}>📄 รายละเอียดบันทึกกิจกรรม</Text>

                {selectedLog?.activityLog && (
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    <TouchableOpacity
                      style={{ backgroundColor: '#e0f2fe', paddingVertical: 4, paddingHorizontal: 8, borderRadius: 6 }}
                      onPress={() => handleOpenEditLog(selectedLog.activityLog)}
                    >
                      <Text style={{ fontSize: 11, color: '#0369a1', fontWeight: 'bold' }}>✏️ แก้ไข</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={{ backgroundColor: '#fee2e2', paddingVertical: 4, paddingHorizontal: 8, borderRadius: 6 }}
                      onPress={() => {
                        setShowReportModal(false);
                        confirmDeleteLog(selectedLog.activityLog.id);
                      }}
                    >
                      <Text style={{ fontSize: 11, color: '#b91c1c', fontWeight: 'bold' }}>🗑️ ลบทั้งหมด</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>

              <ScrollView style={{ marginTop: 4, width: '100%' }} showsVerticalScrollIndicator={false}>
                {selectedLog && (
                  <View style={{ backgroundColor: '#f8fafc', borderRadius: 12, padding: 12, borderWidth: 1, borderColor: '#e2e8f0' }}>
                    {selectedLog.isCombinedView ? (
                      <>
                        <Text style={{ fontSize: 13, fontWeight: 'bold', color: '#0f172a', marginBottom: 2 }}>
                          👤 เกษตรกร: คุณ{selectedLog.farmerName}
                        </Text>
                        <Text style={{ fontSize: 11, color: '#64748b', marginBottom: 12 }}>
                          🕒 เวลาอัปเดตล่าสุด: {new Date(selectedLog.time).toLocaleString('th-TH')}
                        </Text>

                        {selectedLog.activityLog ? (
                          <>
                            <Text style={{ fontSize: 12, fontWeight: 'bold', color: '#0369a1', marginTop: 6, backgroundColor: '#e0f2fe', padding: 4, borderRadius: 4 }}>ข้อมูลกิจกรรม</Text>
                            {renderReportRow('วันที่ปฏิบัติงาน', selectedLog.activityLog.date, () => confirmDeleteActivityField(selectedLog.activityLog.id, 'date', 'วันที่ปฏิบัติงาน'))}
                            {renderReportRow('แปลงที่ทำ', selectedLog.activityLog.plot, () => confirmDeleteActivityField(selectedLog.activityLog.id, 'plot', 'แปลงที่ทำ'))}
                            {renderReportRow('กิจกรรมหลัก', selectedLog.activityLog.activity, () => confirmDeleteActivityField(selectedLog.activityLog.id, 'activity', 'กิจกรรมหลัก'))}
                            {renderReportRow('รายละเอียดกิจกรรม', selectedLog.activityLog.activityNote, () => confirmDeleteActivityField(selectedLog.activityLog.id, 'activityNote', 'รายละเอียดกิจกรรม'))}

                            <Text style={{ fontSize: 12, fontWeight: 'bold', color: '#0369a1', marginTop: 10, backgroundColor: '#e0f2fe', padding: 4, borderRadius: 4 }}>ปัจจัยที่ใช้ & แหล่งน้ำ</Text>
                            {renderReportRow('ปุ๋ย/ปัจจัยที่ใช้', selectedLog.activityLog.input?.notDone ? 'ไม่ได้ทำ' : selectedLog.activityLog.input?.type ? `${selectedLog.activityLog.input.type} (${selectedLog.activityLog.input.quantity})` : null, () => confirmDeleteActivityField(selectedLog.activityLog.id, 'input', 'ปุ๋ย/ปัจจัยที่ใช้'))}
                            {renderReportRow('น้ำหมัก/สารทำเอง', selectedLog.activityLog.selfMade?.notDone ? 'ไม่ได้ทำ' : selectedLog.activityLog.selfMade?.formula, () => confirmDeleteActivityField(selectedLog.activityLog.id, 'selfMade', 'น้ำหมัก/สารทำเอง'))}
                            {renderReportRow('แหล่งน้ำ', selectedLog.activityLog.water?.notDone ? 'ไม่ได้ทำ' : selectedLog.activityLog.water?.source, () => confirmDeleteActivityField(selectedLog.activityLog.id, 'water', 'แหล่งน้ำ'))}

                            <Text style={{ fontSize: 12, fontWeight: 'bold', color: '#0369a1', marginTop: 10, backgroundColor: '#e0f2fe', padding: 4, borderRadius: 4 }}>แรงงาน</Text>
                            {renderReportRow('ประเภทแรงงาน', selectedLog.activityLog.workerNotDone ? 'ไม่ได้ทำ' : selectedLog.activityLog.worker, () => confirmDeleteActivityField(selectedLog.activityLog.id, 'worker', 'ประเภทแรงงาน'))}
                            {renderReportRow('เครื่องจักร', selectedLog.activityLog.workerNotDone ? null : selectedLog.activityLog.machinery)}
                            {renderReportRow('เลขที่ใบเสร็จ', selectedLog.activityLog.input?.notDone ? null : selectedLog.activityLog.input?.receiptNo)}
                            <Text style={{ fontSize: 12, fontWeight: 'bold', color: '#0369a1', marginTop: 10, backgroundColor: '#e0f2fe', padding: 4, borderRadius: 4 }}>กิจกรรมเพิ่มเติม</Text>
                            {renderReportRow('กิจกรรมเพิ่มเติม', selectedLog.activityLog.additionalActivity, () => confirmDeleteActivityField(selectedLog.activityLog.id, 'additionalActivity', 'กิจกรรมเพิ่มเติม'))}
                          </>
                        ) : (
                          <Text style={{ fontSize: 12, color: '#94a3b8', fontStyle: 'italic', marginVertical: 8 }}>ยังไม่มีบันทึกกิจกรรมประจำวัน</Text>
                        )}

                        <Text style={{ fontSize: 12, fontWeight: 'bold', color: '#075985', marginTop: 12, backgroundColor: '#e0f2fe', padding: 4, borderRadius: 4 }}>ข้อมูลความชื้น (IoT / Manual)</Text>
                        {selectedLog.moistureLog ? (
                          renderReportRow('ค่าความชื้นที่วัดได้', `${selectedLog.moistureLog.moisture} %`, () => confirmDeleteActivityField(selectedLog.moistureLog.id, 'moisture', 'ค่าความชื้น'))
                        ) : selectedLog.activityLog && selectedLog.activityLog.moisture !== undefined ? (
                          renderReportRow('ค่าความชื้นที่ระบุ', `${selectedLog.activityLog.moisture} %`, () => confirmDeleteActivityField(selectedLog.activityLog.id, 'moisture', 'ค่าความชื้น'))
                        ) : (
                          renderReportRow('ค่าความชื้นที่วัดได้', null)
                        )}
                      </>
                    ) : (
                      <>
                        <Text style={{ fontSize: 13, fontWeight: 'bold', color: '#0f172a', marginBottom: 6 }}>
                          📌 ประเภท: {selectedLog.type}
                        </Text>
                        <Text style={{ fontSize: 11, color: '#64748b', marginBottom: 12 }}>
                          🕒 เวลาที่บันทึก: {new Date(selectedLog.time).toLocaleString('th-TH')}
                        </Text>

                        {selectedLog.type === 'บันทึกกิจกรรมประจำวัน' || selectedLog.type === 'เจ้าหน้าที่ลงบันทึกแทน' ? (
                          <>
                            <Text style={{ fontSize: 12, fontWeight: 'bold', color: '#0369a1', marginTop: 10, backgroundColor: '#e0f2fe', padding: 4, borderRadius: 4 }}>ข้อมูลกิจกรรม</Text>
                            {renderReportRow('วันที่ปฏิบัติงาน', selectedLog.date, () => confirmDeleteActivityField(selectedLog.id, 'date', 'วันที่ปฏิบัติงาน'))}
                            {renderReportRow('แปลงที่ทำ', selectedLog.plot, () => confirmDeleteActivityField(selectedLog.id, 'plot', 'แปลงที่ทำ'))}
                            {renderReportRow('กิจกรรมหลัก', selectedLog.activity, () => confirmDeleteActivityField(selectedLog.id, 'activity', 'กิจกรรมหลัก'))}
                            {renderReportRow('รายละเอียดกิจกรรม', selectedLog.activityNote, () => confirmDeleteActivityField(selectedLog.id, 'activityNote', 'รายละเอียดกิจกรรม'))}

                            <Text style={{ fontSize: 12, fontWeight: 'bold', color: '#0369a1', marginTop: 10, backgroundColor: '#e0f2fe', padding: 4, borderRadius: 4 }}>ปัจจัยที่ใช้ & แหล่งน้ำ</Text>
                            {renderReportRow('ปุ๋ย/ปัจจัยที่ใช้', selectedLog.input?.notDone ? 'ไม่ได้ทำ' : selectedLog.input?.type ? `${selectedLog.input.type} (${selectedLog.input.quantity})` : null, () => confirmDeleteActivityField(selectedLog.id, 'input', 'ปุ๋ย/ปัจจัยที่ใช้'))}
                            {renderReportRow('น้ำหมัก/สารทำเอง', selectedLog.selfMade?.notDone ? 'ไม่ได้ทำ' : selectedLog.selfMade?.formula, () => confirmDeleteActivityField(selectedLog.id, 'selfMade', 'น้ำหมัก/สารทำเอง'))}
                            {renderReportRow('แหล่งน้ำ', selectedLog.water?.notDone ? 'ไม่ได้ทำ' : selectedLog.water?.source, () => confirmDeleteActivityField(selectedLog.id, 'water', 'แหล่งน้ำ'))}

                            <Text style={{ fontSize: 12, fontWeight: 'bold', color: '#0369a1', marginTop: 10, backgroundColor: '#e0f2fe', padding: 4, borderRadius: 4 }}>แรงงาน</Text>
                            {renderReportRow('ประเภทแรงงาน', selectedLog.workerNotDone ? 'ไม่ได้ทำ' : selectedLog.worker, () => confirmDeleteActivityField(selectedLog.id, 'worker', 'ประเภทแรงงาน'))}
                            {renderReportRow('เครื่องจักร', selectedLog.workerNotDone ? null : selectedLog.machinery)}
                            {renderReportRow('เลขที่ใบเสร็จ', selectedLog.input?.notDone ? null : selectedLog.input?.receiptNo)}
                            <Text style={{ fontSize: 12, fontWeight: 'bold', color: '#0369a1', marginTop: 10, backgroundColor: '#e0f2fe', padding: 4, borderRadius: 4 }}>กิจกรรมเพิ่มเติม</Text>
                            {renderReportRow('กิจกรรมเพิ่มเติม', selectedLog.additionalActivity, () => confirmDeleteActivityField(selectedLog.id, 'additionalActivity', 'กิจกรรมเพิ่มเติม'))}

                            {selectedLog.moisture !== undefined && (
                              <>
                                <Text style={{ fontSize: 12, fontWeight: 'bold', color: '#075985', marginTop: 10, backgroundColor: '#e0f2fe', padding: 4, borderRadius: 4 }}>ข้อมูลความชื้น</Text>
                                {renderReportRow('ความชื้นที่ระบุ', `${selectedLog.moisture} %`, () => confirmDeleteActivityField(selectedLog.id, 'moisture', 'ความชื้น'))}
                              </>
                            )}
                          </>
                        ) : selectedLog.type === 'วัดความชื้น' ? (
                          renderReportRow('ค่าความชื้นที่วัดได้', selectedLog.moisture ? `${selectedLog.moisture} %` : null, () => confirmDeleteActivityField(selectedLog.id, 'moisture', 'ค่าความชื้น'))
                        ) : (
                          <>
                            {renderReportRow('รายละเอียดเพิ่มเติม', selectedLog.summary, () => confirmDeleteActivityField(selectedLog.id, 'summary', 'รายละเอียด'))}
                            {renderReportRow('ความชื้น (ถ้ามี)', selectedLog.moisture ? `${selectedLog.moisture} %` : null, () => confirmDeleteActivityField(selectedLog.id, 'moisture', 'ความชื้น'))}
                          </>
                        )}
                      </>
                    )}
                  </View>
                )}
              </ScrollView>

              <TouchableOpacity
                style={[o.pillBtnPrimary, { width: '100%', marginTop: 14, paddingVertical: 12 }]}
                onPress={() => setShowReportModal(false)}
              >
                <Text style={o.pillBtnPrimaryText}>ปิดหน้าต่าง</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* MODAL: ข้อมูลหมุดแปลงบนแผนที่ */}
        <Modal
          visible={Boolean(selectedMapFarmer)}
          animationType="fade"
          transparent
          onRequestClose={() => setSelectedMapFarmer(null)}
        >
          <View style={o.modalOverlay}>
            <View style={[o.modalCard, { maxWidth: 480, maxHeight: '85%' }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={o.modalTitle}>📍 ข้อมูลแปลงเกษตรกร</Text>
                <TouchableOpacity onPress={() => setSelectedMapFarmer(null)}>
                  <Text style={{ color: '#64748b', fontSize: 20, fontWeight: 'bold' }}>×</Text>
                </TouchableOpacity>
              </View>

              {selectedMapFarmer && (
                <ScrollView style={{ marginTop: 10 }}>
                  <Text style={{ fontSize: 14, fontWeight: 'bold', color: '#0369a1' }}>
                    คุณ{selectedMapFarmer.name}
                  </Text>
                  {selectedMapFarmer.isSample ? (
                    <Text style={o.queueDesc}>รายการตัวอย่าง — ไม่ใช่ข้อมูลเกษตรกรจริง</Text>
                  ) : (
                    <>
                      <Text style={o.queueDesc}>รหัสเกษตรกร: {selectedMapFarmer.id}</Text>
                      <Text style={o.queueDesc}>เบอร์โทรศัพท์: {selectedMapFarmer.login || '-'}</Text>
                      <Text style={o.queueDesc}>
                        อายุ: {selectedMapFarmer.age ?? '-'} ปี (เกิด {selectedMapFarmer.dob || '-'})
                      </Text>
                    </>
                  )}

                  {selectedMapLocation &&
                  hasValidGpsCoordinates(selectedMapLocation.lat, selectedMapLocation.lng) ? (
                    <View style={o.mapDetailBox}>
                      <Text style={o.mapDetailText}>
                        พิกัด: {selectedMapLocation.lat.toFixed(6)}, {selectedMapLocation.lng.toFixed(6)}
                      </Text>
                      {selectedMapFarmer.isSample && (
                        <Text style={o.mapDetailText}>พิกัดสมมติสำหรับทดสอบ ไม่ใช่ตำแหน่ง GPS จริง</Text>
                      )}
                      {Number.isFinite(selectedMapLocation.accuracy) && (
                        <Text style={o.mapDetailText}>ความคลาดเคลื่อน GPS: ±{Math.round(selectedMapLocation.accuracy)} เมตร</Text>
                      )}
                      {selectedMapLocation.plot ? (
                        <Text style={o.mapDetailText}>แปลง: {selectedMapLocation.plot}</Text>
                      ) : null}
                      {selectedMapLocation.capturedAt ? (
                        <Text style={o.mapDetailText}>
                          ถ่ายภาพเมื่อ: {new Date(selectedMapLocation.capturedAt).toLocaleString('th-TH')}
                        </Text>
                      ) : null}
                    </View>
                  ) : (
                    <Text style={o.mapNoLocationText}>
                      ยังไม่มีพิกัดแปลง กรุณาบันทึกรูปถ่ายแปลงขณะเปิด GPS
                    </Text>
                  )}

                  <View style={o.mapDetailBox}>
                    <Text style={o.mapDetailText}>
                      สถานะลงพื้นที่{selectedMapFarmer.isSample ? ' (ข้อมูลตัวอย่าง)' : ''}:{' '}
                      {selectedVisit?.visitedAt ? 'ลงพื้นที่แล้ว' : 'ยังไม่ได้ลงพื้นที่'}
                    </Text>
                    {selectedVisit?.visitedAt ? (
                      <>
                        <Text style={o.mapDetailText}>
                          วันที่: {new Date(selectedVisit.visitedAt).toLocaleString('th-TH')}
                        </Text>
                        <Text style={o.mapDetailText}>เจ้าหน้าที่: {selectedVisit.visitedBy || 'เจ้าหน้าที่'}</Text>
                      </>
                    ) : null}
                  </View>
                </ScrollView>
              )}

              <TouchableOpacity
                style={[
                  o.pillBtnPrimary,
                  { marginTop: 12, paddingVertical: 12, opacity: savingVisit ? 0.6 : 1 },
                ]}
                onPress={handleMarkVisited}
                disabled={savingVisit}
              >
                <Text style={o.pillBtnPrimaryText}>
                  {savingVisit
                    ? 'กำลังบันทึก...'
                    : selectedVisit?.visitedAt
                      ? 'บันทึกการลงพื้นที่อีกครั้ง'
                      : 'ทำเครื่องหมายว่าลงพื้นที่แล้ว'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[o.pillBtnSecondarySoft, { marginTop: 8, paddingVertical: 11 }]}
                onPress={() => setSelectedMapFarmer(null)}
              >
                <Text style={o.pillBtnSecondarySoftText}>ปิด</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {currentPage === 'home' && (
          <View collapsable={false} ref={(node) => { tourRefs.current.nav = node; }}>
          <SharedBottomNav
            role="officer"
            activeTab={bottomTab}
            onSelectTab={(tab) => {
              setBottomTab(tab);
              if (tab === 'home') setHomeTab('dash');
            }}
            unreadCount={0}
          />
          </View>
        )}
      </View>
      {currentPage === 'home' && bottomTab !== 'chat' && (
        <FloatingAssistantButton key={tour ? 'tour' : 'normal'} onPress={openAssistantChat} color="#1565c0" />
      )}
      {tour ? (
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
      ) : null}
    </SafeAreaView>
  );
}

const o = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#eff7ff' },
  mainLayout: { flex: 1, backgroundColor: '#eff7ff' },
  minimalScrollContent: { paddingBottom: 32, paddingHorizontal: 0, paddingTop: 8, gap: 14 },

  // ส่วนหัวสีเขียวโค้งมนด้านล่าง (สไตล์รูป 4)


  // การ์ดสรุปและเมนูลัดมินิมอลซ้อนทับด้านล่างส่วนหัว (สไตล์รูป 2 & 4)


  // การ์ดมินิมอลทั่วไป
  minimalCard: {
    boxShadow: '0 6px 18px rgba(30, 80, 140, 0.10)',
    marginHorizontal: 14,
    backgroundColor: '#ffffff',
    borderRadius: 24,
    padding: 16,
    borderWidth: 1,
    borderColor: '#dbeafa',
  },
  cardRowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardTitleGroup: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  miniIconBadge: {
    width: 40,
    height: 40,
    borderRadius: 15,
    justifyContent: 'center',
    alignItems: 'center',
  },
  minimalCardTitle: { fontSize: 14, fontWeight: '800', color: '#0c4a6e' },
  minimalCardSub: { fontSize: 11, color: '#64748b', marginTop: 1 },
  softGreenPill: {
    backgroundColor: '#e0f2fe',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  softGreenPillText: { color: '#0369a1', fontSize: 11, fontWeight: '700' },

  // แผนที่และหมุด
  mapSimContainer: {
    height: 150,
    backgroundColor: '#075985',
    borderRadius: 18,
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  mapLocationNotice: {
    marginTop: 8,
    padding: 9,
    backgroundColor: '#f0f9ff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e0f2fe',
  },
  mapLocationTag: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: '#e0f2fe',
    borderRadius: 8,
  },
  mapDetailBox: {
    marginTop: 10,
    padding: 10,
    backgroundColor: '#f0f9ff',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#bae6fd',
  },
  mapDetailText: { fontSize: 12, color: '#334155', marginTop: 3 },
  mapNoLocationText: {
    marginTop: 10,
    padding: 10,
    backgroundColor: '#fef3c7',
    color: '#92400e',
    borderRadius: 12,
    fontSize: 12,
  },

  // รายการเกษตรกรแบบมินิมอล
  farmerMinimalItem: {
    boxShadow: '0 3px 10px rgba(30, 80, 140, 0.07)',
    backgroundColor: '#fbfdff',
    borderRadius: 20,
    padding: 12,
    marginTop: 10,
    borderWidth: 1,
    borderColor: '#e0f2fe',
  },
  queueCode: { fontSize: 10, fontWeight: '700', color: '#64748b' },
  statusChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  queueName: { fontSize: 14, fontWeight: '800', color: '#0c4a6e', marginTop: 4 },
  queueDesc: { fontSize: 11, color: '#64748b', marginTop: 2 },

  checkStatusGroup: { flexDirection: 'row', gap: 6, marginTop: 8 },
  checkBadge: { fontSize: 10, fontWeight: '700', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },

  lastLogBox: {
    backgroundColor: '#f0f9ff',
    padding: 8,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#e0f2fe',
  },
  lastLogTitle: { fontSize: 10, fontWeight: '700', color: '#0369a1' },
  lastLogText: { fontSize: 11, color: '#1e293b', marginTop: 2 },
  eyeIconBtn: {
    backgroundColor: '#e0f2fe',
    padding: 7,
    borderRadius: 10,
  },

  // ปุ่มมินิมอลขอบมน
  pillBtnPrimary: {
    borderBottomColor: '#1565a8',
    borderBottomWidth: 4,
    backgroundColor: '#1d8fe0',
    borderRadius: 999,
    paddingVertical: 9,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillBtnPrimaryText: { color: '#ffffff', fontWeight: '700', fontSize: 12 },
  issueBox: { marginTop: 14, backgroundColor: '#fff7ed', borderRadius: 14, padding: 10, borderWidth: 1, borderColor: '#fed7aa' },
  issueTitle: { fontSize: 12, fontWeight: '800', color: '#9a3412', marginBottom: 4 },
  issueLine: { fontSize: 11, color: '#9a3412', marginTop: 2 },
  saveAuditBtn: { marginTop: 10, paddingVertical: 12, borderRadius: 999, backgroundColor: '#0f3147', alignItems: 'center' },
  saveAuditText: { color: '#94e4ff', fontWeight: '800', fontSize: 13 },

  pillBtnOutline: {
    backgroundColor: '#ffffff',
    borderRadius: 999,
    paddingVertical: 9,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#7dd3fc',
  },
  pillBtnOutlineText: { color: '#0369a1', fontWeight: '700', fontSize: 12 },

  pillBtnDangerSoft: {
    backgroundColor: '#fee2e2',
    borderRadius: 999,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillBtnDangerSoftText: { color: '#b91c1c', fontWeight: '700', fontSize: 12 },

  pillBtnSecondarySoft: {
    backgroundColor: '#f1f5f9',
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillBtnSecondarySoftText: { color: '#475569', fontWeight: '700', fontSize: 12 },

  // หน้าตรวจประเมิน: หัว + เมนูแนวตั้ง 4 รายการ
  auditTopHeader: {
    backgroundColor: '#eff7ff',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 10,
  },
  auditBackPill: {
    backgroundColor: '#ffffff',
    borderWidth: 1.5,
    borderColor: '#cfe3f7',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 999,
  },
  subHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 },
  networkTitle: { flex: 1, fontSize: 16, fontWeight: '800', color: '#0f172a' },
  auditBackPillText: { color: '#1565c0', fontWeight: '700', fontSize: 12 },
  auditHeaderTitle: { color: '#0c2d57', fontWeight: '800', fontSize: 15 },
  auditHeaderSub: { color: '#4a6a8a', fontSize: 11, marginTop: 1 },

  verticalMenuWrapper: { paddingHorizontal: 14, paddingTop: 4, gap: 10 },
  verticalMenuBanner: {
    backgroundColor: '#e0f2fe',
    borderRadius: 18,
    padding: 12,
    marginBottom: 2,
  },
  verticalMenuBannerTitle: { fontSize: 13, fontWeight: '800', color: '#0c4a6e' },
  verticalMenuBannerSub: { fontSize: 11, color: '#075985', marginTop: 2 },

  verticalMenuCard: {
    boxShadow: '0 6px 18px rgba(30, 80, 140, 0.10)',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 22,
    padding: 14,
    borderWidth: 1,
    borderColor: '#dbeafa',
  },
  verticalMenuIconBox: {
    width: 56,
    height: 56,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  verticalMenuTitle: { fontSize: 14, fontWeight: '800', color: '#0f172a' },
  verticalMenuDesc: { fontSize: 11, color: '#64748b', marginTop: 2 },
  verticalChevronCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#f8fafc',
    justifyContent: 'center',
    alignItems: 'center',
  },

  activeModuleStrip: {
    marginHorizontal: 14,
    marginTop: 4,
    backgroundColor: '#e0f2fe',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  activeModuleStripText: { fontSize: 12, fontWeight: '700', color: '#0c4a6e' },
  changeModuleLink: { fontSize: 12, fontWeight: '800', color: '#0369a1', textDecorationLine: 'underline' },

  // ICS, AI, IoT
  conflictBox: { backgroundColor: '#fef2f2', borderRadius: 12, padding: 10, marginBottom: 10, borderWidth: 1, borderColor: '#fecaca' },
  conflictTitle: { fontSize: 13, fontWeight: '800', color: '#991b1b' },
  conflictText: { fontSize: 12, color: '#7f1d1d', marginTop: 2 },
  sectionMini: { fontSize: 13, fontWeight: '800', color: '#0f172a', marginTop: 12, marginBottom: 6 },
  balanceLine: { fontSize: 12, color: '#166534', marginBottom: 4 },
  convBox: { backgroundColor: '#fffbeb', borderRadius: 12, padding: 10, marginBottom: 10, borderWidth: 1, borderColor: '#fde68a' },
  convText: { fontSize: 12, color: '#92400e', fontWeight: '700' },
  convNote: { fontSize: 11, color: '#64748b', marginTop: 3 },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8fafc',
    padding: 10,
    borderRadius: 18,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  qrBox: {
    backgroundColor: '#f0f9ff',
    padding: 14,
    borderRadius: 18,
    alignItems: 'center',
    marginTop: 12,
    borderWidth: 1,
    borderColor: '#bae6fd',
  },
  scannerBox: {
    backgroundColor: '#f0f9ff',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#7dd3fc',
    borderRadius: 18,
    padding: 18,
    alignItems: 'center',
  },
  aiResultBox: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e0f2fe',
    borderRadius: 18,
    padding: 12,
  },

  sensorPanelGreen: {
    overflow: 'hidden',
    backgroundColor: '#1565c0',
    borderRadius: 22,
    padding: 12,
  },
  sensorMetricMinimal: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.14)',
    padding: 10,
    borderRadius: 14,
    alignItems: 'center',
  },
  sensorMetricLabel: { color: '#e0f2fe', fontSize: 11, fontWeight: '600' },
  sensorMetricVal: { fontSize: 19, fontWeight: '800', marginTop: 3 },
  pillBtnLightOnGreen: {
    backgroundColor: '#ffffff',
    borderRadius: 999,
    paddingVertical: 10,
    alignItems: 'center',
  },
  pillBtnLightOnGreenText: { color: '#0369a1', fontWeight: '800', fontSize: 12 },

  // Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    boxShadow: '0 18px 44px rgba(10, 50, 25, 0.28)',
    width: '100%',
    backgroundColor: '#ffffff',
    borderRadius: 28,
    padding: 16,
  },
  modalTitle: { fontSize: 15, fontWeight: '800', color: '#0c4a6e' },
});

// สไตล์หน้าหลักเจ้าหน้าที่แบบใหม่: พื้นฟ้าอ่อน การ์ดขาวมุมมน เงาอ่อน สีฟ้าเป็นหลัก
// มุมแต่ละด้าน (กำหนดเองเพื่อคงรูปทรงตามดีไซน์)
const corners = (tl, tr, br, bl) => ({
  borderTopLeftRadius: tl, borderTopRightRadius: tr, borderBottomRightRadius: br, borderBottomLeftRadius: bl,
});

// หน้าหลักเจ้าหน้าที่ตามดีไซน์ (หัวคลื่นฟ้า งานหลักสีกรมท่า ตัวเลข 3 ช่อง เมนู 5 ช่อง)
const qx = StyleSheet.create({
  top: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 44, position: 'relative', overflow: 'hidden' },
  wave: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  badge: { backgroundColor: '#c8f1ff', borderRadius: 999, paddingVertical: 4, paddingHorizontal: 12 },
  badgeText: { fontSize: 11, fontWeight: '700', color: '#0f3147', letterSpacing: 0.5 },
  roundBtn: { width: 46, height: 46, borderRadius: 23, backgroundColor: '#f2fbff', alignItems: 'center', justifyContent: 'center' },
  hello: { fontSize: 26, fontWeight: '700', color: '#0f3147', lineHeight: 34, marginTop: 8 },
  name: { fontSize: 26, fontWeight: '700', color: '#0f3147', lineHeight: 34 },
  meta: { fontSize: 13, color: '#0f3147', marginTop: 2 },
  search: { flexDirection: 'row', alignItems: 'center', marginTop: 14, backgroundColor: '#f2fbff', borderRadius: 999, paddingHorizontal: 16, height: 48 },

  cta: { marginHorizontal: 16, backgroundColor: '#0f3147', ...corners(34, 34, 34, 12), paddingVertical: 16, paddingHorizontal: 18 },
  ctaKicker: { fontSize: 13, color: '#f2fbff', opacity: 0.85 },
  ctaTitle: { fontSize: 20, fontWeight: '700', color: '#f2fbff', marginTop: 2 },
  ctaSub: { fontSize: 12.5, color: '#f2fbff', opacity: 0.8, marginTop: 2 },
  ctaBtn: { alignSelf: 'flex-start', marginTop: 10, backgroundColor: '#e8a65d', borderRadius: 999, paddingVertical: 7, paddingHorizontal: 16 },
  ctaBtnText: { fontSize: 14, fontWeight: '700', color: '#0f3147' },

  statRow: { flexDirection: 'row', gap: 8, marginHorizontal: 16 },
  stat: { flex: 1, ...corners(22, 22, 22, 22), paddingVertical: 10, alignItems: 'center' },
  statValue: { fontSize: 22, fontWeight: '700', color: '#0f3147' },
  statLabel: { fontSize: 12, color: '#0f3147' },

  grid: { flexDirection: 'row', marginHorizontal: 12 },
  tile: { flex: 1, alignItems: 'center', paddingHorizontal: 3 },
  tileIcon: { alignSelf: 'stretch', height: 50, ...corners(18, 18, 18, 18), alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  tileLabel: { fontSize: 12, color: '#0f3147', textAlign: 'center' },

  listRow: { marginHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#ffffff', ...corners(26, 26, 26, 26), paddingVertical: 12, paddingHorizontal: 16 },
  listTitle: { fontSize: 15, fontWeight: '700', color: '#0f3147' },
  listSub: { fontSize: 12, color: '#2a6f91', marginTop: 2 },
  chevron: { fontSize: 22, color: '#0f3147', fontWeight: '700' },
});

const q = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 18, marginBottom: 10, backgroundColor: '#94e4ff', borderBottomLeftRadius: 32, borderBottomRightRadius: 32 },
  // ธีมมืด: หัวจอสีกรมท่าเข้ม
  headerDark: { backgroundColor: '#0f3147', borderBottomWidth: 2, borderBottomColor: '#5fb7d8' },
  hello: { fontSize: 14, color: '#5b6b80' },
  name: { fontSize: 22, fontWeight: '800', color: '#0f172a' },
  iconBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center', boxShadow: '0 2px 8px rgba(21,101,192,0.10)' },
  avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: '#0f3147', alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: '#ffffff' },
  avatarText: { color: '#ffffff', fontSize: 19, fontWeight: '800' },
  searchPill: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 18, marginBottom: 6, backgroundColor: '#ffffff', borderRadius: 18, paddingHorizontal: 14, height: 48, boxShadow: '0 2px 10px rgba(21,101,192,0.08)' },
  searchInput: { flex: 1, fontSize: 15, color: '#0f172a', paddingVertical: 0 },
});