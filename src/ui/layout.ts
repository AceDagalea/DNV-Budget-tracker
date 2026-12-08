import { useWindowDimensions } from 'react-native';

/** Wide screens (the web app on a computer, big tablets) get a sidebar and a centred page. */
export const WIDE_MIN = 900;
export const PAGE_MAX = 920;
/** The web Overview grid. */
export const OVERVIEW_MAX = 1240;
export const SIDEBAR_WIDTH = 264;

export function useWide(): boolean {
  return useWindowDimensions().width >= WIDE_MIN;
}
