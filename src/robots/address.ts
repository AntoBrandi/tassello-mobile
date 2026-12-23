// The address of a robot, as typed.

export const DEFAULT_PORT = 8080;

// As a RobotLink's: without a scheme over HTTP, with its port; null if it is
// none. "robot", "robot:8080", "http://10.0.0.2:8080/#/drive"
export function parseAddress(input: string): string | null {
  const match = /^(?:(https?):\/\/)?(\[[0-9a-f:.]+\]|[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?)(?::(\d{1,5}))?(?:[/?#].*)?$/i.exec(
    input.trim(),
  );
  if (!match) {
    return null;
  }
  const [, scheme, host, port] = match;
  if (port !== undefined && (Number(port) < 1 || Number(port) > 65535)) {
    return null;
  }
  if (scheme?.toLowerCase() === 'https') {
    return `https://${host.toLowerCase()}${port === undefined || port === '443' ? '' : `:${port}`}`;
  }
  // Typed as a site's, it is on the sites' port
  return `${host.toLowerCase()}:${port ?? (scheme ? 80 : DEFAULT_PORT)}`;
}

export function isEncrypted(address: string): boolean {
  return address.startsWith('https://');
}

// For the phone's browser
export function browserUrl(address: string): string {
  return isEncrypted(address) ? address : `http://${address}`;
}
