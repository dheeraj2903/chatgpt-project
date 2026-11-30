import {
  describe,
  test,
  expect,
  jest,
  beforeEach,
  afterEach,
} from "@jest/globals";
import http from "http";
import jwt from "jsonwebtoken";
import { body } from "express-validator";
import app from "../src/app.js";
import ApiError from "../src/utils/ApiError.js";
import errorHandler from "../src/middlewares/error.middleware.js";
import { authUser } from "../src/middlewares/auth.middleware.js";
import { handleValidationErrors } from "../src/middlewares/validator.middleware.js";
import userModel from "../src/models/user.model.js";

const createMockRes = () => ({
  status: jest.fn().mockReturnThis(),
  json: jest.fn(),
});

describe("Backend Middleware Unit Tests", () => {
  beforeEach(() => {
    process.env.JWT_SECRET = "test-jwt-secret";
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe("errorHandler", () => {
    test("returns status code and message for ApiError", () => {
      const err = new ApiError(404, "Chat not found");
      const req = {};
      const res = createMockRes();
      const next = jest.fn();

      errorHandler(err, req, res, next);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ message: "Chat not found" });
    });

    test("returns 401 for JsonWebTokenError", () => {
      const err = new Error("jwt malformed");
      err.name = "JsonWebTokenError";
      const req = {};
      const res = createMockRes();
      const next = jest.fn();

      errorHandler(err, req, res, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({ message: "Invalid token" });
    });

    test("returns 500 for unhandled errors", () => {
      const consoleSpy = jest
        .spyOn(console, "error")
        .mockImplementation(() => {});
      const err = new Error("Unexpected failure");
      const req = {};
      const res = createMockRes();
      const next = jest.fn();

      errorHandler(err, req, res, next);

      expect(consoleSpy).toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({
        message: "Internal Server Error",
      });
    });
  });

  describe("authUser", () => {
    test("returns 401 when no token cookie is provided", async () => {
      const req = { cookies: {} };
      const res = createMockRes();
      const next = jest.fn();

      await authUser(req, res, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({ message: "Unauthorized" });
      expect(next).not.toHaveBeenCalled();
    });

    test("calls next() and attaches req.user when JWT and user are valid", async () => {
      const mockUser = { _id: "user-123", email: "user@example.com" };
      jest.spyOn(jwt, "verify").mockReturnValue({ id: "user-123" });
      jest.spyOn(userModel, "findById").mockResolvedValue(mockUser);

      const req = { cookies: { token: "valid.jwt.token" } };
      const res = createMockRes();
      const next = jest.fn();

      await authUser(req, res, next);

      expect(jwt.verify).toHaveBeenCalledWith(
        "valid.jwt.token",
        "test-jwt-secret"
      );
      expect(userModel.findById).toHaveBeenCalledWith("user-123");
      expect(req.user).toEqual(mockUser);
      expect(next).toHaveBeenCalledTimes(1);
      expect(res.status).not.toHaveBeenCalled();
    });

    test("returns 401 when user no longer exists in database", async () => {
      jest.spyOn(jwt, "verify").mockReturnValue({ id: "deleted-user" });
      jest.spyOn(userModel, "findById").mockResolvedValue(null);

      const req = { cookies: { token: "valid.jwt.token" } };
      const res = createMockRes();
      const next = jest.fn();

      await authUser(req, res, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({ message: "Unauthorized" });
      expect(next).not.toHaveBeenCalled();
    });
  });

  describe("handleValidationErrors", () => {
    test("returns 400 with first error message when validation errors exist", async () => {
      const req = { body: { email: "not-an-email" } };
      const res = createMockRes();
      const next = jest.fn();

      await body("email")
        .isEmail()
        .withMessage("Please provide a valid email address")
        .run(req);

      handleValidationErrors(req, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        message: "Please provide a valid email address",
      });
      expect(next).not.toHaveBeenCalled();
    });

    test("calls next() when there are no validation errors", async () => {
      const req = { body: { email: "valid@example.com" } };
      const res = createMockRes();
      const next = jest.fn();

      await body("email")
        .isEmail()
        .withMessage("Please provide a valid email address")
        .run(req);

      handleValidationErrors(req, res, next);

      expect(next).toHaveBeenCalledTimes(1);
      expect(res.status).not.toHaveBeenCalled();
    });
  });

  describe("GET /api/health", () => {
    test("returns 200 with { status: 'ok' }", async () => {
      const server = http.createServer(app);
      await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

      try {
        const { port } = server.address();
        const response = await fetch(`http://127.0.0.1:${port}/api/health`);
        const data = await response.json();

        expect(response.status).toBe(200);
        expect(data).toEqual(expect.objectContaining({ status: "ok" }));
      } finally {
        await new Promise((resolve) => server.close(resolve));
      }
    });
  });
});
