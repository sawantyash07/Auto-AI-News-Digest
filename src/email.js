const fs = require("fs");
const nodemailer = require("nodemailer");

async function sendEmail({ smtp, from, to, subject, text, attachmentPath }) {
  const transporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: {
      user: smtp.user,
      pass: smtp.pass,
    },
  });

  await transporter.sendMail({
    from,
    to,
    subject,
    text,
    attachments: [
      {
        filename: attachmentPath.split(/[\\/]/).pop(),
        content: fs.createReadStream(attachmentPath),
      },
    ],
  });
}

module.exports = {
  sendEmail,
};
