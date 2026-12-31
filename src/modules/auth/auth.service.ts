import bcrypt from "bcryptjs";
import type { TokenPayload } from "google-auth-library";
import { Provider, Role } from "./../../../generated/prisma/enums";
import { env } from "../../config/env.js";
import {
	deleteImage,
	getPublicIdFromImageUrl,
	uploadImage,
} from "../../lib/cloudinary.js";
import {
	sendEmailVerificationOtp,
	sendPasswordResetOtp,
	sendWelcomeEmail,
} from "../../lib/email.js";
import { googleClient } from "../../lib/googleAuth.js";
import { prisma } from "../../lib/prisma";
import redisClient from "../../lib/redis.js";
import { AppError } from "../../utils/AppError.js";
import { jwtUtils } from "../../utils/jwtUtils.js";
import { generateOtp } from "../../utils/otp.js";
import type {
	IForgotPassword,
	IGoogleUser,
	IRegisterUserPayload,
	IResetPassword,
	IUpdateProfilePayload,
	IVerifyEmail,
} from "./auth.interface";

const PASSWORD_RESET_OTP_TTL_SECONDS = 10 * 60;
const EMAIL_VERIFICATION_OTP_TTL_SECONDS = 10 * 60;
const EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS = 60;
const passwordResetOtpKey = (email: string) => `password-reset-otp:${email}`;
const emailVerificationOtpKey = (email: string) =>
	`email-verification-otp:${email}`;
const emailVerificationResendKey = (email: string) =>
	`email-verification-resend:${email}`;

const sendVerificationOtp = async (email: string) => {
	const verificationOtp = generateOtp();
	await redisClient.set(emailVerificationOtpKey(email), verificationOtp, {
		EX: EMAIL_VERIFICATION_OTP_TTL_SECONDS,
	});
	try {
		await sendEmailVerificationOtp(email, verificationOtp);
	} catch (error) {
		try {
			await redisClient.del(emailVerificationOtpKey(email));
		} catch (redisError) {
			console.error(
				"Failed to remove undelivered verification code",
				redisError,
			);
		}
		console.error("Failed to deliver email verification code", error);
		throw new AppError(
			503,
			"Your account was created, but the verification email could not be sent. Please request a new code.",
		);
	}
};

const registerUserIntoDB = async (payload: IRegisterUserPayload) => {
	const { name, email, password, avatar } = payload;
	const canCreateOrganization = payload.accountType !== "USER";
	const existingUser = await prisma.uSER.findUnique({
		where: {
			email,
		},
	});
	if (existingUser) {
		if (existingUser.isVerified) {
			throw new AppError(
				409,
				"An account with this email already exists. Please log in.",
			);
		}
		if (existingUser.provider !== Provider.LOCAL || !existingUser.password) {
			throw new AppError(
				409,
				"This email already has an account awaiting verification. Use its original sign-up method.",
			);
		}
		if (!(await bcrypt.compare(password, existingUser.password))) {
			throw new AppError(
				409,
				"This email already has an account awaiting verification. Use the original password to resend the code.",
			);
		}

		await prisma.uSER.update({
			where: { id: existingUser.id },
			data: { canCreateOrganization },
		});
		await sendVerificationOtp(existingUser.email);
		return prisma.uSER.findUnique({
			where: { id: existingUser.id },
			omit: { password: true },
		});
	}
	const hashedPassword = await bcrypt.hash(password, 10);
	const newUser = await prisma.uSER.create({
		data: {
			name,
			email,
			avatar: avatar ?? null,
			provider: "LOCAL",
			role: Role.USER,
			canCreateOrganization,
			password: hashedPassword,
		},
	});

	await sendVerificationOtp(email);

	const user = await prisma.uSER.findUnique({
		where: {
			id: newUser.id,
			email: newUser.email || email,
		},
		omit: {
			password: true,
		},
	});
	return user;
};

const resendEmailVerificationOtp = async (email: string) => {
	const cooldown = await redisClient.set(
		emailVerificationResendKey(email),
		"1",
		{ EX: EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS, NX: true },
	);
	if (!cooldown) {
		throw new AppError(
			429,
			"Please wait a minute before requesting another verification code.",
		);
	}

	try {
		const user = await prisma.uSER.findUnique({
			where: { email },
			select: { email: true, isVerified: true },
		});
		if (user && !user.isVerified) {
			await sendVerificationOtp(user.email);
		}
	} catch (error) {
		await redisClient.del(emailVerificationResendKey(email));
		throw error;
	}

	return "If an unverified account exists for this email, a new code has been sent.";
};

