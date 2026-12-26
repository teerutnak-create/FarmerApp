import React, { useState, useRef, useEffect } from 'react';
import {
  StyleSheet,
  Alert,
  Platform,
  Image,
} from 'react-native';
import { View, ScrollView, ActivityIndicator, SafeAreaView, KeyboardAvoidingView } from '../components/ui/Primitives';
import { TouchableOpacity } from '../components/ui/Touch';
import { Text, TextInput } from '../components/ui/Typography';
import { requestAssistant, requestGeneratedImage } from '../lib/assistantApi';
import { playSpeech, stopSpeechPlayback } from '../lib/speechPlayback';
import { pickPhoto } from '../lib/pickPhoto';

const WELCOME_MESSAGE = {
  id: 'welcome',
  role: 'assistant',
  content:
    'สวัสดีครับ ผมคือผู้ช่วยเกษตรอัจฉริยะ ต.ผักไหม มีข้อสงสัยเรื่องการปลูกข้าวหอมมะลิ 105 การใส่ปุ๋ย การจัดการน้ำ หรือเกษตรอินทรีย์และการตรวจ ICS พิมพ์ถามได้เลยครับ',
};

const isImageRequest = (text) =>
  /สร้างรูป|วาดรูป|generate (an? )?image|create (an? )?image|draw (an? )?picture|รูปภาพประกอบ/i.test(
    String(text || '')
  );

async function fetchMoistureHistory() {
  const configuredUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');
  const baseUrl =
    configuredUrl ||
    (Platform.OS === 'android' || Platform.OS === 'ios'
      ? 'https://farmer-rho-lime.vercel.app'
      : '');

  let endpoint = baseUrl;
  if (endpoint && !/\/api\/sensor$/i.test(endpoint)) {
    endpoint = /\/api$/i.test(endpoint)
      ? `${endpoint}/sensor?history=24h`
      : `${endpoint}/api/sensor?history=24h`;
  }
  if (!endpoint) endpoint = '/api/sensor?history=24h';

  try {
    const response = await fetch(endpoint);
    if (!response.ok) return [];
    const data = await response.json();
    return Array.isArray(data.history) ? data.history : [];
  } catch (error) {
    console.error('Loading moisture history for growth chart failed:', error);
    return [];
  }
}

