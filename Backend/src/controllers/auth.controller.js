import userModel from "../models/user.model.js";
import bcrypt from "bcrypt";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import { sendOtpEmail } from "../utils/sendEmail.js";

// Automatic Switch: Render par ye true ho jayega, local par false
const isProduction = process.env.NODE_ENV === "production";

const registerUser = async (req, res) => {
  try {
    const {
      fullName: { firstName, lastName },
      email,
      password,
    } = req.body;

    const isUserAlreadyExist = await userModel.findOne({ email });

    if (isUserAlreadyExist) {
      return res.status(400).json({
        message: "User Already exists",
      });
    }

    const hashPassword = await bcrypt.hash(password, 10);

    const user = await userModel.create({
      fullName: {
        firstName,
        lastName,
      },
      email,
      password: hashPassword,
    });

    const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, {
      expiresIn: "1d",
    });

    res.cookie("token", token, {
      httpOnly: true,
      secure: isProduction, // Local par false, Render par true
      sameSite: isProduction ? "none" : "lax", // Production par cross-origin allow karega
      maxAge: 24 * 60 * 60 * 1000,
    });

    res.status(201).json({
      message: "User registered successfully",
      user: {
        email: user.email,
        _id: user._id,
        fullName: user.fullName,
      },
    });
  } catch (err) {
    console.error("Register Error:", err);
    return res.status(500).json({ message: "Internal Server Error" });
  }
};

const loginUser = async (req, res) => {
  try {
    const { email, password } = req.body;

    const user = await userModel.findOne({
      email,
    });

    if (!user) {
      return res.status(400).json({
        message: "Invalid email or password",
      });
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);

    if (!isPasswordValid) {
      return res.status(400).json({
        message: "Invalid email or password",
      });
    }
    const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, {
      expiresIn: "1d",
    });

    res.cookie("token", token, {
      httpOnly: true,
      secure: isProduction,
      sameSite: isProduction ? "none" : "lax",
      maxAge: 24 * 60 * 60 * 1000,
    });

    res.status(200).json({
      message: "User logged in successfully",
      user: {
        email: user.email,
        _id: user._id,
        fullName: user.fullName,
      },
    });
  } catch (err) {
    console.error("Login Error:", err);
    return res.status(500).json({ message: "Internal Server Error" });
  }
};

const getMe = async (req, res) => {
  res.status(200).json({
    user: {
      _id: req.user._id,
      email: req.user.email,
      fullName: req.user.fullName,
    },
  });
};

const logoutUser = async (req, res) => {
  res.clearCookie("token", {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? "none" : "lax",
  });

  res.status(200).json({
    message: "Logged our successfully",
  });
};

// POST /api/auth/forgot-password — Generate & email a 6-digit OTP (10-min expiry)
const forgotPassword = async (req, res) => {
  try {
    const email = req.body?.email?.trim();
    if (!email) {
      return res.status(400).json({ message: "Please provide a valid email address" });
    }

    const user = await userModel.findOne({ email });

    // Always return a generic 200 response to prevent email enumeration
    if (!user) {
      return res.status(200).json({
        message: "If an account with that email exists, a 6-digit reset code has been sent.",
      });
    }

    const otp = crypto.randomInt(100000, 1000000).toString();
    user.resetOtp = await bcrypt.hash(otp, 10);
    user.resetOtpExpiry = new Date(Date.now() + 10 * 60 * 1000);
    await user.save();

    await sendOtpEmail({ to: user.email, otp });

    return res.status(200).json({
      message: "If an account with that email exists, a 6-digit reset code has been sent.",
    });
  } catch (err) {
    console.error("Forgot Password Error:", err);
    return res.status(500).json({ message: "Unable to process password reset request" });
  }
};

// POST /api/auth/reset-password — Verify 6-digit OTP & update password
const resetPassword = async (req, res) => {
  try {
    const email = req.body?.email?.trim();
    const otp = String(req.body?.otp || "").trim();
    const newPassword = req.body?.newPassword || "";

    if (!email || !otp || newPassword.length < 6) {
      return res.status(400).json({
        message: "Email, 6-digit OTP, and a new password (min 6 characters) are required",
      });
    }

    const user = await userModel
      .findOne({ email })
      .select("+resetOtp +resetOtpExpiry");

    if (
      !user ||
      !user.resetOtp ||
      !user.resetOtpExpiry ||
      user.resetOtpExpiry.getTime() <= Date.now()
    ) {
      return res.status(400).json({ message: "Invalid or expired reset code" });
    }

    const isOtpValid = await bcrypt.compare(otp, user.resetOtp);
    if (!isOtpValid) {
      return res.status(400).json({ message: "Invalid or expired reset code" });
    }

    user.password = await bcrypt.hash(newPassword, 10);
    user.resetOtp = undefined;
    user.resetOtpExpiry = undefined;
    await user.save();

    return res.status(200).json({
      message: "Password reset successfully. You can now sign in.",
    });
  } catch (err) {
    console.error("Reset Password Error:", err);
    return res.status(500).json({ message: "Unable to reset password" });
  }
};

export {
  registerUser,
  loginUser,
  logoutUser,
  getMe,
  forgotPassword,
  resetPassword,
};