const loginIntoDB = async (payload: { email: string; password: string }) => {
	const { email, password } = payload;
	const user = await prisma.uSER.findUnique({
		where: {
			email,
		},
	});

	if (!user) {
		throw new AppError(401, "Invalid email or password");
	}
	if (!user.password) {
		throw new AppError(401, "Invalid email or password");
	}
	if (!user.isVerified) {
		throw new AppError(403, "Please verify your email before logging in");
	}
	const comparePassword = await bcrypt.compare(password, user.password);
	if (!comparePassword) {
		throw new AppError(401, "Invalid email or password");
	}
	const userWithoutPassword = await prisma.uSER.findUnique({
		where: { id: user.id },
		omit: { password: true },
	});

	if (!userWithoutPassword) {
		throw new AppError(404, "User not found");
	}

	const jwtPayload = userWithoutPassword;
	const accessToken = jwtUtils.createToken(
		jwtPayload,
		env.jwt_access_secret,
		env.jwt_access_expires_in,
	);

	const refreshToken = jwtUtils.createToken(
		jwtPayload,
		env.jwt_refresh_secret,
		env.jwt_refresh_expires_in,
	);

	return {
		user: userWithoutPassword,
		accessToken,
		refreshToken,
	};
};

const verifyEmail = async (payload: IVerifyEmail) => {
	const { email, otp } = payload;
	const storedOtp = await redisClient.get(emailVerificationOtpKey(email));

	if (!storedOtp || storedOtp !== otp) {
		throw new AppError(400, "Invalid or expired verification OTP");
	}

	const user = await prisma.uSER.findUnique({
		where: { email },
	});

	if (!user) {
		throw new AppError(404, "User not found");
	}

	const verifiedUser = user.isVerified
		? await prisma.uSER.findUnique({
				where: { id: user.id },
				omit: { password: true },
			})
		: await prisma.uSER.update({
				where: { id: user.id },
				data: { isVerified: true },
				omit: { password: true },
			});
	if (!verifiedUser) {
		throw new AppError(404, "User not found");
	}

	await redisClient.del(emailVerificationOtpKey(email));
	if (!user.isVerified) {
		try {
			await sendWelcomeEmail(verifiedUser.email, verifiedUser.name);
		} catch (error) {
			console.error("Failed to deliver welcome email", error);
		}
	}

	const accessToken = jwtUtils.createToken(
		verifiedUser,
		env.jwt_access_secret,
		env.jwt_access_expires_in,
	);
	const refreshToken = jwtUtils.createToken(
		verifiedUser,
		env.jwt_refresh_secret,
		env.jwt_refresh_expires_in,
	);

	return { user: verifiedUser, accessToken, refreshToken };
};

const getMyProfile = async (userId: string) => {
	const user = await prisma.uSER.findUnique({
		where: { id: userId },
		omit: { password: true },
	});

	if (!user) {
		throw new AppError(404, "User not found");
	}

	return user;
};

const updateProfile = async (
	userId: string,
	payload: IUpdateProfilePayload,
	file?: Express.Multer.File,
) => {
	const currentUser = await prisma.uSER.findUnique({
		where: { id: userId },
		select: { avatar: true, avatarPublicId: true },
	});

	if (!currentUser) {
		throw new AppError(404, "User not found");
	}

	let avatar = currentUser.avatar;
	let avatarPublicId = currentUser.avatarPublicId;
	let uploadedPublicId: string | undefined;

	if (file) {
		const uploadedImage = await uploadImage(file.buffer, "kajkorbo/avatars");
		avatar = uploadedImage.secure_url;
		avatarPublicId = uploadedImage.public_id;
		uploadedPublicId = uploadedImage.public_id;
	}

	const updateUser = () =>
		prisma.uSER.update({
			where: { id: userId },
			data: {
				...(payload.name !== undefined ? { name: payload.name } : {}),
				...(file ? { avatar, avatarPublicId } : {}),
			},
			omit: { password: true },
		});
	let updatedUser: Awaited<ReturnType<typeof updateUser>>;
	try {
		updatedUser = await updateUser();
	} catch (error) {
		if (uploadedPublicId) {
			try {
				await deleteImage(uploadedPublicId);
			} catch {}
		}
		throw error;
	}

	if (file && currentUser.avatar) {
		const previousPublicId =
			currentUser.avatarPublicId ?? getPublicIdFromImageUrl(currentUser.avatar);
		if (previousPublicId && previousPublicId !== uploadedPublicId) {
			await deleteImage(previousPublicId);
		}
	}

	return updatedUser;
};

const uploadAvatar = async (userId: string, file: Express.Multer.File) => {
	return updateProfile(userId, {}, file);
};

