import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  StyleSheet,
} from 'react-native';
import { View } from './ui/Primitives';
import { TouchableOpacity } from './ui/Touch';
import { Text } from './ui/Typography';

const BUTTON_SIZE = 48;
const EDGE_PADDING = 16;
const BOTTOM_OFFSET = 88;
const BOTTOM_CLEARANCE = 76;
const TOP_PADDING = 12;
const DRAG_THRESHOLD = 6;

function constrainPosition(position, width, height) {
  const minX = Math.min(0, 2 * EDGE_PADDING + BUTTON_SIZE - width);
  const minY = Math.min(0, TOP_PADDING + BOTTOM_OFFSET + BUTTON_SIZE - height);
  const maxY = Math.max(0, BOTTOM_OFFSET - BOTTOM_CLEARANCE);

  return {
    x: Math.max(minX, Math.min(0, position.x)),
    y: Math.max(minY, Math.min(maxY, position.y)),
  };
}

// ตำแหน่งเริ่มต้นกลางจอ (วัดเป็นระยะเลื่อนจากมุมขวาล่าง)
const middleOf = (height) => ({ x: 0, y: BOTTOM_OFFSET + BUTTON_SIZE / 2 - height / 2 });

// middle = เริ่มที่ขอบขวากลางจอแทนมุมขวาล่าง · buttonRef = ให้หน้าสอนใช้แอปหาตำแหน่งปุ่มจริงได้ แม้ผู้ใช้ลากไปที่อื่น
export default function FloatingAssistantButton({ onPress, color = '#1f8a4c', middle = false, buttonRef }) {
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const positionRef = useRef(position);
  const draggedRef = useRef(false);
  const justDraggedRef = useRef(false); // บนเว็บ ปล่อยเมาส์หลังลากจะนับเป็นการกดด้วย
  const touchStartRef = useRef(null);
  const dragStartRef = useRef(null);
  const { width, height } = viewport;

  const handleLayout = useCallback((event) => {
    const { width: nextWidth, height: nextHeight } = event.nativeEvent.layout;
    setViewport((current) =>
      current.width === nextWidth && current.height === nextHeight
        ? current
        : { width: nextWidth, height: nextHeight }
    );
  }, []);

  useEffect(() => {
    const start = middle && height && !draggedRef.current ? middleOf(height) : positionRef.current;
    const constrainedPosition = constrainPosition(start, width, height);
    positionRef.current = constrainedPosition;
    setPosition(constrainedPosition);
  }, [width, height, middle]);

  const handleTouchStartCapture = useCallback((event) => {
    const { pageX, pageY } = event.nativeEvent;
    touchStartRef.current = { x: pageX, y: pageY };
    justDraggedRef.current = false;
    return false;
  }, []);

  const handleMoveShouldSetResponder = useCallback((event) => {
    const touchStart = touchStartRef.current;
    if (!touchStart) return false;

    return (
      Math.abs(event.nativeEvent.pageX - touchStart.x) > DRAG_THRESHOLD ||
      Math.abs(event.nativeEvent.pageY - touchStart.y) > DRAG_THRESHOLD
    );
  }, []);

  const handleResponderGrant = useCallback(() => {
    if (!touchStartRef.current) return;
    dragStartRef.current = {
      ...positionRef.current,
      startX: touchStartRef.current.x,
      startY: touchStartRef.current.y,
    };
  }, []);

  const handleResponderMove = useCallback(
    (event) => {
      const dragStart = dragStartRef.current;
      if (!dragStart) return;

      const nextPosition = constrainPosition(
        {
          x: dragStart.x + event.nativeEvent.pageX - dragStart.startX,
          y: dragStart.y + event.nativeEvent.pageY - dragStart.startY,
        },
        width,
        height
      );
      draggedRef.current = true;
      justDraggedRef.current = true;
      positionRef.current = nextPosition;
      setPosition(nextPosition);
    },
    [width, height]
  );

  const handleResponderEnd = useCallback(() => {
    touchStartRef.current = null;
    dragStartRef.current = null;
  }, []);

  return (
    <View
      pointerEvents="box-none"
      style={StyleSheet.absoluteFill}
      onLayout={handleLayout}
      onStartShouldSetResponderCapture={handleTouchStartCapture}
      onMoveShouldSetResponderCapture={handleMoveShouldSetResponder}
      onMoveShouldSetResponder={handleMoveShouldSetResponder}
      onResponderGrant={handleResponderGrant}
      onResponderMove={handleResponderMove}
      onResponderRelease={handleResponderEnd}
      onResponderTerminate={handleResponderEnd}
    >
      <View
        ref={buttonRef}
        collapsable={false}
        style={[
          styles.position,
          middle && !height && { opacity: 0 },
          { transform: [{ translateX: position.x }, { translateY: position.y }] },
        ]}
      >
        <TouchableOpacity
          style={[styles.button, { backgroundColor: color }]}
          onPress={() => {
            if (!justDraggedRef.current) onPress?.();
          }}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="เปิดห้องปรึกษา AI"
          accessibilityHint="ลากเพื่อย้ายตำแหน่งปุ่ม"
        >
          <Text style={styles.icon}>🤖</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  position: {
    position: 'absolute',
    right: EDGE_PADDING,
    bottom: BOTTOM_OFFSET,
    zIndex: 1000,
    elevation: 10,
  },
  button: {
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
    borderRadius: BUTTON_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1f8a4c',
    borderWidth: 2,
    borderColor: '#ffffff',
    boxShadow: '0 3px 10px rgba(0, 0, 0, 0.25)',
  },
  icon: {
    fontSize: 23,
  },
});
