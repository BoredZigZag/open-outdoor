import { useEffect, useState } from 'react';
import { TextInput, View } from 'react-native';
import { ProductText as Text, useAnnouncement } from './accessibility';
import { ProductButton, ProductRow, usePalette } from './ProductComponents';
import type { StatePackagesService } from './useStatePackages';
import { useLaptopPairing } from './useLaptopPairing';

function size(bytes: number) {
  return bytes >= 1073741824
    ? `${(bytes / 1073741824).toFixed(2)} GiB`
    : `${(bytes / 1048576).toFixed(1)} MiB`;
}

function DownloadSummary({ service }: { service: StatePackagesService }) {
  const p = usePalette();
  const { available, laptopRows, download, laptopProgress, laptopCatalog } = service;
  if (!laptopCatalog) return null;
  const installed = laptopRows.filter((row) => row.installed).length;
  const locked = laptopRows.length - installed - available.length;
  const updates = laptopRows.filter((row) => row.eligible && row.current).length;
  const received = download
    ? download.completedBytes + Math.min(download.entry.bytes, laptopProgress?.receivedBytes ?? 0)
    : 0;
  const percent = download ? Math.floor((received / download.totalBytes) * 100) : 0;
  const title = download
    ? `${download.position} of ${download.count} · ${download.entry.name}`
    : available.length
      ? `${available.length} ${available.length === 1 ? 'package' : 'packages'} to download`
      : locked
        ? 'Approval required'
        : installed
          ? 'All available packages up to date'
          : 'No compatible packages';
  return (
    <View style={{ backgroundColor: p.selected, borderRadius: 23, padding: 16, gap: 10 }}>
      <Text accessibilityRole="header" style={{ fontFamily: 'Georgia', fontSize: 23 }}>
        {title}
      </Text>
      {download ? (
        <>
          <View
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel="Overall download progress"
            accessibilityValue={{ min: 0, now: percent, max: 100 }}
            style={{ height: 8, borderRadius: 4, backgroundColor: p.surface, overflow: 'hidden' }}
          >
            <View style={{ height: 8, width: `${percent}%`, backgroundColor: p.accent }} />
          </View>
          <Text style={{ fontWeight: '700', color: p.accent, fontVariant: ['tabular-nums'] }}>
            {percent}% · {size(received)} of {size(download.totalBytes)}
          </Text>
          <Text>
            {service.stopping
              ? 'Stopping after any installation in progress…'
              : download.count === 1 && laptopProgress?.phase === 'downloading'
                ? 'Keep the download screen open.'
                : service.laptopStatus}
          </Text>
          <ProductButton
            key="cancel-download"
            label="Cancel transfer"
            hint="Stop this download and all remaining downloads. Completed packages stay installed."
            disabled={
              service.stopping ||
              (laptopProgress?.phase === 'verifying' && download.position === download.count)
            }
            onPress={service.cancelLaptop}
          />
        </>
      ) : (
        <>
          {!!available.length && (
            <Text>
              {size(available.reduce((sum, item) => sum + item.bytes, 0))} download ·{' '}
              {size(available.reduce((sum, item) => sum + item.installedBytes, 0))} installed
            </Text>
          )}
          {!!(updates || installed || locked) && (
            <Text style={{ color: p.muted, fontSize: 15 }}>
              {[
                updates && `${updates} ${updates === 1 ? 'update' : 'updates'} included`,
                installed && `${installed} up to date`,
                locked && `${locked} awaiting trust`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          )}
          {!!service.laptopStatus && (
            <Text accessibilityLiveRegion="polite">{service.laptopStatus}</Text>
          )}
          {!!available.length && (
            <ProductButton
              key="download-all"
              primary
              icon="layers"
              label="Download all"
              hint="Install available packages and updates. Skip packages that are current or awaiting trust."
              disabled={service.busy}
              onPress={service.installAllFromLaptop}
            />
          )}
        </>
      )}
      {!!laptopCatalog.unsupportedCount && (
        <Text>{laptopCatalog.unsupportedCount} incompatible with this app build</Text>
      )}
      {!!laptopCatalog.blockedCount && (
        <Text>{laptopCatalog.blockedCount} older or conflicting updates blocked</Text>
      )}
    </View>
  );
}

function PackageList({ service }: { service: StatePackagesService }) {
  const p = usePalette();
  const [details, setDetails] = useState(false);
  const [showCurrent, setShowCurrent] = useState(false);
  if (!service.laptopRows.length) return null;
  const currentCount = service.laptopRows.filter((row) => row.installed).length;
  const canCollapse = currentCount > 1 && !details;
  return (
    <View>
      <ProductButton
        label="Snapshot details"
        hint="Show or hide package dates, versions and checksums for each state"
        expanded={details}
        onPress={() => setDetails(!details)}
      />
      {canCollapse && (
        <ProductButton
          label={`Up to date (${currentCount})`}
          hint="Show or hide packages that already match this laptop"
          expanded={showCurrent}
          onPress={() => setShowCurrent(!showCurrent)}
        />
      )}
      {service.laptopRows.map(({ entry, current, installed, eligible }) => {
        if (installed && canCollapse && !showCurrent) return null;
        const active = service.download?.entry.state === entry.state;
        const title = installed
          ? `${entry.name} installed`
          : active
            ? `Downloading ${entry.name}`
            : current?.integrityError
              ? `Reinstall ${entry.name}`
              : current
                ? `Update ${entry.name}`
                : `Download ${entry.name}`;
        return (
          <View key={entry.state}>
            <ProductRow
              title={title}
              icon={installed ? 'check' : eligible ? 'layers' : 'private'}
              subtitle={
                installed
                  ? `${size(entry.installedBytes)} on device`
                  : `${entry.requiresTrust ? 'Trust required · ' : ''}${size(entry.bytes)} download · ${size(entry.installedBytes)} installed`
              }
              disabled={service.busy || !eligible}
              onPress={() => service.installFromLaptop(entry.state)}
            />
            {details && (
              <View style={{ paddingVertical: 8, gap: 4 }}>
                {current && (
                  <Text style={{ color: p.muted, fontSize: 14 }}>
                    Installed snapshot {current.sha256.slice(0, 12)} · Packaged{' '}
                    {current.generatedAt?.slice(0, 10) || 'date unavailable'}
                  </Text>
                )}
                <Text style={{ color: p.muted, fontSize: 14 }}>
                  Available snapshot {entry.sha256.slice(0, 12)}
                  {entry.generatedAt ? ` · Packaged ${entry.generatedAt.slice(0, 10)}` : ''}
                  {entry.revision ? ` · Version ${entry.revision}` : ''}
                </Text>
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

export function LaptopPackages({
  service,
  embedded = false,
  privateOnly = false,
}: {
  readonly service: StatePackagesService;
  readonly embedded?: boolean;
  readonly privateOnly?: boolean;
}) {
  const palette = usePalette();
  const [open, setOpen] = useState(embedded);
  const [address, setAddress] = useState('');
  const [code, setCode] = useState('');
  const [fingerprint, setFingerprint] = useState('');
  const [manualOpen, setManualOpen] = useState(false);
  const [trustOpen, setTrustOpen] = useState(false);
  const { disconnectLaptop, laptopAvailable } = service;
  useEffect(() => {
    if (!embedded || !laptopAvailable) return;
    return () => {
      void disconnectLaptop();
    };
  }, [embedded, laptopAvailable, disconnectLaptop]);
  const pairing = useLaptopPairing(
    open && service.laptopAvailable && !service.laptopCatalog,
    (nextAddress, nextCode, nextSigner, certificate) => {
      if (privateOnly && !certificate)
        throw new Error('Scan the private pairing QR on the laptop.');
      return service.connectLaptop(nextAddress, nextCode, nextSigner, certificate);
    },
    (value) => {
      setAddress(value);
      setCode('');
    },
    !privateOnly,
  );
  // Announce outcomes, while the transfer's changing byte counter remains readable on demand.
  useAnnouncement(
    service.laptopBusy
      ? ''
      : service.laptopStatus ||
          (service.laptopCatalog
            ? `Connected. ${service.available.length} packages ready to download.`
            : ''),
  );
  const inputStyle = {
    color: palette.text,
    fontSize: 17,
    borderColor: palette.border,
    borderWidth: 1,
    borderRadius: 16,
    backgroundColor: palette.surface,
    minHeight: 56,
    padding: 12,
  };
  return (
    <View style={{ gap: 10, marginVertical: 12 }}>
      {!embedded && (
        <ProductButton
          label={open ? 'Close laptop connection' : 'Connect to laptop'}
          hint="Join the laptop Wi-Fi hotspot to browse and download public state packages"
          disabled={service.busy}
          onPress={() => {
            if (open && service.laptopAvailable) {
              void service.disconnectLaptop();
              setCode('');
            }
            setOpen(!open);
          }}
        />
      )}
      {open && (
        <>
          {!service.laptopCatalog && (
            <Text>
              {privateOnly
                ? 'Join the laptop’s Wi-Fi hotspot and scan its private pairing QR to start an encrypted session.'
                : 'Start the server on your laptop, then join its Wi-Fi hotspot in phone Settings. Scan the pairing QR on the laptop, or enter its address and code.'}
            </Text>
          )}
          {!service.laptopAvailable ? (
            <Text>Install an app build with laptop connections to enable this feature.</Text>
          ) : (
            <>
              {!service.laptopCatalog && (
                <>
                  {pairing.available && (
                    <>
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 8,
                          flexWrap: 'wrap',
                        }}
                      >
                        <Text
                          style={{ flexGrow: 1, flexBasis: 125 }}
                          accessibilityLiveRegion="polite"
                        >
                          {pairing.status}
                        </Text>{' '}
                        {!privateOnly && (
                          <ProductButton
                            label="Search again"
                            hint="Search the laptop hotspot for five seconds"
                            disabled={service.busy || pairing.discovering || pairing.scanning}
                            busy={pairing.discovering}
                            onPress={() => {
                              void pairing.discover();
                            }}
                          />
                        )}
                      </View>
                      {pairing.laptops.map((laptop) => (
                        <View key={laptop.address} style={{ gap: 6 }}>
                          <Text>
                            {laptop.name} · {laptop.address}
                          </Text>
                          <ProductButton
                            label={`Use ${laptop.name}`}
                            hint="Fill this laptop address, then scan its QR code or enter its pairing code"
                            disabled={service.busy || pairing.scanning}
                            onPress={() => {
                              setAddress(laptop.address);
                              setManualOpen(true);
                            }}
                          />
                        </View>
                      ))}
                      <ProductButton
                        primary
                        label="Scan QR code"
                        hint="Open the camera to scan the code on the laptop pairing page"
                        disabled={!service.ready || service.busy || pairing.scanning}
                        onPress={() => {
                          void pairing.scan();
                        }}
                      />
                      {!privateOnly && (
                        <ProductButton
                          label="Enter address and code"
                          hint="Pair manually using the values on your laptop"
                          expanded={manualOpen}
                          onPress={() => setManualOpen(!manualOpen)}
                        />
                      )}
                    </>
                  )}
                  {!privateOnly && (!pairing.available || manualOpen) && (
                    <>
                      <Text>Laptop address</Text>
                      <TextInput
                        accessibilityLabel="Laptop address"
                        accessibilityHint="Enter the local address shown by the laptop package server"
                        placeholder="Address shown on the laptop pairing page"
                        placeholderTextColor={palette.muted}
                        value={address}
                        onChangeText={setAddress}
                        editable={!service.busy && !pairing.scanning}
                        autoCapitalize="none"
                        autoCorrect={false}
                        keyboardType="url"
                        style={inputStyle}
                      />
                      <Text>Pairing code</Text>
                      <TextInput
                        accessibilityLabel="Laptop pairing code"
                        accessibilityHint="Paste the pairing code shown in the laptop terminal"
                        placeholder="Paste pairing code"
                        placeholderTextColor={palette.muted}
                        value={code}
                        onChangeText={setCode}
                        editable={!service.busy && !pairing.scanning}
                        autoCapitalize="none"
                        autoCorrect={false}
                        secureTextEntry
                        style={inputStyle}
                      />
                      <ProductButton
                        label="Connect"
                        hint="Connect and list supported public state packages"
                        disabled={
                          !service.ready ||
                          service.busy ||
                          pairing.scanning ||
                          !address.trim() ||
                          !code.trim()
                        }
                        busy={service.laptopBusy}
                        onPress={() => {
                          void service
                            .connectLaptop(address, code, fingerprint)
                            .then((connected) => {
                              if (connected) setCode('');
                            });
                        }}
                      />
                      {service.laptopUpdatesAvailable && (
                        <>
                          <Text>Signing fingerprint (optional for manual pairing)</Text>
                          <TextInput
                            accessibilityLabel="Laptop signing fingerprint"
                            accessibilityHint="Copy the full signing fingerprint from the laptop pairing page to enable update trust approval"
                            placeholder="64-character fingerprint"
                            placeholderTextColor={palette.muted}
                            value={fingerprint}
                            onChangeText={setFingerprint}
                            editable={!service.busy && !pairing.scanning}
                            autoCapitalize="none"
                            autoCorrect={false}
                            style={inputStyle}
                          />
                        </>
                      )}
                    </>
                  )}
                </>
              )}
              {!service.laptopCatalog && !!service.laptopStatus && (
                <Text accessibilityLiveRegion={service.laptopBusy ? 'none' : 'polite'}>
                  {service.laptopStatus}
                </Text>
              )}
              {!service.laptopCatalog && service.laptopBusy && (
                <ProductButton
                  label="Cancel transfer"
                  hint="Cancel the laptop connection"
                  onPress={service.cancelLaptop}
                />
              )}
              {service.laptopCatalog && (
                <>
                  {service.laptopCatalog.channel === 'private' && (
                    <Text>Private catalogs · Encrypted laptop session</Text>
                  )}
                  <DownloadSummary service={service} />
                  {service.laptopCatalog.signerFingerprint && (
                    <ProductButton
                      primary={!service.available.length && !!service.laptopCatalog.signerTrusted}
                      label="Check for updates"
                      hint="Refresh signed packages available from this connected laptop"
                      disabled={service.busy}
                      onPress={service.refreshLaptopPackages}
                    />
                  )}
                  {service.laptopCatalog.signerFingerprint &&
                    !service.laptopCatalog.signerTrusted && (
                      <>
                        <Text>Newer state packages require your approval of this laptop.</Text>
                        <Text selectable>
                          Signing fingerprint: {service.laptopCatalog.signerFingerprint}
                        </Text>
                        {service.laptopCatalog.canTrustSigner ? (
                          <>
                            <Text>
                              Approve only the laptop whose pairing page you scanned or compared.
                              Trust stays on this phone until you remove it. Installed maps and
                              replay protection are retained.
                            </Text>
                            <ProductButton
                              label="Trust updates"
                              hint="Save this verified laptop signing key and allow compatible public state updates"
                              disabled={service.busy}
                              onPress={() => {
                                void service.approveLaptopUpdates();
                              }}
                            />
                          </>
                        ) : (
                          <Text>
                            To approve updates, disconnect and scan the laptop's QR code or enter
                            the signing fingerprint from its pairing page.
                          </Text>
                        )}
                      </>
                    )}
                  <PackageList service={service} />
                  <Text
                    accessibilityRole="header"
                    style={{ fontFamily: 'Georgia', fontSize: 23, marginTop: 16 }}
                  >
                    Connection
                  </Text>
                  <Text>Connected to {address.trim()}</Text>
                  {service.laptopCatalog.signerTrusted && (
                    <>
                      <Text>This laptop is trusted for signed state updates.</Text>
                      <Text selectable>
                        Signing fingerprint: {service.laptopCatalog.signerFingerprint}
                      </Text>
                    </>
                  )}
                  <ProductButton
                    label="Disconnect"
                    hint="Forget the connection and pairing code; keep installed states"
                    disabled={service.busy}
                    onPress={() => {
                      void service.disconnectLaptop();
                      setCode('');
                    }}
                  />

                  {service.laptopCatalog.signerTrusted && (
                    <ProductButton
                      label="Revoke trust"
                      hint="Block future updates signed by this laptop; keep installed maps and rollback protection"
                      disabled={service.busy}
                      onPress={() => {
                        void service.revokeLaptopUpdates();
                      }}
                    />
                  )}
                </>
              )}
            </>
          )}
          {service.trustedLaptopSigners.length > 0 && (
            <>
              <ProductButton
                label="Trusted laptops"
                hint="Review or revoke saved update keys, including offline"
                expanded={trustOpen}
                onPress={() => setTrustOpen(!trustOpen)}
              />
              {trustOpen && (
                <>
                  <Text>
                    You can stop trusting a laptop even while offline. Installed maps stay
                    available.
                  </Text>
                  {service.trustedLaptopSigners.map((saved) => (
                    <View key={saved} style={{ gap: 6 }}>
                      <Text selectable>{saved}</Text>
                      <ProductButton
                        label={`Remove update trust ${saved.slice(0, 12)}`}
                        hint="Revoke this saved laptop key without a network connection; keep maps and replay protection"
                        disabled={service.busy}
                        onPress={() => {
                          void service.revokeSavedLaptopSigner(saved);
                        }}
                      />
                    </View>
                  ))}
                </>
              )}
            </>
          )}
        </>
      )}
    </View>
  );
}
