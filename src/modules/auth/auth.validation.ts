import { z } from "zod";

export const registerValidationSchema = z.object({
	name: z.string().trim().min(1, "Name is required"),
	email: z
		.string()
		.trim()
		.email("A valid email address is required")
		.toLowerCase(),
	password: z.string().min(6, "Password must be at least 6 characters long"),
	avatar: z.string().optional(),
	accountType: z.enum(["ORG_OWNER", "USER"]).optional(),
});

export const loginValidationSchema = z.object({
	email: z
		.string()
		.trim()
		.email("A valid email address is required")
		.toLowerCase(),
	password: z.string().min(1, "Password is required"),
});

export const googleLoginValidationSchema = z.object({
	idToken: z.string().trim().min(1, "Google ID token is required"),
	accountType: z.enum(["ORG_OWNER", "USER"]).optional(),
});

export const verifyEmailValidationSchema = z.object({
	email: z
		.string()
		.trim()
		.email("A valid email address is required")
		.toLowerCase(),
	otp: z.string().regex(/^\d{6}$/, "OTP must be a 6-digit number"),
});

export const resendEmailVerificationValidationSchema = z.object({
	email: z
		.string()
		.trim()
		.email("A valid email address is required")
		.toLowerCase(),
});

export const forgotPasswordValidationSchema = z.object({
	email: z
		.string()
		.trim()
		.email("A valid email address is required")
		.toLowerCase(),
});

export const resetPasswordValidationSchema = z.object({
	email: z
		.string()
		.trim()
		.email("A valid email address is required")
		.toLowerCase(),
	otp: z.string().regex(/^\d{6}$/, "OTP must be a 6-digit number"),
	newPassword: z.string().min(6, "Password must be at least 6 characters long"),
});

export const updateProfileValidationSchema = z.object({
	name: z.string().trim().min(1, "Name cannot be empty").optional(),
});

export const createOrganizationValidationSchema = z.object({
	name: z.string().trim().min(1, "Organization name is required"),
	description: z.string().trim().min(1).optional(),
	email: z.string().trim().email("A valid organization email is required"),
	phone: z.string().trim().min(1).optional(),
	address: z.string().trim().min(1).optional(),
	logo: z.string().trim().min(1).optional(),
});
