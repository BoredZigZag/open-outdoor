import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { palettes } from '@open-outdoor/shared';
import { ProductIcon, usePalette } from './ProductComponents';
import { ProductText as Text } from './accessibility';

/** Keep a 52-point touch target around a smaller visible pill. The row scrolls at large text sizes. */
export function MapChip({
  label,
  hint,
  selected,
  menu,
  layers,
  onPress,
}: {
  label: string;
  hint: string;
  selected?: boolean;
  menu?: boolean;
  layers?: boolean;
  onPress: () => void;
}) {
  const p = usePalette();
  const [focused, setFocused] = useState(false);
  const floating = menu || layers;
  const color = selected ? p.onAccent : p.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ selected }}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={{ minHeight: 52, minWidth: 52, justifyContent: 'center' }}
    >
      {({ pressed }) => (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 5,
            borderRadius: 24,
            minHeight: 34,
            paddingHorizontal: floating ? 12 : 8,
            paddingVertical: 4,
            backgroundColor: selected ? p.accent : pressed ? p.selected : p.surface,
            borderColor: focused
              ? p.focus
              : selected
                ? p.accent
                : p === palettes['high-contrast']
                  ? p.border
                  : p.rule,
            borderWidth: focused ? 2 : 1,
            ...(floating
              ? {
                  shadowColor: '#0b3026',
                  shadowOpacity: 0.15,
                  shadowRadius: 5,
                  shadowOffset: { width: 0, height: 2 },
                }
              : {}),
          }}
        >
          {layers ? <ProductIcon name="layers" color={color} size={17} /> : null}
          <Text style={{ color, fontWeight: '600', fontSize: 14 }}>{label}</Text>
          {menu ? <Text style={{ color, fontSize: 12 }}>▾</Text> : null}
        </View>
      )}
    </Pressable>
  );
}
