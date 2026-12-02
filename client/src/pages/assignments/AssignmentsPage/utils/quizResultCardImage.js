/**
 * Draws a quiz result card on a canvas and hands it to the device as a PNG.
 * Nothing is uploaded: the image exists only in this browser until the user
 * saves or shares it.
 */
import i18n from "../../../../i18n/index.js";
import { hasArabicScript, wrapTextLines } from "./quizResultCard.js";

const WIDTH = 1080;
const HEIGHT = 1350;
const CARD_X = 60;
const CARD_WIDTH = WIDTH - CARD_X * 2;
const PAD = 72;
const INNER_WIDTH = CARD_WIDTH - PAD * 2;
const CARD_LANGUAGES = ["en", "ar"];

const COLORS = {
  pageTop: "#fff7ed",
  pageMid: "#fef3c7",
  pageBottom: "#fde68a",
  card: "#ffffff",
  shadow: "rgba(120, 53, 15, 0.18)",
  bandStart: "#b45309",
  bandEnd: "#d97706",
  onBand: "#ffffff",
  title: "#111827",
  muted: "#6b7280",
  ringTrack: "#fef3c7",
  ring: "#d97706",
  score: "#b45309",
  maxScore: "#9ca3af",
  percent: "#374151",
  statFill: "#fffbeb",
  statBorder: "#fde68a",
  statValue: "#92400e",
  divider: "#f3e8d2",
};

const loadCardLabels = async () => {
  await i18n.loadLanguages(CARD_LANGUAGES);
  const missing = CARD_LANGUAGES.filter(
    (language) => !i18n.hasResourceBundle(language, "assignments"),
  );
  if (missing.length) await i18n.reloadResources(missing, ["assignments"]);
  const en = i18n.getFixedT("en", "assignments");
  const ar = i18n.getFixedT("ar", "assignments");
  const both = (key) => ({ en: en(key), ar: ar(key) });
  return {
    heading: both("resultCard.heading"),
    marksEarned: both("resultCard.marksEarned"),
    totalMarks: both("resultCard.totalMarks"),
    score: both("resultCard.score"),
  };
};

const pageFontFamily = () =>
  getComputedStyle(document.body).fontFamily || "sans-serif";

const fontLoader = (family) => (weight, size) => `${weight} ${size}px ${family}`;

const ensureFontsLoaded = async (font) => {
  if (!document.fonts?.load) return;
  const sample = "Aa 0123 روفان";
  await Promise.all(
    [400, 600, 700, 800].map((weight) =>
      document.fonts.load(font(weight, 40), sample).catch(() => []),
    ),
  );
};

const roundedRect = (ctx, x, y, width, height, radius) => {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
};

/** Draws one line; Arabic text is shaped right to left. */
const drawText = (ctx, text, x, y, { font, color, align = "left", rtl }) => {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.direction = rtl ?? hasArabicScript(text) ? "rtl" : "ltr";
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
};

/** Largest font size (down to min) at which the text fits the width. */
const fitFontSize = (ctx, text, font, maxWidth, size, min) => {
  let current = size;
  ctx.font = font(current);
  while (current > min && ctx.measureText(text).width > maxWidth) {
    current -= 2;
    ctx.font = font(current);
  }
  return current;
};

const NAME_SIZE = 76;
const NAME_MIN_SIZE = 48;

/**
 * Each name shrinks to fit one line; a name still too long at the smallest
 * size wraps onto a second line rather than running off the card.
 */
const layoutBand = (ctx, card, font) => {
  const names = [card.studentName, card.arabicName].filter(Boolean).map((name) => {
    const size = fitFontSize(ctx, name, (s) => font(800, s), INNER_WIDTH, NAME_SIZE, NAME_MIN_SIZE);
    ctx.font = font(800, size);
    const lines = wrapTextLines({
      text: name,
      maxWidth: INNER_WIDTH,
      maxLines: 2,
      measure: (text) => ctx.measureText(text).width,
    });
    const rtl = hasArabicScript(name);
    return lines.map((text) => ({ text, size, rtl, advance: Math.round(size * 1.21) }));
  });
  const rows = names.flat();
  // The first name keeps the same gap below the heading at any font size.
  rows[0] = { ...rows[0], advance: 35 + Math.round(rows[0].size * 0.75) };
  const meta = [card.className, card.subjectName].filter(Boolean).join("  ·  ");
  const namesHeight = rows.reduce((sum, row) => sum + row.advance, 0);
  return { rows, meta, height: 48 + 40 + namesHeight + (meta ? 50 : 0) + 40 };
};

