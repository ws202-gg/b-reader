import { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Text, useWindowDimensions, View } from 'react-native';
import { brand, useStyle } from '../theme/theme';
import { Icon, Label, Row } from '../ui/elements';
import { SoftPressable } from '../ui/soft-pressable';

const { blue, pale, ink, muted } = brand;

// Decorative previews describe features; no sample books are added to the library.
function Illustration({ page }: { page: number }) {
  const { t } = useStyle();
  return <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={{ height: 258, alignItems: 'center', justifyContent: 'center' }}>
    <View style={{ position: 'absolute', width: 260, height: 240, borderRadius: 120, backgroundColor: '#dcefff', transform: [{ rotate: '-12deg' }] }} />
    <View style={{ position: 'absolute', left: 24, top: 45, transform: [{ rotate: '-12deg' }] }}><Icon name="star" size={22} color="#6ac4ef" filled /></View>
    <View style={{ position: 'absolute', right: 24, bottom: 35 }}><Icon name="add" size={16} color="#78bce1" /></View>
    <View style={{ position: 'absolute', right: 40, top: 26, width: 7, height: 7, borderRadius: 4, backgroundColor: '#70c4e9' }} />
    <View style={{ width: 172, height: 206, borderRadius: 18, backgroundColor: '#c9e6fb', transform: [{ rotate: '-9deg' }, { translateX: -8 }], position: 'absolute' }} />
    <View style={{ width: 172, height: 206, borderRadius: 18, backgroundColor: '#ffffff', padding: 22,
      borderWidth: 1, borderColor: '#d6e9f7', boxShadow: '0px 12px 28px rgba(37, 99, 145, 0.12)', gap: 12 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Icon name={page === 0 ? 'file' : page === 1 ? 'text' : 'book'} size={28} color={blue} />
        <View style={{ width: 14, height: 27, backgroundColor: '#8bd1f5', borderBottomLeftRadius: 5, borderBottomRightRadius: 5 }} />
      </Row>
      {[100, 80, 100, 65].map((width, i) => <View key={i} style={{ height: i === 0 ? 8 : 5, width: `${width}%`, borderRadius: 4, backgroundColor: i === 0 ? '#b6ddf6' : '#e4edf3' }} />)}
      {page === 1 ? <Text style={{ color: blue, fontSize: 26, fontStyle: 'italic', marginTop: 8 }}>Aa</Text>
        : <View style={{ flexDirection: 'row', gap: 5, marginTop: 6 }}>
          {[0, 1, 2].map(i => <View key={i} style={{ flex: 1, height: 37, borderRadius: 5, backgroundColor: ['#bce4f9', '#dde9fd', '#c8eae5'][i] }} />)}
        </View>}
    </View>
    {page === 1 ? <View style={{ position: 'absolute', right: 58, top: 85, width: 17, height: 117, backgroundColor: blue, borderRadius: 7, transform: [{ rotate: '32deg' }], borderBottomWidth: 16, borderBottomColor: '#f1ce9e' }} />
      : <View style={{ position: 'absolute', right: 26, top: 69, width: 60, height: 60, borderRadius: 20,
        backgroundColor: blue, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '8deg' }] }}>
        <Icon name={page === 0 ? 'add' : 'search'} color="#fff" size={30} />
      </View>}
    <View style={{ position: 'absolute', left: 23, bottom: 13, paddingVertical: 12, paddingHorizontal: 15, borderRadius: 14,
      backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#d9edf9', flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Icon name={page === 0 ? 'circleCheck' : page === 1 ? 'text' : 'bookmark'} size={18} color={blue} />
      <Text style={{ color: ink, fontSize: 12, fontWeight: '600' }}>{[t.tourFileBadge, t.tourWriteBadge, t.tourSearchBadge][page]}</Text>
    </View>
  </View>;
}

export function WelcomeScreen({ onLogin, onRegister, onGuest, signedIn = false }: {
  onLogin: () => void; onRegister: () => void; onGuest: () => void; signedIn?: boolean;
}) {
  const { t, reduceMotion } = useStyle();
  const { height } = useWindowDimensions();
  const [page, setPage] = useState(0);
  const opacity = useRef(new Animated.Value(1)).current;
  const touch = useRef({ x: 0, y: 0 });
  const slides = [
    { title: t.tourImportTitle, body: t.tourImportBody },
    { title: t.tourWriteTitle, body: t.tourWriteBody },
    { title: t.tourSearchTitle, body: t.tourSearchBody },
  ];
  useEffect(() => {
    if (reduceMotion) { opacity.setValue(1); return; }
    opacity.setValue(0);
    const animation = Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: Platform.OS !== 'web' });
    animation.start();
    return () => animation.stop();
  }, [page, opacity, reduceMotion]);
  const last = page === slides.length - 1;
  return <View style={{ width: '100%', maxWidth: 440, alignSelf: 'center', flex: 1, gap: 22 }}>
    <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
      <SoftPressable accessibilityRole="button" accessibilityLabel={t.back} disabled={page === 0}
        accessibilityState={{ disabled: page === 0 }} onPress={() => setPage(n => Math.max(0, n - 1))}
        style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', opacity: page === 0 ? 0 : 1 }}>
        <Icon name="arrow" color={blue} size={21} />
      </SoftPressable>
      <View accessibilityLabel={`${t.welcomeTour}: ${page + 1} / 3`} style={{ flexDirection: 'row', gap: 6 }}>
        {slides.map((_, i) => <View key={i} style={{ width: i === page ? 30 : 16, height: 4, borderRadius: 3, backgroundColor: i === page ? blue : '#cce5f5' }} />)}
      </View>
      <SoftPressable accessibilityRole="button" accessibilityLabel={t.skip} onPress={onGuest}
        style={{ minWidth: 56, minHeight: 48, justifyContent: 'center', alignItems: 'center' }}>
        <Label style={{ color: blue, fontSize: 13 }}>{t.skip}</Label>
      </SoftPressable>
    </Row>
    <Animated.View style={{ opacity, gap: 28, flexGrow: 1, justifyContent: 'center' }}
      onTouchStart={event => { touch.current = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY }; }}
      onTouchEnd={event => {
        const dx = event.nativeEvent.pageX - touch.current.x, dy = event.nativeEvent.pageY - touch.current.y;
        if (Math.abs(dx) > 60 && Math.abs(dy) < 50) setPage(n => Math.max(0, Math.min(2, n + (dx < 0 ? 1 : -1))));
      }}>
      <View style={{ backgroundColor: pale, borderRadius: 32, paddingVertical: height < 720 ? 0 : 14 }}><Illustration page={page} /></View>
      <View accessibilityLiveRegion="polite" style={{ gap: 14, paddingHorizontal: 10, minHeight: 148 }}>
        <Text style={{ color: blue, fontSize: 11, fontWeight: '700', textAlign: 'center', letterSpacing: 2 }}>NOM UNSH · {String(page + 1).padStart(2, '0')}</Text>
        <Text accessibilityRole="header" style={{ color: ink, fontSize: 28, lineHeight: 35, fontWeight: '600', textAlign: 'center', letterSpacing: -.6 }}>{slides[page].title}</Text>
        <Text style={{ color: muted, fontSize: 14, lineHeight: 23, textAlign: 'center' }}>{slides[page].body}</Text>
      </View>
    </Animated.View>
    <View style={{ gap: 10, paddingTop: 10 }}>
      <SoftPressable accessibilityRole="button" accessibilityLabel={last ? t.getStarted : t.tourNext}
        onPress={last ? (signedIn ? onGuest : onRegister) : () => setPage(n => Math.min(2, n + 1))}
        style={{ minHeight: 54, paddingHorizontal: 24, borderRadius: 14, backgroundColor: blue,
          flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
        <Text style={{ color: '#fff', fontSize: 16, fontWeight: '600' }}>{last ? t.getStarted : t.tourNext}</Text>
        <Icon name="next" color="#fff" size={18} />
      </SoftPressable>
      {!signedIn && <View style={{ flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', alignItems: 'center' }}>
        <Text style={{ color: muted, fontSize: 12 }}>{t.haveAccount} </Text>
        <SoftPressable accessibilityRole="button" accessibilityLabel={t.signIn} onPress={onLogin}
          style={{ minHeight: 44, paddingHorizontal: 5, justifyContent: 'center' }}>
          <Text style={{ color: blue, fontSize: 12, fontWeight: '600' }}>{t.signIn}</Text>
        </SoftPressable>
      </View>}
    </View>
  </View>;
}
