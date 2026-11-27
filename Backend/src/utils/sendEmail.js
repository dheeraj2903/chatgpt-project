/**
 * Sends a 6-digit password reset OTP email using a 3-tier delivery strategy:
 *   1. Resend HTTP API (port 443, deployment-safe when RESEND_API_KEY is set)
 *   2. Nodemailer Gmail SMTP (when EMAIL_USER & EMAIL_PASS are configured)
 *   3. Development console fallback (never crashes if email credentials are absent)
 */
const buildOtpHtml = (otp) => `
  <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 460px; margin: 0 auto; padding: 32px 24px; background: #09090b; color: #f4f4f5; border-radius: 16px; border: 1px solid #27272a;">
    <h2 style="margin: 0 0 8px; font-size: 20px; color: #ffffff;">Aurora AI Password Reset</h2>
    <p style="margin: 0 0 20px; font-size: 14px; color: #a1a1aa; line-height: 1.5;">
      Use the 6-digit verification code below to reset your password. This code expires in 10 minutes.
    </p>
    <div style="padding: 16px; text-align: center; background: #141418; border: 1px solid #27272a; border-radius: 12px; letter-spacing: 8px; font-size: 28px; font-weight: 700; color: #ffffff;">
      ${otp}
    </div>
    <p style="margin: 20px 0 0; font-size: 12px; color: #71717a;">
      If you did not request a password reset, you can safely ignore this email.
    </p>
  </div>
`;

export const sendOtpEmail = async ({ to, otp }) => {
  const subject = "Your Aurora AI Password Reset Code";
  const html = buildOtpHtml(otp);
  const text = `Your Aurora AI password reset code is ${otp}. It expires in 10 minutes.`;

  // 1. Resend HTTP API (port 443 — works on hosts that block outbound SMTP)
  if (process.env.RESEND_API_KEY) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL || "Aurora AI <onboarding@resend.dev>",
        to: [to],
        subject,
        html,
        text,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Resend API error (${response.status}): ${errorText}`);
    }
    return { provider: "resend" };
  }

  // 2. Nodemailer Gmail SMTP fallback (if EMAIL_USER & EMAIL_PASS are configured)
  if (process.env.EMAIL_USER && process.env.EMAIL_PASS) {
    try {
      const { default: nodemailer } = await import("nodemailer");
      const transporter = nodemailer.createTransport({
        service: "gmail",
        auth: {
          user: process.env.EMAIL_USER,
          pass: process.env.EMAIL_PASS,
        },
      });

      await transporter.sendMail({
        from: `"Aurora AI" <${process.env.EMAIL_USER}>`,
        to,
        subject,
        text,
        html,
      });
      return { provider: "nodemailer" };
    } catch (err) {
      console.warn("Nodemailer delivery unavailable, falling back to console log:", err.message);
    }
  }

  // 3. Safe development fallback so local testing never crashes
  console.log(`[DEV OTP] Password reset code for ${to}: ${otp}`);
  return { provider: "console" };
};