const googleLogin = async (payload: IGoogleUser) => {
	let googleIdTokenPayload: TokenPayload | null | undefined = null;
	try {
		const ticket = await googleClient.verifyIdToken({
			idToken: payload.idToken,
			audience: env.googleClientId,
		});
		googleIdTokenPayload = ticket.getPayload();
	} catch {
		throw new AppError(401, "Invalid or expired Google ID token");
	}
	if (!googleIdTokenPayload) {
		throw new AppError(401, "Invalid or expired Google ID token");
	}

	const googleEmail = googleIdTokenPayload.email?.trim().toLowerCase();
	const googleId = googleIdTokenPayload.sub;
	if (
		!googleEmail ||
		!googleId ||
		googleIdTokenPayload.email_verified !== true
	) {
		throw new AppError(401, "Google account email is not verified");
	}

	let user = await prisma.uSER.findUnique({
		where: { googleId },
	});

	if (!user) {
		user = await prisma.uSER.findFirst({
			where: {
				email: { equals: googleEmail, mode: "insensitive" },
			},
		});
	}

	if (!user) {
		user = await prisma.uSER.create({
			data: {
				name: googleIdTokenPayload.name ?? googleEmail,
				email: googleEmail,
				role: Role.USER,
				canCreateOrganization: payload.accountType !== "USER",
				googleId,
				provider: Provider.GOOGLE,
				isVerified: true,
			},
		});
	} else if (!user.googleId || user.googleId !== googleId) {
		user = await prisma.uSER.update({
			where: { id: user.id },
			data: {
				googleId,
				isVerified: true,
			},
		});
	}

	if (user.status !== "ACTIVE" || user.deletedAt) {
		throw new AppError(
			403,
			"Your account is not active and cannot access this resource.",
		);
	}

	const userWithoutPassword = await prisma.uSER.findUnique({
		where: { id: user.id },
		omit: { password: true },
	});

	if (!userWithoutPassword) {
		throw new AppError(404, "User not found");
	}

	const jwtPayload = userWithoutPassword;
	const accessToken = jwtUtils.createToken(
		jwtPayload,
		env.jwt_access_secret,
		env.jwt_access_expires_in,
	);

	const refreshToken = jwtUtils.createToken(
		jwtPayload,
		env.jwt_refresh_secret,
		env.jwt_refresh_expires_in,
	);

	return {
		user: userWithoutPassword,
		accessToken,
		refreshToken,
	};
};
const forgotPassword = async (payload: IForgotPassword) => {
	const { email } = payload;
	const isUserExists = await prisma.uSER.findUnique({
		where: {
			email,
		},
	});

	if (!isUserExists) {
		throw new AppError(404, "User not found");
	}

	const otp = generateOtp();
	await redisClient.set(passwordResetOtpKey(email), otp, {
		EX: PASSWORD_RESET_OTP_TTL_SECONDS,
	});
	await sendPasswordResetOtp(email, otp);

	return {
		message: "OTP sent successfully",
	};
};

const resetPassword = async (payload: IResetPassword) => {
	const { email, newPassword, otp } = payload;
	const storedOtp = await redisClient.get(passwordResetOtpKey(email));

	if (!storedOtp || storedOtp !== otp) {
		throw new AppError(400, "Invalid or expired OTP");
	}

	const user = await prisma.uSER.findUnique({
		where: { email },
	});

	if (!user) {
		throw new AppError(404, "User not found");
	}

	const hashedPassword = await bcrypt.hash(newPassword, 10);
	const updatedUser = await prisma.uSER.update({
		where: { id: user.id },
		data: { password: hashedPassword },
		omit: { password: true },
	});

	await redisClient.del(passwordResetOtpKey(email));

	return updatedUser;
};

const refreshAccessToken = async (refreshToken?: string) => {
	if (!refreshToken) {
		throw new AppError(401, "Refresh token is required");
	}

	const isRevoked = await redisClient.get(
		`revoked-refresh-token:${refreshToken}`,
	);
	if (isRevoked) {
		throw new AppError(401, "Refresh token has been revoked");
	}

	const verifiedToken = jwtUtils.verifyToken(
		refreshToken,
		env.jwt_refresh_secret,
	);
	if (!verifiedToken.success) {
		throw new AppError(401, "Invalid or expired refresh token");
	}

	const payload = verifiedToken.data as { id?: string; userId?: string };
	const userId = payload.id ?? payload.userId;
	if (!userId) {
		throw new AppError(401, "Invalid refresh token");
	}

	const user = await prisma.uSER.findUnique({
		where: { id: userId },
		omit: { password: true },
	});
	if (!user || user.deletedAt || user.status !== "ACTIVE") {
		throw new AppError(401, "User account is not active");
	}

	const accessToken = jwtUtils.createToken(
		user,
		env.jwt_access_secret,
		env.jwt_access_expires_in,
	);
	return { accessToken, refreshToken, user };
};

const getMyOrganizations = async (userId: string) => {
	return prisma.organization.findMany({
		where: {
			deletedAt: null,
			members: {
				some: {
					userId,
					status: "ACTIVE",
					deletedAt: null,
				},
			},
		},
		include: {
			members: {
				where: { userId, deletedAt: null },
				select: { id: true, role: true, status: true, joinedAt: true },
			},
		},
		orderBy: { createdAt: "desc" },
	});
};

const logout = async (refreshToken?: string) => {
	if (refreshToken) {
		await redisClient.set(`revoked-refresh-token:${refreshToken}`, "revoked", {
			EX: 7 * 24 * 60 * 60,
		});
	}
};

export const authService = {
	registerUserIntoDB,
	resendEmailVerificationOtp,
	verifyEmail,
	loginIntoDB,
	getMyProfile,
	updateProfile,
	uploadAvatar,
	googleLogin,
	forgotPassword,
	resetPassword,
	refreshAccessToken,
	logout,
	getMyOrganizations,
};
