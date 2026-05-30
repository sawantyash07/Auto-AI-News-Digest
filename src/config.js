const fs = require("fs");
const path = require("path");
const dotenv = require("dotenv");

dotenv.config();

const rootDir = path.resolve(__dirname, "..");
const outputDir = path.join(rootDir, "output");
const logsDir = path.join(rootDir, "logs");
const imagesDir = path.join(outputDir, "images");

for (const dir of [outputDir, logsDir, imagesDir]) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function asBool(value, fallback) {
  if (value === undefined) {
    return fallback;
  }

  return String(value).toLowerCase() === "true";
}

function asInt(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

const config = {
  rootDir,
  outputDir,
  logsDir,
  imagesDir,
  emailTo: process.env.EMAIL_TO || "ysawant292@gmail.com",
  emailFrom: process.env.EMAIL_FROM || process.env.SMTP_USER || "ysawant292@gmail.com",
  smtp: {
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port: asInt(process.env.SMTP_PORT, 465),
    secure: asBool(process.env.SMTP_SECURE, true),
    user: process.env.SMTP_USER || "",
    pass: process.env.SMTP_PASS || "",
  },
  newsLookbackHours: asInt(process.env.NEWS_LOOKBACK_HOURS, 24),
  maxStories: asInt(process.env.MAX_STORIES, 20),
  minScore: asInt(process.env.MIN_SCORE, 2),
  timezone: process.env.TIMEZONE || "Asia/Calcutta",
  twitterBearerToken: process.env.TWITTER_BEARER_TOKEN || "",
  linkedinCookie: process.env.LINKEDIN_COOKIE || "",
};

function validateEmailConfig() {
  const missing = [];

  if (!config.smtp.user) {
    missing.push("SMTP_USER");
  }

  if (!config.smtp.pass) {
    missing.push("SMTP_PASS");
  }

  return missing;
}

module.exports = {
  config,
  validateEmailConfig,
};
