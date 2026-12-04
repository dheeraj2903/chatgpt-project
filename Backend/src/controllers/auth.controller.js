import userModel from "../models/user.model.js";
import bcrypt from "bcrypt";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import { sendOtpEmail } from "../utils/sendEmail.js";
import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";

// Production me cross-origin cookies ke liye secure + sameSite: "none" zaroori hota hai
const isProduction = process.env.NODE_ENV === "production";

const registerUser = asyncHandler(async (req, res) => {
  const {
    fullName: { firstName, lastName },
    email,
    password,
  } = req.body;

  const isUserAlreadyExist = await userModel.findOne({ email });

  if (isUserAlreadyExist) {
    throw new ApiError(400, "User Already exists");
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
    secure: isProduction,
    sameSite: isProduction ? "none" : "lax",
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
});

const loginUser = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const user = await userModel.findOne({
    email,
  });

  if (!user) {
    throw new ApiError(400, "Invalid email or password");
  }

  const isPasswordValid = await bcrypt.compare(password, user.password);

  if (!isPasswordValid) {
    throw new ApiError(400, "Invalid email or password");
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
});

const getMe = asyncHandler(async (req, res) => {
  res.status(200).json({
    user: {
      _id: req.user._id,
      email: req.user.email,
      fullName: req.user.fullName,
    },
  });
});

const logoutUser = asyncHandler(async (req, res) => {
  // Set-cookie wale exact flags pass karna zaroori hai tabhi browser cookie clear karta hai
  res.clearCookie("token", {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? "none" : "lax",
  });

  res.status(200).json({
    message: "Logged our successfully",
  });
});

// 6-digit OTP generate karke 10 min expiry ke saath email bhej rahe hain
const forgotPassword = asyncHandler(async (req, res) => {
  const email = req.body?.email?.trim();
  if (!email) {
    throw new ApiError(400, "Please provide a valid email address");
  }

  const user = await userModel.findOne({ email });

  // Email enumeration rokne ke liye user na mile tab bhi same 200 response bhej rahe hain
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
});

// OTP verify karke password reset kar rahe hain
const resetPassword = asyncHandler(async (req, res) => {
  const email = req.body?.email?.trim();
  const otp = String(req.body?.otp || "").trim();
  const newPassword = req.body?.newPassword || "";

  if (!email || !otp || newPassword.length < 6) {
    throw new ApiError(
      400,
      "Email, 6-digit OTP, and a new password (min 6 characters) are required"
    );
  }

  // Schema me OTP fields default hidden hain isliye explicitly select kar rahe hain
  const user = await userModel
    .findOne({ email })
    .select("+resetOtp +resetOtpExpiry");

  if (
    !user ||
    !user.resetOtp ||
    !user.resetOtpExpiry ||
    user.resetOtpExpiry.getTime() <= Date.now()
  ) {
    throw new ApiError(400, "Invalid or expired reset code");
  }

  const isOtpValid = await bcrypt.compare(otp, user.resetOtp);
  if (!isOtpValid) {
    throw new ApiError(400, "Invalid or expired reset code");
  }

  user.password = await bcrypt.hash(newPassword, 10);
  user.resetOtp = undefined;
  user.resetOtpExpiry = undefined;
  await user.save();

  return res.status(200).json({
    message: "Password reset successfully. You can now sign in.",
  });
});

export {
  registerUser,
  loginUser,
  logoutUser,
  getMe,
  forgotPassword,
  resetPassword,
};
