import { Pressable, View } from 'react-native';
import { useMemo } from 'react';
import { recordedHikeDisplay, storedHikeObservations } from '@open-outdoor/recorder';
import type { MobileApplication } from './application';
import { RecordedPathPreview, recordingTime } from './RecordingScreen';
import { ProductText as Text } from './accessibility';
import { ProductIcon, ProductDisclosure, usePalette } from './ProductComponents';

export function JournalHero({
  repository,
  activity,
  newest,
  disabled,
  onPress,
}: {
  repository: MobileApplication['repository'];
  activity: { id: string; name: string; startedAt: string };
  newest: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const p = usePalette();
  const { id, name, startedAt } = activity;
  const display = useMemo(() => {
    const stored = repository.activityFor(id);
    if (!stored) return null;
    return recordedHikeDisplay(storedHikeObservations(stored), repository.latestRevisionFor(id));
  }, [repository, id]);
  const date = new Date(startedAt).toLocaleDateString();
  const distance = display?.route ? (display.route.distanceM / 1000).toFixed(1) + ' km' : '—';
  const time = recordingTime(display?.recordedSeconds ?? 0);
  const hasPath = !!display?.coordinates.length;
  const unavailable = disabled || !hasPath;
  return (
    <View style={{ gap: 6 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${date}, distance ${distance === '—' ? 'unknown' : distance}, time ${time}, ${hasPath ? 'View on map' : 'No recorded positions'}`}
        accessibilityState={{ disabled: unavailable }}
        disabled={unavailable}
        onPress={onPress}
        style={({ pressed }) => ({
          backgroundColor: p.surface,
          padding: 10,
          borderRadius: 23,
          borderColor: p.border,
          borderWidth: p.background === '#000000' ? 2 : 1,
          opacity: pressed || disabled ? 0.7 : 1,
        })}
      >
        <RecordedPathPreview display={display} height={newest ? 166 : 134} embedded showMap />
        <View style={{ padding: 8, gap: 6 }}>
          <Text style={{ color: p.muted, fontSize: 14 }}>{date}</Text>
          <Text style={{ fontFamily: 'Georgia', fontSize: newest ? 26 : 22 }}>{name}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
            <Text style={{ fontVariant: ['tabular-nums'] }}>
              {distance} · {time}
            </Text>
            {hasPath ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <ProductIcon name="map" color={p.accent} size={18} />
                <Text style={{ fontWeight: '700', color: p.accent }}>View on map</Text>
              </View>
            ) : null}
          </View>
        </View>
      </Pressable>
      {newest && hasPath ? (
        <ProductDisclosure title="Path preview" icon="track">
          <RecordedPathPreview display={display} height={280} showMap />
        </ProductDisclosure>
      ) : null}
    </View>
  );
}
