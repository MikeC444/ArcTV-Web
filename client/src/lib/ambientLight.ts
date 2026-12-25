import { glowBackdrop } from "./imageSize";

/**
 * The light Home's featured card (or the poster pointed at on Movies, TV Shows and My List) throws on the page around it, made from its picture: each side takes on the colours at that side of the picture, like the
 * lights at the back of a TV, mixed with the colour of the whole, as many pictures are black at the edges. The strength is evened out: a dark picture still
 * gives light, and a white one never so much that the menu's white text on top is hard to read.
 *
 * It is only ever drawn, never read: the picture servers let every page show their pictures but often do not allow their pixels to be read (Metahub does not for
 * many new titles). The result is a very small picture without any detail, to be stretched over the page, so showing it takes no blur and hardly any work.
 */
const LIGHT_W = 64;
const LIGHT_H = 40;
const PICTURE_W = 32;
const PICTURE_H = 16;
/** How far into the picture a side's light is taken from. */
const REACH = 5;
/** The share of the whole picture's colour in all of it. */
const WHOLE_SHARE = 0.4;
/** The brightest a channel gets: white text on this grey has a contrast of 5 : 1 (WCAG asks for 4.5 : 1). */
const TOP = 111;

/** The brightness (0–1) a picture is brought up to, and that of the darkest picture that still gets there: nothing is lifted more than LEVEL / DARKEST times. */
const LEVEL = 0.58;
const DARKEST = 0.15;
const RICHNESS = 0.55;

function surface(width: number, height: number): CanvasRenderingContext2D | null {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (ctx) ctx.imageSmoothingQuality = "high";
  return ctx;
}

/** Every spot becomes the mean of those around it. */
function soften(ctx: CanvasRenderingContext2D, radius: number): void {
  const { width, height } = ctx.canvas;
  for (const [dx, dy] of [[1, 0], [0, 1]] as const) {
    const before = surface(width, height);
    if (!before) return;
    before.drawImage(ctx.canvas, 0, 0);
    let copies = 1; // the one in place, which also fills in for what the shifted ones leave open at the edges
    for (let step = 1; step <= radius; step++)
      for (const side of [step, -step]) {
        copies += 1;
        ctx.globalAlpha = 1 / copies;
        ctx.drawImage(before.canvas, side * dx, side * dy);
      }
    ctx.globalAlpha = 1;
  }
}

function paintLight(img: HTMLImageElement): HTMLCanvasElement | null {
  const picture = surface(PICTURE_W, PICTURE_H);
  const light = surface(LIGHT_W, LIGHT_H);
  if (!picture || !light) return null;
  // the part of the picture the card shows (see .hero__layer img); all of a poster, which is shown whole
  const height = img.naturalHeight > img.naturalWidth ? img.naturalHeight : Math.min(img.naturalHeight, (img.naturalWidth * PICTURE_H) / PICTURE_W);
  picture.drawImage(img, 0, (img.naturalHeight - height) * 0.12, img.naturalWidth, height, 0, 0, PICTURE_W, PICTURE_H);
  soften(picture, 1);

  // the picture, with each of its sides carried on to that edge of the page
  const p = picture.canvas;
  light.drawImage(p, 0, 0, LIGHT_W, LIGHT_H);
  light.drawImage(p, 0, PICTURE_H - REACH, PICTURE_W, REACH, 0, LIGHT_H - 11, LIGHT_W, 11);
  light.drawImage(p, 0, 0, PICTURE_W, REACH, 0, 0, LIGHT_W, 7);
  light.drawImage(p, 0, 0, REACH, PICTURE_H, 0, 0, 7, LIGHT_H);
  light.drawImage(p, PICTURE_W - REACH, 0, REACH, PICTURE_H, LIGHT_W - 7, 0, 7, LIGHT_H);
  let whole = p;
  while (whole.width > 1) {
    const half = surface(whole.width / 2, Math.max(1, whole.height / 2)); // in one go a browser would only look at the middle
    if (!half) return null;
    half.drawImage(whole, 0, 0, half.canvas.width, half.canvas.height);
    whole = half.canvas;
  }
  light.globalAlpha = WHOLE_SHARE;
  light.drawImage(whole, 0, 0, LIGHT_W, LIGHT_H);
  light.globalAlpha = 1;
  for (let i = 0; i < 3; i++) soften(light, 5);

  // Evened out: the light is divided by how bright the picture is on the whole ("color-dodge" divides by the inverse of what is drawn), so its colours stay as they are.
  const level = copyOf(whole);
  if (!level) return null;
  fill(level, "saturation", grey(0.5)); // only its brightness
  fill(level, "lighten", grey(DARKEST));
  fill(level, "color-dodge", grey(1 - LEVEL)); // as a share of LEVEL; a picture brighter than that is left alone
  fill(level, "difference", "#fff"); // the inverse
  light.globalCompositeOperation = "color-dodge";
  light.drawImage(level.canvas, 0, 0, LIGHT_W, LIGHT_H);
  light.globalCompositeOperation = "source-over";

  const copy = copyOf(light.canvas);
  if (!copy) return null;
  light.globalCompositeOperation = "multiply"; // over itself, which makes colours richer, while white and grey stay what they are
  light.globalAlpha = RICHNESS;
  light.drawImage(copy.canvas, 0, 0);
  light.globalAlpha = 1;
  fill(light, "multiply", grey(TOP / 255));
  return light.canvas;
}

const grey = (share: number) => `rgb(${share * 255}, ${share * 255}, ${share * 255})`;

function copyOf(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
  const copy = surface(canvas.width, canvas.height);
  copy?.drawImage(canvas, 0, 0);
  return copy;
}

function fill(ctx: CanvasRenderingContext2D, mode: GlobalCompositeOperation, color: string): void {
  ctx.globalCompositeOperation = mode;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.globalCompositeOperation = "source-over";
}

const load = (url: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.referrerPolicy = "no-referrer";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("no picture"));
    img.src = url;
  });

const lights = new Map<string, Promise<HTMLCanvasElement | null>>();

/** The light of the picture at this address, made once. Null when the picture does not load. */
export function ambientLight(url: string): Promise<HTMLCanvasElement | null> {
  const known = lights.get(url);
  if (known) return known;
  const made = load(glowBackdrop(url))
    .catch(() => load(url))
    .then(paintLight)
    .catch(() => null);
  lights.set(url, made);
  return made;
}
