import { browserUrl, parseAddress } from './address';

test('an address as typed, with its port', () => {
  const cases: [string, string | null][] = [
    ['192.168.1.40', '192.168.1.40:8080'],
    [' Robot.local ', 'robot.local:8080'],
    ['robot:9000', 'robot:9000'],
    ['http://10.0.0.2:8080/#/drive', '10.0.0.2:8080'],
    ['http://robot', 'robot:80'],
    ['https://robot.example.com/', 'https://robot.example.com'],
    ['https://10.0.0.2:8443', 'https://10.0.0.2:8443'],
    ['[fd00::5]:8080', '[fd00::5]:8080'],
    ['', null],
    ['robot:0', null],
    ['robot:99999', null],
    ['ftp://robot', null],
    ['two words', null],
    ['user@robot', null],
  ];
  for (const [typed, address] of cases) {
    expect([typed, parseAddress(typed)]).toEqual([typed, address]);
  }
  expect(browserUrl('robot:8080')).toBe('http://robot:8080');
  expect(browserUrl('https://robot')).toBe('https://robot');
});
