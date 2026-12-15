import { Pressable, View } from 'react-native';
import { ProductText as Text } from './accessibility';
import { FieldArt } from './FieldArt';
import { ProductIcon } from './ProductComponents';
import { usePalette } from './theme';

export function JournalHero({
  name,
  date,
  distance,
  time,
  disabled,
  onPress,
}: {
  name: string;
  date: string;
  distance: string;
  time: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${date}, distance ${distance === '—' ? 'unknown' : distance}, time ${time}`}
      accessibilityHint="Open this private hike on the map"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        overflow: 'hidden',
        borderRadius: 23,
        backgroundColor: '#102820',
        opacity: pressed ? 0.85 : 1,
        borderWidth: p.background === '#000000' ? 2 : 0,
        borderColor: p.border,
      })}
    >
      <FieldArt
        scene="autumn"
        height={222}
        style={{ position: 'absolute', width: '100%', borderRadius: 0 }}
      />
      <View style={{ minHeight: 222, paddingTop: 92, justifyContent: 'flex-end' }}>
        <View style={{ padding: 18, backgroundColor: 'rgba(6,30,25,0.78)', gap: 4 }}>
          <Text style={{ color: '#fff3ce', fontSize: 13, fontWeight: '700', letterSpacing: 1.6 }}>
            {date}
          </Text>
          <Text style={{ color: '#fffaf0', fontSize: 29, fontFamily: 'Georgia', lineHeight: 35 }}>
            {name}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 9 }}>
            <ProductIcon name="track" color="#fffaf0" size={18} />
            <Text style={{ color: '#fffaf0' }}>{distance}</Text>
            <ProductIcon name="clock" color="#fffaf0" size={18} />
            <Text style={{ color: '#fffaf0', fontVariant: ['tabular-nums'] }}>{time}</Text>
          </View>
        </View>
      </View>
    </Pressable>
  );
}
