import type { Request, Response } from "express";
import httpStatus from "http-status";
import { AppError } from "../../utils/AppError.js";
import { catchAsync } from "../../utils/catchAsync.js";
import { sendResponse } from "../../utils/sendResponse.js";
import { authService } from "./auth.service.js";

const registerController = catchAsync(async (req: Request, res: Response) => {
	const user = await authService.registerUserIntoDB(req.body);
	sendResponse(res, {
		success: true,
		statusCode: httpStatus.CREATED,
		message: "User registered successfully. Please verify your email.",
		data: { user },
	});
});

const setAuthCookies = (
	res: Response,
	accessToken: string,
	refreshToken: string,
) => {
	const isProduction = process.env.NODE_ENV === "production";

	res.cookie("accessToken", accessToken, {
		httpOnly: true,
		secure: isProduction,
		sameSite: isProduction ? "none" : "lax",
		maxAge: 1000 * 60 * 60 * 24,
	});

	res.cookie("refreshToken", refreshToken, {
		httpOnly: true,
		secure: isProduction,
		sameSite: isProduction ? "none" : "lax",
		maxAge: 1000 * 60 * 60 * 24 * 7,
	});
};

const verifyEmailController = catchAsync(
	async (req: Request, res: Response) => {
		const { user, accessToken, refreshToken } =
			await authService.verifyEmail(req.body);
		setAuthCookies(res, accessToken, refreshToken);
		sendResponse(res, {
			success: true,
			statusCode: httpStatus.OK,
			message: "Email verified successfully. Welcome to Kajkorbo!",
			data: { user, accessToken, refreshToken },
		});
	},
);

const resendEmailVerificationController = catchAsync(
	async (req: Request, res: Response) => {
		const message = await authService.resendEmailVerificationOtp(
			req.body.email,
		);
		sendResponse(res, {
			success: true,
			statusCode: httpStatus.OK,
			message,
			data: {},
		});
	},
);

const loginController = catchAsync(async (req: Request, res: Response) => {
	const { user, accessToken, refreshToken } = await authService.loginIntoDB(
		req.body,
	);
	setAuthCookies(res, accessToken, refreshToken);

	sendResponse(res, {
		success: true,
		statusCode: httpStatus.OK,
		message: "User logged in successfully!",
		data: { user, accessToken, refreshToken },
	});
});

const meController = catchAsync(async (req: Request, res: Response) => {
	const profile = await authService.getMyProfile(req.user?.id as string);
	sendResponse(res, {
		success: true,
		statusCode: httpStatus.OK,
		message: "Profile retrieved successfully",
		data: { profile },
	});
});

const updateProfileController = catchAsync(
	async (req: Request, res: Response) => {
		const user = await authService.updateProfile(
			req.user?.id as string,
			req.body,
			req.file,
		);
		sendResponse(res, {
			success: true,
			statusCode: httpStatus.OK,
			message: "Profile updated successfully",
			data: { user },
		});
	},
);

const uploadAvatarController = catchAsync(
	async (req: Request, res: Response) => {
		if (!req.file) {
			throw new AppError(400, "An image file is required");
		}

		const user = await authService.uploadAvatar(
			req.user?.id as string,
			req.file,
		);
		sendResponse(res, {
			success: true,
			statusCode: httpStatus.OK,
			message: "Avatar uploaded successfully",
			data: { user },
		});
	},
);

const googleLoginController = catchAsync(
	async (req: Request, res: Response) => {
		const payload = req.body;
		const result = await authService.googleLogin(payload);
		const isProduction = process.env.NODE_ENV === "production";
		res.cookie("accessToken", result.accessToken, {
			httpOnly: true,
			secure: isProduction,
			sameSite: isProduction ? "none" : "lax",
			maxAge: 1000 * 60 * 60 * 24,
		});

		res.cookie("refreshToken", result.refreshToken, {
			httpOnly: true,
			secure: isProduction,
			sameSite: isProduction ? "none" : "lax",
			maxAge: 1000 * 60 * 60 * 24 * 7,
		});
		sendResponse(res, {
			statusCode: httpStatus.OK,
			success: true,
			message: "Logged in successfully!",
			data: { result },
		});
	},
);

const forgotPassController = catchAsync(async (req: Request, res: Response) => {
	const result = await authService.forgotPassword(req.body);
	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: result.message,
		data: {},
	});
});
const resetPassController = catchAsync(async (req: Request, res: Response) => {
	await authService.resetPassword(req.body);
	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Password reset successfully!",
		data: {},
	});
});
const refreshTokenController = catchAsync(
	async (req: Request, res: Response) => {
		const refreshToken =
			(req.cookies?.refreshToken as string | undefined) ??
			(req.body?.refreshToken as string | undefined);
		const result = await authService.refreshAccessToken(refreshToken);

		res.cookie("accessToken", result.accessToken, {
			httpOnly: true,
			secure: process.env.NODE_ENV === "production",
			sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
			maxAge: 1000 * 60 * 60 * 24,
		});

		sendResponse(res, {
			statusCode: httpStatus.OK,
			success: true,
			message: "Access token refreshed successfully",
			data: {
				accessToken: result.accessToken,
				refreshToken: result.refreshToken,
				user: result.user,
			},
		});
	},
);

const logoutController = catchAsync(async (req: Request, res: Response) => {
	const refreshToken =
		(req.cookies?.refreshToken as string | undefined) ??
		(req.body?.refreshToken as string | undefined);
	await authService.logout(refreshToken);
	res.clearCookie("accessToken");
	res.clearCookie("refreshToken");

	sendResponse(res, {
		statusCode: httpStatus.OK,
		success: true,
		message: "Logged out successfully",
		data: {},
	});
});
const myOrganizationsController = catchAsync(
	async (req: Request, res: Response) => {
		const organizations = await authService.getMyOrganizations(
			req.user?.id as string,
		);
		sendResponse(res, {
			statusCode: httpStatus.OK,
			success: true,
			message: "Organizations retrieved successfully",
			data: { organizations },
		});
	},
);
export const authController = {
	registerController,
	verifyEmailController,
	resendEmailVerificationController,
	loginController,
	meController,
	updateProfileController,
	uploadAvatarController,
	googleLoginController,
	forgotPassController,
	resetPassController,
	refreshTokenController,
	logoutController,
	myOrganizationsController,
};
