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

/** How wide each white logo is under its hand of posters on Home, in dp, so that all of them look the same size (the compact ones less). 118 when not listed. */
const FAN_LOGO: Record<string, number> = { netflix: 121, prime: 121, apple: 102, max: 128, disney: 102, paramount: 94, hulu: 90, peacock: 121, iplayer: 105, shudder: 123, crunchyroll: 137, skyshowtime: 129, sky: 74, channel4: 47, discovery: 98 };
export const fanLogoWidth = (id: string): string => `calc(${FAN_LOGO[id] ?? 118} * var(--dp))`;