const drawBand = (ctx, card, labels, font, top) => {
  const { rows, meta, height } = layoutBand(ctx, card, font);

  const band = ctx.createLinearGradient(CARD_X, top, CARD_X + CARD_WIDTH, top + height);
  band.addColorStop(0, COLORS.bandStart);
  band.addColorStop(1, COLORS.bandEnd);
  ctx.fillStyle = band;
  ctx.fillRect(CARD_X, top, CARD_WIDTH, height);

  const left = CARD_X + PAD;
  const right = CARD_X + CARD_WIDTH - PAD;
  let y = top + 48 + 30;
  drawText(ctx, labels.heading.en.toUpperCase(), left, y, {
    font: font(600, 30), color: COLORS.onBand, rtl: false,
  });
  drawText(ctx, labels.heading.ar, right, y, {
    font: font(700, 34), color: COLORS.onBand, align: "right", rtl: true,
  });

  rows.forEach(({ text, size, rtl, advance }) => {
    y += advance;
    drawText(ctx, text, rtl ? right : left, y, {
      font: font(800, size), color: COLORS.onBand, align: rtl ? "right" : "left", rtl,
    });
  });

  if (meta) {
    y += 50;
    const size = fitFontSize(ctx, meta, (s) => font(400, s), INNER_WIDTH, 30, 20);
    drawText(ctx, meta, left, y, { font: font(400, size), color: COLORS.onBand });
  }
  return height;
};

const measureTitle = (ctx, card, font) => {
  ctx.font = font(700, 40);
  return wrapTextLines({
    text: card.quizTitle,
    maxWidth: INNER_WIDTH,
    maxLines: 3,
    measure: (text) => ctx.measureText(text).width,
  });
};

const drawRing = (ctx, card, font, centerX, centerY) => {
  const radius = 153;
  ctx.lineWidth = 31;
  ctx.lineCap = "round";
  ctx.strokeStyle = COLORS.ringTrack;
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
  ctx.stroke();

  if (card.progress > 0) {
    const start = -Math.PI / 2;
    ctx.strokeStyle = COLORS.ring;
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius, start, start + Math.PI * 2 * Math.min(card.progress, 1));
    ctx.stroke();
  }

  // Long scores such as 64.71/100 shrink to stay inside the ring.
  const maxText = `/${card.maxScore}`;
  ctx.font = font(800, 120);
  const fullScoreWidth = ctx.measureText(card.score).width;
  ctx.font = font(700, 60);
  const fullWidth = fullScoreWidth + ctx.measureText(maxText).width;
  const scale = Math.min(1, 240 / fullWidth);
  const scoreFont = font(800, Math.floor(120 * scale));
  const maxFont = font(700, Math.floor(60 * scale));
  ctx.font = scoreFont;
  const scoreWidth = ctx.measureText(card.score).width;
  ctx.font = maxFont;
  const startX = centerX - (scoreWidth + ctx.measureText(maxText).width) / 2;
  drawText(ctx, card.score, startX, centerY + 20, { font: scoreFont, color: COLORS.score, rtl: false });
  drawText(ctx, maxText, startX + scoreWidth, centerY + 20, { font: maxFont, color: COLORS.maxScore, rtl: false });
  drawText(ctx, card.percent, centerX, centerY + 80, {
    font: font(700, 40), color: COLORS.percent, align: "center", rtl: false,
  });
};

const drawStats = (ctx, card, labels, font, top) => {
  const gap = 28;
  const width = (INNER_WIDTH - gap * 2) / 3;
  const height = 170;
  const stats = [
    [card.score, labels.marksEarned],
    [card.maxScore, labels.totalMarks],
    [card.percent, labels.score],
  ];
  stats.forEach(([value, label], index) => {
    const x = CARD_X + PAD + index * (width + gap);
    const centerX = x + width / 2;
    roundedRect(ctx, x, top, width, height, 28);
    ctx.fillStyle = COLORS.statFill;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = COLORS.statBorder;
    ctx.stroke();
    drawText(ctx, value, centerX, top + 70, {
      font: font(800, 52), color: COLORS.statValue, align: "center", rtl: false,
    });
    drawText(ctx, label.en, centerX, top + 112, {
      font: font(400, 26), color: COLORS.muted, align: "center", rtl: false,
    });
    drawText(ctx, label.ar, centerX, top + 148, {
      font: font(400, 26), color: COLORS.muted, align: "center", rtl: true,
    });
  });
  return height;
};

