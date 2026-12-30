import nodemailer from "nodemailer";
import { env } from "../config/env.js";

const transporter = nodemailer.createTransport({
	host: env.smtp.host,
	port: env.smtp.port,
	secure: env.smtp.secure,
	requireTLS: !env.smtp.secure,
	auth: {
		user: env.smtp.user,
		pass: env.smtp.password,
	},
	connectionTimeout: 10_000,
	greetingTimeout: 10_000,
	socketTimeout: 20_000,
});

const deliverEmail = async (message: {
	to: string;
	subject: string;
	text: string;
	html: string;
}) => {
	await transporter.sendMail({
		from: env.email.from,
		...message,
	});
};

export const sendPasswordResetOtp = async (email: string, otp: string) => {
	await deliverEmail({
		to: email,
		subject: "Your Kajkorbo password reset OTP",
		text: `Your password reset OTP is ${otp}. It expires in 10 minutes.`,
		html: `
			<p>Your Kajkorbo password reset OTP is:</p>
			<h2>${otp}</h2>
			<p>This OTP expires in 10 minutes.</p>
		`,
	});
};

export const sendEmailVerificationOtp = async (email: string, otp: string) => {
	await deliverEmail({
		to: email,
		subject: "Verify your Kajkorbo email address",
		text: `Your Kajkorbo email verification OTP is ${otp}. It expires in 10 minutes.`,
		html: `
			<p>Your Kajkorbo email verification OTP is:</p>
			<h2>${otp}</h2>
			<p>This OTP expires in 10 minutes.</p>
		`,
	});
};

export const sendWelcomeEmail = async (email: string, name: string) => {
	await deliverEmail({
		to: email,
		subject: "Welcome to Kajkorbo",
		text: `Welcome to Kajkorbo, ${name}! Your email has been verified and your account is ready to use.`,
		html: `
			<p>Welcome to Kajkorbo, ${name}!</p>
			<p>Your email has been verified and your account is ready to use.</p>
		`,
	});
};
