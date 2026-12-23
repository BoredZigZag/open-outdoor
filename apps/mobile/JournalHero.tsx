import { Pressable, View } from 'react-native';
import { useMemo } from 'react';
import { recordedHikeDisplay, storedHikeObservations } from '@open-outdoor/recorder';
import type { MobileApplication } from './application';
import { RecordedPathPreview, recordingTime } from './RecordingScreen';
import { ProductText as Text } from './accessibility';
import { ProductIcon, usePalette } from './ProductComponents';

export function JournalHero({
  repository,
  activity,
  showMap,
  disabled,
  onPress,
  onDelete,
}: {
  repository: MobileApplication['repository'];
  activity: { id: string; name: string; startedAt: string };
  showMap: boolean;
  disabled: boolean;
  onPress: () => void;
  onDelete: () => void;
}) {
  const p = usePalette();
  const { id, name, startedAt } = activity;
  const display = useMemo(() => {
    const stored = repository.activityFor(id);
    if (!stored) return null;
    return recordedHikeDisplay(storedHikeObservations(stored), repository.latestRevisionFor(id));
  }, [repository, id]);
  const start = new Date(startedAt);
  const date = start.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const startTime = start.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const distance = display?.route ? (display.route.distanceM / 1000).toFixed(1) + ' km' : '—';
  const time = recordingTime(display?.recordedSeconds ?? 0);
  const hasPath = !!display?.coordinates.length;
  const unavailable = disabled || !hasPath;
  const expanded = showMap && hasPath;
  return (
    <View
      style={
        expanded
          ? {
              backgroundColor: p.surface,
              borderRadius: 23,
              borderWidth: 1,
              borderColor: p.rule,
            }
          : {
              flexDirection: 'row',
              alignItems: 'center',
              borderBottomWidth: 1,
              borderColor: p.rule,
            }
      }
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${start.toLocaleString()}, distance ${distance === '—' ? 'unknown' : distance}, time ${time}, ${hasPath ? 'View on map' : 'No recorded positions'}`}
        accessibilityState={{ disabled: unavailable }}
        disabled={unavailable}
        onPress={onPress}
        style={({ pressed }) => ({
          flexDirection: expanded ? 'column' : 'row',
          flex: expanded ? undefined : 1,
          alignItems: expanded ? 'stretch' : 'center',
          gap: 12,
          paddingVertical: 12,
          paddingHorizontal: expanded ? 10 : 0,
          opacity: pressed || disabled ? 0.65 : 1,
        })}
      >
        {hasPath ? (
          <View style={expanded ? undefined : { width: 68 }}>
            <RecordedPathPreview
              display={display}
              height={expanded ? 166 : 68}
              embedded
              showMap={expanded}
            />
          </View>
        ) : null}
        <View
          style={{
            flex: expanded ? undefined : 1,
            paddingLeft: expanded ? 6 : 0,
            paddingRight: expanded ? 52 : 0,
            gap: 4,
          }}
        >
          <Text style={{ color: p.muted, fontSize: 14 }}>
            {name === 'Recorded hike' ? startTime : date}
          </Text>
          <Text style={{ fontFamily: 'Georgia', fontSize: 21 }}>
            {name === 'Recorded hike' ? date : name}
          </Text>
          <Text
            style={{
              fontSize: 15,
              fontVariant: ['tabular-nums'],
              color: hasPath ? p.text : p.muted,
            }}
          >
            {hasPath ? `${distance} · ${time}` : `No recorded positions · ${time}`}
          </Text>
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Delete ${name}, ${start.toLocaleString()}`}
        accessibilityHint="Ask for confirmation before deleting this saved hike"
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onDelete}
        style={({ pressed }) => ({
          ...(expanded ? ({ position: 'absolute', right: 6, bottom: 22 } as const) : {}),
          width: 52,
          height: 52,
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 26,
          backgroundColor: pressed ? p.selected : 'transparent',
          opacity: disabled ? 0.5 : 1,
        })}
      >
        <ProductIcon name="trash" color={p.muted} size={21} />
      </Pressable>
    </View>
  );
}
