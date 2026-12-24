import { ProductText as Text, useAnnouncement } from './accessibility';

import { useState, useRef, type ReactNode } from 'react';

import { Platform, Pressable, View, type ViewStyle } from 'react-native';

import {
  designTokens as t,
  fieldStates,
  iconPaths,
  iconCircles,
  originLabel,
  toneColor,
  type FieldState,
  type IconName,
  type AppSection,
} from '@open-outdoor/shared';

import { FieldArt, type Print } from './FieldArt';
import { usePalette } from './theme';
export { AppearanceContext, usePalette } from './theme';

/** Shared line geometry rendered natively without an icon font or network dependency. */

export function ProductIcon({
  name,

  color,

  size = 24,
}: {
  name: IconName;

  color: string;

  size?: number;
}) {
  const scale = size / 24;

  return (
    <View
      accessibilityElementsHidden

      importantForAccessibility="no-hide-descendants"

      style={{ width: size, height: size }}
    >
      {iconCircles[name]?.map(({ cx, cy, r }, index) => (
        <View
          key={`circle-${index}`}
          style={{
            position: 'absolute',
            left: (cx - r) * scale - 1,
            top: (cy - r) * scale - 1,
            width: 2 * r * scale + 2,
            height: 2 * r * scale + 2,
            borderRadius: r * scale + 1,
            borderWidth: 2,
            borderColor: color,
          }}
        />
      ))}
      {iconPaths[name].flatMap((path, pathIndex) =>
        path.slice(1).map((point, index) => {
          const previous = path[index]!;

          const dx = (point[0] - previous[0]) * scale;

          const dy = (point[1] - previous[1]) * scale;

          const length = Math.hypot(dx, dy);

          return (
            <View
              key={`${pathIndex}-${index}`}

              style={{
                position: 'absolute',

                backgroundColor: color,

                height: 2,

                borderRadius: 1,

                width: length,

                left: ((previous[0] + point[0]) * scale) / 2 - length / 2,

                top: ((previous[1] + point[1]) * scale) / 2 - 1,

                transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }],
              }}
            />
          );
        }),
      )}
    </View>
  );
}

export interface ProductButtonProps {
  readonly label: string;

  readonly hint: string;

  readonly disabled?: boolean;

  readonly selected?: boolean;
  readonly primary?: boolean;

  readonly destructive?: boolean;

  readonly busy?: boolean;

  readonly icon?: IconName;

  readonly onPress: () => void | Promise<unknown>;

  readonly expanded?: boolean;
  readonly variant?: 'segment' | 'floating' | 'inline';
}

export function ProductButton({
  label,

  hint,

  disabled = false,

  selected = false,

  primary = false,

  destructive = false,

  busy = false,

  icon,

  expanded,
  variant,

  onPress,
}: ProductButtonProps) {
  const p = usePalette();

  const [focused, setFocused] = useState(false);

  const [pending, setPending] = useState(false);

  const [error, setError] = useState('');

  useAnnouncement(error);

  const inFlight = useRef(false);

  const unavailable = disabled || busy || pending;

  const filled = primary || (variant === 'segment' && selected);
  const color = destructive ? p.danger : filled ? p.onAccent : p.text;

  return (
    <Pressable
      accessibilityHint={hint}

      accessibilityLabel={label}

      accessibilityRole="button"

      accessibilityState={{ disabled: unavailable, selected, busy: busy || pending, expanded }}

      disabled={unavailable}

      onFocus={() => setFocused(true)}

      onBlur={() => setFocused(false)}

      onPress={() => {
        if (inFlight.current || unavailable) return;

        inFlight.current = true;

        setPending(true);

        setError('');

        void Promise.resolve()

          .then(onPress)

          .catch(() => setError('Action could not complete. Please try again.'))

          .finally(() => {
            inFlight.current = false;

            setPending(false);
          });
      }}

      style={({ pressed }) => ({
        minHeight: t.target.minimum,

        minWidth: t.target.minimum,

        borderRadius:
          variant === 'floating' || variant === 'segment' ? t.radius.badge : t.radius.control,
        ...(variant === 'segment' || variant === 'inline'
          ? { flexGrow: 1, flexBasis: variant === 'segment' ? 95 : 120 }
          : {}),
        ...(variant === 'floating' ? floatingShadow : {}),

        borderWidth: focused ? t.border.selected : 1,

        borderColor: focused
          ? p.focus
          : destructive
            ? p.danger
            : p.background === '#000000'
              ? p.border
              : filled
                ? p.accent
                : variant === 'segment'
                  ? 'transparent'
                  : expanded !== undefined
                    ? 'transparent'
                    : p.rule,

        backgroundColor: filled
          ? p.accent
          : selected || pressed || variant === 'inline'
            ? p.selected
            : variant === 'segment' || expanded !== undefined
              ? 'transparent'
              : p.surface,

        paddingHorizontal: expanded !== undefined ? 0 : variant === 'inline' ? 10 : t.space.lg,

        paddingVertical: t.space.md,

        flexDirection: 'row',

        alignItems: 'center',

        justifyContent: variant === 'floating' || expanded !== undefined ? 'flex-start' : 'center',
        ...(expanded !== undefined
          ? { borderBottomWidth: 1, borderBottomColor: p.rule, borderRadius: 0 }
          : {}),

        gap: t.space.sm,

        opacity: unavailable ? 0.6 : pressed ? 0.8 : 1,
      })}
    >
      {icon ? <ProductIcon name={icon} color={color} /> : null}

      <Text
        style={{
          color,

          flexShrink: 1,

          fontSize: t.type.body,

          fontWeight: '700',

          textAlign: expanded !== undefined ? 'left' : 'center',
        }}
      >
        {error ? `${label}. ${error}` : busy || pending ? `${label}…` : label}
      </Text>
      {expanded !== undefined ? (
        <Text style={{ marginLeft: 'auto', color: p.muted, fontSize: 20 }}>
          {expanded ? '−' : '+'}
        </Text>
      ) : null}
    </Pressable>
  );
}

