import { useWindowDimensions } from 'react-native';

/** Wide screens (the web app on a computer, big tablets) get a sidebar and a centred page. */
export const WIDE_MIN = 900;
export const PAGE_MAX = 860;
export const SIDEBAR_WIDTH = 240;

export function useWide(): boolean {
  return useWindowDimensions().width >= WIDE_MIN;
}
