const paths = {
  puzzle: 'M4 4h4V3a2 2 0 0 1 4 0v1h4v4h1a2 2 0 0 1 0 4h-1v5h-4v-1a2 2 0 0 0-4 0v1H3v-5h1a2 2 0 0 0 0-4H3V5a1 1 0 0 1 1-1Z',
  star: 'm10 2 2.4 5 5.6.8-4 4 .9 5.6-4.9-2.7-4.9 2.7.9-5.6-4-4L7.6 7Z',
  profile: 'M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM12.5 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM5 16q1-4 5-4t5 4',
  more: 'M10 4v.5m0 5v.5m0 5v.5',
  pointer: 'm4 2 13 9-6 1-3 6Z',
  down: 'm5 7.5 5 5 5-5',
  warning: 'M8.6 3.6a1.6 1.6 0 0 1 2.8 0l6.6 11.1a1.6 1.6 0 0 1-1.4 2.4H3.4A1.6 1.6 0 0 1 2 14.7ZM10 7.5V11m0 3v.1',
  review: 'M1.5 10Q5 3.8 10 3.8T18.5 10Q15 16.2 10 16.2T1.5 10ZM12.6 10a2.6 2.6 0 1 1-5.2 0 2.6 2.6 0 1 1 5.2 0Z',
  check: 'm3.5 10.5 4.2 4.2 8.8-9',
  lock: 'M6 8V6a4 4 0 0 1 8 0v2M5 8h10a1.5 1.5 0 0 1 1.5 1.5v7A1.5 1.5 0 0 1 15 18H5a1.5 1.5 0 0 1-1.5-1.5v-7A1.5 1.5 0 0 1 5 8ZM10 12v2',
  prev: 'M12 4 6 10l6 6', next: 'm8 4 6 6-6 6',
  play: 'M5 3.5 16 10 5 16.5Z', pause: 'M5 4h3v12H5zm7 0h3v12h-3z', stop: 'M5 5h10v10H5z',
  replay: 'M3 4v5h5M3.3 9a7 7 0 1 1 1.6 5.6',
  locate: 'M10 2v3m0 10v3M2 10h3m10 0h3M10 4a6 6 0 1 1 0 12 6 6 0 1 1 0-12Zm0 5v2m-1-1h2'
};
export function Icon({ name }: { name: keyof typeof paths }) {
  const solid = name === 'play' || name === 'pause' || name === 'stop';
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill={solid ? 'currentColor' : 'none'}
    stroke="currentColor" strokeWidth={solid ? 1 : 1.6} strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}
