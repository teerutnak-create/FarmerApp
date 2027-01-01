import React, { useEffect, useRef, useState } from 'react';
import {
  StyleSheet,
  Alert,
  Platform,
  Image,
} from 'react-native';
import { View, ScrollView, Switch } from '../components/ui/Primitives';
import { TouchableOpacity } from '../components/ui/Touch';
import { setThemeMode, useThemeMode } from '../components/ui/theme';
import { Text, TextInput } from '../components/ui/Typography';
import { requestAssistant, requestGeneratedImage } from '../lib/assistantApi';
import { playSpeech } from '../lib/speechPlayback';
import { pickPhoto } from '../lib/pickPhoto';
import PhotoHistoryModal, { savePhotoHistory } from '../components/PhotoHistoryModal';
import { assessRisks } from '../lib/riskForecast';
import OfficialMarketWeatherCards from '../components/OfficialMarketWeatherCards';
import useOfficialDashboardData from '../hooks/useOfficialDashboardData';
import {
  shouldRemindForDate,
} from '../lib/dailyLogReminderLogic';
import {
  getLargeTextMode,
  initLargeTextMode,
  setLargeTextMode,
  subscribeLargeTextMode,
} from '../utils/largeTextMode';
import { ROLE_LABEL, isStaff, roleKey } from '../lib/roles';

const isImageRequest = (text) =>
  /สร้างรูป|วาดรูป|generate (an? )?image|create (an? )?image|draw (an? )?picture|รูปภาพประกอบ/i.test(
    String(text || '')
  );