export function ProductCard({
  title,

  children,

  selected = false,
}: {
  title: string;

  children: ReactNode;

  selected?: boolean;
}) {
  const p = usePalette();

  return (
    <View
      style={{
        backgroundColor: selected ? p.selected : p.surface,

        borderColor: p.border,

        borderWidth: selected ? 2 : p.background === '#000000' ? 1 : 0,

        borderRadius: t.radius.card,

        padding: t.space.lg,

        gap: t.space.md,

        marginBottom: t.space.lg,
      }}
    >
      <Text
        accessibilityRole="header"

        style={{ color: p.text, fontSize: t.type.title, fontFamily: serif }}
      >
        {title}
      </Text>

      {children}
    </View>
  );
}

export function FieldNotice({ state, detail }: { state: FieldState; detail?: string }) {
  const p = usePalette();

  const notice = fieldStates[state];

  const color = toneColor(p, notice.tone);

  return (
    <View
      accessible

      accessibilityLabel={`${notice.title}. ${detail ?? notice.message}`}

      accessibilityRole={notice.tone === 'danger' ? 'alert' : undefined}

      accessibilityLiveRegion="polite"

      style={{
        borderColor: color,

        borderWidth: p.background === '#000000' ? 1 : 0,

        borderRadius: t.radius.card,

        padding: t.space.lg,

        marginBottom: t.space.lg,

        backgroundColor: notice.tone === 'caution' ? p.warm : p.selected,

        gap: t.space.sm,
      }}
    >
      <View style={{ flexDirection: 'row', gap: t.space.sm, alignItems: 'center' }}>
        <ProductIcon name={notice.icon} color={color} />

        <Text style={{ color, flexShrink: 1, fontSize: t.type.body, fontWeight: '700' }}>
          {notice.title}
        </Text>
      </View>

      <Text style={{ color: p.text, fontSize: t.type.body, lineHeight: t.type.lineHeight }}>
        {detail ?? notice.message}
      </Text>
    </View>
  );
}

export function OriginBadge({ origin }: { origin: string }) {
  const p = usePalette();

  return (
    <Text
      style={{
        color: p.text,

        backgroundColor: p.selected,

        borderRadius: t.radius.badge,

        paddingHorizontal: t.space.md,
        paddingVertical: t.space.xs,

        fontSize: t.type.caption,

        alignSelf: 'flex-start',
      }}
    >
      {originLabel(origin).replace(' catalog', '').replace(' activity', '')}
    </Text>
  );
}

