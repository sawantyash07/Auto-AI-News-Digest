const fs = require("fs");
const path = require("path");
const { config, validateEmailConfig } = require("./config");
const { sendEmail } = require("./email");
const { createPdfReport, buildEmailText } = require("./report");
const { collectStories } = require("./sources");

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const startedAt = new Date().toISOString();

  console.log(`[${startedAt}] Starting daily AI news digest run...`);

  const stories = await collectStories(config.newsLookbackHours, config.imagesDir);
  const filteredStories = stories
    .filter((story) => !story.unavailable)
    .filter((story) => story.score >= config.minScore)
    .slice(0, config.maxStories);

  if (!filteredStories.length) {
    throw new Error("No qualifying AI stories were found in the last 24 hours.");
  }

  const { pdfPath, jsonPath } = await createPdfReport({
    stories: filteredStories,
    timezone: config.timezone,
    outputDir: config.outputDir,
  });
  const emailText = buildEmailText(filteredStories, config.timezone);

  fs.writeFileSync(
    path.join(config.logsDir, "latest-run.json"),
    JSON.stringify(
      {
        startedAt,
        finishedAt: new Date().toISOString(),
        dryRun,
        storyCount: filteredStories.length,
        pdfPath,
        jsonPath,
      },
      null,
      2
    ),
    "utf8"
  );

  if (dryRun) {
    console.log(`Dry run complete. PDF written to ${pdfPath}`);
    return;
  }

  const missingEmailConfig = validateEmailConfig();
  if (missingEmailConfig.length) {
    throw new Error(`Missing required email config: ${missingEmailConfig.join(", ")}`);
  }

  await sendEmail({
    smtp: config.smtp,
    from: config.emailFrom,
    to: config.emailTo,
    subject: `Daily AI News Digest - ${new Date().toISOString().slice(0, 10)}`,
    text: emailText,
    attachmentPath: pdfPath,
  });

  console.log(`Digest sent to ${config.emailTo}`);
}

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
