import React, { useId, useState } from 'react';
import { StyleSheet } from 'react-native';
import { View } from './ui/Primitives';
import { TouchableOpacity } from './ui/Touch';
import { Text } from './ui/Typography';
import { playSpeech } from '../lib/speechPlayback';
import { buildReadAloudText } from '../lib/readAloudText';

function getTextFromChildren(children) {
  if (children == null || typeof children === 'boolean') return '';
  if (typeof children === 'string' || typeof children === 'number') {
    return String(children);
  }
  if (Array.isArray(children)) return children.map(getTextFromChildren).join('');
  if (React.isValidElement(children)) return getTextFromChildren(children.props.children);
  return '';
}

export default function ReadAloudLabel({
  children,
  text,
  color = '#166534',
  textStyle,
  containerStyle,
}) {
  const spokenLabel = getTextFromChildren(children);
  const spokenText = buildReadAloudText(spokenLabel, text);
  const playbackId = useId();
  const [speechNotice, setSpeechNotice] = useState('');

  const speak = async () => {
    setSpeechNotice('');
    try {
      await playSpeech(spokenText, (error) => {
        setSpeechNotice(`เล่นเสียงไม่ได้: ${error.message || 'กรุณาลองอีกครั้ง'}`);
      }, playbackId);
    } catch (error) {
      setSpeechNotice(`เล่นเสียงไม่ได้: ${error.message || 'กรุณาลองอีกครั้ง'}`);
    }
  };

  return (
    <View>
      <View style={[styles.row, containerStyle]}>
        <Text style={[styles.label, textStyle]}>{children}</Text>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`ฟังคำอธิบาย: ${spokenText}`}
          accessibilityHint="แตะเพื่อฟังคำอธิบายหัวข้อนี้"
          onPress={speak}
          style={[styles.button, { borderColor: color }]}
          hitSlop={4}
        >
          <Text style={[styles.icon, { color }]} accessibilityElementsHidden>
            🔊
          </Text>
        </TouchableOpacity>
      </View>
      {speechNotice ? <Text style={styles.speechNotice}>{speechNotice}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  label: {
    flexShrink: 1,
  },
  button: {
    boxShadow: '0 2px 6px rgba(34, 94, 52, 0.16)',
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {
    fontSize: 14,
  },
  speechNotice: {
    color: '#8a4b08',
    fontSize: 12,
    marginTop: 2,
  },
});
