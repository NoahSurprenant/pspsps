// A phone has little memory to draw with: a page that asks for too much of it is shut down and loaded anew by the browser.
// Pictures and what is kept of them are held smaller there.

interface Device {
  matchMedia?: (query: string) => { matches: boolean };
  screen?: { width: number; height: number };
}

/** The longest the short side of a phone's screen is, in CSS pixels; a tablet's is longer. */
const widestPhone = 500;

/** Whether the page is on a phone: held in the hand and touched, whichever way up. */
export function isPhone(device: Device | undefined = globalThis.window): boolean {
  if (!device?.screen) return false;
  return device.matchMedia?.("(pointer: coarse)").matches === true && Math.min(device.screen.width, device.screen.height) <= widestPhone;
}
