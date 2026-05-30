const fs = require("fs");
const path = require("path");
const PDFDocument = require("pdfkit");
const { clip, formatDate } = require("./utils");

function buildHighlights(stories) {
  return stories.slice(0, 5).map((story) => ({
    headline: story.title,
    deck: clip(story.summarySentences[0] || story.title, 180),
    domain: story.domain,
  }));
}

function classifyStory(story) {
  const text = `${story.title} ${(story.tags || []).join(" ")}`.toLowerCase();

  if (/(openai|anthropic|meta ai|gemini|claude|chatgpt|mistral)/.test(text)) {
    return "Companies";
  }

  if (/(inference|llm|model|machine learning|generative ai|robotics)/.test(text)) {
    return "Technology";
  }

  if (/(policy|law|regulation|minister|government)/.test(text)) {
    return "Policy";
  }

  return "Business";
}

function buildSections(stories) {
  const sections = new Map();

  for (const story of stories) {
    const sectionName = classifyStory(story);
    if (!sections.has(sectionName)) {
      sections.set(sectionName, []);
    }

    sections.get(sectionName).push(story);
  }

  return [...sections.entries()];
}

function buildFrontPageSummary(stories) {
  return stories.slice(0, 3).map((story, index) => {
    const summary = story.summarySentences.slice(0, 2).join(" ");
    return `${index + 1}. ${story.title} ${clip(summary, 260)}`;
  });
}

function drawMasthead(doc, timezone) {
  doc.fontSize(10).fillColor("#666").text("AI MORNING EDITION", { align: "center" });
  doc.moveDown(0.15);
  doc.fontSize(24).fillColor("#111").text("Daily AI News", { align: "center" });
  doc.fontSize(10).fillColor("#666").text(`Published ${formatDate(Date.now(), timezone)}`, { align: "center" });
  doc.moveDown(0.8);
  doc.moveTo(doc.page.margins.left, doc.y)
    .lineTo(doc.page.width - doc.page.margins.right, doc.y)
    .strokeColor("#222")
    .stroke();
  doc.moveDown(0.8);
}

function drawStory(doc, story, timezone, indexLabel) {
  if (story.imagePath && fs.existsSync(story.imagePath)) {
    try {
      const imageTop = doc.y;
      doc.image(story.imagePath, {
        fit: [180, 110],
        align: "right",
        valign: "top",
      });
      doc.y = Math.max(doc.y, imageTop);
    } catch {
      // Skip unreadable or unsupported images without failing the whole report.
    }
  }

  doc.fontSize(12).fillColor("#111").text(`${indexLabel}. ${story.title}`);
  doc.fontSize(9).fillColor("#555").text(
    `${story.source} | ${story.domain} | Score ${story.score} | ${formatDate(story.publishedAt, timezone)}`
  );
  doc.fontSize(9).fillColor("blue").text(story.resolvedUrl || story.url, {
    link: story.resolvedUrl || story.url,
    underline: true,
  });
  doc.moveDown(0.2);
  doc.fillColor("#111");

  for (const sentence of story.summarySentences.slice(0, 3)) {
    doc.fontSize(10).text(`- ${sentence}`, { paragraphGap: 4 });
  }

  if (story.tags.length) {
    doc.fontSize(9).fillColor("#555").text(`Tags: ${story.tags.join(", ")}`);
  }

  if (story.imageUrl) {
    doc.fontSize(8).fillColor("#777").text(`Image source: ${story.imageUrl}`);
  }
}

