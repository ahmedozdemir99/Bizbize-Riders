export const LIVE_LOCATION_OPTIONS = [
  {minutes:15,label:'15 dakika'},
  {minutes:60,label:'1 saat'},
  {minutes:480,label:'8 saat'},
] as const;
export type LiveLocationMinutes=(typeof LIVE_LOCATION_OPTIONS)[number]['minutes'];
export const DEFAULT_LIVE_LOCATION_MINUTES:LiveLocationMinutes=15;
export function isLiveLocationMinutes(value:unknown):value is LiveLocationMinutes {
 return LIVE_LOCATION_OPTIONS.some(option=>option.minutes===value);
}
