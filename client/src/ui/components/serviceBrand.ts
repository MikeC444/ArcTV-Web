import appleLogo from "../../assets/streaming/apple.webp";
import disneyLogo from "../../assets/streaming/disney.webp";
import maxLogo from "../../assets/streaming/max.webp";
import britboxLogo from "../../assets/streaming/britbox.webp";
import channel4Logo from "../../assets/streaming/channel4.webp";
import crunchyrollLogo from "../../assets/streaming/crunchyroll.webp";
import iplayerLogo from "../../assets/streaming/iplayer.webp";
import itvxLogo from "../../assets/streaming/itvx.webp";
import peacockLogo from "../../assets/streaming/peacock.webp";
import skyLogo from "../../assets/streaming/sky.webp";
import discoveryLogo from "../../assets/streaming/discovery.webp";
import shudderLogo from "../../assets/streaming/shudder.webp";
import skyshowtimeLogo from "../../assets/streaming/skyshowtime.webp";
import huluLogo from "../../assets/streaming/hulu.webp";
import netflixLogo from "../../assets/streaming/netflix.webp";
import paramountLogo from "../../assets/streaming/paramount.webp";
import primeLogo from "../../assets/streaming/prime.webp";

/** The logo of each service that has one; a service without a file shows its name in text instead. */
export const LOGOS: Record<string, string> = { netflix: netflixLogo, disney: disneyLogo, prime: primeLogo, max: maxLogo, apple: appleLogo, paramount: paramountLogo, hulu: huluLogo, peacock: peacockLogo, crunchyroll: crunchyrollLogo, skyshowtime: skyshowtimeLogo, britbox: britboxLogo, itvx: itvxLogo, iplayer: iplayerLogo, sky: skyLogo, channel4: channel4Logo, shudder: shudderLogo, discovery: discoveryLogo };

/**
 * Each service's own tile colour (what its app icon sits on), and whether its logo is drawn all white or all black on that colour. A logo with no
 * entry shows as it is. A service with no entry here at all (no logo file) is a black tile with its name in white.
 */
export const BRAND: Record<string, { bg: string; image?: string; logo?: "white" | "black"; glow?: [number, number, number]; hover?: number; rest?: number; /** Drawn all white on the service's own (dark) page, where its colour would not show. */ onDark?: "white" }> = {
  netflix: { bg: "#000", glow: [229, 9, 20], hover: 0.55, rest: 0.12 },
  disney: { bg: "#003f4f", image: "linear-gradient(175deg, #011828 0%, #002f3d 35%, #015e70 70%, #0098a5 88%, #2bbcc1 100%)", glow: [30, 190, 200], hover: 0.55, rest: 0.14 },
  prime: { bg: "#1d2547", image: "linear-gradient(80deg, #141721 0%, #1d2547 30%, #294071 52%, #346b9f 80%, #4089c0 100%)", logo: "white", glow: [64, 137, 192], hover: 0.6, rest: 0.24, onDark: "white" },
  max: { bg: "#fff", glow: [140, 90, 255], hover: 0.5, rest: 0.26, onDark: "white" },
  apple: { bg: "#000", glow: [190, 190, 205], hover: 0.4, rest: 0.16 },
  paramount: { bg: "#0064ff", logo: "white", glow: [0, 100, 255], hover: 0.6, rest: 0.28, onDark: "white" },
  hulu: { bg: "#1ce783", logo: "white", glow: [28, 231, 131], hover: 0.5, rest: 0.12 },
  peacock: { bg: "#000", glow: [255, 190, 40], hover: 0.4, rest: 0.12 },
  crunchyroll: { bg: "#f47521", logo: "white", glow: [244, 117, 33], hover: 0.6, rest: 0.16 },
  skyshowtime: { bg: "#4a38e6", image: "linear-gradient(135deg, #6a3df0, #2b2fe0)", glow: [106, 61, 240], hover: 0.6, rest: 0.3 },
  britbox: { bg: "#0d273d", glow: [120, 190, 235], hover: 0.5, rest: 0.16 },
  itvx: { bg: "#dfeb55", logo: "black", glow: [223, 235, 85], hover: 0.5, rest: 0.12 },
  iplayer: { bg: "#000", glow: [255, 70, 150], hover: 0.5, rest: 0.16 },
  sky: { bg: "#fff", glow: [160, 90, 255], hover: 0.5, rest: 0.24 },
  discovery: { bg: "#000", glow: [255, 150, 60], hover: 0.5, rest: 0.14 },
  shudder: { bg: "#000", glow: [220, 20, 30], hover: 0.55, rest: 0.12 },
  channel4: { bg: "#000", glow: [170, 255, 140], hover: 0.45, rest: 0.1 },
};

/** The services' colours where a white logo sits on them (the bar in Home's featured card): deep enough for the white to read. */
const BAR: Record<string, string> = { netflix: "#b8070f", prime: "#1a66c9", apple: "#55555c", max: "#5b2bb0", disney: "#0b6474", paramount: "#0059e6", hulu: "#0b7f49", peacock: "#7a5a00", iplayer: "#b3125f", shudder: "#a3101b", crunchyroll: "#b84a08", skyshowtime: "#4a38e6", britbox: "#1c5a86", itvx: "#5f6612", sky: "#5a35c8", discovery: "#a14d08", channel4: "#3d7a1c" };
/** How much of its place in that bar a logo may take across, in %, so that all of them look the same size (the compact ones less). 60 when not listed. */
const BAR_WIDTH: Record<string, number> = { netflix: 62, prime: 62, apple: 52, max: 66, disney: 52, paramount: 48, hulu: 46, peacock: 62, iplayer: 54, shudder: 63, crunchyroll: 70, skyshowtime: 66, sky: 38, channel4: 24, discovery: 50 };
export const barLogoWidth = (id: string): string => `${BAR_WIDTH[id] ?? 60}%`;
export const barColor = (id: string): string => BAR[id] ?? "#4a4a52";
