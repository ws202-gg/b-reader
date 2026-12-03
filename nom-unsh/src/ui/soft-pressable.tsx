import { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, type PressableProps } from 'react-native';
import { useStyle } from '../theme/theme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function SoftPressable({
  style, children, disabled, onPressIn, onPressOut, ...props
}: PressableProps) {
  const { reduceMotion } = useStyle();
  const scale = useRef(new Animated.Value(1)).current;
  const [pressed, setPressed] = useState(false);
  const resolved = StyleSheet.flatten(typeof style === 'function' ? style({ pressed }) : style);

  useEffect(() => {
    if (reduceMotion || disabled) {
      scale.stopAnimation();
      scale.setValue(1);
      setPressed(false);
    }
    return () => scale.stopAnimation();
  }, [scale, reduceMotion, disabled]);

  function animate(toValue: number) {
    scale.stopAnimation();
    if (reduceMotion || disabled) {
      scale.setValue(1);
      return;
    }
    Animated.spring(scale, {
      toValue,
      stiffness: 300,
      damping: 26,
      mass: 0.7,
      overshootClamping: true,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }

  return (
    <AnimatedPressable
      {...props}
      disabled={disabled}
      onPressIn={event => {
        setPressed(true);
        animate(0.99);
        onPressIn?.(event);
      }}
      onPressOut={event => {
        setPressed(false);
        animate(1);
        onPressOut?.(event);
      }}
      style={[resolved, { transform: [...(Array.isArray(resolved?.transform) ? resolved.transform : []), { scale }] }]}
    >
      {typeof children === 'function' ? children({ pressed }) : children}
    </AnimatedPressable>
  );
}