export function ProductMetric({
  label,

  value,

  degraded = false,
}: {
  label: string;

  value: string | null;

  degraded?: boolean;
}) {
  const p = usePalette();

  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value ?? 'Unknown'}${degraded ? '. Reduced confidence' : ''}`}
      style={{
        paddingVertical: 8,
        gap: 6,
        alignItems: 'center',
        flexBasis: 80,
        flexGrow: 1,
      }}
    >
      <Text
        style={{
          color: degraded ? p.caution : p.text,
          fontSize: 24,
          lineHeight: 32,
          fontWeight: '600',
          fontVariant: ['tabular-nums'],
          textAlign: 'center',
        }}
      >
        {value ?? '—'}
      </Text>
      <Text style={{ color: p.muted, fontSize: 14, textAlign: 'center' }}>{label}</Text>
      {degraded ? <Text style={{ color: p.caution, fontSize: 13 }}>Reduced confidence</Text> : null}
    </View>
  );
}

export const serif = Platform.OS === 'ios' ? 'Georgia' : 'serif';
export const floatingShadow: ViewStyle = {
  shadowColor: '#0b3026',
  shadowOpacity: 0.14,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 3 },
  elevation: 3,
};

/** A single readable row, including a text and shape companion for switches. */
export function ProductRow({
  title,
  subtitle,
  scene,
  floating = false,
  icon = 'folder',
  onPress,
  checked,
  disabled = false,
}: {
  title: string;
  subtitle?: string;
  scene?: Print;
  floating?: boolean;
  icon?: IconName;
  onPress: () => void | Promise<unknown>;
  checked?: boolean;
  disabled?: boolean;
}) {
  const p = usePalette();
  const [pending, setPending] = useState(false);
  const [focused, setFocused] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  useAnnouncement(error);
  return (
    <Pressable
      accessibilityRole={checked === undefined ? 'button' : 'switch'}
      accessibilityLabel={title}
      accessibilityHint={subtitle}
      accessibilityState={{
        disabled: disabled || pending,
        busy: pending,
        ...(checked === undefined ? {} : { checked }),
      }}
      disabled={disabled || pending}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onPress={() => {
        if (inFlight.current) return;
        inFlight.current = true;
        setPending(true);
        setError('');
        void Promise.resolve()
          .then(onPress)
          .catch(() => setError('Could not finish. Try again.'))
          .finally(() => {
            inFlight.current = false;
            setPending(false);
          });
      }}
      style={({ pressed }) => ({
        minHeight: 62,
        paddingVertical: 12,
        paddingHorizontal: floating ? 14 : 2,
        backgroundColor: pressed ? p.selected : floating ? p.surface : 'transparent',
        borderWidth: focused ? 3 : 0,
        borderBottomWidth: focused ? 3 : 1,
        borderColor: focused ? p.focus : p.rule,
        ...(floating ? { ...floatingShadow, borderRadius: 17 } : {}),
        flexDirection: 'row',
        gap: 12,
        alignItems: 'center',
        opacity: disabled || pending ? 0.6 : 1,
      })}
    >
      {scene ? (
        <FieldArt scene={scene} height={68} style={{ width: 72, borderRadius: 15 }} />
      ) : (
        <View
          style={{
            width: 42,
            height: 42,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: p.selected,
            borderRadius: 14,
          }}
        >
          <ProductIcon name={icon} size={22} color={p.accent} />
        </View>
      )}
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={{ color: p.text, fontSize: 17, fontWeight: '700' }}>{title}</Text>
        {subtitle || error ? (
          <Text style={{ color: error ? p.danger : p.muted, fontSize: 14, lineHeight: 20 }}>
            {error || subtitle}
          </Text>
        ) : null}
      </View>
      {checked === undefined ? (
        <Text style={{ color: p.muted, fontSize: 23 }}>›</Text>
      ) : (
        <View
          accessibilityElementsHidden
          style={{
            width: 44,
            height: 26,
            borderRadius: 13,
            backgroundColor: checked ? p.accent : p.border,
            padding: 2,
          }}
        >
          <View
            style={{
              width: 22,
              height: 22,
              borderRadius: 11,
              backgroundColor: checked ? p.onAccent : p.surface,
              alignSelf: checked ? 'flex-end' : 'flex-start',
            }}
          />
        </View>
      )}
    </Pressable>
  );
}

export function ProductDisclosure({
  title,
  children,
  icon = 'info',
  initiallyOpen = false,
}: {
  title: string;
  children: ReactNode;
  icon?: IconName;
  initiallyOpen?: boolean;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <View style={{ gap: 12 }}>
      <ProductButton
        label={title}
        hint={open ? 'Hide details' : 'Read details'}
        icon={icon}
        expanded={open}
        onPress={() => setOpen(!open)}
      />
      {open ? children : null}
    </View>
  );
}

export function ProductChoices<Value extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: Value; label: string; icon?: string; color?: string }[];
  value: Value;
  onChange: (value: Value) => void;
}) {
  const p = usePalette();
  const [focused, setFocused] = useState<Value | null>(null);
  return (
    <View accessibilityRole="radiogroup">
      {options.map((option) => {
        const checked = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityLabel={option.label}
            accessibilityRole="radio"
            accessibilityState={{ checked }}
            onPress={() => onChange(option.value)}
            onFocus={() => setFocused(option.value)}
            onBlur={() => setFocused(null)}
            style={({ pressed }) => ({
              minHeight: t.target.minimum,
              paddingHorizontal: 12,
              paddingVertical: 8,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              borderRadius: 14,
              borderWidth: 2,
              borderColor: focused === option.value ? p.focus : 'transparent',
              backgroundColor: pressed || checked ? p.selected : 'transparent',
            })}
          >
            {option.icon && option.color ? (
              <View
                accessibilityElementsHidden
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 14,
                  backgroundColor: option.color,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ color: '#ffffff', fontSize: 13, fontWeight: '800' }}>
                  {option.icon}
                </Text>
              </View>
            ) : null}
            <Text
              style={{ flex: 1, color: p.text, fontSize: 16, fontWeight: checked ? '700' : '500' }}
            >
              {option.label}
            </Text>
            {checked ? <ProductIcon name="check" color={p.accent} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

export function ProductHeader({
  action,
  title,
  onBack,
  onSettings,
}: {
  title: string;
  action?: ReactNode;
  onBack?: () => void;
  onSettings?: () => void;
}) {
  const p = usePalette();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 12,
        flexWrap: action ? 'wrap' : 'nowrap',
      }}
    >
      {onBack ? <ProductIconButton icon="back" label="Back" onPress={onBack} /> : null}
      <Text
        accessibilityRole="header"
        style={{
          flexGrow: 1,
          flexShrink: 1,
          flexBasis: action ? 'auto' : 0,
          color: p.text,
          fontSize: onBack ? 29 : t.type.display,
          letterSpacing: -1,
          lineHeight: onBack ? 36 : 47,
          fontFamily: serif,
        }}
      >
        {title}
      </Text>
      {action}
      {onSettings ? (
        <ProductIconButton label="Settings" icon="settings" onPress={onSettings} />
      ) : null}
    </View>
  );
}

export function ProductIconButton({
  label,
  icon,
  onPress,
  selected = false,
  disabled = false,
}: {
  disabled?: boolean;
  label: string;
  icon: IconName;
  onPress: () => void;
  selected?: boolean;
}) {
  const p = usePalette();
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      accessibilityState={{ selected, disabled }}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={({ pressed }) => ({
        minWidth: 52,
        minHeight: 52,
        borderRadius: 26,
        borderWidth: focused ? 3 : 1,
        borderColor: focused ? p.focus : p.rule,
        ...floatingShadow,
        backgroundColor: selected ? p.accent : pressed ? p.selected : p.surface,
        alignItems: 'center',
        justifyContent: 'center',
      })}
    >
      <ProductIcon name={icon} color={selected ? p.onAccent : p.accent} />
    </Pressable>
  );
}

/** Persistent section switcher, with labels that remain visible at larger text sizes. */

export function ProductNavigation({
  section,
  onChange,
}: {
  section: AppSection | null;
  onChange: (section: AppSection) => void;
}) {
  const p = usePalette();

  return (
    <View
      accessibilityLabel="Primary navigation"
      style={{
        flexDirection: 'row',
        backgroundColor: p.surface,
        borderTopWidth: 1,
        borderTopColor: p.rule,
        paddingHorizontal: 8,
        paddingTop: 4,
        paddingBottom: 0,
        gap: 4,
      }}
    >
      {(['explore', 'search', 'track', 'saved'] as const).map((item) => (
        <Pressable
          key={item}
          accessibilityRole="tab"
          accessibilityState={{ selected: section === item }}
          accessibilityLabel={item[0].toUpperCase() + item.slice(1)}
          onPress={() => onChange(item)}
          style={({ pressed }) => ({
            flex: 1,
            minHeight: 52,
            borderRadius: 14,
            paddingVertical: 4,
            alignItems: 'center',
            justifyContent: 'center',
            gap: 2,
            backgroundColor: pressed ? p.selected : p.surface,
          })}
        >
          <View
            style={{
              borderRadius: 24,
              width: 56,
              maxWidth: '100%',
              height: 32,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: section === item ? p.accent : 'transparent',
            }}
          >
            <ProductIcon
              name={item === 'explore' ? 'compass' : item}
              color={section === item ? p.onAccent : p.muted}
              size={22}
            />
          </View>

          <Text
            style={{
              color: section === item ? p.text : p.muted,
              fontWeight: '700',
              fontSize: 12,
              textAlign: 'center',
              alignSelf: 'stretch',
            }}
          >
            {item[0].toUpperCase() + item.slice(1)}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