const drawFooter = (ctx, card, font, top) => {
  const left = CARD_X + PAD;
  const right = CARD_X + CARD_WIDTH - PAD;
  ctx.save();
  ctx.setLineDash([10, 8]);
  ctx.lineWidth = 2;
  ctx.strokeStyle = COLORS.divider;
  ctx.beginPath();
  ctx.moveTo(left, top);
  ctx.lineTo(right, top);
  ctx.stroke();
  ctx.restore();
  drawText(ctx, card.dateEn, left, top + 54, { font: font(400, 28), color: COLORS.muted, rtl: false });
  drawText(ctx, card.dateAr, right, top + 54, {
    font: font(400, 28), color: COLORS.muted, align: "right", rtl: true,
  });
  return 54 + 44;
};

const drawCard = (ctx, card, labels, font) => {
  const page = ctx.createLinearGradient(0, 0, WIDTH * 0.35, HEIGHT);
  page.addColorStop(0, COLORS.pageTop);
  page.addColorStop(0.45, COLORS.pageMid);
  page.addColorStop(1, COLORS.pageBottom);
  ctx.fillStyle = page;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  const titleLines = measureTitle(ctx, card, font);
  const bodyHeight = 44 + titleLines.length * 52 + 32 + 340 + 32 + 170 + 32;
  const footerHeight = 54 + 44;
  const cardHeight = layoutBand(ctx, card, font).height + bodyHeight + footerHeight;
  const top = Math.max(40, (HEIGHT - cardHeight) / 2);

  ctx.save();
  ctx.shadowColor = COLORS.shadow;
  ctx.shadowBlur = 80;
  ctx.shadowOffsetY = 30;
  roundedRect(ctx, CARD_X, top, CARD_WIDTH, cardHeight, 48);
  ctx.fillStyle = COLORS.card;
  ctx.fill();
  ctx.restore();

  ctx.save();
  roundedRect(ctx, CARD_X, top, CARD_WIDTH, cardHeight, 48);
  ctx.clip();
  let y = top + drawBand(ctx, card, labels, font, top);
  ctx.restore();

  const centerX = WIDTH / 2;
  y += 44;
  titleLines.forEach((line) => {
    y += 44;
    drawText(ctx, line, centerX, y, { font: font(700, 40), color: COLORS.title, align: "center" });
    y += 8;
  });
  y += 32;
  drawRing(ctx, card, font, centerX, y + 170);
  y += 340 + 32;
  y += drawStats(ctx, card, labels, font, y);
  y += 32;
  drawFooter(ctx, card, font, y);
};

const canvasToBlob = (canvas) =>
  new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("quiz_result_card_render_failed"))),
      "image/png",
    );
  });

export const renderQuizResultCard = async (card) => {
  const labels = await loadCardLabels();
  const font = fontLoader(pageFontFamily());
  await ensureFontsLoaded(font);
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("quiz_result_card_render_failed");
  drawCard(ctx, card, labels, font);
  return canvasToBlob(canvas);
};

const downloadBlob = (blob, fileName) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/**
 * Phones get the share sheet (save to Photos, send on WhatsApp); everything
 * else, or a phone that cannot share files, downloads the PNG.
 * Returns "shared", "cancelled" or "downloaded".
 */
export const saveQuizResultCard = async (card) => {
  const blob = await renderQuizResultCard(card);
  const file = new File([blob], card.fileName, { type: "image/png" });
  const isTouchDevice = window.matchMedia?.("(pointer: coarse)").matches === true;
  if (isTouchDevice && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return "shared";
    } catch (error) {
      if (error?.name === "AbortError") return "cancelled";
    }
  }
  downloadBlob(blob, card.fileName);
  return "downloaded";
};