// 🟢 1. แถบเมนูด้านล่าง (ใช้ร่วมกันทั้ง 2 ฝั่ง)
// tabs: ส่งมาเองได้ถ้าบทบาทนั้นใช้เมนูต่างออกไป (กรรมการวิสาหกิจ)
export function SharedBottomNav({ activeTab, onSelectTab, unreadCount = 0, role = 'farmer', tabs: customTabs }) {
  const st = role === 'officer' ? officerSt : farmerSt;
  const dark = useThemeMode() === 'dark';
  const tabs = customTabs || [
    { key: 'home', icon: '🏠', label: 'หน้าหลัก' },
    { key: 'network', icon: '🤝', label: 'เครือข่าย' },
    { key: 'notifications', icon: '🔔', label: 'แจ้งเตือน', badge: unreadCount },
    { key: 'news', icon: '📈', label: 'ราคา/ข่าว' },
    { key: 'settings', icon: '⚙️', label: 'บัญชี' },
  ];

  return (
    <View style={[st.bottomNav, dark && st.bottomNavDark]}>
      {tabs.map((tab) => {
        const isActive = activeTab === tab.key;
        return (
          <TouchableOpacity
            key={tab.key}
            style={st.bottomNavItem}
            onPress={() => onSelectTab(tab.key)}
          >
            <View style={[st.bottomNavPill, isActive && st.bottomNavPillActive, isActive && dark && st.bottomNavPillActiveDark]}>
              <View style={[st.bottomNavIconWrap, isActive && st.bottomNavIconWrapActive]}>
                <Text style={[st.bottomNavIcon, isActive && st.bottomNavActive]}>
                  {tab.icon}
                </Text>
                {tab.badge > 0 && !isActive && (
                  <View style={st.badgeDot}>
                    <Text style={st.badgeText}>{tab.badge}</Text>
                  </View>
                )}
              </View>
              <Text style={[st.bottomNavText, isActive && st.bottomNavTextActive, isActive && dark && st.bottomNavTextActiveDark]} numberOfLines={1}>
                {tab.label}
              </Text>
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

// ข้อมูลสำหรับประเมินความเสี่ยง · ดึงไม่ได้ = undefined แล้วตารางจะแจ้งว่าข้อมูลไม่พอ
const WEATHER_URL = 'https://api.open-meteo.com/v1/forecast?latitude=14.8743&longitude=103.8397&timezone=Asia/Bangkok&forecast_days=7'
  + '&daily=precipitation_sum,temperature_2m_min,temperature_2m_max,relative_humidity_2m_mean';
const RISK_LABELS = { high: '🔴 สูง', medium: '🟡 กลาง', low: '🟢 ต่ำ', unknown: '⚪ ไม่พอ' };
const HARVEST_LABELS = { ...RISK_LABELS, high: '🌾 ถึงเวลา', medium: '🟡 รอ' };
const riskLabel = (r) => (r.topic === 'เก็บเกี่ยว' ? HARVEST_LABELS : RISK_LABELS)[r.level];

const fetchJson = async (url, signal) => {
  try {
    const response = await fetch(url, { signal });
    return response.ok ? await response.json() : undefined;
  } catch {
    return undefined;
  }
};

const sensorHistoryUrl = () => {
  const configured = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '').replace(/\/api(\/(assistant|sensor))?$/i, '');
  const base = configured || (Platform.OS === 'web' ? '' : 'https://farmer-rho-lime.vercel.app');
  return `${base}/api/sensor?history=24h`;
};

// 🟢 2. เนื้อหาของ 4 แท็บใหม่ (แชท, แจ้งเตือน, ราคา/ข่าว, บัญชี)
export function SharedTabContent({
  activeTab,
  user,
  role = 'farmer',
  logs = [],
  context = '',
  reminderStatus = 'pending',
  onLogout,
  onOpenProfile,
}) {
  const isOfficer = role === 'officer';
  const st = isOfficer ? officerSt : farmerSt;
  const accent = isOfficer ? '#0369a1' : '#2e7d32';
  const themeMode = useThemeMode();
  const [largeText, setLargeText] = useState(getLargeTextMode());
  const dashboardData = useOfficialDashboardData(activeTab === 'notifications');
  const [notificationNow, setNotificationNow] = useState(Date.now());

  useEffect(() => {
    initLargeTextMode();
    return subscribeLargeTextMode(setLargeText);
  }, []);

  useEffect(() => {
    if (activeTab !== 'notifications') return undefined;
    const timer = setInterval(() => setNotificationNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, [activeTab]);

  const handleToggleLargeText = (value) => {
    setLargeText(value);
    setLargeTextMode(value);
  };
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [speechNotices, setSpeechNotices] = useState({});
  const [photo, setPhoto] = useState(null); // รูปพืชที่รอส่ง
  const [showPhotoMenu, setShowPhotoMenu] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const chatScrollRef = useRef(null);
  const chatRequestRef = useRef(null);
  const speechRecognitionRef = useRef(null);
  const nativeVoiceRef = useRef(null);
  const voiceBaseChatInputRef = useRef('');
  const [messages, setMessages] = useState(() =>
    role === 'farmer'
      ? [
          {
            id: 'welcome',
            sender: 'ผู้ช่วย AI',
            isMe: false,
            role: 'assistant',
            text: 'สวัสดีครับ มีคำถามเรื่องข้าว การจัดการน้ำ ปุ๋ยอินทรีย์ หรือการตรวจ ICS ถามได้เลยครับ',
            time: '09:30',
          },
        ]
      : [
          {
            id: 'welcome',
            sender: 'ผู้ช่วย AI',
            isMe: false,
            role: 'assistant',
            text: 'สวัสดีครับ ผมเป็นผู้ช่วย AI สำหรับเจ้าหน้าที่ ถามเรื่องการตรวจภายใน (ICS) ระยะปรับเปลี่ยน หรือการจัดการข้าวได้เลยครับ',
            time: '09:30',
          },
        ]
  );

  const setVoiceTranscript = (transcript) => {
    const text = transcript.trim();
    if (!text) return;
    const baseInput = voiceBaseChatInputRef.current;
    setChatInput(baseInput ? `${baseInput} ${text}` : text);
  };

  useEffect(() => {
    if (activeTab !== 'chat') return undefined;
    const frameId = requestAnimationFrame(() => {
      chatScrollRef.current?.scrollToEnd({ animated: true });
    });
    return () => cancelAnimationFrame(frameId);
  }, [activeTab]);

  useEffect(() => {
    return () => {
      chatRequestRef.current?.abort();
      chatRequestRef.current = null;

      if (speechRecognitionRef.current) {
        const recognition = speechRecognitionRef.current;
        recognition.onresult = null;
        recognition.onerror = null;
        recognition.onend = null;
        try {
          recognition.abort();
        } catch (error) {
          console.warn('Stop browser speech recognition failed:', error);
        }
        speechRecognitionRef.current = null;
      }

      if (nativeVoiceRef.current) {
        nativeVoiceRef.current
          .destroy()
          .catch((error) => console.warn('Stop native speech recognition failed:', error));
        nativeVoiceRef.current = null;
      }
    };
  }, []);

  const handleVoiceInput = async () => {
    if (isListening) {
      try {
        if (Platform.OS === 'web' && speechRecognitionRef.current) {
          speechRecognitionRef.current.stop();
        } else if (nativeVoiceRef.current) {
          await nativeVoiceRef.current.stop();
        }
      } catch (error) {
        setIsListening(false);
        Alert.alert('หยุดฟังเสียงไม่ได้', error.message || 'กรุณาลองอีกครั้ง');
      }
      return;
    }

    voiceBaseChatInputRef.current = chatInput.trimEnd();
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
        setVoiceTranscript(transcript);
      };
      recognition.onerror = (event) => {
        setIsListening(false);
        if (event.error !== 'aborted') {
          const message =
            event.error === 'not-allowed' || event.error === 'service-not-allowed'
              ? 'กรุณาอนุญาตให้เบราว์เซอร์ใช้ไมโครโฟน แล้วลองอีกครั้ง'
              : event.error === 'no-speech'
                ? 'ไม่ได้ยินเสียงพูด กรุณาลองพูดอีกครั้ง'
                : `กรุณาลองอีกครั้ง (${event.error})`;
          Alert.alert('จับเสียงไม่สำเร็จ', message);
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
        Alert.alert('เริ่มใช้ไมโครโฟนไม่ได้', error.message || 'กรุณาลองอีกครั้ง');
      }
      return;
    }

    try {
      const Voice = require('@react-native-voice/voice').default;
      nativeVoiceRef.current = Voice;
      Voice.onSpeechResults = (event) => setVoiceTranscript(event.value?.[0] || '');
      Voice.onSpeechPartialResults = (event) => setVoiceTranscript(event.value?.[0] || '');
      Voice.onSpeechEnd = () => setIsListening(false);
      Voice.onSpeechError = (event) => {
        setIsListening(false);
        Alert.alert(
          'จับเสียงไม่สำเร็จ',
          event.error?.message || 'กรุณาตรวจสอบสิทธิ์ไมโครโฟนและลองพูดอีกครั้ง'
        );
      };

      const available = await Voice.isAvailable();
      if (!available) {
        setIsListening(false);
        Alert.alert('ไม่พบระบบรู้จำเสียง', 'กรุณาตรวจสอบว่ามีบริการรู้จำเสียงในอุปกรณ์');
        return;
      }

      await Voice.start('th-TH');
    } catch (error) {
      setIsListening(false);
      Alert.alert(
        'เริ่มใช้ไมโครโฟนไม่ได้',
        error.message || 'กรุณาเปิดแอปด้วย Development Build และอนุญาตใช้ไมโครโฟน'
      );
    }
  };

  const choosePhoto = async (camera) => {
    try {
      const picked = await pickPhoto({ camera });
      if (!picked?.uri) return;
      setPhoto(picked);
      setShowPhotoMenu(false);
    } catch (error) {
      Alert.alert('เปิดรูปไม่ได้', error.message);
    }
  };

  const handleSendChat = async () => {
    const textToSend = chatInput.trim() || (photo ? 'พืชในรูปนี้เป็นโรคอะไร' : '');
    if (!textToSend || chatLoading) return;

    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;
    const userMessage = {
      id: Date.now().toString(),
      sender: 'ฉัน',
      isMe: true,
      role: 'user',
      text: textToSend,
      time: timeStr,
      ...(photo && { imageUrl: photo.uri, imageData: photo.dataUrl }),
    };
    setMessages((current) => [...current, userMessage]);
    setChatInput('');
    setPhoto(null);
    setShowPhotoMenu(false);

    setChatLoading(true);
    const controller = new AbortController();
    chatRequestRef.current = controller;
    try {
      if (!userMessage.imageData && isImageRequest(textToSend)) {
        const image = await requestGeneratedImage(textToSend, controller.signal);
        setMessages((current) => [
          ...current,
          {
            id: `${Date.now()}-assistant-image`,
            sender: 'ผู้ช่วย AI',
            isMe: false,
            role: 'assistant',
            text: 'สร้างรูปตามคำขอแล้ว',
            imageUrl: `data:${image.mimeType};base64,${image.base64}`,
            time: `${String(new Date().getHours()).padStart(2, '0')}:${String(
              new Date().getMinutes()
            ).padStart(2, '0')}`,
          },
        ]);
        return;
      }

      const sent = [...messages, userMessage]
        .filter((message) => message.id !== 'welcome' && !message.failed && !message.isError)
        .filter((message) => message.role);
      // ส่งเฉพาะรูปล่าสุด เพื่อให้ถามต่อจากรูปเดิมได้โดยข้อมูลไม่ใหญ่เกิน
      const photoMsg = sent.filter((message) => message.imageData).pop();
      const reply = await requestAssistant(
        sent.map((message) => ({
          role: message.role,
          content: message.text,
          ...(message === photoMsg && { image: message.imageData }),
        })),
        context,
        controller.signal
      );
      if (userMessage.imageData) {
        savePhotoHistory(user?.id, { image: userMessage.imageUrl, question: textToSend, answer: reply });
      }
      const replyTime = new Date();
      setMessages((current) => [
        ...current,
        {
          id: `${Date.now()}-assistant`,
          sender: 'ผู้ช่วย AI',
          isMe: false,
          role: 'assistant',
          text: reply,
          time: `${String(replyTime.getHours()).padStart(2, '0')}:${String(
            replyTime.getMinutes()
          ).padStart(2, '0')}`,
        },
      ]);
    } catch (error) {
      if (controller.signal.aborted) return;
      setMessages((current) => [
        ...current.map((message) =>
          message.id === userMessage.id ? { ...message, failed: true } : message
        ),
        {
          id: `${Date.now()}-error`,
          sender: 'ผู้ช่วย AI',
          isMe: false,
          isError: true,
          text: `ขออภัย ส่งคำถามไม่สำเร็จ: ${error.message}`,
          time: timeStr,
        },
      ]);
    } finally {
      if (chatRequestRef.current === controller) {
        chatRequestRef.current = null;
        setChatLoading(false);
      }
    }
  };

  const handleRiskAnalysis = async () => {
    if (chatLoading) return;
    const time = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
    const add = (extra) => setMessages((current) => [
      ...current,
      { id: `${Date.now()}-${current.length}`, sender: 'ผู้ช่วย AI', isMe: false, role: 'assistant', time, ...extra },
    ]);
    setChatLoading(true);
    const controller = new AbortController();
    chatRequestRef.current = controller;
    try {
      const [sensorData, weather] = await Promise.all([
        fetchJson(sensorHistoryUrl(), controller.signal),
        fetchJson(WEATHER_URL, controller.signal),
      ]);
      if (controller.signal.aborted) return;
      const risks = assessRisks({
        sensor: sensorData?.history?.[sensorData.history.length - 1],
        daily: weather?.daily,
        logs: logs.filter((log) => !log.farmerId || log.farmerId === user?.id),
      });
      const summary = risks.map((r) => `${r.topic}: ${riskLabel(r)} (${r.reason})`).join('\n');
      add({ text: summary, risks });
      const reply = await requestAssistant(
        [{ role: 'user', content: `ช่วยอธิบายผลประเมินนี้และแนะนำสิ่งที่ควรทำเป็นข้อสั้นๆ ห้ามเปลี่ยนระดับหรือแต่งตัวเลขเพิ่ม ข้อที่ข้อมูลไม่พอให้บอกว่าต้องทำอะไรเพิ่ม\n${summary}` }],
        context,
        controller.signal
      );
      add({ text: reply });
    } catch (error) {
      if (!controller.signal.aborted) add({ role: undefined, isError: true, text: `ให้ AI อธิบายไม่สำเร็จ: ${error.message}` });
    } finally {
      if (chatRequestRef.current === controller) {
        chatRequestRef.current = null;
        setChatLoading(false);
      }
    }
  };

  const handleStopChat = () => {
    const controller = chatRequestRef.current;
    if (!controller) return;
    chatRequestRef.current = null;
    controller.abort();
    setChatLoading(false);
  };

  const speakChatMessage = async (message) => {
    const setNotice = (notice) => {
      setSpeechNotices((current) => ({ ...current, [message.id]: notice }));
    };
    setNotice('');
    try {
      await playSpeech(message.text, (error) => {
        setNotice(`เล่นเสียงไม่ได้: ${error.message || 'กรุณาลองอีกครั้ง'}`);
      }, message.id);
    } catch (error) {
      setNotice(`เล่นเสียงไม่ได้: ${error.message || 'กรุณาลองอีกครั้ง'}`);
    }
  };

  const fs = (size) => (largeText && Platform.OS !== 'web' ? size + 3 : size);

  // --- แท็บ 1: แชท / ปรึกษา ---
  if (activeTab === 'chat') {
    return (
      <View style={st.chatContainer}>
        <View style={st.chatHeader}>
          <Text style={[st.sectionTitle, { marginBottom: 0, fontSize: fs(14) }]}>
            💬 {role === 'farmer' ? 'ห้องปรึกษา AI เกษตร' : 'ผู้ช่วย AI สำหรับเจ้าหน้าที่'}
          </Text>
          <Text style={{ fontSize: 11, color: accent }}>
            ● AI พร้อมให้คำปรึกษา
          </Text>
        </View>

        <ScrollView
          ref={chatScrollRef}
          style={st.chatMessages}
          contentContainerStyle={{ padding: 12, gap: 10 }}
          onContentSizeChange={() => {
            requestAnimationFrame(() => {
              chatScrollRef.current?.scrollToEnd({ animated: true });
            });
          }}
        >
          {messages.map((m) => (
            <View
              key={m.id}
              style={[
                st.chatBubble,
                m.isMe ? st.chatMe : st.chatOther,
                m.isError && st.chatError,
              ]}
            >
              {!m.isMe && <Text style={st.chatSender}>{m.sender}</Text>}
              <Text
                style={[
                  st.chatText,
                  m.isMe && { color: '#fff' },
                  m.isError && st.chatErrorText,
                  { fontSize: fs(13) },
                ]}
              >
                {m.risks ? '📊 ความเสี่ยง 7 วันข้างหน้า (ประเมินเบื้องต้น)' : m.text}
              </Text>
              {m.risks?.map((r) => (
                <View key={r.topic} style={st.riskRow}>
                  <Text style={[st.riskTopic, { fontSize: fs(13) }]}>{r.topic}</Text>
                  <Text style={[st.riskLevel, { fontSize: fs(13) }]}>{riskLabel(r)}</Text>
                  <Text style={[st.riskReason, { fontSize: fs(12) }]}>{r.reason}</Text>
                </View>
              ))}
              {m.imageUrl ? (
                <Image
                  source={{ uri: m.imageUrl }}
                  style={st.chatGeneratedImage}
                  resizeMode="contain"
                  accessibilityLabel={m.isMe ? 'รูปพืชที่ส่งให้ตรวจ' : 'รูปภาพที่ผู้ช่วย AI สร้าง'}
                />
              ) : null}
              {!m.isMe && !m.isError && m.role === 'assistant' && (
                <TouchableOpacity
                  style={st.chatSpeakButton}
                  onPress={() => speakChatMessage(m)}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityLabel="ฟังคำตอบของผู้ช่วย AI"
                >
                  <Text style={st.chatSpeakButtonText}>🔊 ฟังคำตอบ</Text>
                </TouchableOpacity>
              )}
              {speechNotices[m.id] ? (
                <Text style={st.chatSpeechNotice}>{speechNotices[m.id]}</Text>
              ) : null}
              <Text style={[st.chatTime, m.isMe && { color: isOfficer ? '#e0f2fe' : '#e8f5e9' }]}>
                {m.time}
              </Text>
            </View>
          ))}
          {chatLoading && (
            <View style={[st.chatBubble, st.chatOther]}>
              <Text style={st.chatSender}>ผู้ช่วย AI</Text>
              <Text style={[st.chatText, { fontSize: fs(13) }]}>กำลังคิดคำตอบ...</Text>
            </View>
          )}
        </ScrollView>

        {(showPhotoMenu || photo) && !chatLoading && (
          <View style={st.photoBar}>
            {photo ? (
              <>
                <Image source={{ uri: photo.uri }} style={st.photoThumb} />
                <TouchableOpacity style={st.photoChip} onPress={() => setPhoto(null)}>
                  <Text>✕ เอารูปออก</Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <TouchableOpacity style={st.photoChip} onPress={() => choosePhoto(true)}>
                  <Text>📷 ถ่ายรูปพืช</Text>
                </TouchableOpacity>
                <TouchableOpacity style={st.photoChip} onPress={() => choosePhoto(false)}>
                  <Text>🖼️ เลือกจากเครื่อง</Text>
                </TouchableOpacity>
                <TouchableOpacity style={st.photoChip} onPress={() => setShowHistory(true)}>
                  <Text>📚 ประวัติสแกน</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        )}

        {!isOfficer && !chatLoading && (
          <View style={st.photoBar}>
            <TouchableOpacity style={st.photoChip} onPress={handleRiskAnalysis} accessibilityRole="button">
              <Text>📊 วิเคราะห์ความเสี่ยง</Text>
            </TouchableOpacity>
          </View>
        )}

        <PhotoHistoryModal visible={showHistory} userId={user?.id} onClose={() => setShowHistory(false)} />

        <View style={st.chatInputRow}>
            <TouchableOpacity
              style={st.micBtn}
              onPress={() => setShowPhotoMenu((shown) => !shown)}
              disabled={chatLoading}
              accessibilityRole="button"
              accessibilityLabel="แนบรูปพืชเพื่อถามโรค"
            >
              <Text style={st.micBtnText}>📷</Text>
            </TouchableOpacity>
          <TextInput
            style={st.chatInput}
            placeholder="พิมพ์คำถามถึงผู้ช่วย AI..."
            placeholderTextColor="#9ca3af"
            value={chatInput}
            onChangeText={(text) => {
              setChatInput(text);
              if (isListening) voiceBaseChatInputRef.current = text.trimEnd();
            }}
            onSubmitEditing={handleSendChat}
            returnKeyType="send"
          />
          <TouchableOpacity
            style={[st.micBtn, isListening && st.micBtnActive]}
            onPress={handleVoiceInput}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={isListening ? 'หยุดฟังเสียง' : 'เริ่มพูดคำถาม'}
          >
            <Text style={st.micBtnText}>{isListening ? '⏹️' : '🎙️'}</Text>
          </TouchableOpacity>
          {chatLoading ? (
            <TouchableOpacity
              style={st.stopBtn}
              onPress={handleStopChat}
              accessibilityRole="button"
              accessibilityLabel="หยุดการสร้างคำตอบ"
              activeOpacity={0.8}
            >
              <View style={st.stopIcon} />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={[st.sendBtn, !chatInput.trim() && !photo && st.sendBtnDisabled]}
              onPress={handleSendChat}
              disabled={!chatInput.trim() && !photo}
            >
              <Text style={st.sendBtnText}>ส่ง</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  }

  // --- แท็บ 2: แจ้งเตือน ---
  if (activeTab === 'notifications') {
    const today = new Date(notificationNow);
    const alerts = [];
    if (role === 'farmer') {
      const forecast = dashboardData?.weather?.forecasts?.[0];
      if (forecast) {
        alerts.push({
          id: 'weather-live',
          icon: '🌦️',
          title: 'พยากรณ์อากาศจากกรมอุตุนิยมวิทยา',
          desc: `${forecast.summary || 'พยากรณ์อากาศ'} สูงสุด ${forecast.maximumTemperature}°C ต่ำสุด ${forecast.minimumTemperature}°C${forecast.rainProbability === null ? '' : ` • โอกาสฝน ${forecast.rainProbability}%`} • จ.${dashboardData.weather.province}`,
          time: `ปรับปรุง ${dashboardData.weather.updatedAt}`,
          bg: '#e0f2fe',
        });
      } else {
        alerts.push({
          id: 'weather-demo',
          icon: '🌧️',
          title: 'แจ้งเตือนสภาพอากาศ • ข้อมูลสาธิต',
          desc: 'ตัวอย่างพยากรณ์ฝน 60% เท่านั้น ไม่ใช่ข้อมูลปัจจุบัน',
          time: 'ข้อมูลสาธิต',
          bg: '#e0f2fe',
        });
      }

      if (shouldRemindForDate(logs, today)) {
        alerts.push({
          id: 'daily-log-reminder',
          icon: '📝',
          title: today.getHours() >= 17
            ? 'ยังไม่พบบันทึกกิจกรรมประจำวัน'
            : 'เตือนบันทึกกิจกรรมเวลา 17:00',
          desc: 'มีแผนปลูกข้าวในเดือนนี้ และยังไม่มีบันทึกกิจกรรมประจำวันที่ตรงกับวันนี้',
          time: 'วันนี้ • 17:00',
          bg: '#e8f5e9',
        });
      }

      if (reminderStatus === 'permission-denied') {
        alerts.push({
          id: 'daily-log-permission',
          icon: '🔔',
          title: 'ยังไม่ได้อนุญาตการแจ้งเตือนบนอุปกรณ์',
          desc: 'เปิดสิทธิ์การแจ้งเตือนของ FarmerApp ในการตั้งค่าอุปกรณ์ เพื่อรับเตือนเวลา 17:00',
          time: 'ต้องดำเนินการ',
          bg: '#fff7ed',
        });
      } else if (reminderStatus === 'unsupported') {
        alerts.push({
          id: 'daily-log-web',
          icon: '📱',
          title: 'การเตือนเวลา 17:00 ใช้ได้บนแอปมือถือ',
          desc: 'เว็บเบราว์เซอร์ที่ปิดอยู่ไม่สามารถรับ local notification ได้',
          time: 'ข้อมูลแพลตฟอร์ม',
          bg: '#fff7ed',
        });
      } else if (reminderStatus === 'error') {
        alerts.push({
          id: 'daily-log-error',
          icon: '⚠️',
          title: 'ตั้งเวลาแจ้งเตือนไม่สำเร็จ',
          desc: 'ระบบยังไม่สามารถตั้งการเตือนบนอุปกรณ์ได้ กรุณาปิดแล้วเปิดแอปใหม่',
          time: 'ตรวจสอบระบบ',
          bg: '#fff7ed',
        });
      }

      alerts.push(
        {
          id: 'moisture-demo',
          icon: '💧',
          title: 'เตือนวัดความชื้น • ข้อมูลสาธิต',
          desc: 'รายการนี้เป็นตัวอย่าง ยังไม่มีแหล่งข้อมูลค่าความชื้นจริงในศูนย์แจ้งเตือน',
          time: 'ข้อมูลสาธิต',
          bg: '#e8f5e9',
        },
        {
          id: 'ics-demo',
          icon: '🌿',
          title: 'นัดตรวจภายใน (ICS) • ข้อมูลสาธิต',
          desc: 'เจ้าหน้าที่ ICS จะลงตรวจแปลงตามกฎเกษตรอินทรีย์ 10 ข้อ เตรียมสมุดบันทึกและแจ้งปัจจัยการผลิตที่ใช้ไว้ให้พร้อม',
          time: 'ข้อมูลสาธิต',
          bg: '#fffde7',
        }
      );
    } else {
      alerts.push(
        {
          id: 'officer-logs',
          icon: '📝',
          title: 'บันทึกฟาร์มที่บัญชีนี้อ่านได้',
          desc: `พบข้อมูล ${logs?.length || 0} รายการตามสิทธิ์ของบัญชี`,
          time: 'ข้อมูลในแอป',
          bg: '#cffafe',
        },
        {
          id: 'officer-visit-demo',
          icon: '📍',
          title: 'นัดหมายลงตรวจแปลง • ข้อมูลสาธิต',
          desc: 'ยังไม่มีแหล่งนัดหมายจริงเชื่อมต่อกับระบบ',
          time: 'ข้อมูลสาธิต',
          bg: '#e0f2fe',
        },
        {
          id: 'officer-ai-demo',
          icon: '🔬',
          title: 'สถานะระบบ AI • ข้อมูลสาธิต',
          desc: 'ข้อความสถานะนี้เป็นตัวอย่าง ไม่ได้อ้างว่าโมเดลได้รับการอัปเดตหรือมีความแม่นยำ 98%',
          time: 'ข้อมูลสาธิต',
          bg: '#ede9fe',
        }
      );
    }

    return (
      <ScrollView contentContainerStyle={st.scrollPad}>
        {/* ชื่อ "ศูนย์การแจ้งเตือน" อยู่ที่หัวจอของแท็บแล้ว */}
        {alerts.map((item) => (
          <View key={item.id} style={st.alertCard}>
            <View style={[st.alertIconBox, { backgroundColor: item.bg }]}>
              <Text style={{ fontSize: 22 }}>{item.icon}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={[st.alertTitle, { fontSize: fs(13) }]}>{item.title}</Text>
                <Text style={st.alertTime}>{item.time}</Text>
              </View>
              <Text style={[st.alertDesc, { fontSize: fs(12) }]}>{item.desc}</Text>
            </View>
          </View>
        ))}
      </ScrollView>
    );
  }

  // --- แท็บ 3: ราคา & ข่าวสาร ---
  if (activeTab === 'news') {
    return (
      <ScrollView contentContainerStyle={st.scrollPad}>
        <OfficialMarketWeatherCards />

        <View style={st.card}>
          <Text style={[st.sectionTitle, { fontSize: fs(14) }]}>📣 ประกาศจากกลุ่มวิสาหกิจชุมชน</Text>
          <View style={st.announceBox}>
            <Text style={{ fontSize: 10, color: '#92400e' }}>ข้อมูลสาธิต • ประธานกลุ่ม • 17 พ.ย. 2569</Text>
            <Text style={[st.alertTitle, { marginTop: 4, fontSize: fs(13) }]}>
              นัดสมาชิกนำตัวอย่างข้าวมาตรวจความชื้น
            </Text>
            <Text style={[st.alertDesc, { fontSize: fs(12) }]}>
              วันศุกร์ เวลา 09.00 น. ณ ศาลากลุ่ม ก่อนวางแผนจำหน่ายผลผลิต
            </Text>
          </View>
        </View>
      </ScrollView>
    );
  }

  // --- แท็บ 4: ตั้งค่า / บัญชี ---
  return (
    <ScrollView contentContainerStyle={st.scrollPad}>
      <View style={st.card}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={st.profileAvatar}>
            <Text style={{ color: '#fff', fontSize: 22, fontWeight: 'bold' }}>
              {user?.name ? user.name.charAt(0) : role === 'officer' ? 'จ' : 'ก'}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[st.sectionTitle, { marginBottom: 2, fontSize: fs(15) }]}>
              {user?.name || (role === 'officer' ? 'เจ้าหน้าที่สมศรี' : 'เกษตรกร')}
            </Text>
            <Text style={{ fontSize: 12, color: '#6b7280' }}>
              รหัส: {user?.id || '-'} • สถานะ: {isStaff(user) ? ROLE_LABEL[roleKey(user)] : 'สมาชิกเกษตรกร'}
            </Text>
          </View>
        </View>

        {onOpenProfile && (
          <TouchableOpacity style={st.outlineBtn} onPress={onOpenProfile}>
            <Text style={st.outlineBtnText}>👤 ดูข้อมูลโปรไฟล์และแปลงปลูกแบบเต็ม</Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={st.card}>
        <Text style={[st.sectionTitle, { fontSize: fs(14) }]}>⚙️ การตั้งค่าการใช้งาน</Text>
        <View style={[st.settingRow, { marginBottom: 6 }]}>
          <View style={{ flex: 1 }}>
            <Text style={[st.alertTitle, { fontSize: fs(13) }]}>ธีมมืด</Text>
            <Text style={st.alertDesc}>เปลี่ยนหน้าจอเป็นสีเข้ม สบายตาตอนกลางคืน</Text>
          </View>
          <Switch
            value={themeMode === 'dark'}
            onValueChange={(value) => setThemeMode(value ? 'dark' : 'light')}
            trackColor={{ true: isOfficer ? '#0ea5e9' : '#4caf50' }}
          />
        </View>
        <View style={st.settingRow}>
          <View style={{ flex: 1 }}>
            <Text style={[st.alertTitle, { fontSize: fs(13) }]}>โหมดตัวอักษรขนาดใหญ่</Text>
            <Text style={st.alertDesc}>ขยายขนาดตัวอักษรทุกหน้าในแอปจนกว่าจะปิด</Text>
          </View>
          <Switch value={largeText} onValueChange={handleToggleLargeText} trackColor={{ true: isOfficer ? '#0ea5e9' : '#4caf50' }} />
        </View>
      </View>

      <TouchableOpacity style={st.logoutFullBtn} onPress={onLogout}>
        <Text style={st.logoutFullText}>🚪 ออกจากระบบ</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const farmerSt = StyleSheet.create({
  // แถบล่างสีธีม มุมบนโค้ง แท็บที่เลือกอยู่เป็นแคปซูลสีเข้ม
  bottomNav: {
    boxShadow: '0 -4px 16px rgba(14, 59, 44, 0.12)',
    flexDirection: 'row',
    backgroundColor: '#54ffb1',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 8,
    paddingBottom: 10,
    paddingHorizontal: 6,
  },
  bottomNavPill: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, paddingVertical: 4, minWidth: 60, borderRadius: 999 },
  bottomNavPillActive: { backgroundColor: '#0e3b2c' },
  // ธีมมืด: แถบสีเข้ม แท็บที่เลือกเป็นแคปซูลสีธีม
  bottomNavDark: { backgroundColor: '#0e3b2c', boxShadow: '0 -4px 16px rgba(0, 0, 0, 0.35)', borderTopWidth: 1, borderTopColor: '#1d6b4e' },
  bottomNavPillActiveDark: { backgroundColor: '#54ffb1' },
  bottomNavTextActiveDark: { color: '#0e3b2c' },
  bottomNavItem: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  bottomNavIconWrap: { width: 44, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  bottomNavIconWrapActive: {},
  bottomNavIcon: { fontSize: 21, opacity: 0.75 },
  bottomNavActive: { opacity: 1 },
  bottomNavText: { fontSize: 11, color: '#0e3b2c', marginTop: 2, fontWeight: '600' },
  bottomNavTextActive: { color: '#54ffb1', fontWeight: 'bold' },
  badgeDot: {
    position: 'absolute',
    top: -3,
    right: 2,
    backgroundColor: '#ef4444',
    borderRadius: 8,
    minWidth: 16,
    height: 16,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 3,
  },
  badgeText: { color: '#fff', fontSize: 9, fontWeight: 'bold' },

  scrollPad: { padding: 14, gap: 12, paddingBottom: 24 },
  card: { boxShadow: '0 8px 20px rgba(34, 94, 52, 0.10)', borderColor: '#dcebdf', borderWidth: 1, borderBottomWidth: 3, borderBottomColor: '#c6dfcc', backgroundColor: '#ffffff', borderRadius: 22, padding: 16,},
  sectionTitle: { fontSize: 14, fontWeight: 'bold', color: '#1d2a22', marginBottom: 10 },

  // Chat
  chatContainer: { flex: 1, backgroundColor: '#f5f8f4' },
  chatMessages: { flex: 1, minHeight: 0 },
  chatHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
  },
  chatBubble: { maxWidth: '80%', padding: 10, borderRadius: 20},
  chatMe: { alignSelf: 'flex-end', backgroundColor: '#1f8a4c', borderBottomRightRadius: 4 },
  chatOther: { alignSelf: 'flex-start', backgroundColor: '#ffffff', borderBottomLeftRadius: 4, borderWidth: 1, borderColor: '#e5e7eb' },
  chatError: { backgroundColor: '#ffebee', borderColor: '#ef9a9a' },
  chatErrorText: { color: '#c62828' },
  chatSender: { fontSize: 10, fontWeight: 'bold', color: '#15693a', marginBottom: 2 },
  chatText: { fontSize: 13, color: '#1f2937' },
  chatGeneratedImage: { width: 240, height: 240, maxWidth: '100%', borderRadius: 14, marginTop: 8, backgroundColor: '#eef2ee' },
  chatTime: { fontSize: 9, color: '#9ca3af', alignSelf: 'flex-end', marginTop: 4 },
  chatSpeakButton: { alignSelf: 'flex-start', marginTop: 7, paddingVertical: 5, paddingHorizontal: 8, borderRadius: 999, backgroundColor: '#e8f5e9' },
  chatSpeakButtonText: { color: '#1d2a22', fontSize: 12, fontWeight: '600' },
  chatSpeechNotice: { color: '#8a4b08', fontSize: 11, marginTop: 4 },
  photoBar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: 10, backgroundColor: '#ffffff' },
  photoThumb: { width: 56, height: 56, borderRadius: 10 },
  photoChip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: '#c8d6c8' },
  riskRow: { flexDirection: 'row', flexWrap: 'wrap', borderTopWidth: 1, borderTopColor: '#e5e7eb', paddingTop: 6, marginTop: 6 },
  riskTopic: { flex: 1, fontWeight: 'bold', minWidth: 110 },
  riskLevel: { minWidth: 80 },
  riskReason: { width: '100%', color: '#6b7280' },
  chatInputRow: { flexDirection: 'row', padding: 10, backgroundColor: '#ffffff', borderTopWidth: 1, borderTopColor: '#e5e7eb', gap: 8 },
  chatInput: { flex: 1, backgroundColor: '#f3f4f6', borderRadius: 22, paddingHorizontal: 14, height: 42, fontSize: 13 },
  micBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#e8f5e9', borderWidth: 1, borderColor: '#c8d6c8', justifyContent: 'center', alignItems: 'center' },
  micBtnActive: { backgroundColor: '#ffebee', borderColor: '#ef9a9a' },
  micBtnText: { fontSize: 17 },
  sendBtn: { backgroundColor: '#1f8a4c', paddingHorizontal: 18, borderRadius: 20, justifyContent: 'center' },
  sendBtnDisabled: { backgroundColor: '#a5d6a7' },
  sendBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 13 },
  stopBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#1f2937', justifyContent: 'center', alignItems: 'center' },
  stopIcon: { width: 12, height: 12, borderRadius: 2, backgroundColor: '#ffffff' },

  // Alerts
  alertCard: { boxShadow: '0 8px 20px rgba(34, 94, 52, 0.10)', borderColor: '#dcebdf', borderWidth: 1, borderBottomWidth: 3, borderBottomColor: '#c6dfcc', flexDirection: 'row', backgroundColor: '#ffffff', padding: 12, borderRadius: 20, gap: 12, alignItems: 'center',},
  alertIconBox: { width: 46, height: 46, borderRadius: 18, justifyContent: 'center', alignItems: 'center', borderWidth: 1.5, borderColor: 'rgba(20,60,35,0.10)' },
  alertTitle: { fontSize: 13, fontWeight: 'bold', color: '#1f2937' },
  alertTime: { fontSize: 10, color: '#9ca3af' },
  alertDesc: { fontSize: 12, color: '#4b5563', marginTop: 2 },

  // News
  priceBox: { backgroundColor: '#f9fbe7', padding: 12, borderRadius: 18, borderLeftWidth: 4, borderLeftColor: '#2e7d32' },
  priceLabel: { fontSize: 12, color: '#4b5563' },
  priceVal: { fontSize: 18, fontWeight: 'bold', color: '#1d2a22', marginTop: 2 },
  weatherRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#f9fbe7', padding: 12, borderRadius: 18},
  weatherPill: { backgroundColor: '#e8f5e9', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10 },
  announceBox: { backgroundColor: '#f9fbe7', padding: 12, borderRadius: 18, borderLeftWidth: 4, borderLeftColor: '#7cb342' },

  // Settings
  profileAvatar: { borderColor: '#d9f5c4', borderWidth: 3, width: 52, height: 52, borderRadius: 26, backgroundColor: '#1f8a4c', justifyContent: 'center', alignItems: 'center' },
  outlineBtn: { marginTop: 12, borderWidth: 1, borderColor: '#2e7d32', borderRadius: 999, paddingVertical: 9, alignItems: 'center' },
  outlineBtnText: { color: '#15693a', fontWeight: 'bold', fontSize: 12 },
  settingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 },
  logoutFullBtn: { backgroundColor: '#fee2e2', borderWidth: 1, borderColor: '#fca5a5', borderRadius: 18, paddingVertical: 13, alignItems: 'center' },
  logoutFullText: { color: '#b91c1c', fontWeight: 'bold', fontSize: 14 },
});

// โทนฟ้าของเจ้าหน้าที่: ใช้โครงเดียวกับเกษตรกร เปลี่ยนเฉพาะสี
const OFFICER_COLORS = {
  bottomNavPillActive: { backgroundColor: '#0f3147' },
  bottomNavText: { color: '#0f3147' },
  bottomNavTextActive: { color: '#94e4ff', fontWeight: 'bold' },
  bottomNav: { backgroundColor: '#94e4ff', boxShadow: '0 -4px 16px rgba(15, 49, 71, 0.12)' },
  card: { borderColor: '#d9e8f8', borderBottomColor: '#c2d9f2' },
  alertCard: { borderColor: '#d9e8f8', borderBottomColor: '#c2d9f2' },
  sectionTitle: { color: '#0c4a6e' },
  chatContainer: { backgroundColor: '#eff7ff' },
  chatSpeakButton: { backgroundColor: '#e0f2fe' },
  chatSpeakButtonText: { color: '#0369a1' },
  chatMe: { backgroundColor: '#1d7fd1' },
  chatSender: { color: '#0369a1' },
  micBtn: { backgroundColor: '#e0f2fe', borderColor: '#bae6fd' },
  sendBtn: { backgroundColor: '#1d8fe0' },
  sendBtnDisabled: { backgroundColor: '#a9d4f5' },
  priceBox: { backgroundColor: '#f0f9ff', borderLeftColor: '#0284c7' },
  priceVal: { color: '#0c4a6e' },
  weatherRow: { backgroundColor: '#f0f9ff' },
  weatherPill: { backgroundColor: '#e0f2fe' },
  announceBox: { backgroundColor: '#f0f9ff', borderLeftColor: '#38bdf8' },
  profileAvatar: { backgroundColor: '#1d7fd1', borderColor: '#cde8ff' },
  outlineBtn: { borderColor: '#0284c7' },
  outlineBtnText: { color: '#0369a1' },
};

const officerSt = { ...farmerSt };
Object.entries(OFFICER_COLORS).forEach(([key, colors]) => {
  officerSt[key] = StyleSheet.flatten([farmerSt[key], colors]);
});