function GrowthChart({ history }) {
  if (!Array.isArray(history) || history.length < 2) return null;

  const points = history.slice(-12);
  const maxMoisture = Math.max(...points.map((point) => point.moisture), 1);
  const first = points[0];
  const last = points[points.length - 1];
  const elapsedHours = Math.max(
    (new Date(last.recordedAt) - new Date(first.recordedAt)) / 3600000,
    0.1
  );
  const changePerHour = (last.moisture - first.moisture) / elapsedHours;
  const firstTime = new Date(first.recordedAt).toLocaleTimeString('th-TH', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const lastTime = new Date(last.recordedAt).toLocaleTimeString('th-TH', {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <View style={styles.growthChart}>
      <Text style={styles.growthChartTitle}>กราฟแนวโน้มความชื้นดิน 24 ชั่วโมง</Text>
      <View style={styles.growthChartBars}>
        {points.map((point, index) => (
          <View key={`${point.recordedAt}-${index}`} style={styles.growthBarColumn}>
            <Text style={styles.growthBarValue}>{point.moisture.toFixed(1)}</Text>
            <View
              style={[
                styles.growthBar,
                { height: Math.max(12, (point.moisture / maxMoisture) * 92) },
              ]}
            />
          </View>
        ))}
      </View>
      <View style={styles.growthChartFooter}>
        <Text style={styles.growthChartTime}>{firstTime}</Text>
        <Text style={styles.growthChartTime}>{lastTime}</Text>
      </View>
      <Text style={styles.growthChartSummary}>
        อัตราเปลี่ยนเฉลี่ย {changePerHour >= 0 ? '+' : ''}{changePerHour.toFixed(2)} จุดต่อชั่วโมง
      </Text>
    </View>
  );
}

export default function AssistantScreen(props) {
  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState([WELCOME_MESSAGE]);
  const [loading, setLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [speechNotices, setSpeechNotices] = useState({});
  const [photo, setPhoto] = useState(null); // รูปที่รอส่ง
  const [showPhotoMenu, setShowPhotoMenu] = useState(false);
  const scrollViewRef = useRef(null);
  const assistantRequestRef = useRef(null);
  const speechRecognitionRef = useRef(null);
  const nativeVoiceRef = useRef(null);
  const voiceBasePromptRef = useRef('');

  const setVoiceTranscript = (transcript) => {
    const text = transcript.trim();
    if (!text) return;
    const basePrompt = voiceBasePromptRef.current;
    setPrompt(basePrompt ? `${basePrompt} ${text}` : text);
  };

  useEffect(() => {
    setTimeout(() => {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    }, 100);
  }, [messages, loading]);

  useEffect(() => {
    return () => {
      assistantRequestRef.current?.abort();
      assistantRequestRef.current = null;
      stopSpeechPlayback();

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

  const handleBack = () => {
    if (typeof props.onBack === 'function') return props.onBack();
    if (typeof props.onClose === 'function') return props.onClose();
    if (typeof props.goBack === 'function') return props.goBack();
    if (props.navigation && typeof props.navigation.goBack === 'function') {
      return props.navigation.goBack();
    }

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.history.length > 1) {
        window.history.back();
      } else {
        window.location.href = '/';
      }
    }
  };

  const handleClearChat = () => {
    if (loading) return;
    setMessages([WELCOME_MESSAGE]);
    setPhoto(null);
  };

  const speakAnswer = async (content, messageId) => {
    const setNotice = (notice) => {
      setSpeechNotices((current) => ({ ...current, [messageId]: notice }));
    };
    setNotice('');
    try {
      await playSpeech(content, (error) => {
        setNotice(`เล่นเสียงไม่ได้: ${error.message || 'กรุณาลองอีกครั้ง'}`);
      }, messageId);
    } catch (error) {
      setNotice(`เล่นเสียงไม่ได้: ${error.message || 'กรุณาลองอีกครั้ง'}`);
    }
  };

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

    voiceBasePromptRef.current = prompt.trimEnd();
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
          event.error || 'กรุณาตรวจสอบสิทธิ์ไมโครโฟนและลองพูดอีกครั้ง'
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

  const askAI = async () => {
    const textToSend = prompt.trim() || (photo ? 'พืชในรูปนี้เป็นโรคอะไร' : '');
    if (!textToSend || loading) return;

    const userMsg = {
      id: Date.now().toString(),
      role: 'user',
      content: textToSend,
      ...(photo && { imageUrl: photo.uri, imageData: photo.dataUrl }),
    };

    const updatedMessages = [...messages, userMsg];
    setMessages(updatedMessages);
    setPrompt('');
    setPhoto(null);
    setShowPhotoMenu(false);
    setLoading(true);
    const controller = new AbortController();
    assistantRequestRef.current = controller;

    try {
      if (!userMsg.imageData && isImageRequest(textToSend)) {
        const image = await requestGeneratedImage(textToSend, controller.signal);
        setMessages((prev) => [
          ...prev,
          {
            id: (Date.now() + 1).toString(),
            role: 'assistant',
            content: 'สร้างรูปตามคำขอแล้ว',
            imageUrl: `data:${image.mimeType};base64,${image.base64}`,
          },
        ]);
        return;
      }

      const asksForGrowthAnalysis =
        /กราฟ|เติบโต|โตขึ้น|อัตราการเติบโต|การเจริญเติบโต|อัตราเปลี่ยน/i.test(textToSend);
      const growthHistory = asksForGrowthAnalysis ? await fetchMoistureHistory() : [];

      // ส่งประวัติการคุย (ตัดข้อความต้อนรับเริ่มต้นออก) เพื่อให้ AI จำบริบทต่อเนื่องได้
      const historyForApi = updatedMessages
        .filter((m) => m.id !== 'welcome')
        .map(({ role, content }) => ({ role, content }));
      // ส่งเฉพาะรูปล่าสุด เพื่อให้ถามต่อจากรูปเดิมได้โดยข้อมูลไม่ใหญ่เกิน
      const photoMsg = updatedMessages.filter((m) => m.imageData).pop();
      if (photoMsg) {
        const at = updatedMessages.filter((m) => m.id !== 'welcome').indexOf(photoMsg);
        historyForApi[at].image = photoMsg.imageData;
      }

      const text = await requestAssistant(historyForApi, props.context || '', controller.signal);

      const aiMsg = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: text,
        growthHistory,
      };
      setMessages((prev) => [...prev, aiMsg]);
    } catch (err) {
      if (controller.signal.aborted) return;
      const errMsg = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: 'เกิดข้อผิดพลาด: ' + err.message,
        isError: true,
      };
      setMessages((prev) => [...prev, errMsg]);
    } finally {
      if (assistantRequestRef.current === controller) {
        assistantRequestRef.current = null;
        setLoading(false);
      }
    }
  };

  const stopAI = () => {
    const controller = assistantRequestRef.current;
    if (!controller) return;
    assistantRequestRef.current = null;
    controller.abort();
    setLoading(false);
  };

  const handleKeyPress = (e) => {
    if (e.nativeEvent.key === 'Enter' && !e.nativeEvent.shiftKey) {
      e.preventDefault?.();
      askAI();
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* แถบด้านบน */}
        <View style={styles.header}>
          <TouchableOpacity style={styles.backButton} onPress={handleBack} activeOpacity={0.7}>
            <Text style={styles.backButtonText}>← ย้อนกลับ</Text>
          </TouchableOpacity>

          <Text style={styles.title} numberOfLines={1}>
            ผู้ช่วยเกษตรอัจฉริยะ (ต.ผักไหม)
          </Text>

          <TouchableOpacity style={styles.clearButton} onPress={handleClearChat} activeOpacity={0.7}>
            <Text style={styles.clearButtonText}>ล้างแชต</Text>
          </TouchableOpacity>
        </View>

        {/* พื้นที่แสดงข้อความแชตโต้ตอบ */}
        <ScrollView
          ref={scrollViewRef}
          style={styles.chatArea}
          contentContainerStyle={styles.chatContent}
          onContentSizeChange={() => scrollViewRef.current?.scrollToEnd({ animated: true })}
        >
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <View
                key={msg.id}
                style={[
                  styles.messageRow,
                  isUser ? styles.userRow : styles.aiRow,
                ]}
              >
                {!isUser && (
                  <Text style={styles.senderLabel}>ผู้ช่วยเกษตรอัจฉริยะ</Text>
                )}
                <View
                  style={[
                    styles.bubble,
                    isUser ? styles.userBubble : styles.aiBubble,
                    msg.isError && styles.errorBubble,
                  ]}
                >
                  <Text
                    style={[
                      styles.messageText,
                      isUser ? styles.userText : styles.aiText,
                      msg.isError && styles.errorText,
                    ]}
                  >
                    {msg.content}
                  </Text>
                  {msg.imageUrl ? (
                    <Image
                      source={{ uri: msg.imageUrl }}
                      style={styles.generatedImage}
                      resizeMode="contain"
                      accessibilityLabel={isUser ? 'รูปพืชที่ส่งให้ตรวจ' : 'รูปภาพที่ผู้ช่วย AI สร้าง'}
                    />
                  ) : null}
                  {!isUser && msg.growthHistory?.length >= 2 && (
                    <GrowthChart history={msg.growthHistory} />
                  )}
                  {!isUser && !msg.isError && (
                    <TouchableOpacity
                      style={styles.speakButton}
                      onPress={() => speakAnswer(msg.content, msg.id)}
                      activeOpacity={0.75}
                      accessibilityRole="button"
                      accessibilityLabel="ฟังคำตอบของผู้ช่วย AI"
                    >
                      <Text style={styles.speakButtonText}>🔊 ฟังคำตอบ</Text>
                    </TouchableOpacity>
                  )}
                  {speechNotices[msg.id] ? (
                    <Text style={styles.speechNotice}>{speechNotices[msg.id]}</Text>
                  ) : null}
                </View>
              </View>
            );
          })}

          {loading && (
            <View style={[styles.messageRow, styles.aiRow]}>
              <Text style={styles.senderLabel}>ผู้ช่วยเกษตรอัจฉริยะ</Text>
              <View style={[styles.bubble, styles.aiBubble, styles.loadingBubble]}>
                <ActivityIndicator size="small" color="#2e7d32" />
                <Text style={styles.loadingText}>กำลังพิมพ์คำตอบ...</Text>
              </View>
            </View>
          )}
        </ScrollView>

        {/* แถบพิมพ์ข้อความด้านล่าง */}
        {(showPhotoMenu || photo) && !loading && (
          <View style={styles.photoBar}>
            {photo && <Image source={{ uri: photo.uri }} style={styles.photoThumb} />}
            {photo ? (
              <TouchableOpacity style={styles.photoChip} onPress={() => setPhoto(null)}>
                <Text>✕ เอารูปออก</Text>
              </TouchableOpacity>
            ) : (
              <>
                <TouchableOpacity style={styles.photoChip} onPress={() => choosePhoto(true)}>
                  <Text>📷 ถ่ายรูปพืช</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.photoChip} onPress={() => choosePhoto(false)}>
                  <Text>🖼️ เลือกจากเครื่อง</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        )}

        <View style={styles.inputBar}>
          <TouchableOpacity
            style={styles.micButton}
            onPress={() => setShowPhotoMenu((shown) => !shown)}
            disabled={loading}
            accessibilityRole="button"
            accessibilityLabel="แนบรูปพืชเพื่อถามโรค"
          >
            <Text style={styles.micButtonText}>📷</Text>
          </TouchableOpacity>
          <TextInput
            style={styles.input}
            placeholder="พิมพ์คำถามหรือกดไมโครโฟน..."
            placeholderTextColor="#888"
            value={prompt}
            onChangeText={(text) => {
              setPrompt(text);
              if (isListening) voiceBasePromptRef.current = text.trimEnd();
            }}
            onKeyPress={handleKeyPress}
            blurOnSubmit={false}
            multiline
          />
          <TouchableOpacity
            style={[styles.micButton, isListening && styles.micButtonActive]}
            onPress={handleVoiceInput}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={isListening ? 'หยุดฟังเสียง' : 'เริ่มพูดคำถาม'}
          >
            <Text style={styles.micButtonText}>{isListening ? '⏹️' : '🎙️'}</Text>
          </TouchableOpacity>
          {loading ? (
            <TouchableOpacity
              style={[styles.sendButton, styles.stopButton]}
              onPress={stopAI}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="หยุดการคิดคำตอบ"
            >
              <View style={styles.stopIcon} />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={[styles.sendButton, !prompt.trim() && !photo && styles.sendButtonDisabled]}
              onPress={askAI}
              disabled={!prompt.trim() && !photo}
              activeOpacity={0.8}
            >
              <Text style={styles.sendButtonText}>ส่ง</Text>
            </TouchableOpacity>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#f5f8f4',
  },
  container: {
    flex: 1,
    backgroundColor: '#f5f8f4',
  },
  header: {
    boxShadow: '0 6px 18px rgba(34, 94, 52, 0.10)',
    borderBottomRightRadius: 24,
    borderBottomLeftRadius: 24,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#dce5dc',
  },
  backButton: {
    backgroundColor: '#e8f5e9',
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 999,
    marginRight: 10,
    borderWidth: 1,
    borderColor: '#2e7d32',
  },
  backButtonText: {
    color: '#1d2a22',
    fontWeight: 'bold',
    fontSize: 14,
  },
  title: {
    fontSize: 17,
    fontWeight: 'bold',
    color: '#1d2a22',
    flex: 1,
  },
  clearButton: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: '#f5f5f5',
    borderWidth: 1,
    borderColor: '#ccc',
  },
  clearButtonText: {
    fontSize: 13,
    color: '#555',
    fontWeight: '600',
  },
  chatArea: {
    flex: 1,
  },
  chatContent: {
    padding: 16,
    paddingBottom: 24,
  },
  messageRow: {
    marginBottom: 14,
    maxWidth: '85%',
  },
  userRow: {
    alignSelf: 'flex-end',
    alignItems: 'flex-end',
  },
  aiRow: {
    alignSelf: 'flex-start',
    alignItems: 'flex-start',
  },
  senderLabel: {
    fontSize: 12,
    color: '#15693a',
    fontWeight: 'bold',
    marginBottom: 4,
    marginLeft: 4,
  },
  bubble: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 22,
  },
  userBubble: {
    backgroundColor: '#1f8a4c',
    borderBottomRightRadius: 4,
  },
  aiBubble: {
    boxShadow: '0 6px 18px rgba(34, 94, 52, 0.10)',
    backgroundColor: '#ffffff',
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderColor: '#e3ebe4',
  },
  errorBubble: {
    backgroundColor: '#ffebee',
    borderColor: '#ef9a9a',
  },
  loadingBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  messageText: {
    fontSize: 16,
    lineHeight: 23,
  },
  userText: {
    color: '#ffffff',
  },
  aiText: {
    color: '#222222',
  },
  growthChart: {
    marginTop: 12,
    padding: 10,
    borderRadius: 18,
    backgroundColor: '#f1f8f1',
    borderWidth: 1,
    borderColor: '#c8e6c9',
  },
  growthChartTitle: {
    color: '#1d2a22',
    fontSize: 14,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  growthChartBars: {
    height: 118,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 3,
  },
  growthBarColumn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  growthBarValue: {
    fontSize: 9,
    color: '#33691e',
    marginBottom: 2,
  },
  growthBar: {
    width: '72%',
    minWidth: 6,
    maxWidth: 18,
    borderRadius: 4,
    backgroundColor: '#66bb6a',
  },
  growthChartFooter: {
    marginTop: 4,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  growthChartTime: {
    fontSize: 10,
    color: '#4e5d4e',
  },
  growthChartSummary: {
    marginTop: 8,
    color: '#1d2a22',
    fontSize: 12,
    fontWeight: 'bold',
  },
  speakButton: {
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingVertical: 5,
    paddingHorizontal: 8,
    borderRadius: 999,
    backgroundColor: '#e8f5e9',
  },
  speakButtonText: {
    color: '#1d2a22',
    fontSize: 13,
    fontWeight: '600',
  },
  speechNotice: {
    color: '#8a4b08',
    fontSize: 12,
    marginTop: 4,
  },
  generatedImage: {
    width: 240,
    height: 240,
    maxWidth: '100%',
    borderRadius: 14,
    marginTop: 8,
    backgroundColor: '#eef2ee',
  },
  errorText: {
    color: '#c62828',
  },
  loadingText: {
    fontSize: 15,
    color: '#555',
  },
  photoBar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: 10, backgroundColor: '#ffffff' },
  photoThumb: { width: 56, height: 56, borderRadius: 10 },
  photoChip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: '#c8d6c8' },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    padding: 10,
    backgroundColor: '#ffffff',
    borderTopWidth: 1,
    borderTopColor: '#dce5dc',
    gap: 8,
  },
  input: {
    flex: 1,
    backgroundColor: '#f8faf8',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
    minHeight: 44,
    maxHeight: 110,
    borderWidth: 1,
    borderColor: '#c8d6c8',
    fontSize: 16,
    color: '#222',
  },
  micButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#e8f5e9',
    borderWidth: 1,
    borderColor: '#c8d6c8',
    justifyContent: 'center',
    alignItems: 'center',
  },
  micButtonActive: {
    backgroundColor: '#ffebee',
    borderColor: '#ef9a9a',
  },
  micButtonText: {
    fontSize: 18,
  },
  sendButton: {
    backgroundColor: '#1f8a4c',
    paddingHorizontal: 20,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendButtonDisabled: {
    backgroundColor: '#a5d6a7',
  },
  stopButton: {
    width: 44,
    paddingHorizontal: 0,
    backgroundColor: '#1f2937',
  },
  stopIcon: {
    width: 12,
    height: 12,
    borderRadius: 2,
    backgroundColor: '#ffffff',
  },
  sendButtonText: {
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: 16,
  },
});