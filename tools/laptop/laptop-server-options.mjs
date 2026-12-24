export class LaptopServerConfigurationError extends Error {}

/** The Windows hotspot chooses the interface. */
export function laptopServerOptions(args) {
  const buildPinned = args.includes('--build-pinned');
  const privatePackages = args.includes('--private');
  const portArgs = args.filter((arg) => arg !== '--build-pinned' && arg !== '--private');
  if (
    (buildPinned && privatePackages) ||
    args.length !== portArgs.length + Number(buildPinned) + Number(privatePackages) ||
    (portArgs.length !== 0 && (portArgs.length !== 2 || portArgs[0] !== '--port' || !portArgs[1]))
  )
    throw new LaptopServerConfigurationError(
      'Usage: pnpm map:laptop [--port PORT] [--build-pinned | --private]. The server starts and uses the laptop hotspot automatically; --host is no longer supported.',
    );
  const portText = portArgs[1] ?? '8765';
  const port = Number(portText);
  if (!/^[0-9]{4,5}$/.test(portText) || port < 1024 || port > 65535)
    throw new LaptopServerConfigurationError('Choose a port between 1024 and 65535.');
  return {
    port,
    ...(buildPinned ? { buildPinned } : {}),
    ...(privatePackages ? { privatePackages } : {}),
  };
}

/** Print actionable, bounded guidance; raw system errors can contain local paths. */
export function laptopServerFailureMessage(error) {
  if (error instanceof LaptopServerConfigurationError) return error.message;
  if (error?.code === 'EADDRINUSE')
    return 'The laptop server port is already in use. Stop the other server or choose a different --port.';
  if (error?.code === 'EADDRNOTAVAIL')
    return 'The laptop hotspot address changed. Restart pnpm map:laptop and reconnect the phone to its hotspot.';
  if (error?.message === 'Laptop signing identity is already in use.')
    return 'Another laptop server is using the signing identity. Stop it before restarting.';
  return 'Laptop server could not start. Check the public inventory and restored packages. See docs/guides/CONNECT_TO_LAPTOP.md.';
}