function createPdfReport({ stories, timezone, outputDir }) {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const pdfPath = path.join(outputDir, `ai-news-digest-${dateStamp}.pdf`);
  const jsonPath = path.join(outputDir, `ai-news-digest-${dateStamp}.json`);
  const doc = new PDFDocument({ margin: 50, size: "A4" });

  const stream = fs.createWriteStream(pdfPath);
  doc.pipe(stream);

  drawMasthead(doc, timezone);
  doc.fontSize(14).fillColor("#111").text("Front Page");
  doc.moveDown(0.2);
  doc.fontSize(11).fillColor("#333").text(
    "A newspaper-style briefing of the most relevant AI stories published in the last 24 hours."
  );
  doc.moveDown(0.7);

  const highlights = buildHighlights(stories);
  const frontPageSummary = buildFrontPageSummary(stories);

  if (highlights.length) {
    doc.fontSize(16).fillColor("#111").text(highlights[0].headline);
    doc.fontSize(10).fillColor("#666").text(`${highlights[0].domain} | Lead Story`);
    doc.moveDown(0.3);
    doc.fontSize(11).fillColor("#222").text(highlights[0].deck);
    doc.moveDown(0.8);
  }

  doc.fontSize(13).fillColor("#111").text("In Brief");
  doc.moveDown(0.3);
  for (const item of frontPageSummary) {
    doc.fontSize(10).fillColor("#222").text(item, { paragraphGap: 6 });
  }

  doc.moveDown();
  doc.fontSize(13).fillColor("#111").text("Also on Page One");
  doc.moveDown(0.4);
  for (const item of highlights.slice(1)) {
    doc.fontSize(11).fillColor("#111").text(item.headline);
    doc.fontSize(9).fillColor("#666").text(`${item.domain} | ${item.deck}`, { paragraphGap: 6 });
  }

  doc.addPage();
  drawMasthead(doc, timezone);
  doc.fontSize(15).fillColor("#111").text("News Sections");
  doc.moveDown(0.5);

  const sections = buildSections(stories);
  let runningIndex = 1;

  for (const [sectionName, sectionStories] of sections) {
    if (doc.y > 680) {
      doc.addPage();
      drawMasthead(doc, timezone);
    }

    doc.fontSize(13).fillColor("#111").text(sectionName.toUpperCase());
    doc.moveDown(0.25);

    for (const story of sectionStories) {
      if (doc.y > 660) {
        doc.addPage();
        drawMasthead(doc, timezone);
        doc.fontSize(13).fillColor("#111").text(sectionName.toUpperCase());
        doc.moveDown(0.25);
      }

      drawStory(doc, story, timezone, runningIndex);
      runningIndex += 1;
      doc.moveDown(0.7);
    }
  }

  if (doc.y > 690) {
    doc.addPage();
    drawMasthead(doc, timezone);
  }

  doc.fontSize(13).fillColor("#111").text("Edition Notes");
  doc.moveDown(0.3);
  doc.fontSize(10).fillColor("#333").text(
    "This edition summarizes AI-related reporting gathered from major public feeds, ranked for relevance, and illustrated with publisher article images when available.",
    { paragraphGap: 6 }
  );
  doc.text("Window analyzed: last 24 hours.");
  doc.text(`Generated: ${formatDate(Date.now(), timezone)}.`);

  doc.end();

  fs.writeFileSync(
    jsonPath,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        storyCount: stories.length,
        stories,
      },
      null,
      2
    ),
    "utf8"
  );

  return new Promise((resolve, reject) => {
    stream.on("finish", () => resolve({ pdfPath, jsonPath }));
    stream.on("error", reject);
  });
}

function buildEmailText(stories, timezone) {
  const topStories = stories.slice(0, 10);
  const lines = [
    "DAILY AI NEWS",
    `Published: ${formatDate(Date.now(), timezone)}`,
    "",
    "Front Page",
    ...buildFrontPageSummary(topStories),
    "",
  ];

  for (const [sectionName, sectionStories] of buildSections(topStories)) {
    lines.push(sectionName.toUpperCase());

    sectionStories.forEach((story, index) => {
      lines.push(`${index + 1}. ${story.title}`);
      lines.push(`   ${story.source} | ${formatDate(story.publishedAt, timezone)}`);
      lines.push(`   ${story.resolvedUrl || story.url}`);
      lines.push(`   ${clip(story.summarySentences[0] || story.summary || "", 220)}`);
      lines.push("");
    });
  }

  return lines.join("\n");
}

module.exports = {
  buildEmailText,
  createPdfReport,
};
