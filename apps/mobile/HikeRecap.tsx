import { useState } from 'react';
import { ActionSheetIOS, Pressable, TextInput, View } from 'react-native';
import { privacyFirstExportOptions } from '@open-outdoor/import-export';
import type { RecordedHikeDisplay } from '@open-outdoor/recorder';
import type { RecordedActivity } from '@open-outdoor/storage';
import { ProductText as Text } from './accessibility';
import {
  ProductButton,
  ProductDisclosure,
  ProductIcon,
  ProductMetric,
  ProductRow,
  usePalette,
} from './ProductComponents';
import {
  ElevationStrip,
  RecordedPathPreview,
  recordingModes,
  recordingTime,
} from './RecordingScreen';

function duration(seconds: number) {
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

export function HikeRecap({
  hike,
  display,
  busy,
  onMap,
  onDone,
  onDelete,
  onRename,
  onExport,
}: {
  hike: Pick<RecordedActivity, 'name' | 'startedAt' | 'mode'>;
  display: RecordedHikeDisplay;
  busy: boolean;
  onMap: () => void;
  onDone: () => void;
  onDelete: () => void;
  onRename: (name: string) => Promise<void>;
  onExport: (format: 'gpx' | 'geojson', trim: boolean) => Promise<boolean>;
}) {
  const p = usePalette();
  const [panel, setPanel] = useState<'rename' | 'export' | null>(null);
  const [name, setName] = useState(hike.name);
  const [trim, setTrim] = useState(true);
  const [error, setError] = useState('');
  const { route, recordedSeconds: seconds } = display;
  const started = new Date(hike.startedAt);
  const pace =
    route && route.distanceM > 0 && seconds > 0
      ? Math.round((seconds * 1000) / route.distanceM)
      : null;
  function menu() {
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: hike.name,
        options: ['Rename', 'Export', 'Delete', 'Cancel'],
        destructiveButtonIndex: 2,
        cancelButtonIndex: 3,
      },
      (index) => {
        setError('');
        if (index === 0) {
          setName(hike.name);
          setPanel('rename');
        }
        if (index === 1) {
          setTrim(true);
          setPanel('export');
        }
        if (index === 2) onDelete();
      },
    );
  }

  async function submit(operation: () => Promise<void | boolean>) {
    setError('');
    try {
      if ((await operation()) !== false) setPanel(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not finish. Try again.');
    }
  }
  const titleStyle = { fontFamily: 'Georgia', fontSize: 33, lineHeight: 40, color: p.text };
  if (panel)
    return (
      <>
        <Text accessibilityRole="header" style={titleStyle}>
          {panel === 'rename' ? 'Rename hike' : 'Export hike'}
        </Text>
        {panel === 'rename' ? (
          <>
            <TextInput
              accessibilityLabel="Hike name"
              value={name}
              onChangeText={setName}
              maxLength={100}
              autoFocus
              selectTextOnFocus
              editable={!busy}
              style={{
                minHeight: 54,
                fontSize: 18,
                padding: 14,
                borderWidth: 1,
                borderColor: p.border,
                borderRadius: 16,
                backgroundColor: p.surface,
                color: p.text,
              }}
            />
            <ProductButton
              label="Save name"
              hint="Rename this hike on this device"
              primary
              disabled={busy || !name.trim()}
              onPress={() => submit(() => onRename(name.trim()))}
            />
          </>
        ) : route ? (
          <>
            <Text>
              Choose a file to save or share. It contains GPS positions without the hike name or
              timestamps.
            </Text>
            <ProductRow
              icon="private"
              title="Trim endpoints"
              checked={trim}
              disabled={busy}
              subtitle={
                trim
                  ? `Remove the first and last ${privacyFirstExportOptions.endpointTrimM} m. Other positions may still identify you.`
                  : 'The full track includes your exact start and end positions.'
              }
              onPress={() => {
                setTrim(!trim);
                setError('');
              }}
            />
            {(['gpx', 'geojson'] as const).map((format) => (
              <ProductButton
                key={format}
                label={format === 'gpx' ? 'Export GPX' : 'Export GeoJSON'}
                hint="Open the iOS share sheet to save or share the file"
                primary={format === 'gpx'}
                disabled={busy}
                onPress={() => submit(() => onExport(format, trim))}
              />
            ))}
          </>
        ) : (
          <Text>This hike has no GPS positions to export.</Text>
        )}
        {error ? (
          <Text accessibilityRole="alert" style={{ color: p.danger }}>
            {error}
          </Text>
        ) : null}
        <ProductButton
          label="Cancel"
          hint="Return to the hike summary"
          disabled={busy}
          onPress={() => setPanel(null)}
        />
      </>
    );

  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: p.selected,
            borderRadius: 24,
            gap: 7,
            paddingVertical: 6,
            paddingHorizontal: 12,
            flexShrink: 1,
          }}
        >
          <ProductIcon name="check" color={p.accent} size={17} />
          <Text style={{ color: p.accent, fontSize: 14, fontWeight: '600', flexShrink: 1 }}>
            Hike saved
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Hike options"
          accessibilityHint="Rename, export or delete this hike"
          disabled={busy}
          accessibilityState={{ disabled: busy }}
          onPress={menu}
          style={({ pressed }) => ({
            width: 52,
            height: 52,
            borderRadius: 26,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 1,
            borderColor: p.rule,
            backgroundColor: pressed ? p.selected : p.surface,
          })}
        >
          <Text maxFontSizeMultiplier={1.2} style={{ fontWeight: '700', letterSpacing: 2 }}>
            •••
          </Text>
        </Pressable>
      </View>
      <View style={{ gap: 4 }}>
        <Text accessibilityRole="header" style={titleStyle}>
          {hike.name}
        </Text>
        <Text style={{ color: p.muted, fontSize: 15 }}>
          {started.toLocaleDateString(undefined, {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          })}{' '}
          · {started.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
        </Text>
      </View>
      {route ? (
        <View>
          <RecordedPathPreview display={display} height={200} showMap />
          <Text style={{ fontSize: 11, color: p.muted, textAlign: 'right' }}>
            Protomaps © OpenStreetMap contributors
          </Text>
        </View>
      ) : (
        <Text style={{ color: p.muted }}>No GPS positions recorded.</Text>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        <ProductMetric
          label="Distance"
          value={route ? `${(route.distanceM / 1000).toFixed(1)} km` : null}
        />
        <ProductMetric label="Time" value={duration(seconds)} />
        <ProductMetric
          label="Ascent"
          value={route?.ascentM === undefined ? null : `${Math.round(route.ascentM)} m`}
        />
      </View>
      <View style={{ borderTopWidth: 1, borderColor: p.rule }}>
        {route ? (
          <ProductRow title="View full map" icon="map" onPress={onMap} disabled={busy} />
        ) : null}
        {route ? (
          <ProductDisclosure title="Elevation & pace" icon="explore">
            {route.elevationSource !== 'unavailable' ? (
              <ElevationStrip display={display} />
            ) : (
              <Text>No elevation profile available.</Text>
            )}
            <Text>
              Average pace ·{' '}
              {pace ? `${Math.floor(pace / 60)}:${String(pace % 60).padStart(2, '0')} min/km` : '—'}
            </Text>
            {route.descentM !== undefined ? (
              <Text>Descent · {Math.round(route.descentM)} m</Text>
            ) : null}
          </ProductDisclosure>
        ) : null}
        <ProductDisclosure title="Recording details" icon="signal">
          <Text>Recorded time · {recordingTime(seconds)}</Text>
          <Text>Mode · {recordingModes[hike.mode]}</Text>
          <Text>
            Last GPS reading ·{' '}
            {display.gpsQuality === 'Waiting' ? 'Unavailable' : display.gpsQuality}
          </Text>
          <Text>Saved privately on this device</Text>
        </ProductDisclosure>
      </View>
      <ProductButton
        label="Done"
        hint="Close the hike summary"
        primary
        disabled={busy}
        onPress={onDone}
      />
    </View>
  );
}
